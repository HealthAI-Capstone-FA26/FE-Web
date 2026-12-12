import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  CheckCircle2,
  AlertCircle,
  Activity,
  Play,
  Clock,
  UserCheck,
  RefreshCw,
  Loader2,
  FileText,
  Filter,
  X,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  encounterService,
  type EncounterItem,
  type NursePatientRow,
  type ParsedVitals,
} from '../../services/encounter/encounter.service';
import {
  triageQueueService,
  type TriageQueueEntryItem,
} from '../../services/triage/triage-queue.service';
import { useAuth } from '../../context/AuthContext';
import { useVitalAlertSocket, type VitalAlertPushPayload } from '../../hooks/useVitalAlertSocket';
import { NurseStatsHeader } from './components/NurseStatsHeader';
import { NurseQueueTable } from './components/NurseQueueTable';
import { NurseVitalModal } from './components/NurseVitalModal';
import { NurseVitalHistoryModal } from './components/NurseVitalHistoryModal';
import { EncounterDetailModal } from './components/EncounterDetailModal';
import { NurseAllergyModal } from './components/NurseAllergyModal';
import { NurseMedicalHistoryModal } from './components/NurseMedicalHistoryModal';

export type NurseDateFilterMode = 'today' | 'yesterday' | '7days' | 'all' | 'custom';

interface NurseQueueViewProps {
  dateFilterMode?: NurseDateFilterMode;
  customDate?: string;
}

