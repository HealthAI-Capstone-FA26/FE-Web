import React, { useEffect, useState } from 'react';
import { UserCheck, AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import {
  appointmentService,
  type AppointmentItem,
} from '../../../services/appointment/appointment.service';
import { consentService, type ConsentItem, type ConsentPolicyItem } from '../../../services/consent/consent.service';
import type { InvoiceData } from '../../../services/payment/invoice.service';
import type { IntakeData } from './ReceptionIntakeModal';

interface ReceptionCheckInModalProps {
  isOpen: boolean;
  appointment: AppointmentItem | null;
  counterNumber?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onFollowUpCheckedIn?: (invoice: InvoiceData) => void;
}

export const ReceptionCheckInModal: React.FC<ReceptionCheckInModalProps> = ({
  isOpen,
  appointment,
  counterNumber = 'Quầy 01',
  onClose,
  onSuccess,
  onFollowUpCheckedIn,
}) => {
  const isFollowUp = appointment?.appointmentType === 'follow_up';
  const [identityNumber, setIdentityNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [reasonForVisit, setReasonForVisit] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [aiPolicies, setAiPolicies] = useState<ConsentPolicyItem[]>([]);
  const [activeConsents, setActiveConsents] = useState<ConsentItem[]>([]);
  const [selectedPolicyIds, setSelectedPolicyIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && appointment) {
      setIdentityNumber('');
      setPhoneNumber('');
      setReasonForVisit(
        appointment.reasonForVisit ||
        (appointment.appointmentType === 'follow_up' ? 'Tái khám theo lịch hẹn của bác sĩ' : ''),
      );
      setSymptoms('');
      setAiPolicies([]);
      setActiveConsents([]);
      setSelectedPolicyIds([]);
      setErrorMsg(null);
      if (appointment.patientId) {
        Promise.all([
          consentService.getEffectivePolicies(),
          consentService.getConsents({ patientId: appointment.patientId, status: 'active' }),
        ])
          .then(([policies, consents]) => {
            setAiPolicies(
              policies.filter((policy) =>
                ['ai_assisted_analysis', 'ai_model_training'].includes(policy.policyType),
              ),
            );
            setActiveConsents(consents);
          })
          .catch((error) => {
            console.warn('Không thể tải trạng thái consent AI:', error);
          });
      }
    }
  }, [isOpen, appointment]);

  if (!appointment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identityNumber.trim() || !phoneNumber.trim()) {
      setErrorMsg('Vui lòng nhập đủ Số CCCD và Số điện thoại bệnh nhân để đối chiếu.');
      return;
    }
    const trimmedReason = reasonForVisit.trim();
    const isUnfilledReason =
      !trimmedReason || trimmedReason.toLowerCase() === 'chưa điền';
    if (isUnfilledReason) {
      setErrorMsg('Phải hỏi bệnh nhân lý do tới khám và cập nhật trước khi check-in.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await appointmentService.checkInAppointment(appointment.appointmentId, {
        identityNumber: identityNumber.trim(),
        phoneNumber: phoneNumber.trim(),
        counterNumber: counterNumber || undefined,
        ...(!isFollowUp
          ? {
            reasonForVisit: reasonForVisit.trim(),
            symptoms: symptoms.trim() || undefined,
            consents: aiPolicies
              .filter((policy) => selectedPolicyIds.includes(policy.policyId))
              .filter((policy) => !activeConsents.some((consent) => consent.policyId === policy.policyId))
              .map((policy) => ({ policyId: policy.policyId, accepted: true })),
          }
          : {}),
      });

      if (isFollowUp) {
        // Lưu tạm thông tin tiếp đón để ngay sau khi thu phí xong sẽ tự tạo Encounter + đẩy vào hàng đợi Điều dưỡng
        const intakePayload: IntakeData = {
          patientId: appointment.patientId ?? undefined,
          chiefComplaint: {
            reasonForVisit: reasonForVisit.trim(),
            symptoms: symptoms.trim() || undefined,
            inputChannel: 'receptionist_assisted',
          },
          identityVerification: {
            verificationMethod: 'national_id_card',
            verificationStatus: 'verified',
            identityNumber: identityNumber.trim(),
            insuranceNumber: appointment.patient?.insuranceNumber || undefined,
          },
          consents: {
            policyIds: selectedPolicyIds,
            signatureType: 'checkbox_click',
            witnessedAtCounter: true,
          },
        };
        try {
          localStorage.setItem(
            `pending_intake_${appointment.appointmentId}`,
            JSON.stringify(intakePayload),
          );
        } catch {
          // Bỏ qua nếu trình duyệt chặn localStorage
        }
      }

      const nurseName = res?.assignedNurse?.fullName;
      const msg = isFollowUp
        ? `Đã check-in lịch tái khám ${appointment.appointmentCode} và lập hóa đơn tại quầy!`
        : nurseName
          ? `Check-in thành công ${appointment.patient?.fullName || appointment.appointmentCode}! Đã chuyển vào hàng đợi Điều dưỡng ${nurseName}.`
          : `Check-in thành công ${appointment.patient?.fullName || appointment.appointmentCode}! Đã đưa thẳng vào hàng đợi đo sinh hiệu.`;
      onSuccess(msg);
      onClose();
      if (isFollowUp && res?.invoice) {
        onFollowUpCheckedIn?.(res.invoice as InvoiceData);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể check-in lịch hẹn. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isFollowUp
          ? `Check-in Lịch Tái Khám • ${appointment.appointmentCode}`
          : `Check-in Lịch Online • ${appointment.appointmentCode}`
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-xs text-slate-700 space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>
              Bệnh nhân: <strong className="text-slate-900">{appointment.patient?.fullName || '---'}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-blue-100 text-blue-800 font-bold text-[11px]">
              {counterNumber}
            </span>
          </div>
          <div className="text-[11px] text-slate-600">
            {isFollowUp
              ? 'Đối chiếu CCCD + SĐT, ghi nhận lý do tái khám & đồng thuận để tạo hóa đơn thu phí tại quầy.'
              : 'Đối chiếu CCCD + SĐT của người đến khám để chuyển thẳng sang đo sinh hiệu.'}
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2.5 rounded-xl text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Số CCCD / CMND bệnh nhân xuất trình *
            </label>
            <input
              type="text"
              required
              value={identityNumber}
              onChange={(e) => setIdentityNumber(e.target.value)}
              placeholder="VD: 079090001234"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Số điện thoại đối chiếu *
            </label>
            <input
              type="tel"
              required
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="VD: 0901234567"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Lý do khám *</label>
          <input
            type="text"
            required
            maxLength={255}
            value={reasonForVisit}
            onChange={(e) => {
              setReasonForVisit(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Lý do đến khám..."
            className={`w-full rounded-xl border px-3 py-2 text-xs text-slate-800 focus:outline-none ${
              reasonForVisit.trim().toLowerCase() === 'chưa điền'
                ? 'border-amber-400 bg-amber-50/40 focus:border-amber-500'
                : 'border-slate-300 focus:border-blue-500'
            }`}
          />
          {reasonForVisit.trim().toLowerCase() === 'chưa điền' && (
            <p className="mt-1 text-[11px] font-semibold text-amber-700">
              Bệnh nhân chưa điền lý do khám khi đặt lịch — vui lòng hỏi bệnh nhân và cập nhật trước khi check-in.
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Triệu chứng kèm theo</label>
          <textarea
            rows={2}
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            placeholder="Mô tả thêm triệu chứng nếu có..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {!isFollowUp && (
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Consent sử dụng AI (không bắt buộc)
            </p>
            {aiPolicies.map((policy) => {
              const isActive = activeConsents.some((consent) => consent.policyId === policy.policyId);
              const isSelected = isActive || selectedPolicyIds.includes(policy.policyId);
              const label = policy.policyType === 'ai_assisted_analysis'
                ? 'Đồng ý phân tích lâm sàng bằng AI'
                : 'Đồng ý dùng dữ liệu để huấn luyện/cải tiến AI';
              return (
                <label key={policy.policyId} className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={isActive}
                    onChange={(event) => {
                      setSelectedPolicyIds((current) =>
                        event.target.checked
                          ? [...current, policy.policyId]
                          : current.filter((id) => id !== policy.policyId),
                      );
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    {label}
                    {isActive && (
                      <span className="ml-1 font-semibold text-emerald-700">
                        (đã ký đến {new Date(activeConsents.find((consent) => consent.policyId === policy.policyId)!.expiresAt).toLocaleDateString('vi-VN')})
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
            {aiPolicies.length === 0 && (
              <p className="text-[11px] text-slate-500">Không có consent AI cần ký.</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
            <span>{submitting ? 'Đang xử lý...' : 'Xác nhận Check-in'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
