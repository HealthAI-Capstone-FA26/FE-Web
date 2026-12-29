import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  User,
  Search,
  X,
  Clock,
  RefreshCw,
  Loader2,
  Stethoscope,
  ArrowRight,
  Eye,
  Phone,
} from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import { encounterService, isExamPaused, type EncounterItem } from '../../services/encounter/encounter.service';
import { useAuth } from '../../context/AuthContext';
import type { DoctorDateFilterMode } from './DoctorEMRView';

type PatientQueueFilterKey =
  | 'all'
  | 'waiting'
  | 'in_progress'
  | 'paused'
  | 'awaiting_diagnostics'
  | 'awaiting_review'
  | 'finished'
  | 'cancelled';

export interface DoctorPatientQueueViewProps {
  dateFilterMode?: DoctorDateFilterMode;
  customDate?: string;
  selectedPatientId?: string;
  onSelectPatient: (encounterId: string, targetTab?: 'emr-ai' | 'icd10-diagnosis') => void;
  onCountChange?: (count: number) => void;
}

// Cache danh sách hàng chờ theo bộ lọc để khi quay lại từ màn khám không bị hiện loading spinner từ đầu
const globalQueueCache: Record<string, EncounterItem[]> = {};

export const DoctorPatientQueueView: React.FC<DoctorPatientQueueViewProps> = ({
  dateFilterMode = 'today',
  customDate,
  selectedPatientId,
  onSelectPatient,
  onCountChange,
}) => {
  const { user } = useAuth();
  const effectiveCustomDate = useMemo(() => {
    if (customDate) return customDate;
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, [customDate]);

  const cacheKey = `${user?.doctorId || ''}|${dateFilterMode}|${effectiveCustomDate}`;
  const [encounters, setEncounters] = useState<EncounterItem[]>(() => globalQueueCache[cacheKey] || []);
  const [isLoading, setIsLoading] = useState<boolean>(() => !globalQueueCache[cacheKey]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<PatientQueueFilterKey>('all');
  const fetchReqRef = useRef<number>(0);

  const fetchEncounters = useCallback(async (forceShowLoading = false) => {
    const reqId = ++fetchReqRef.current;
    const hasCached = Boolean(globalQueueCache[cacheKey]);
    if (forceShowLoading || !hasCached) {
      setIsLoading(true);
    } else {
      setEncounters(globalQueueCache[cacheKey]);
      setIsLoading(false);
    }
    try {
      const doctorId = user?.doctorId;
      let dateParams: { date?: string; from?: string; to?: string } = {};
      const d = new Date();
      const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      if (dateFilterMode === 'today') {
        dateParams = { date: todayStr };
      } else if (dateFilterMode === 'yesterday') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
        dateParams = { date: yesterdayStr };
      } else if (dateFilterMode === '7days') {
        const s = new Date();
        s.setDate(s.getDate() - 6);
        const sevenDaysAgoStr = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
        dateParams = { from: sevenDaysAgoStr, to: todayStr };
      } else if (dateFilterMode === 'custom' && effectiveCustomDate) {
        dateParams = { date: effectiveCustomDate };
      }

      const data = await encounterService.getEncounters({
        ...(doctorId ? { doctorId } : {}),
        ...dateParams,
      });
      if (reqId !== fetchReqRef.current) return;
      const list = Array.isArray(data) ? data : [];
      globalQueueCache[cacheKey] = list;
      setEncounters(list);
      onCountChange?.(list.length);
    } catch {
      if (reqId === fetchReqRef.current && !globalQueueCache[cacheKey]) {
        setEncounters([]);
      }
    } finally {
      if (reqId === fetchReqRef.current) {
        setIsLoading(false);
      }
    }
  }, [user?.doctorId, dateFilterMode, effectiveCustomDate, cacheKey, onCountChange]);

  useEffect(() => {
    void fetchEncounters(false);
  }, [fetchEncounters]);

  useWorkspaceRefresh(() => {
    void fetchEncounters(true);
  });

  const isWaitingStatus = (status?: string) =>
    !status ||
    status === 'waiting_for_doctor' ||
    status === 'pending' ||
    status === 'registered' ||
    status === 'triaging' ||
    status === 'arrived';

  const isAwaitingDiagnosticsStatus = (status?: string) =>
    status === 'awaiting_diagnostics' || status === 'diagnostics_in_progress';

  const counts = useMemo(() => {
    return {
      all: encounters.length,
      waiting: encounters.filter((e) => isWaitingStatus(e.status)).length,
      in_progress: encounters.filter((e) => e.status === 'in_progress' && !isExamPaused(e)).length,
      paused: encounters.filter(isExamPaused).length,
      awaiting_diagnostics: encounters.filter((e) => isAwaitingDiagnosticsStatus(e.status)).length,
      awaiting_review: encounters.filter((e) => e.status === 'awaiting_review').length,
      finished: encounters.filter((e) => e.status === 'finished' || e.status === 'completed').length,
      cancelled: encounters.filter((e) => e.status === 'cancelled').length,
    };
  }, [encounters]);

  const filteredEncounters = useMemo(() => {
    let result = encounters;
    if (statusFilter === 'waiting') {
      result = result.filter((e) => isWaitingStatus(e.status));
    } else if (statusFilter === 'in_progress') {
      result = result.filter((e) => e.status === 'in_progress' && !isExamPaused(e));
    } else if (statusFilter === 'paused') {
      result = result.filter(isExamPaused);
    } else if (statusFilter === 'awaiting_diagnostics') {
      result = result.filter((e) => isAwaitingDiagnosticsStatus(e.status));
    } else if (statusFilter === 'awaiting_review') {
      result = result.filter((e) => e.status === 'awaiting_review');
    } else if (statusFilter === 'finished') {
      result = result.filter((e) => e.status === 'finished' || e.status === 'completed');
    } else if (statusFilter === 'cancelled') {
      result = result.filter((e) => e.status === 'cancelled');
    }

    const term = searchTerm.trim().toLowerCase();
    if (!term) return result;
    return result.filter((e) => {
      const name = e.patient?.fullName?.toLowerCase() || '';
      const encCode = e.encounterCode?.toLowerCase() || '';
      const patCode = e.patient?.patientCode?.toLowerCase() || '';
      const phone = e.patient?.phoneNumber?.toLowerCase() || '';
      const id = e.encounterId?.toLowerCase() || '';
      return name.includes(term) || encCode.includes(term) || patCode.includes(term) || phone.includes(term) || id.includes(term);
    });
  }, [encounters, statusFilter, searchTerm]);

  const formatTime = (dateStr?: string) => {
    if (!dateStr) return '---';
    try {
      return new Date(dateStr).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '---';
    }
  };

  const formatDate = (dateStr?: string): string | null => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return null;
    }
  };

  const isMultiDayFilter = dateFilterMode === '7days' || dateFilterMode === 'all';

  const calculateAge = (dob?: string): string => {
    if (!dob) return '---';
    try {
      const year = new Date(dob).getFullYear();
      if (isNaN(year)) return '---';
      return `${new Date().getFullYear() - year} tuổi`;
    } catch {
      return '---';
    }
  };

  const renderStatusBadge = (status?: string, paused = false) => {
    if (paused) {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-600 text-white">
          Tạm dừng
        </span>
      );
    }
    if (status === 'awaiting_review') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black bg-purple-600 text-white animate-pulse shadow-xs">
          Đã có KQ CLS
        </span>
      );
    }
    if (status === 'in_progress') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-600 text-white">
          Đang khám
        </span>
      );
    }
    if (status === 'awaiting_diagnostics') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
          Chờ làm CLS
        </span>
      );
    }
    if (status === 'diagnostics_in_progress') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-600 text-white">
          Đang làm CLS
        </span>
      );
    }
    if (status === 'finished' || status === 'completed') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700">
          Đã xong
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
          Đã hủy
        </span>
      );
    }
    if (status === 'registered') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
          Chờ sinh hiệu
        </span>
      );
    }
    if (status === 'arrived') {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
          Đang tiếp nhận
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
        Chờ khám
      </span>
    );
  };

  return (
    <div className="space-y-5 w-full text-slate-800 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Stethoscope className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Danh Sách Bệnh Nhân Khám Tim Mạch
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn một bệnh nhân từ danh sách bên dưới để mở hồ sơ bệnh án, khám lâm sàng, chỉ định xét nghiệm hoặc kết luận chẩn đoán.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Badge variant="info" size="sm">
            {searchTerm
              ? `${filteredEncounters.length}/${encounters.length} Ca`
              : `${String(encounters.length).padStart(2, '0')} Ca khám`}
          </Badge>
          <button
            type="button"
            onClick={() => void fetchEncounters()}
            disabled={isLoading}
            className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer bg-white"
            title="Làm mới danh sách bệnh nhân"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar (Gọn trên 1 hàng) */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative w-full xl:w-80 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm tên, mã LK, mã BN, SĐT..."
            className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-slate-800 placeholder:text-slate-400"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-200 transition-all cursor-pointer"
              title="Xóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl flex-wrap">
          {(
            [
              { key: 'all', label: 'Tất cả', count: counts.all, dot: '' },
              { key: 'waiting', label: 'Chờ khám', count: counts.waiting, dot: 'bg-amber-500' },
              { key: 'in_progress', label: 'Đang khám', count: counts.in_progress, dot: 'bg-blue-600' },
              { key: 'paused', label: 'Tạm dừng', count: counts.paused, dot: 'bg-amber-600' },
              { key: 'awaiting_diagnostics', label: 'Chờ CLS', count: counts.awaiting_diagnostics, dot: 'bg-indigo-500' },
              { key: 'awaiting_review', label: 'Có KQ CLS', count: counts.awaiting_review, dot: 'bg-purple-600' },
              { key: 'finished', label: 'Hoàn tất', count: counts.finished, dot: 'bg-emerald-600' },
              ...(counts.cancelled > 0
                ? [{ key: 'cancelled' as const, label: 'Đã hủy', count: counts.cancelled, dot: 'bg-rose-500' }]
                : []),
            ] as Array<{ key: PatientQueueFilterKey; label: string; count: number; dot: string }>
          ).map((item) => {
            const isActive = statusFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                  isActive
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'bg-transparent text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {item.dot && <span className={`w-1.5 h-1.5 rounded-full ${item.dot}`} />}
                <span>{item.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
                    isActive ? 'bg-blue-50 text-blue-700' : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Patient Queue Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            <span className="font-medium">Đang tải danh sách bệnh nhân...</span>
          </div>
        ) : filteredEncounters.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <User className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              {searchTerm ? `Không tìm thấy bệnh nhân khớp với "${searchTerm}"` : 'Chưa có bệnh nhân nào trong danh sách'}
            </p>
            <p className="text-xs text-slate-500">
              Khi lễ tân tiếp nhận hoặc điều dưỡng hoàn tất đo sinh hiệu, bệnh nhân sẽ hiển thị tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-extrabold uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-4 w-14 text-center">STT</th>
                  <th className="py-3.5 px-4">Bệnh nhân &amp; Mã lượt khám</th>
                  <th className="py-3.5 px-4">Lý do khám &amp; Triệu chứng ban đầu</th>
                  <th className="py-3.5 px-4 whitespace-nowrap text-center">Tiếp nhận</th>
                  <th className="py-3.5 px-4 text-center">Trạng thái</th>
                  <th className="py-3.5 px-4 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEncounters.map((enc, index) => {
                  const isSelected =
                    selectedPatientId === enc.encounterId || selectedPatientId === enc.encounterCode;
                  const genderLabel =
                    enc.patient?.gender === 'male'
                      ? 'Nam'
                      : enc.patient?.gender === 'female'
                        ? 'Nữ'
                        : enc.patient?.gender || '---';

                  return (
                    <tr
                      key={enc.encounterId}
                      onClick={() =>
                        onSelectPatient(
                          enc.encounterId,
                          enc.status === 'awaiting_review' ? 'icd10-diagnosis' : 'emr-ai'
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 hover:bg-blue-50'
                          : 'hover:bg-slate-50/90'
                      }`}
                    >
                      <td className="py-3.5 px-4 text-center font-mono font-black text-slate-500">
                        {String(index + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900">
                            {enc.patient?.fullName || 'Bệnh nhân'}
                          </span>
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                              Đang chọn
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono font-bold text-blue-700">
                            {enc.encounterCode || enc.encounterId.slice(0, 8)}
                          </span>
                          {enc.patient?.patientCode && (
                            <span className="font-mono text-slate-500">({enc.patient.patientCode})</span>
                          )}
                          <span>•</span>
                          <span>{calculateAge(enc.patient?.dateOfBirth)}</span>
                          <span>•</span>
                          <span>{genderLabel}</span>
                          {enc.patient?.phoneNumber && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                                <Phone className="w-3 h-3 text-slate-400" />
                                {enc.patient.phoneNumber}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="font-semibold text-slate-800 line-clamp-1">
                          {enc.chiefComplaint?.reasonForVisit || 'Khám tim mạch tổng quát'}
                        </p>
                        {enc.chiefComplaint?.symptoms && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                            Triệu chứng: {enc.chiefComplaint.symptoms}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 font-medium text-center">
                        <div className="flex flex-col items-center">
                          <span className="inline-flex items-center justify-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {formatTime(enc.arrivedAt)}
                          </span>
                          {isMultiDayFilter && formatDate(enc.arrivedAt) && (
                            <span className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                              {formatDate(enc.arrivedAt)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-center">
                        {renderStatusBadge(enc.status, isExamPaused(enc))}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const isViewOnlyStatus =
                              enc.status === 'awaiting_diagnostics' ||
                              enc.status === 'diagnostics_in_progress' ||
                              enc.status === 'finished' ||
                              enc.status === 'completed' ||
                              enc.status === 'cancelled' ||
                              enc.status === 'registered' ||
                              enc.status === 'arrived';

                            if (isViewOnlyStatus) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => onSelectPatient(enc.encounterId, 'emr-ai')}
                                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Xem chi tiết</span>
                                </button>
                              );
                            }

                            const isPostTestReview = enc.status === 'awaiting_review';
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectPatient(
                                    enc.encounterId,
                                    isPostTestReview ? 'icd10-diagnosis' : 'emr-ai'
                                  )
                                }
                                className={`px-3 py-1.5 rounded-xl text-white font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer border-none shadow-xs ${
                                  isPostTestReview
                                    ? 'bg-purple-600 hover:bg-purple-700'
                                    : 'bg-blue-600 hover:bg-blue-700'
                                }`}
                              >
                                <span>Chọn khám</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