export const NurseQueueView: React.FC<NurseQueueViewProps> = ({
  dateFilterMode = 'today',
  customDate = '',
}) => {
  const { user } = useAuth();

  const [triageEntries, setTriageEntries] = useState<TriageQueueEntryItem[]>([]);
  const [encounters, setEncounters] = useState<EncounterItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isTakingNext, setIsTakingNext] = useState<boolean>(false);
  const [filterTab, setFilterTab] = useState<'waiting' | 'done' | 'abnormal' | 'all'>('waiting');

  // State các Modal
  const [selectedRow, setSelectedRow] = useState<NursePatientRow | null>(null);
  const [isInputModalOpen, setIsInputModalOpen] = useState<boolean>(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);
  const [isAllergyModalOpen, setIsAllergyModalOpen] = useState<boolean>(false);
  const [isMedicalHistoryModalOpen, setIsMedicalHistoryModalOpen] = useState<boolean>(false);
  const [selectedDetailEncounterId, setSelectedDetailEncounterId] = useState<string | null>(null);

  // Toast notification (xếp chồng gọn gàng, không đè nhau khi có cảnh báo WebSocket đồng thời)
  const [toasts, setToasts] = useState<Array<{ id: string; type: 'success' | 'error'; text: string }>>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' = 'success', customId?: string) => {
      const id = customId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => {
        const filtered = customId ? prev.filter((item) => item.id !== customId) : prev;
        return [...filtered.slice(-2), { id, type, text }];
      });
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, type === 'error' ? 8000 : 4000);
    },
    []
  );

  // Tính toán tham số date cho API
  const dateParams = useMemo(() => {
    const d = new Date();
    const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (dateFilterMode === 'today') {
      return { date: todayStr };
    }
    if (dateFilterMode === 'yesterday') {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
      return { date: yesterdayStr };
    }
    if (dateFilterMode === '7days') {
      const past = new Date();
      past.setDate(past.getDate() - 6);
      const pastStr = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-${String(past.getDate()).padStart(2, '0')}`;
      return { from: pastStr, to: todayStr };
    }
    if (dateFilterMode === 'custom' && customDate) {
      return { date: customDate };
    }
    // 'all'
    return {};
  }, [dateFilterMode, customDate]);

  // Tải dữ liệu Hàng đợi Triage & Ca khám (lọc ngày trực tiếp từ Backend để tối ưu mạng & Neon DB)
  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const triageParams = dateParams.date ? { date: dateParams.date } : undefined;
      const encounterParams = Object.keys(dateParams).length > 0 ? dateParams : undefined;
      const isNurseUser = user?.role === 'NURSE';

      const [triageRes, encRes] = await Promise.all([
        (isNurseUser
          ? triageQueueService.getMyTriageQueue(triageParams)
          : triageQueueService.getTriageQueue(triageParams)
        ).catch((err) => {
          console.warn('Lỗi lấy triage queue:', err);
          return [] as TriageQueueEntryItem[];
        }),
        encounterService.getEncounters(encounterParams).catch((err) => {
          console.warn('Lỗi lấy encounters:', err);
          return [] as EncounterItem[];
        }),
      ]);

      const triageList = Array.isArray(triageRes) ? triageRes : [];
      const encList = Array.isArray(encRes) ? encRes : [];

      // Bổ sung các encounter bị lệch ngày giữa arrivedAt (ngày cũ) và triageQueueDate (hôm nay)
      const encIdSet = new Set(encList.map((e) => e.encounterId));
      const missingIds = Array.from(
        new Set(
          triageList
            .filter((t) => !user?.role || user.role !== 'NURSE' || !user?.id || t.assignedNurseUserId === user.id)
            .map((t) => t.encounterId)
            .filter((id) => Boolean(id) && !encIdSet.has(id)),
        ),
      );

      let mergedEncounters = encList;
      if (missingIds.length > 0) {
        const extraEncounters = await Promise.all(
          missingIds.map((id) => encounterService.getEncounterById(id).catch(() => null)),
        );
        const validExtras = extraEncounters.filter((e): e is EncounterItem => Boolean(e));
        if (validExtras.length > 0) {
          mergedEncounters = [...encList, ...validExtras];
        }
      }

      setTriageEntries(triageList);
      setEncounters(mergedEncounters);
    } catch (err: any) {
      console.error('Lỗi khi tải dữ liệu hàng đợi điều dưỡng:', err);
      showToast(err.message || 'Không thể tải dữ liệu hàng đợi từ hệ thống', 'error');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [dateParams, user?.role]);

  useWorkspaceRefresh(() => fetchData());

  const encountersRef = useRef(encounters);
  encountersRef.current = encounters;
  const triageEntriesRef = useRef(triageEntries);
  triageEntriesRef.current = triageEntries;
  const fetchDataRef = useRef(fetchData);
  fetchDataRef.current = fetchData;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const handleVitalAlert = useCallback((payload: VitalAlertPushPayload) => {
    fetchDataRef.current(true);

    if (payload.abnormalCount > 0) {
      const matchedEncounter = encountersRef.current.find(
        (item) => item.encounterId === payload.encounterId
      );
      const matchedTriage = triageEntriesRef.current.find(
        (item) => item.encounterId === payload.encounterId
      );
      const patientName =
        matchedEncounter?.patient?.fullName ||
        matchedTriage?.encounter?.patient?.fullName ||
        'Bệnh nhân';

      showToastRef.current(
        `Cảnh báo sinh hiệu bất thường: ${patientName} có ${payload.abnormalCount} chỉ số vượt ngưỡng an toàn!`,
        'error',
        `vital-alert-${payload.vitalSessionId}`
      );
    }
  }, []);

  const { isConnected: isVitalSocketConnected, subscribeEncounter } = useVitalAlertSocket({
    autoConnect: true,
    onAlert: handleVitalAlert,
  });

  useEffect(() => {
    if (!isVitalSocketConnected) return;
    const ids = new Set<string>();
    encounters.forEach((item) => {
      if (item.encounterId) ids.add(item.encounterId);
    });
    triageEntries.forEach((item) => {
      if (item.encounterId) ids.add(item.encounterId);
    });
    ids.forEach((id) => subscribeEncounter(id));
  }, [isVitalSocketConnected, encounters, triageEntries, subscribeEncounter]);

  useEffect(() => {
    fetchData();
    // Tự động làm mới mỗi 30 giây (tạm dừng khi tab ẩn để tiết kiệm băng thông)
    const interval = setInterval(() => {
      if (document.hidden) return;
      fetchData(true);
    }, 30000);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        fetchData(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchData]);

  // Parse tuổi từ ngày sinh
  const calculateAge = (dob?: string): number | string => {
    if (!dob) return '---';
    try {
      const birthYear = new Date(dob).getFullYear();
      const currentYear = new Date().getFullYear();
      const diff = currentYear - birthYear;
      return diff > 0 && diff < 130 ? diff : '---';
    } catch {
      return '---';
    }
  };

  // Parse chỉ số từ phiên đo gần nhất của Encounter
  const parseSessionVitals = (encounter: EncounterItem): { vitals?: ParsedVitals; vitalSessionId?: string } => {
    const sessions = encounter.vitalSignSessions;
    if (!sessions || sessions.length === 0) return {};

    const latest = sessions[0];
    const observations = latest.observations || [];

    const getVal = (...codes: string[]): number | undefined => {
      const obs = observations.find((o) => o.item && codes.includes(o.item.itemCode));
      return obs ? Number(obs.observationValue) : undefined;
    };

    const pulse = getVal('HR', 'PULSE');
    const bpSystolic = getVal('SBP', 'BP_SYSTOLIC');
    const bpDiastolic = getVal('DBP', 'BP_DIASTOLIC');
    const temp = getVal('TEMP');
    const respiratoryRate = getVal('RR', 'RESP_RATE');
    const spo2 = getVal('SPO2');
    const height = getVal('HEIGHT');
    const weight = getVal('WEIGHT');

    const hM = height && height > 0 ? height / 100 : 0;
    const bmi = hM > 0 && weight && weight > 0 ? parseFloat((weight / (hM * hM)).toFixed(1)) : undefined;

    const isAbnormal =
      (bpSystolic !== undefined && (bpSystolic >= 140 || bpSystolic <= 90)) ||
      (temp !== undefined && (temp >= 38.0 || temp <= 35.5)) ||
      (spo2 !== undefined && spo2 < 95) ||
      (pulse !== undefined && (pulse >= 100 || pulse <= 50)) ||
      observations.some((o) => o.isAbnormal);

    return {
      vitalSessionId: latest.vitalSessionId,
      vitals: {
        pulse,
        bpSystolic,
        bpDiastolic,
        temp,
        respiratoryRate,
        spo2,
        height,
        weight,
        bmi,
        isAbnormal,
      },
    };
  };

  // Trọng số ưu tiên (Cấp cứu > Khẩn cấp > Thường)
  const getPriorityWeight = (priority?: string) => {
    switch (priority?.toLowerCase()) {
      case 'emergency':
        return 3;
      case 'urgent':
        return 2;
      default:
        return 1;
    }
  };

  // Chuẩn hóa và sắp xếp dữ liệu:
  // 1. Ca chưa đo (Pending) xếp trước ca đã đo (Measured)
  // 2. Ca ưu tiên cao hơn (Emergency > Urgent > Normal) xếp trước
  // 3. Cùng mức ưu tiên thì ai đến trước xếp trước (queueOrder / arrivedAt)
  const tableData: NursePatientRow[] = useMemo(() => {
    const encMap = new Map<string, EncounterItem>();
    encounters.forEach((e) => encMap.set(e.encounterId, e));

    const rowsFromTriage: NursePatientRow[] = triageEntries.map((entry) => {
      const enc = encMap.get(entry.encounterId) || (entry.encounter as any) || {};
      const { vitals, vitalSessionId } = parseSessionVitals(enc);
      const isMeasured = entry.status === 'done' || !!vitals;

      const p = enc.patient || entry.encounter?.patient;
      const dept = enc.department || entry.encounter?.department;

      return {
        encounterId: entry.encounterId,
        encounterCode: enc.encounterCode || entry.encounter?.encounterCode || entry.encounterId.slice(0, 8),
        patientId: enc.patientId || entry.encounter?.patientId || '',
        name: p?.fullName || 'Bệnh nhân',
        age: calculateAge(p?.dateOfBirth),
        gender:
          p?.gender === 'male'
            ? 'Nam'
            : p?.gender === 'female'
              ? 'Nữ'
              : p?.gender || '---',
        phone: p?.phoneNumber || 'Chưa cập nhật',
        departmentName: dept?.departmentName || 'Khoa khám bệnh',
        doctorName: enc.doctor?.fullName
          ? `${enc.doctor.title ? `${enc.doctor.title} ` : ''}${enc.doctor.fullName}`
          : 'Bác sĩ trực',
        arrivedAt: enc.arrivedAt || entry.createdAt,
        status: isMeasured ? 'Measured' : 'Pending',
        vitalSessionId,
        vitals,
        chiefComplaint: enc.chiefComplaint || entry.encounter?.chiefComplaint,
        queueEntryId: entry.queueEntryId,
        priority: entry.priority,
        queueOrder: entry.queueOrder,
        triageStatus: entry.status,
        assignedNurseUserId: entry.assignedNurseUserId,
      };
    });

    // Chỉ hiển thị các bệnh nhân ĐÃ ĐƯỢC LỄ TÂN HOÀN TẤT ĐĂNG KÝ (có TriageQueueEntry & STT chính thức)
    const all = rowsFromTriage;

    return all.sort((a, b) => {
      // 1. Chưa đo xếp trước đã đo
      if (a.status !== b.status) {
        return a.status === 'Pending' ? -1 : 1;
      }

      // 2. Mức độ ưu tiên cao xếp trước (Cấp cứu > Khẩn cấp > Thường)
      const prioDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
      if (prioDiff !== 0) return prioDiff;

      // 3. FIFO theo Ngày & Giờ tiếp nhận: Ca đến trước (ngày cũ hơn hoặc giờ sớm hơn) phải xếp TRƯỚC!
      const timeA = new Date(a.arrivedAt || 0).getTime();
      const timeB = new Date(b.arrivedAt || 0).getTime();
      if (timeA !== timeB) {
        return timeA - timeB;
      }

      // 4. Nếu cùng thời gian thì mới xét đến số thứ tự trong ngày
      if (a.queueOrder !== undefined && b.queueOrder !== undefined) {
        return a.queueOrder - b.queueOrder;
      }
      return 0;
    });
  }, [triageEntries, encounters]);

  // Dữ liệu hiển thị: tài khoản Nurse chỉ hiển thị đúng các ca được gán cho mình
  const scopedData = useMemo(() => {
    if (user?.role === 'NURSE' && user?.id) {
      return tableData.filter((r) => r.assignedNurseUserId === user.id);
    }
    return tableData;
  }, [tableData, user?.role, user?.id]);

  // Bộ lọc dữ liệu hiển thị theo Tab
  const filteredData = useMemo(() => {
    switch (filterTab) {
      case 'waiting':
        return scopedData.filter(
          (r) =>
            r.triageStatus === 'waiting' ||
            r.triageStatus === 'called' ||
            r.triageStatus === 'in_progress' ||
            r.status === 'Pending'
        );
      case 'done':
        return scopedData.filter((r) => r.triageStatus === 'done' || r.status === 'Measured');
      case 'abnormal':
        return scopedData.filter((r) => r.vitals?.isAbnormal);
      default:
        return scopedData;
    }
  }, [scopedData, filterTab]);

  // Thống kê nhanh (theo phạm vi ngày đang chọn)
  const stats = useMemo(() => {
    const total = scopedData.length;
    const pending = scopedData.filter((r) => r.status === 'Pending' || r.triageStatus === 'waiting').length;
    const measured = scopedData.filter((r) => r.status === 'Measured' || r.triageStatus === 'done').length;
    const abnormal = scopedData.filter((r) => r.vitals?.isAbnormal).length;
    return { total, pending, measured, abnormal };
  }, [scopedData]);

  // HÀNH ĐỘNG: "LẤY HỒ SƠ TIẾP THEO" (Chỉ bấm là lấy đúng ca tiếp theo theo thứ tự và mở form đo ngay)
  const handleTakeNextPatient = async () => {
    setIsTakingNext(true);
    try {
      // 1. Lấy ca tiếp theo theo thứ tự ưu tiên được phân bổ cho điều dưỡng này
      const calledEntry = await triageQueueService.dequeue();
      const enc = calledEntry.encounter;
      const p = enc?.patient;
      const dept = enc?.department;

      // 2. Kích hoạt trạng thái in_progress để đo
      try {
        await triageQueueService.startProcessing(calledEntry.queueEntryId);
      } catch (startErr) {
        console.warn('Could not mark started, keeping called status:', startErr);
      }

      // 3. Mở form nhập sinh hiệu cho bệnh nhân này ngay lập tức
      const { vitals, vitalSessionId } = parseSessionVitals((enc as any) || {});

      const targetRow: NursePatientRow = {
        encounterId: calledEntry.encounterId,
        encounterCode: enc?.encounterCode || calledEntry.encounterId.slice(0, 8),
        patientId: enc?.patientId || p?.patientId || '',
        name: p?.fullName || 'Bệnh nhân',
        age: calculateAge(p?.dateOfBirth),
        gender: p?.gender === 'male' ? 'Nam' : p?.gender === 'female' ? 'Nữ' : p?.gender || '---',
        phone: p?.phoneNumber || 'Chưa cập nhật',
        departmentName: dept?.departmentName || 'Khoa khám bệnh',
        doctorName: 'Bác sĩ trực',
        arrivedAt: calledEntry.createdAt,
        status: 'Pending',
        queueEntryId: calledEntry.queueEntryId,
        priority: calledEntry.priority,
        queueOrder: calledEntry.queueOrder,
        triageStatus: 'in_progress',
        vitals,
        vitalSessionId,
        chiefComplaint: enc?.chiefComplaint,
      };

      setSelectedRow(targetRow);
      setIsInputModalOpen(true);
      showToast(`Đã tiếp nhận hồ sơ STT #${calledEntry.queueOrder} - ${p?.fullName || 'Bệnh nhân'}`, 'success');
      await fetchData(true);
    } catch (err: any) {
      console.warn('Lỗi lấy hồ sơ tiếp theo:', err);
      showToast(err.message || 'Hàng đợi của bạn hiện không có bệnh nhân nào đang chờ.', 'error');
    } finally {
      setIsTakingNext(false);
    }
  };

  // Mở modal đo sinh hiệu từ nút trên dòng bảng
  const handleOpenMeasure = async (row: NursePatientRow) => {
    // Nếu ca đang ở trạng thái waiting hoặc called, chuyển sang in_progress để bắt đầu đo
    if (row.queueEntryId && (row.triageStatus === 'waiting' || row.triageStatus === 'called')) {
      try {
        await triageQueueService.startProcessing(row.queueEntryId);
        row.triageStatus = 'in_progress';
      } catch (e: any) {
        console.warn('Lỗi start processing:', e);
        showToast(e?.message || 'Không thể bắt đầu đo sinh hiệu cho ca này', 'error');
        return;
      }
    }
    setSelectedRow(row);
    setIsInputModalOpen(true);
  };

  // Xử lý mở Modal Chi tiết ca khám (Encounter Detail)
  const handleOpenDetail = (row: NursePatientRow) => {
    setSelectedDetailEncounterId(row.encounterId);
  };

  // Xử lý mở Modal Lịch sử đo
  const handleOpenHistory = (row: NursePatientRow) => {
    setSelectedRow(row);
    setIsHistoryModalOpen(true);
  };

  // Xử lý mở Modal Dị ứng
  const handleOpenAllergy = (row: NursePatientRow) => {
    setSelectedRow(row);
    setIsAllergyModalOpen(true);
  };

  // Xử lý mở Modal Tiền sử bệnh
  const handleOpenMedicalHistory = (row: NursePatientRow) => {
    setSelectedRow(row);
    setIsMedicalHistoryModalOpen(true);
  };

  // Xử lý bắt đầu đo cho bệnh nhân đã gọi (triage-queue start)
  const handleStartProcessing = async (row: NursePatientRow) => {
    if (!row.queueEntryId) return;
    try {
      await triageQueueService.startProcessing(row.queueEntryId);
      showToast(`Đã bắt đầu đo sinh hiệu cho bệnh nhân ${row.name}!`);
      fetchData(true);
    } catch (err: any) {
      showToast(err?.message || 'Không thể bắt đầu phiên đo.', 'error');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed top-5 right-5 z-[9999] flex flex-col gap-2.5 max-w-lg pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-2xl text-sm font-medium transition-all duration-300 animate-in fade-in ${
                toast.type === 'success'
                  ? 'bg-emerald-600 text-white shadow-emerald-500/20'
                  : 'bg-rose-600 text-white shadow-rose-500/20'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
              )}
              <span className="flex-1 break-words leading-snug">{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer border-none bg-transparent shrink-0"
                aria-label="Đóng thông báo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Header & Thẻ thống kê - bấm thẻ để lọc nhanh */}
      <NurseStatsHeader
        totalCount={stats.total}
        pendingCount={stats.pending}
        measuredCount={stats.measured}
        abnormalCount={stats.abnormal}
        isLoading={isLoading}
        onRefresh={() => fetchData()}
        activeTab={filterTab}
        onSelectTab={(tab) => setFilterTab(tab)}
      />

      {/* THANH THAO TÁC TIẾP NHẬN HỒ SƠ & BỘ LỌC DANH SÁCH */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-4 flex-wrap">
        {/* Nút chính: Lấy hồ sơ tiếp theo theo thứ tự */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleTakeNextPatient}
            disabled={isTakingNext}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-extrabold text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title="Tự động bốc hồ sơ bệnh nhân tiếp theo theo đúng thứ tự ưu tiên"
          >
            {isTakingNext ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang lấy hồ sơ...</span>
              </>
            ) : (
              <>
                <UserCheck className="w-4 h-4" />
                <span>TIẾP NHẬN CA TIẾP THEO</span>
              </>
            )}
          </button>

          <span className="text-xs text-slate-500 hidden md:inline">
            Tự động lấy hồ sơ theo thứ tự ưu tiên (Cấp cứu &rarr; Khẩn cấp &rarr; Đến trước đo trước)
          </span>
        </div>

        {/* Tab lọc danh sách & Nút làm mới */}
        <div className="flex items-center gap-3 flex-wrap">

          {/* Các tab trạng thái */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterTab('waiting')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${filterTab === 'waiting'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Chờ đo sinh hiệu ({stats.pending})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('done')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${filterTab === 'done'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Đã đo xong ({stats.measured})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('abnormal')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${filterTab === 'abnormal'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-rose-700 hover:bg-rose-50'
                }`}
              title="Lọc các ca có chỉ số sinh hiệu bất thường"
            >
              Cảnh báo ({stats.abnormal})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${filterTab === 'all'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Tất cả ({stats.total})
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchData()}
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
            title="Làm mới danh sách"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Bảng dữ liệu danh sách ca khám sắp xếp theo đúng thứ tự */}
      <NurseQueueTable
        data={filteredData}
        isLoading={isLoading}
        onOpenMeasure={handleOpenMeasure}
        onOpenHistory={handleOpenHistory}
        onOpenDetail={handleOpenDetail}
        onOpenAllergy={handleOpenAllergy}
        onOpenMedicalHistory={handleOpenMedicalHistory}
        onStartProcessing={handleStartProcessing}
      />

      {/* Modal Chi tiết ca khám (Encounter Detail) - Bao gồm cả Tiền sử dị ứng & Tiền sử bệnh */}
      <EncounterDetailModal
        isOpen={!!selectedDetailEncounterId}
        encounterId={selectedDetailEncounterId}
        onClose={() => setSelectedDetailEncounterId(null)}
        onOpenMeasure={(encId) => {
          const row = tableData.find((r) => r.encounterId === encId);
          if (row) {
            handleOpenMeasure(row);
          }
        }}
        onSuccess={(msg) => showToast(msg, 'success')}
        onError={(err) => showToast(err, 'error')}
      />

      {/* Modal Khai báo & Quản lý dị ứng */}
      <NurseAllergyModal
        isOpen={isAllergyModalOpen}
        onClose={() => {
          setIsAllergyModalOpen(false);
          setSelectedRow(null);
        }}
        patientRow={selectedRow}
        onSuccess={(msg) => showToast(msg, 'success')}
        onError={(err) => showToast(err, 'error')}
      />

      {/* Modal Khai báo & Quản lý tiền sử bệnh án */}
      <NurseMedicalHistoryModal
        isOpen={isMedicalHistoryModalOpen}
        onClose={() => {
          setIsMedicalHistoryModalOpen(false);
          setSelectedRow(null);
        }}
        patientRow={selectedRow}
        onSuccess={(msg) => showToast(msg, 'success')}
        onError={(err) => showToast(err, 'error')}
      />

      {/* Modal Đo / Cập nhật sinh hiệu */}
      <NurseVitalModal
        isOpen={isInputModalOpen}
        onClose={() => {
          setIsInputModalOpen(false);
          setSelectedRow(null);
        }}
        patientRow={selectedRow}
        currentUserId={user?.id}
        onSuccess={(msg) => {
          showToast(msg, 'success');
          fetchData(true);
        }}
        onError={(err) => showToast(err, 'error')}
      />

      {/* Modal Lịch sử các lần đo & quét cảnh báo AI */}
      <NurseVitalHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => {
          setIsHistoryModalOpen(false);
          setSelectedRow(null);
        }}
        patientRow={selectedRow}
      />
    </div>
  );
};

export default NurseQueueView;
