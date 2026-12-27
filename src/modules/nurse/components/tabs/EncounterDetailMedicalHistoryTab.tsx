import React, { useState, useEffect, useCallback } from 'react';
import {
  History,
  Plus,
  CheckCircle2,
  Loader2,
  Calendar,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '../../../../components/common/Badge';
import { Modal } from '../../../../components/common/Modal';
import {
  patientMedicalHistoryService,
  type PatientMedicalHistoryItem,
  type MedicalHistoryType,
  type MedicalHistoryStatus,
} from '../../../../services/patient/patient-medical-history.service';

const toFriendlyError = (err: unknown, fallback: string): string => {
  const e = err as { status?: number; statusCode?: number; message?: string; data?: { statusCode?: number; message?: string } };
  const rawMsg = e?.data?.message || e?.message || '';
  const status = e?.status || e?.statusCode || e?.data?.statusCode;
  if (status === 403 || rawMsg.includes('Yêu cầu quyền:')) {
    console.warn('Chi tiết phân quyền từ BE:', rawMsg);
    return 'Tài khoản hiện tại chưa được cấp quyền ghi nhận tiền sử bệnh. Vui lòng liên hệ Quản trị viên để được phân quyền.';
  }
  return rawMsg || fallback;
};

interface EncounterDetailMedicalHistoryTabProps {
  patientId: string;
  patientName?: string;
  encounterId?: string;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
  requireConfirmation?: boolean;
  onCountChange?: (count: number) => void;
  readOnly?: boolean;
  readOnlyMessage?: string;
}

const HISTORY_TYPE_LABELS: Record<MedicalHistoryType, { label: string; color: string }> = {
  chronic_disease: { label: 'Bệnh mạn tính', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  cardiac_procedure: { label: 'Can thiệp tim mạch', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  surgery: { label: 'Phẫu thuật trước đây', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  family_history: { label: 'Tiền sử gia đình', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  risk_factor: { label: 'Yếu tố nguy cơ', color: 'bg-orange-50 text-orange-700 border-orange-200' },
};

export const EncounterDetailMedicalHistoryTab: React.FC<EncounterDetailMedicalHistoryTabProps> = ({
  patientId,
  patientName,
  encounterId,
  onSuccess,
  onError,
  requireConfirmation = false,
  onCountChange,
  readOnly = false,
  readOnlyMessage,
}) => {
  const draftKey = encounterId
    ? `nurse_med_history_draft_${encounterId}`
    : patientId
      ? `nurse_med_history_draft_patient_${patientId}`
      : null;

  const readDraft = (key: string | null) => {
    if (!key) return null;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const [histories, setHistories] = useState<PatientMedicalHistoryItem[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [localFeedback, setLocalFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Form states (khôi phục từ nháp nếu có)
  const [historyType, setHistoryType] = useState<MedicalHistoryType | ''>(
    () => readDraft(draftKey)?.historyType ?? ''
  );
  const [conditionName, setConditionName] = useState<string>(() => readDraft(draftKey)?.conditionName ?? '');
  const [onsetDate, setOnsetDate] = useState<string>(() => readDraft(draftKey)?.onsetDate ?? '');
  const [notes, setNotes] = useState<string>(() => readDraft(draftKey)?.notes ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  const fetchHistories = useCallback(async () => {
    if (!patientId) return;
    setIsLoadingList(true);
    try {
      const data = await patientMedicalHistoryService.getMedicalHistories(patientId);
      const list = Array.isArray(data) ? data : [];
      setHistories(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách tiền sử bệnh:', err);
    } finally {
      setIsLoadingList(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (patientId) {
      fetchHistories();
      const draft = readDraft(draftKey);
      setFormError(null);
      setHistoryType(draft?.historyType ?? '');
      setConditionName(draft?.conditionName ?? '');
      setOnsetDate(draft?.onsetDate ?? '');
      setNotes(draft?.notes ?? '');
      setLocalFeedback(null);
    }
  }, [patientId, draftKey, fetchHistories]);

  useEffect(() => {
    if (!draftKey) return;
    const hasDraft =
      conditionName.trim() !== '' ||
      onsetDate.trim() !== '' ||
      notes.trim() !== '' ||
      historyType !== '';
    try {
      if (!hasDraft) {
        sessionStorage.removeItem(draftKey);
      } else {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({ historyType, conditionName, onsetDate, notes })
        );
      }
    } catch {
      // Bỏ qua nếu sessionStorage đầy hoặc bị chặn
    }
  }, [draftKey, historyType, conditionName, onsetDate, notes]);

  const executeCreateHistory = async () => {
    if (!patientId || !historyType || !conditionName.trim()) return;

    try {
      setIsSubmitting(true);
      setFormError(null);
      setLocalFeedback(null);

      await patientMedicalHistoryService.createMedicalHistory(patientId, {
        historyType,
        conditionName: conditionName.trim(),
        onsetDate: onsetDate || undefined,
        notes: notes.trim() || undefined,
        encounterId,
      });

      const successMsg = `Đã ghi nhận tiền sử bệnh "${conditionName.trim()}" cho bệnh nhân!`;
      setLocalFeedback({ message: successMsg, type: 'success' });
      if (onSuccess) onSuccess(successMsg);

      setHistoryType('');
      setConditionName('');
      setOnsetDate('');
      setNotes('');
      if (draftKey) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      setShowConfirmModal(false);
      await fetchHistories();
    } catch (err: any) {
      console.error('Lỗi khi thêm tiền sử bệnh:', err);
      const errMsg = toFriendlyError(err, 'Không thể lưu tiền sử bệnh.');
      setFormError(null);
      setLocalFeedback({ message: errMsg, type: 'error' });
      setShowConfirmModal(false);
      if (onError) onError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;

    if (!historyType) {
      setFormError('Vui lòng chọn loại tiền sử bệnh trước khi lưu.');
      return;
    }

    if (!conditionName.trim()) {
      setFormError('Vui lòng nhập tên bệnh lý hoặc thủ thuật.');
      return;
    }

    if (requireConfirmation) {
      setFormError(null);
      setShowConfirmModal(true);
      return;
    }

    await executeCreateHistory();
  };

  const handleUpdateStatus = async (historyId: string, newStatus: MedicalHistoryStatus) => {
    if (readOnly) return;
    try {
      await patientMedicalHistoryService.updateStatus(historyId, newStatus, encounterId);
      await fetchHistories();
      const statusLabel =
        newStatus === 'resolved' ? 'Đã ổn định' : newStatus === 'active' ? 'Đang theo dõi' : 'Ngưng theo dõi';
      const msg = `Đã chuyển trạng thái tiền sử bệnh sang "${statusLabel}"!`;
      setLocalFeedback({ message: msg, type: 'success' });
      if (onSuccess) onSuccess(msg);
    } catch (err: any) {
      console.error('Lỗi khi cập nhật trạng thái tiền sử bệnh:', err);
      const errMsg = toFriendlyError(err, 'Không thể cập nhật trạng thái.');
      setLocalFeedback({ message: errMsg, type: 'error' });
      if (onError) onError(errMsg);
    }
  };

  return (
    <div className="space-y-4">
      {/* Thông báo inline nếu có */}
      {localFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            localFeedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {localFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span>{localFeedback.message}</span>
        </div>
      )}

      {/* Form Thêm Mới Tiền Sử Bệnh (khóa khi đã xác nhận hoàn tất sinh hiệu) */}
      {readOnly ? (
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
          <span>{readOnlyMessage || 'Sinh hiệu đã được xác nhận hoàn tất và khóa — điều dưỡng không thể chỉnh sửa tiền sử bệnh của ca khám này.'}</span>
        </div>
      ) : (
      <form
        onSubmit={handleCreateHistory}
        className="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-200/80 space-y-3 shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-extrabold text-slate-900 flex items-center gap-2 text-xs">
            <Plus className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Ghi Nhận Thêm Tiền Sử Bệnh / Can Thiệp Tim Mạch</span>
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1">
            <label className="block font-bold text-slate-700 text-[11px]">1. Loại tiền sử (*):</label>
            <select
              required
              value={historyType}
              onChange={(e) => {
                setHistoryType(e.target.value as MedicalHistoryType | '');
                if (formError) setFormError(null);
              }}
              className={`w-full p-2.5 rounded-xl border border-slate-200 text-xs font-bold bg-white outline-none focus:border-indigo-600 ${
                historyType === '' ? 'text-slate-500' : 'text-slate-800'
              }`}
            >
              <option value="" disabled className="text-slate-400 bg-white">
                -- Chọn loại tiền sử --
              </option>
              <option value="chronic_disease" className="text-slate-800 bg-white font-semibold">Bệnh mạn tính</option>
              <option value="cardiac_procedure" className="text-slate-800 bg-white font-semibold">Can thiệp tim mạch</option>
              <option value="surgery" className="text-slate-800 bg-white font-semibold">Phẫu thuật trước đây</option>
              <option value="family_history" className="text-slate-800 bg-white font-semibold">Tiền sử gia đình</option>
              <option value="risk_factor" className="text-slate-800 bg-white font-semibold">Yếu tố nguy cơ</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block font-bold text-slate-700 text-[11px]">
              2. Ngày phát hiện / Khởi phát:
            </label>
            <input
              type="date"
              value={onsetDate}
              onChange={(e) => setOnsetDate(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white outline-none focus:border-indigo-600"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block font-bold text-slate-700 text-[11px]">3. Tên bệnh lý / Thủ thuật (*):</label>
          <input
            type="text"
            required
            value={conditionName}
            onChange={(e) => setConditionName(e.target.value)}
            placeholder="Ví dụ: Tăng huyết áp độ 2, Đặt stent LAD năm 2022..."
            className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white outline-none focus:border-indigo-600"
          />
        </div>

        <div className="space-y-1">
          <label className="block font-bold text-slate-700 text-[11px]">
            4. Ghi chú điều trị / diễn tiến <span className="font-normal text-slate-500">(nếu không có thì để trống)</span>:
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ví dụ: Đang uống Amlodipine 5mg hằng ngày, huyết áp mục tiêu < 130/80 mmHg..."
            className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white outline-none focus:border-indigo-600"
          />
        </div>

        {formError && (
          <div className="text-xs text-rose-600 font-bold flex items-center gap-1.5 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer border-none transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Lưu Tiền Sử Bệnh</span>
              </>
            )}
          </button>
        </div>
      </form>
      )}

      {/* Tiêu đề Danh Sách Tiền Sử Đã Ghi Nhận (đồng bộ với phần Dị ứng) */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <span className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-500" />
            <span>Danh Sách Tiền Sử Bệnh Đã Ghi Nhận ({histories.length})</span>
          </span>
          {isLoadingList && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
        </div>

        {isLoadingList ? (
          <div className="p-8 text-center text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Đang tải danh sách tiền sử bệnh...</span>
          </div>
        ) : histories.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs">
            Bệnh nhân chưa có thông tin tiền sử bệnh nào trong hồ sơ.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {histories.map((item) => {
              const typeBadge = HISTORY_TYPE_LABELS[item.historyType] || {
                label: item.historyType,
                color: 'bg-slate-100 text-slate-700',
              };
              const isActive = item.status === 'active';
              const isResolved = item.status === 'resolved';

              return (
                <div
                  key={item.historyId}
                  className="p-3.5 bg-white border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-start justify-between gap-3 shadow-2xs hover:border-indigo-300 transition-all"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-md border ${typeBadge.color}`}>
                        {typeBadge.label}
                      </span>
                      <h5 className="font-black text-slate-900 text-xs">{item.conditionName}</h5>
                      {item.onsetDate && (
                        <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {new Date(item.onsetDate).toLocaleDateString('vi-VN')}
                        </span>
                      )}
                    </div>

                    {item.notes && <p className="text-slate-600 text-[11px] leading-relaxed">{item.notes}</p>}
                  </div>

                  {/* Badge trạng thái & Actions chuyển trạng thái */}
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={isActive ? 'critical' : isResolved ? 'normal' : 'neutral'} size="sm">
                      {isActive ? 'Đang theo dõi' : isResolved ? 'Đã ổn định' : 'Ngưng theo dõi'}
                    </Badge>

                    {!readOnly && (
                    <div className="flex items-center gap-1">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.historyId, 'resolved')}
                          className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                          title="Đánh dấu đã ổn định / đã khỏi"
                        >
                          Đã ổn định
                        </button>
                      )}
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.historyId, 'active')}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                          title="Kích hoạt lại trạng thái theo dõi"
                        >
                          Theo dõi lại
                        </button>
                      )}
                      {item.status !== 'inactive' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.historyId, 'inactive')}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                          title="Ngưng theo dõi"
                        >
                          Ngưng
                        </button>
                      )}
                    </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal xác nhận lưu tiền sử bệnh */}
      <Modal
        isOpen={showConfirmModal}
        onClose={() => !isSubmitting && setShowConfirmModal(false)}
        maxWidth="md"
        title="Xác Nhận Lưu Tiền Sử Bệnh"
        subtitle={patientName ? `Bệnh nhân: ${patientName}` : undefined}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setShowConfirmModal(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer border-none"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={executeCreateHistory}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Xác nhận lưu</span>
            </button>
          </div>
        }
      >
        <div className="space-y-2.5 text-xs text-slate-700">
          <p className="font-medium text-slate-600">
            Vui lòng kiểm tra lại thông tin tiền sử bệnh trước khi lưu vào hồ sơ bệnh nhân:
          </p>
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
            <div>
              <span className="font-bold text-slate-600">Phân loại:</span>{' '}
              <span className="font-bold text-indigo-800">{historyType ? (HISTORY_TYPE_LABELS[historyType]?.label || historyType) : ''}</span>
            </div>
            <div>
              <span className="font-bold text-slate-600">Bệnh lý / Thủ thuật:</span>{' '}
              <strong className="text-slate-900">{conditionName.trim()}</strong>
            </div>
            {onsetDate && (
              <div><span className="font-bold text-slate-600">Ngày khởi phát:</span> {onsetDate}</div>
            )}
            {notes.trim() && (
              <div><span className="font-bold text-slate-600">Ghi chú:</span> {notes.trim()}</div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
