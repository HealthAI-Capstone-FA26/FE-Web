import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  FlaskConical,
  Keyboard,
  Menu,
  Radio,
  RefreshCw,
  Upload,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCan } from '../../../hooks/useCan';
import { useEcgAlertSocket } from '../../../hooks/useEcgAlertSocket';
import { useEcgPlayback } from '../../../hooks/useEcgPlayback';
import { useEcgRecording } from '../../../hooks/useEcgRecording';
import {
  ecgErrorMessage,
  ecgService,
} from '../../../services/lab/ecg.service';
import { labTaskService, type LabTaskItem } from '../../../services/lab/lab-task.service';
import {
  STANDARD_12_LEADS,
  type EcgAnomalyEvent,
  type EcgAnomalyFilter,
} from '../../../types/ecg';
import type { EcgGridMode } from './chart/renderer/gridLayer';
import { EcgAnomalyChartCard } from './EcgAnomalyChartCard';
import { EcgEventDetailPanel } from './EcgEventDetailPanel';
import { EcgEventsTable } from './EcgEventsTable';
import { EcgKpiCards } from './EcgKpiCards';
import { EcgLiveChartCard } from './EcgLiveChartCard';
import { EcgSidebar, type EcgViewMode } from './EcgSidebar';
import { EcgUploadForm } from './EcgUploadForm';
import { ReanalyzeModal } from './ReanalyzeModal';

export interface EcgWorkspacePageProps {
  defaultMode?: EcgViewMode;
  initialTaskId?: string;
  dateFilterMode?: 'today' | 'yesterday' | '7days' | 'all' | 'custom';
  customDate?: string;
}

interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export const EcgWorkspacePage: React.FC<EcgWorkspacePageProps> = ({
  defaultMode = 'anomaly',
  initialTaskId,
  dateFilterMode: externalDateFilterMode,
  customDate: externalCustomDate,
}) => {
  const { hasRole, user, currentRole } = useCan();
  const isLabStaff = hasRole('LAB');
  const isDoctorRole = currentRole === 'DOCTOR';
  const canReanalyze = hasRole(['LAB', 'DOCTOR']);

  const [tasks, setTasks] = useState<LabTaskItem[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [receivingTask, setReceivingTask] = useState(false);
  const [taskId, setTaskId] = useState<string>(initialTaskId ?? '');
  const [localDateFilterMode, setLocalDateFilterMode] = useState<'today' | 'yesterday' | '7days' | 'all' | 'custom'>('today');
  const [localCustomDate, setLocalCustomDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const dateFilterMode = externalDateFilterMode ?? localDateFilterMode;
  const customDate = externalCustomDate ?? localCustomDate;
  const [viewMode, setViewMode] = useState<EcgViewMode>(defaultMode);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const {
    recordings,
    listLoading,
    selectedId,
    setSelectedId,
    detail,
    setDetail,
    signalState,
    refreshList,
    refreshDetail,
    retrySignal,
  } = useEcgRecording(taskId);

  const durationMs =
    (signalState.kind === 'ready' ? signalState.signal.durationMs : detail?.durationMs) ?? 30000;
  const { clock, snapshot } = useEcgPlayback(durationMs);

  // Tự động phát khi tải xong tín hiệu
  useEffect(() => {
    if (signalState.kind === 'ready') {
      clock.setDuration(signalState.signal.durationMs);
      clock.seek(0);
      clock.play();
    }
  }, [signalState, clock]);

  // Cửa sổ xem (Zoom / Pan) + Liên kết trục thời gian
  const [viewRange, setViewRange] = useState<{ startMs: number; endMs: number }>({
    startMs: 0,
    endMs: 30000,
  });
  const [linkedZoom, setLinkedZoom] = useState(true);
  const [syncStreamEval, setSyncStreamEval] = useState(false);
  const [windowSec, setWindowSec] = useState<5 | 10 | 20 | 30>(10);
  const [gainMmPerMv, setGainMmPerMv] = useState<5 | 10 | 20>(10);
  const [gridMode, setGridMode] = useState<EcgGridMode>('standard');

  // Đạo trình đang chọn (mặc định Lead II theo mục 3.2)
  const [selectedLeads, setSelectedLeads] = useState<string[]>(['II']);
  const [multiLead, setMultiLead] = useState(false);
  const [overlayLeads, setOverlayLeads] = useState(false);

  // Sự kiện đang chọn + bộ lọc + lần phân tích đang xem trong lịch sử
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(null);
  const [filter, setFilter] = useState<EcgAnomalyFilter>({});

  // Modal upload & re-analyze
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Toast tiếng Việt
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const loadEcgTasks = useCallback(async () => {
    setTasksLoading(true);
    try {
      const list = await labTaskService.getLabTasks({ limit: 100 });
      const isAssignedToCurrentDoctor = (t: LabTaskItem) => {
        if (!isDoctorRole) return true;
        const order = t.orderItem?.order as
          | (NonNullable<NonNullable<LabTaskItem['orderItem']>['order']> & {
              doctorId?: string;
              doctor?: { doctorId?: string; userId?: string };
            })
          | undefined;
        const taskDoctorId = order?.doctorId || order?.doctor?.doctorId;
        const taskDoctorUserId = order?.orderedByUser?.userId || order?.doctor?.userId;
        if (user?.doctorId && taskDoctorId) {
          return taskDoctorId === user.doctorId;
        }
        if (user?.id && taskDoctorUserId) {
          return taskDoctorUserId === user.id;
        }
        return false;
      };
      const scopedList = list.filter(
        (t) => Boolean(t.paymentVerified) && t.status !== 'payment_pending' && isAssignedToCurrentDoctor(t)
      );
      const isEcg = (t: LabTaskItem) => {
        const modality = ((t.orderItem?.testType as { modality?: string } | undefined)?.modality || '').toLowerCase();
        const name = (t.orderItem?.testType?.testName || '').toLowerCase();
        const code = (t.orderItem?.testType?.testCode || '').toLowerCase();
        return modality === 'ecg' || name.includes('ecg') || name.includes('điện tâm đồ') || code.includes('ecg');
      };
      const ecgOnly = scopedList.filter(isEcg);
      const displayList = ecgOnly.length > 0 ? ecgOnly : scopedList;
      const getTaskTimestamp = (t: LabTaskItem) => {
        const raw = t.orderItem?.order?.orderedAt || t.createdAt;
        return raw ? new Date(raw).getTime() : 0;
      };
      const sorted = [...displayList].sort((a, b) => getTaskTimestamp(b) - getTaskTimestamp(a));
      setTasks(sorted);
    } catch {
      // Giữ nguyên danh sách hiện tại
    } finally {
      setTasksLoading(false);
    }
  }, [isDoctorRole, user?.doctorId, user?.id]);

  // Tải danh sách nhiệm vụ ECG thật khi mở workspace, khi chuyển sang tab ECG hoặc khi tab khác cập nhật ca
  const [searchParams] = useSearchParams();
  const activeTab = searchParams.get('tab');

  useEffect(() => {
    void loadEcgTasks();
  }, [loadEcgTasks]);

  useEffect(() => {
    if (activeTab === 'ecg-ai') {
      void loadEcgTasks();
    }
  }, [activeTab, loadEcgTasks]);

  useEffect(() => {
    const onTasksUpdated = () => {
      void loadEcgTasks();
    };
    window.addEventListener('lab-tasks-updated', onTasksUpdated);
    return () => window.removeEventListener('lab-tasks-updated', onTasksUpdated);
  }, [loadEcgTasks]);

  useEffect(() => {
    setViewRange({ startMs: 0, endMs: durationMs });
  }, [durationMs, selectedId]);

  useEffect(() => {
    setSelectedAnalysisId(null);
  }, [selectedId]);

  const defaultAnalysis =
    detail?.currentAnalysis ?? detail?.latestAnalysis ?? detail?.analyses[0] ?? null;
  const currentAnalysis = useMemo(() => {
    if (selectedAnalysisId && detail?.analyses) {
      return detail.analyses.find((a) => a.id === selectedAnalysisId) ?? defaultAnalysis;
    }
    return defaultAnalysis;
  }, [selectedAnalysisId, detail?.analyses, defaultAnalysis]);
  const isViewingHistory = Boolean(
    selectedAnalysisId && defaultAnalysis && currentAnalysis && currentAnalysis.id !== defaultAnalysis.id,
  );
  const latestAnalysis = isViewingHistory
    ? currentAnalysis
    : (detail?.latestAnalysis ?? detail?.analyses[0] ?? null);
  const allAnomalies = useMemo(() => currentAnalysis?.anomalies ?? [], [currentAnalysis]);

  const filteredEvents = useMemo(
    () =>
      allAnomalies.filter((e) => !filter.severity || e.severity === filter.severity),
    [allAnomalies, filter],
  );

  const selectedEvent = useMemo(
    () => allAnomalies.find((e) => e.id === selectedEventId) ?? allAnomalies[0] ?? null,
    [allAnomalies, selectedEventId],
  );

  // Đỉnh R tổng hợp từ các sự kiện + ước lượng cho nhịp trực tiếp
  const allRPeaksMs = useMemo(() => {
    const set = new Set<number>();
    for (const ev of allAnomalies) {
      const rp = ev.details?.rPeaks;
      if (Array.isArray(rp)) {
        for (const p of rp) {
          const n = Number(p);
          if (Number.isFinite(n)) set.add(n);
        }
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [allAnomalies]);

  const liveHeartRateBpm = useMemo(() => {
    const pos = snapshot.positionMs;
    const recent = allRPeaksMs.filter((t) => t <= pos && t >= pos - 6000);
    if (recent.length >= 2) {
      const rr = (recent[recent.length - 1] - recent[0]) / (recent.length - 1);
      if (rr >= 220 && rr <= 2000) return Math.round(60000 / rr);
    }
    return currentAnalysis?.summaryMetrics?.hrMean ?? null;
  }, [allRPeaksMs, snapshot.positionMs, currentAnalysis]);

  // Socket realtime `/lab-alerts`, room `encounter:{encounterId}`, event `ecg-alert-update`
  const { state: socketState } = useEcgAlertSocket({
    encounterId: detail?.encounterId,
    enabled: Boolean(detail?.encounterId),
    onUpdate: () => {
      void refreshDetail(true);
      pushToast('info', 'Đã cập nhật kết quả phân tích ECG thời gian thực.');
    },
    onReconnect: () => {
      void refreshDetail(true);
    },
  });

  // Animate Reset Zoom 300ms ease-out (mục 4.3)
  const animateResetZoom = useCallback(() => {
    const start0 = viewRange.startMs;
    const end0 = viewRange.endMs;
    const targetEnd = durationMs;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 300);
      const easeOut = 1 - Math.pow(1 - p, 3);
      setViewRange({
        startMs: start0 * (1 - easeOut),
        endMs: end0 + (targetEnd - end0) * easeOut,
      });
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [viewRange.startMs, viewRange.endMs, durationMs]);

  // Chọn sự kiện từ chart hoặc bảng → zoom tới đoạn đó (±1s padding) + mở Event Detail + nhảy Card 2 tới vị trí
  const handleSelectEvent = useCallback(
    (ev: EcgAnomalyEvent) => {
      setSelectedEventId(ev.id);
      const pad = 1800;
      const s = Math.max(0, ev.startOffsetMs - pad);
      const e = Math.min(durationMs, ev.endOffsetMs + pad);
      setViewRange({ startMs: s, endMs: Math.max(s + 1000, e) });
      clock.seek(ev.startOffsetMs);
      if (ev.affectedLeads.length > 0 && !multiLead) {
        setSelectedLeads([ev.affectedLeads[0]]);
      }
    },
    [durationMs, clock, multiLead],
  );

  // Phím tắt toàn cục (mục 7): Space, ←/→, +/-, 0, N/P, F, G
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        clock.toggle();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        clock.seek(Math.max(0, clock.positionMs - 1000));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        clock.seek(Math.min(durationMs, clock.positionMs + 1000));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        const span = viewRange.endMs - viewRange.startMs;
        const mid = (viewRange.startMs + viewRange.endMs) / 2;
        const nextSpan = Math.max(500, span * 0.75);
        const s = Math.max(0, Math.min(durationMs - nextSpan, mid - nextSpan / 2));
        setViewRange({ startMs: s, endMs: s + nextSpan });
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        const span = viewRange.endMs - viewRange.startMs;
        const mid = (viewRange.startMs + viewRange.endMs) / 2;
        const nextSpan = Math.min(durationMs, span * 1.3);
        const s = Math.max(0, Math.min(durationMs - nextSpan, mid - nextSpan / 2));
        setViewRange({ startMs: s, endMs: s + nextSpan });
      } else if (e.key === '0') {
        e.preventDefault();
        animateResetZoom();
      } else if (e.key.toLowerCase() === 'n' && allAnomalies.length > 0) {
        e.preventDefault();
        const idx = allAnomalies.findIndex((a) => a.id === selectedEvent?.id);
        const next = allAnomalies[(idx + 1) % allAnomalies.length];
        if (next) handleSelectEvent(next);
      } else if (e.key.toLowerCase() === 'p' && allAnomalies.length > 0) {
        e.preventDefault();
        const idx = allAnomalies.findIndex((a) => a.id === selectedEvent?.id);
        const prev = allAnomalies[(idx - 1 + allAnomalies.length) % allAnomalies.length];
        if (prev) handleSelectEvent(prev);
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGridMode((m) => (m === 'paper' ? 'standard' : 'paper'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clock, durationMs, viewRange, animateResetZoom, allAnomalies, selectedEvent, handleSelectEvent]);

  // Chạy lại AI
  const handleReanalyze = async (payload: { modelVersionId?: string; threshold: number }) => {
    if (!detail) return;
    try {
      await ecgService.reanalyze(detail.id, payload);
      setSelectedAnalysisId(null);
      await refreshDetail(true);
      pushToast('info', 'Đã xếp hàng phân tích lại AI.');
    } catch (err) {
      const msg = ecgErrorMessage(err, 'reanalyze');
      pushToast('error', msg);
      throw new Error(msg);
    }
  };

  // Huỷ bản ghi
  const handleCancelRecording = async (id: string) => {
    try {
      await ecgService.cancelRecording(id);
      await refreshList();
      pushToast('info', 'Đã huỷ bản ghi ECG.');
    } catch (err) {
      pushToast('error', ecgErrorMessage(err, 'cancel'));
    }
  };

  const handleToggleLead = (lead: string) => {
    if (overlayLeads) {
      setOverlayLeads(false);
      setSelectedLeads([lead]);
      return;
    }
    if (!multiLead) {
      setSelectedLeads([lead]);
      return;
    }
    setSelectedLeads((prev) => {
      if (prev.includes(lead)) {
        return prev.length > 1 ? prev.filter((l) => l !== lead) : prev;
      }
      return [...prev, lead];
    });
  };

  const filteredTasks = useMemo(() => {
    const toLocalDateKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayKey = toLocalDateKey(yesterday);
    const sevenDaysStart = new Date(now);
    sevenDaysStart.setHours(0, 0, 0, 0);
    sevenDaysStart.setDate(sevenDaysStart.getDate() - 6);

    return tasks.filter((t) => {
      if (dateFilterMode === 'all') return true;
      const raw = t.orderItem?.order?.orderedAt || t.createdAt;
      if (!raw) return false;
      const dt = new Date(raw);
      if (Number.isNaN(dt.getTime())) return false;
      const key = toLocalDateKey(dt);
      if (dateFilterMode === 'today') return key === todayKey;
      if (dateFilterMode === 'yesterday') return key === yesterdayKey;
      if (dateFilterMode === '7days') return dt.getTime() >= sevenDaysStart.getTime();
      if (dateFilterMode === 'custom') return key === customDate;
      return true;
    });
  }, [tasks, dateFilterMode, customDate]);

  useEffect(() => {
    setTaskId((cur) => {
      if (cur && filteredTasks.some((t) => t.labTaskId === cur)) return cur;
      return filteredTasks[0]?.labTaskId ?? '';
    });
  }, [filteredTasks]);

  const selectedTask = useMemo(
    () => filteredTasks.find((t) => t.labTaskId === taskId) ?? null,
    [filteredTasks, taskId],
  );

  const handleReceiveTask = async () => {
    if (!selectedTask) return;
    setReceivingTask(true);
    try {
      await labTaskService.receiveLabTask(selectedTask.labTaskId);
      await loadEcgTasks();
      window.dispatchEvent(new CustomEvent('lab-tasks-updated'));
      pushToast('success', 'Đã tiếp nhận ca ECG. Bạn có thể tải bản ghi lên ngay.');
    } catch (err) {
      const msg = ecgErrorMessage(err, 'load');
      if (msg.includes('in_progress')) {
        await loadEcgTasks();
        pushToast('info', 'Ca ECG này đã được tiếp nhận trước đó, bạn có thể tải bản ghi lên ngay.');
      } else {
        pushToast('error', msg);
      }
    } finally {
      setReceivingTask(false);
    }
  };

  const handleOpenUpload = () => {
    if (!selectedTask) {
      pushToast('error', 'Vui lòng chọn bệnh nhân / ca ECG (hoặc đổi bộ lọc ngày) trước khi tải bản ghi.');
      return;
    }
    if (selectedTask.status !== 'in_progress') {
      pushToast('info', 'Ca ECG cần được tiếp nhận (Đang thực hiện) mới có thể tải bản ghi lên.');
      return;
    }
    setUploadOpen(true);
  };

  const patientName =
    selectedTask?.orderItem?.order?.encounter?.patient?.fullName ??
    detail?.patientName ??
    'Chưa chọn bệnh nhân';
  const encounterCode =
    selectedTask?.orderItem?.order?.encounter?.encounterCode ??
    detail?.encounterCode ??
    '—';
  const taskStatusBadge: Record<string, { label: string; cls: string }> = {
    in_progress: { label: 'Đang thực hiện (Sẵn sàng upload)', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    ready: { label: 'Chờ tiếp nhận', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    payment_pending: { label: 'Chờ thu phí', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    completed: { label: 'Đã hoàn tất', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    on_hold: { label: 'Tạm dừng sự cố', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  };
  const activeTaskBadge = selectedTask ? taskStatusBadge[selectedTask.status] : undefined;

  return (
    <div className="space-y-4">
      {/* HEADER BAR: Chọn bệnh nhân / Ca ECG · Thông tin bệnh nhân · Trạng thái Socket · Upload */}
      <header className="glass-card !rounded-[20px] px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Nút mở drawer sidebar trên Tablet/Mobile */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="xl:hidden p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Mở bảng điều khiển bản ghi & đạo trình"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200/80 text-[#B91C1C] flex items-center justify-center">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{patientName}</span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold tabular-nums border border-slate-200/80">
                    {encounterCode}
                  </span>
                  {activeTaskBadge && (
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${activeTaskBadge.cls}`}>
                      {activeTaskBadge.label}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                  <span>
                    {detail
                      ? `Thiết bị: ${detail.deviceModel ?? 'Không rõ'}${detail.deviceSerial ? ` (${detail.deviceSerial})` : ''} · Tần số: ${detail.sampleRateHz} Hz`
                      : selectedTask?.orderItem?.testType?.testName
                        ? (/điện tâm đồ/i.test(selectedTask.orderItem.testType.testName)
                            ? 'Điện tâm đồ'
                            : selectedTask.orderItem.testType.testName)
                        : 'Chưa có bản ghi ECG cho ca này'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Cụm trạng thái kết nối + Phím tắt */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {socketState === 'reconnecting' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                <WifiOff className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                <span>Mất kết nối realtime — đang thử lại</span>
              </span>
            )}
            {socketState === 'connected' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                <Radio className="w-3.5 h-3.5 text-emerald-600" />
                <span>Realtime </span>
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setSyncStreamEval((prev) => {
                  const next = !prev;
                  if (next) {
                    clock.seek(0);
                    clock.play();
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold transition cursor-pointer ${syncStreamEval
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              title="Khi bật, cứ mỗi cửa sổ 100 mẫu mà Card 2 stream xong thì Card 1 cập nhật sóng và dải màu tới vị trí đó"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{syncStreamEval ? 'Stream API 2→3: ĐỒNG BỘ' : 'Stream API 2→3: TOÀN CẢNH'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 font-medium cursor-pointer"
              title="Xem danh sách phím tắt"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Phím tắt</span>
            </button>
          </div>
        </div>

        {/* Thanh chọn Bệnh nhân / Ca ECG cho KTV Lab & Bác sĩ */}
        <div className="pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <label htmlFor="ecg-patient-task-select" className="font-semibold text-slate-600 shrink-0">
              Chọn bệnh nhân / Ca ECG:
            </label>
            <select
              id="ecg-patient-task-select"
              value={taskId}
              onChange={(e) => setTaskId(e.target.value)}
              disabled={tasksLoading || filteredTasks.length === 0}
              className="flex-1 min-w-[220px] max-w-xl px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 disabled:opacity-60"
            >
              {filteredTasks.length === 0 ? (
                <option value="">
                  {tasksLoading ? 'Đang tải danh sách bệnh nhân...' : 'Không có ca ECG nào trong ngày đã chọn'}
                </option>
              ) : (
                filteredTasks.map((t) => {
                  const pName = t.orderItem?.order?.encounter?.patient?.fullName ?? 'Bệnh nhân';
                  const pCode = t.orderItem?.order?.encounter?.patient?.patientCode;
                  const enc = t.orderItem?.order?.encounter?.encounterCode ?? t.labTaskId.slice(0, 8);
                  const rawTestName = t.orderItem?.testType?.testName ?? 'Điện tâm đồ';
                  const testName = /điện tâm đồ/i.test(rawTestName) ? 'Điện tâm đồ' : rawTestName;
                  const rawTime = t.orderItem?.order?.orderedAt || t.createdAt;
                  const timeLabel = rawTime
                    ? new Date(rawTime).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';
                  const statusText =
                    t.status === 'in_progress'
                      ? 'Đang thực hiện'
                      : t.status === 'ready'
                        ? 'Chờ tiếp nhận'
                        : t.status === 'completed'
                          ? 'Hoàn tất'
                          : t.status;
                  return (
                    <option key={t.labTaskId} value={t.labTaskId}>
                      {timeLabel ? `[${timeLabel}] ` : ''}
                      {pName}
                      {pCode ? ` (${pCode})` : ''} · {enc} · {testName} [{statusText}]
                    </option>
                  );
                })
              )}
            </select>

            {/* Bộ lọc nhanh theo ngày (chỉ hiện khi không dùng bộ lọc chung từ DoctorWorkspaceView) */}
            {externalDateFilterMode === undefined && (
              <div className="flex flex-wrap items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/80">
                {(
                  [
                    { id: 'today', label: 'Hôm nay' },
                    { id: 'yesterday', label: 'Hôm qua' },
                    { id: '7days', label: '7 ngày' },
                    { id: 'all', label: 'Tất cả' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLocalDateFilterMode(opt.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      dateFilterMode === opt.id
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setLocalCustomDate(e.target.value);
                      setLocalDateFilterMode('custom');
                    }
                  }}
                  aria-label="Chọn ngày lọc ca ECG"
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border outline-none cursor-pointer ${
                    dateFilterMode === 'custom'
                      ? 'bg-blue-50 text-blue-700 border-blue-300'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadEcgTasks()}
              disabled={tasksLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 font-medium cursor-pointer disabled:opacity-60"
              title="Làm mới danh sách ca ECG"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${tasksLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>

          {isLabStaff && selectedTask && (
            <div className="flex items-center gap-2">
              {selectedTask.status === 'ready' && (
                <button
                  type="button"
                  onClick={() => void handleReceiveTask()}
                  disabled={receivingTask}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold shadow-2xs cursor-pointer disabled:opacity-60"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{receivingTask ? 'Đang tiếp nhận...' : 'Tiếp nhận ca để upload'}</span>
                </button>
              )}
              {selectedTask.status === 'in_progress' && (
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-2xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Tải lên bản ghi ECG</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Bảng gợi ý phím tắt & công cụ đo */}
      {showShortcuts && (
        <div className="glass-card !rounded-[16px] px-4 py-2.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">Space</kbd> Phát/Dừng
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">←/→</kbd> Lùi/Tiến 1s
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">+/-</kbd> Thu/Phóng
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">0</kbd> Reset Zoom
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">N / P</kbd> Sự kiện kế/trước
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">G</kbd> Giấy ECG
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">Alt + Kéo</kbd> Thước đo Caliper (ms & bpm)
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px]">Ctrl + Kéo</kbd> Khoanh vùng Zoom
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowShortcuts(false)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* BỐ CỤC CHÍNH: SIDEBAR 240px + MAIN WORKSPACE */}
      <div className="flex flex-col xl:flex-row items-start gap-4">
        {/* Sidebar cố định trên Desktop (≥1280px) */}
        <div className="hidden xl:block">
          <EcgSidebar
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            recordings={recordings}
            selectedRecordingId={selectedId}
            onSelectRecording={setSelectedId}
            availableLeads={detail?.leadNames ?? STANDARD_12_LEADS}
            selectedLeads={selectedLeads}
            multiLead={multiLead}
            overlayLeads={overlayLeads}
            onToggleMultiLead={() => {
              setOverlayLeads(false);
              setMultiLead((m) => {
                if (m) setSelectedLeads((cur) => [cur[0] ?? 'II']);
                return !m;
              });
            }}
            onToggleLead={handleToggleLead}
            onSelectOverlayLeads={(leads) => {
              setMultiLead(false);
              setOverlayLeads(true);
              setSelectedLeads(leads);
            }}
            onSelectAll12Leads={() => {
              setOverlayLeads(false);
              setMultiLead(true);
              setSelectedLeads(detail?.leadNames ?? STANDARD_12_LEADS);
            }}
            anomalies={allAnomalies}
            canUpload={isLabStaff}
            onOpenUpload={handleOpenUpload}
            onCancelRecording={isLabStaff ? handleCancelRecording : undefined}
          />
        </div>

        {/* Drawer Sidebar cho Tablet / Mobile */}
        <AnimatePresence>
          {drawerOpen && (
            <div className="fixed inset-0 z-50 xl:hidden flex">
              <div
                className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
                onClick={() => setDrawerOpen(false)}
              />
              <motion.div
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ duration: 0.2 }}
                className="relative z-10 w-[270px] max-w-full h-full bg-slate-50 p-3 overflow-y-auto shadow-2xl"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">Điều khiển ECG</span>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <EcgSidebar
                  viewMode={viewMode}
                  onChangeViewMode={(m) => {
                    setViewMode(m);
                    setDrawerOpen(false);
                  }}
                  recordings={recordings}
                  selectedRecordingId={selectedId}
                  onSelectRecording={(id) => {
                    setSelectedId(id);
                    setDrawerOpen(false);
                  }}
                  availableLeads={detail?.leadNames ?? STANDARD_12_LEADS}
                  selectedLeads={selectedLeads}
                  multiLead={multiLead}
                  overlayLeads={overlayLeads}
                  onToggleMultiLead={() => {
                    setOverlayLeads(false);
                    setMultiLead((m) => !m);
                  }}
                  onToggleLead={handleToggleLead}
                  onSelectOverlayLeads={(leads) => {
                    setMultiLead(false);
                    setOverlayLeads(true);
                    setSelectedLeads(leads);
                    setDrawerOpen(false);
                  }}
                  onSelectAll12Leads={() => {
                    setOverlayLeads(false);
                    setMultiLead(true);
                    setSelectedLeads(detail?.leadNames ?? STANDARD_12_LEADS);
                    setDrawerOpen(false);
                  }}
                  anomalies={allAnomalies}
                  canUpload={isLabStaff}
                  onOpenUpload={() => {
                    setDrawerOpen(false);
                    handleOpenUpload();
                  }}
                  onCancelRecording={isLabStaff ? handleCancelRecording : undefined}
                />
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* VÙNG NỘI DUNG CHÍNH */}
        <div className="flex-1 min-w-0 w-full space-y-4">
          {/* Empty state khi không có bản ghi nào (mục 5) */}
          {!selectedTask || (!listLoading && recordings.length === 0) ? (
            <div className="glass-card !rounded-[20px] p-10 text-center space-y-3">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-red-50 border border-red-200/80 text-[#B91C1C] flex items-center justify-center">
                <FlaskConical className="w-8 h-8" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                {selectedTask
                  ? 'Chưa có bản ghi Điện tâm đồ (ECG) cho ca khám này'
                  : 'Chưa chọn bệnh nhân / ca Điện tâm đồ (ECG)'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {selectedTask
                  ? 'Tải lên bản ghi tín hiệu từ máy điện tim để hiển thị sóng trực tiếp 25 mm/s và chạy mô hình phát hiện bất thường tự động.'
                  : 'Hiện không có ca ECG nào trong ngày đang lọc. Vui lòng đổi bộ lọc ngày ở góc trên (VD: Tất cả) hoặc chọn một ca khám ở danh sách trên.'}
              </p>
              {isLabStaff && selectedTask?.status === 'in_progress' && (
                <button
                  type="button"
                  onClick={handleOpenUpload}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Tải bản ghi ECG</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* HÀNG KPI CARDS (6 ô ngang — ẩn bớt trên mobile nhỏ nếu cần tập trung Live ECG) */}
              <div className="hidden sm:block">
                <EcgKpiCards
                  recording={detail}
                  analysis={currentAnalysis}
                  liveHeartRateBpm={liveHeartRateBpm}
                />
              </div>

              {/* CARD 1: AI Anomaly Detection (ẩn trên màn hình di động hẹp theo mục 3.1, hoặc khi chỉ chọn chế độ Live thuần) */}
              {viewMode !== 'live' && (
                <div className="hidden md:block">
                  <EcgAnomalyChartCard
                    signalState={signalState}
                    analysis={currentAnalysis}
                    latestAnalysis={latestAnalysis}
                    leadName={selectedLeads[0] ?? 'II'}
                    leadNames={selectedLeads}
                    overlayLeads={overlayLeads}
                    durationMs={durationMs}
                    viewStartMs={viewRange.startMs}
                    viewEndMs={viewRange.endMs}
                    onViewChange={(startMs, endMs) => setViewRange({ startMs, endMs })}
                    onResetZoom={animateResetZoom}
                    linkedZoom={linkedZoom}
                    onToggleLinkedZoom={() => setLinkedZoom((v) => !v)}
                    selectedEventId={selectedEvent?.id ?? null}
                    onSelectEvent={handleSelectEvent}
                    canReanalyze={canReanalyze}
                    onOpenReanalyze={() => setReanalyzeOpen(true)}
                    patientName={patientName}
                    encounterCode={encounterCode}
                    onRetrySignal={retrySignal}
                    evaluatedSampleLimit={
                      syncStreamEval && signalState.kind === 'ready'
                        ? Math.max(
                          100,
                          Math.floor(snapshot.positionMs / (currentAnalysis?.windowMs ?? 1000)) *
                          Math.round(
                            ((currentAnalysis?.windowMs ?? 1000) / 1000) *
                            signalState.signal.sampleRateHz,
                          ),
                        )
                        : null
                    }
                    isStreamingEval={syncStreamEval && snapshot.playing}
                  />
                </div>
              )}

              {/* CARD 2: Live ECG (luôn hiển thị trên cả Desktop, Tablet và Mobile) */}
              <EcgLiveChartCard
                signalState={signalState}
                recordingType={detail?.recordingType ?? 'resting_12_lead'}
                selectedLeads={selectedLeads}
                overlayLeads={overlayLeads}
                anomalies={allAnomalies}
                rPeaksMs={allRPeaksMs}
                clock={clock}
                snapshot={snapshot}
                windowSec={windowSec}
                onChangeWindowSec={(sec) => {
                  setWindowSec(sec);
                  if (linkedZoom) {
                    const start = Math.min(viewRange.startMs, Math.max(0, durationMs - sec * 1000));
                    setViewRange({ startMs: start, endMs: Math.min(durationMs, start + sec * 1000) });
                  }
                }}
                gainMmPerMv={gainMmPerMv}
                onChangeGain={setGainMmPerMv}
                gridMode={gridMode}
                onChangeGridMode={setGridMode}
                viewStartMs={viewRange.startMs}
                viewEndMs={viewRange.endMs}
                onViewChange={(startMs, endMs) => {
                  if (linkedZoom) setViewRange({ startMs, endMs });
                }}
                onResetZoom={animateResetZoom}
                selectedEventId={selectedEvent?.id ?? null}
                onSelectEvent={handleSelectEvent}
                patientName={patientName}
                encounterCode={encounterCode}
              />

              {/* CARD 3 (Bảng sự kiện) + CARD 4 (Chi tiết & Review của Bác sĩ) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="xl:col-span-7">
                  <EcgEventsTable
                    events={filteredEvents}
                    sampleRateHz={
                      signalState.kind === 'ready'
                        ? signalState.signal.sampleRateHz
                        : (detail?.sampleRateHz ?? 100)
                    }
                    filter={filter}
                    onChangeFilter={setFilter}
                    selectedEventId={selectedEvent?.id ?? null}
                    onSelectEvent={handleSelectEvent}
                  />
                </div>

                <div className="xl:col-span-5">
                  <EcgEventDetailPanel
                    event={selectedEvent}
                    analysis={currentAnalysis}
                    analyses={detail?.analyses ?? []}
                    defaultAnalysisId={defaultAnalysis?.id ?? null}
                    onSelectAnalysis={setSelectedAnalysisId}
                    signal={signalState.kind === 'ready' ? signalState.signal : null}
                    canReanalyze={canReanalyze}
                    onOpenReanalyze={() => setReanalyzeOpen(true)}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Upload bản ghi (chỉ LAB_STAFF) */}
      {isLabStaff && (
        <EcgUploadForm
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          taskId={taskId}
          onUploaded={(created) => {
            void refreshList();
            setSelectedId(created.id);
            pushToast('success', 'Tải bản ghi ECG thành công.');
          }}
        />
      )}

      {/* Modal Chạy lại phân tích AI */}
      {canReanalyze && (
        <ReanalyzeModal
          open={reanalyzeOpen}
          onClose={() => setReanalyzeOpen(false)}
          defaultThreshold={currentAnalysis?.thresholdUsed ?? 0.5}
          onSubmit={handleReanalyze}
        />
      )}

      {/* Toast tiếng Việt góc dưới phải */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={`pointer-events-auto px-3.5 py-2.5 rounded-xl text-xs font-semibold shadow-lg border ${t.kind === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : t.kind === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-slate-900 text-white border-slate-700'
                }`}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
