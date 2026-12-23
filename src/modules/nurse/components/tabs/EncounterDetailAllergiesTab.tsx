import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  Loader2,
  AlertCircle,
  History,
  Save,
} from 'lucide-react';
import { Modal } from '../../../../components/common/Modal';
import {
  patientAllergyService,
  parseAllergiesFromText,
  type PatientAllergyItem,
  type AllergyType,
  type AllergySeverity,
  type AllergyStatus,
} from '../../../../services/patient/patient-allergy.service';

const toFriendlyError = (err: unknown, fallback: string): string => {
  const e = err as { status?: number; statusCode?: number; message?: string; data?: { statusCode?: number; message?: string } };
  const rawMsg = e?.data?.message || e?.message || '';
  const status = e?.status || e?.statusCode || e?.data?.statusCode;
  if (status === 403 || rawMsg.includes('Yêu cầu quyền:')) {
    console.warn('Chi tiết phân quyền từ BE:', rawMsg);
    return 'Tài khoản hiện tại chưa được cấp quyền ghi nhận dị ứng. Vui lòng liên hệ Quản trị viên để được phân quyền.';
  }
  return rawMsg || fallback;
};

interface EncounterDetailAllergiesTabProps {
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

export const EncounterDetailAllergiesTab: React.FC<EncounterDetailAllergiesTabProps> = ({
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
    ? `nurse_allergy_draft_${encounterId}`
    : patientId
      ? `nurse_allergy_draft_patient_${patientId}`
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

  const [allergies, setAllergies] = useState<PatientAllergyItem[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [localFeedback, setLocalFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Form states: 3 bước tuần tự (khôi phục từ nháp nếu có)
  const [allergyType, setAllergyType] = useState<AllergyType | ''>(() => readDraft(draftKey)?.allergyType ?? '');
  const [allergenName, setAllergenName] = useState<string>(() => readDraft(draftKey)?.allergenName ?? '');
  const [severity] = useState<AllergySeverity>('mild');
  const [reactionDescription, setReactionDescription] = useState<string>(
    () => readDraft(draftKey)?.reactionDescription ?? ''
  );

  const fetchAllergies = useCallback(async () => {
    if (!patientId) return;
    setIsLoadingList(true);
    try {
      const data = await patientAllergyService.getAllergies(patientId);
      const list = Array.isArray(data) ? data : [];
      setAllergies(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách dị ứng:', err);
    } finally {
      setIsLoadingList(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (patientId) {
      fetchAllergies();
      const draft = readDraft(draftKey);
      setAllergyType(draft?.allergyType ?? '');
      setAllergenName(draft?.allergenName ?? '');
      setReactionDescription(draft?.reactionDescription ?? '');
      setLocalFeedback(null);
    }
  }, [patientId, draftKey, fetchAllergies]);

  useEffect(() => {
    if (!draftKey) return;
    const hasDraft =
      allergenName.trim() !== '' ||
      reactionDescription.trim() !== '' ||
      allergyType !== '';
    try {
      if (!hasDraft) {
        sessionStorage.removeItem(draftKey);
      } else {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({ allergyType, allergenName, reactionDescription })
        );
      }
    } catch {
      // Bỏ qua nếu sessionStorage đầy hoặc bị chặn
    }
  }, [draftKey, allergyType, allergenName, reactionDescription]);

  const executeSaveAllergy = async () => {
    if (!patientId || !allergyType || !allergenName.trim()) return;
    try {
      setIsSubmitting(true);
      setLocalFeedback(null);
      await patientAllergyService.createAllergy(patientId, {
        allergyType,
        allergenName: allergenName.trim(),
        severity,
        reactionDescription: reactionDescription.trim() || undefined,
        encounterId,
      });

      const successMsg = `Đã ghi nhận dị ứng "${allergenName.trim()}" cho bệnh nhân ${patientName || ''}!`;
      setLocalFeedback({ message: successMsg, type: 'success' });
      if (onSuccess) onSuccess(successMsg);

      // Reset form & xóa nháp sau khi lưu thành công
      setAllergyType('');
      setAllergenName('');
      setReactionDescription('');
      if (draftKey) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      setShowConfirmModal(false);
      await fetchAllergies();
    } catch (err: any) {
      console.error('Lỗi khi lưu dị ứng:', err);
      const errMsg = toFriendlyError(err, 'Không thể ghi nhận dị ứng. Vui lòng kiểm tra lại.');
      setLocalFeedback({ message: errMsg, type: 'error' });
      setShowConfirmModal(false);
      if (onError) onError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAllergy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;

    if (!allergyType) {
      const msg = 'Vui lòng chọn loại dị ứng trước khi lưu!';
      setLocalFeedback({ message: msg, type: 'error' });
      if (onError) onError(msg);
      return;
    }

    if (!allergenName.trim()) {
      const msg = 'Vui lòng điền nội dung / tác nhân dị ứng!';
      setLocalFeedback({ message: msg, type: 'error' });
      if (onError) onError(msg);
      return;
    }

    if (requireConfirmation) {
      setShowConfirmModal(true);
      return;
    }

    await executeSaveAllergy();
  };

  const handleUpdateStatus = async (allergyId: string, newStatus: AllergyStatus) => {
    if (readOnly) return;
    try {
      await patientAllergyService.updateStatus(allergyId, newStatus, encounterId);
      const msg = 'Đã cập nhật trạng thái dị ứng!';
      setLocalFeedback({ message: msg, type: 'success' });
      if (onSuccess) onSuccess(msg);
      fetchAllergies();
    } catch (err: any) {
      console.error('Lỗi khi đổi trạng thái dị ứng:', err);
      const errMsg = toFriendlyError(err, 'Không thể đổi trạng thái dị ứng');
      setLocalFeedback({ message: errMsg, type: 'error' });
      if (onError) onError(errMsg);
    }
  };

  const getSeverityBadge = (sev?: string) => {
    switch (sev) {
      case 'life_threatening':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">🔥 Nguy hiểm tính mạng</span>;
      case 'severe':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">⚠️ Nặng</span>;
      case 'moderate':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">🟡 Trung bình</span>;
      case 'mild':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">🟢 Nhẹ</span>;
      default:
        return sev ? <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{sev}</span> : null;
    }
  };

  const getTypeBadge = (type: AllergyType) => {
    switch (type) {
      case 'drug':
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200">Thuốc / Kháng sinh</span>;
      case 'food':
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">Thực phẩm</span>;
      case 'environmental':
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">Môi trường</span>;
      default:
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">Tác nhân khác</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">Đang hiệu lực</span>;
      case 'resolved':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">Đã khỏi</span>;
      case 'entered_in_error':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">Ghi nhận nhầm</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{status}</span>;
    }
  };

  return (
    <div className="space-y-4 text-xs text-slate-700">
      {/* Thông báo inline */}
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

      {/* Form Ghi nhận dị ứng: ẩn/khóa khi đã xác nhận hoàn tất sinh hiệu */}
      {readOnly ? (
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
          <span>{readOnlyMessage || 'Sinh hiệu đã được xác nhận hoàn tất và khóa — điều dưỡng không thể chỉnh sửa dị ứng của ca khám này.'}</span>
        </div>
      ) : (
      <form onSubmit={handleSubmitAllergy} className="p-4 bg-rose-50/50 border border-rose-200/80 rounded-2xl space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-extrabold text-rose-900 flex items-center gap-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Khai Báo Dị Ứng Bệnh Nhân</span>
          </h4>
        </div>

        <div className="space-y-1 pt-1">
          <label className="font-bold text-slate-800 text-[11px] block">
            1. Loại dị ứng (*):
          </label>
          <select
            required
            value={allergyType}
            onChange={(e) => {
              setAllergyType(e.target.value as AllergyType | '');
              if (localFeedback?.type === 'error') setLocalFeedback(null);
            }}
            className={`w-full p-2.5 rounded-xl border border-slate-200 text-xs font-bold bg-white outline-none focus:border-rose-500 ${
              allergyType === '' ? 'text-slate-500' : 'text-slate-800'
            }`}
          >
            <option value="" disabled className="text-slate-400 bg-white">
              -- Chọn loại dị ứng --
            </option>
            <option value="food" className="text-slate-800 bg-white font-semibold">Thực phẩm</option>
            <option value="drug" className="text-slate-800 bg-white font-semibold">Thuốc / Kháng sinh</option>
            <option value="environmental" className="text-slate-800 bg-white font-semibold">Môi trường / Dị nguyên khác</option>
            <option value="other" className="text-slate-800 bg-white font-semibold">Tác nhân khác</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-800 text-[11px] block">
            2. Nội dung / Tên dị ứng (*):
          </label>
          <input
            type="text"
            value={allergenName}
            onChange={(e) => setAllergenName(e.target.value)}
            placeholder="Ví dụ: dị ứng tôm, penicillin, đậu phộng..."
            required
            className="w-full p-2.5 bg-white rounded-xl border border-slate-200 font-semibold outline-none focus:border-rose-500 text-xs text-slate-900"
          />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-800 text-[11px] block">
            3. Nội dung phản ứng <span className="font-normal text-slate-500">(nếu không có thì để trống)</span>:
          </label>
          <input
            type="text"
            value={reactionDescription}
            onChange={(e) => setReactionDescription(e.target.value)}
            placeholder="Ví dụ: nổi mề đay, khó thở, ngứa họng..."
            className="w-full p-2.5 bg-white rounded-xl border border-slate-200 font-semibold outline-none focus:border-rose-500 text-xs text-slate-800"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-xs cursor-pointer transition border-none flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Ghi Nhận Dị Ứng Này</span>
          </button>
        </div>
      </form>
      )}

      {/* Lịch sử ghi nhận dị ứng */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <span className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-500" />
            <span>Danh Sách Tiền Sử Dị Ứng Đã Ghi Nhận ({allergies.length})</span>
          </span>
          {isLoadingList && <Loader2 className="w-4 h-4 text-rose-600 animate-spin" />}
        </div>

        {allergies.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
            Bệnh nhân chưa có thông tin khai báo dị ứng nào trong hồ sơ.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {allergies.map((item) => {
              const parsedItems = parseAllergiesFromText(item.allergyText);

              return (
                <div
                  key={item.allergyId}
                  className={`p-3 rounded-2xl border transition-all space-y-2 ${
                    item.status === 'entered_in_error'
                      ? 'bg-slate-100 border-slate-200 opacity-60'
                      : item.status === 'resolved'
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {getStatusBadge(item.status)}
                      <span className="text-[10px] text-slate-400 font-mono">
                        {new Date(item.recordedAt).toLocaleString('vi-VN')}
                      </span>
                    </div>

                    {!readOnly && (
                    <div className="flex items-center gap-1.5">
                      {item.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.allergyId, 'resolved')}
                          className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[10px] rounded-lg border border-emerald-200 cursor-pointer transition"
                        >
                          Đã khỏi
                        </button>
                      )}
                      {item.status !== 'entered_in_error' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.allergyId, 'entered_in_error')}
                          className="px-2 py-1 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-bold text-[10px] rounded-lg border border-slate-200 hover:border-rose-200 cursor-pointer transition"
                        >
                          Ghi nhầm
                        </button>
                      )}
                    </div>
                    )}
                  </div>

                  {parsedItems.length === 0 ? (
                    <p className="text-slate-500 italic text-[11px]">
                      {item.allergyText || 'Không ghi nhận dị ứng'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {parsedItems.map((p, idx) => (
                        <div key={idx} className="p-2 bg-slate-50 rounded-xl border border-slate-100 space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {getTypeBadge(p.type)}
                              <span className="font-extrabold text-slate-900 text-xs">
                                {p.name}
                              </span>
                            </div>
                            {getSeverityBadge(p.severity)}
                          </div>

                          {p.reaction && (
                            <p className="text-[11px] text-slate-600 font-medium pl-1">
                              Phản ứng: <span className="text-slate-800 font-semibold">{p.reaction}</span>
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal xác nhận lưu dị ứng */}
      <Modal
        isOpen={showConfirmModal}
        onClose={() => !isSubmitting && setShowConfirmModal(false)}
        maxWidth="md"
        title="Xác Nhận Ghi Nhận Dị Ứng"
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
              onClick={executeSaveAllergy}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Xác nhận lưu</span>
            </button>
          </div>
        }
      >
        <div className="space-y-2.5 text-xs text-slate-700">
          <p className="font-medium text-slate-600">
            Vui lòng kiểm tra lại thông tin dị ứng trước khi lưu vào hồ sơ bệnh nhân:
          </p>
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5">
            <div><span className="font-bold text-slate-600">Loại dị ứng:</span> {allergyType ? getTypeBadge(allergyType) : null}</div>
            <div><span className="font-bold text-slate-600">Tác nhân:</span> <strong className="text-slate-900">{allergenName.trim()}</strong></div>
            <div><span className="font-bold text-slate-600">Mức độ:</span> {getSeverityBadge(severity)}</div>
            {reactionDescription.trim() && (
              <div><span className="font-bold text-slate-600">Phản ứng:</span> {reactionDescription.trim()}</div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
