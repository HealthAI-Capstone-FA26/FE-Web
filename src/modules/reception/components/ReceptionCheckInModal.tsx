import React, { useEffect, useState } from 'react';
import { UserCheck, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import {
  appointmentService,
  type AppointmentItem,
} from '../../../services/appointment/appointment.service';

interface ReceptionCheckInModalProps {
  isOpen: boolean;
  appointment: AppointmentItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const ReceptionCheckInModal: React.FC<ReceptionCheckInModalProps> = ({
  isOpen,
  appointment,
  onClose,
  onSuccess,
}) => {
  const isFollowUp = appointment?.appointmentType === 'follow_up';
  const [identityNumber, setIdentityNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [counterNumber, setCounterNumber] = useState('Quầy 01');
  const [reasonForVisit, setReasonForVisit] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [symptomOnsetDate, setSymptomOnsetDate] = useState('');
  const [painLevel, setPainLevel] = useState<string>('');
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && appointment) {
      setIdentityNumber('');
      setPhoneNumber('');
      setCounterNumber('Quầy 01');
      setReasonForVisit(appointment.reasonForVisit || '');
      setSymptoms('');
      setSymptomOnsetDate('');
      setPainLevel('');
      setConsentAccepted(true);
      setErrorMsg(null);
    }
  }, [isOpen, appointment]);

  if (!appointment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identityNumber.trim() || !phoneNumber.trim()) {
      setErrorMsg('Vui lòng nhập đủ Số CCCD và Số điện thoại bệnh nhân để đối chiếu.');
      return;
    }
    if (!isFollowUp && !reasonForVisit.trim()) {
      setErrorMsg('Vui lòng nhập lý do khám.');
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
              symptomOnsetDate: symptomOnsetDate || undefined,
              painLevel: painLevel !== '' ? Number(painLevel) : undefined,
              consentAccepted,
              consentSignatureType: 'checkbox_click',
            }
          : {}),
      });

      const nurseName = res?.assignedNurse?.fullName;
      const msg = isFollowUp
        ? `Đã check-in lịch tái khám ${appointment.appointmentCode} và lập hóa đơn tại quầy!`
        : nurseName
          ? `Check-in thành công ${appointment.patient?.fullName || appointment.appointmentCode}! Đã chuyển vào hàng đợi Điều dưỡng ${nurseName}.`
          : `Check-in thành công ${appointment.patient?.fullName || appointment.appointmentCode}! Đã đưa thẳng vào hàng đợi đo sinh hiệu.`;
      onSuccess(msg);
      onClose();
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
          <div>
            Bệnh nhân: <strong className="text-slate-900">{appointment.patient?.fullName || '---'}</strong>
          </div>
          <div className="text-[11px] text-slate-600">
            {isFollowUp
              ? 'Đối chiếu CCCD + SĐT để xác nhận lịch tái khám và tạo hóa đơn thu phí tại quầy.'
              : 'Đối chiếu CCCD + SĐT của người đến khám và xác nhận đồng ý chính sách để chuyển thẳng sang đo sinh hiệu.'}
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
          <label className="block text-xs font-bold text-slate-700 mb-1">Quầy tiếp nhận</label>
          <select
            value={counterNumber}
            onChange={(e) => setCounterNumber(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none bg-white"
          >
            <option value="Quầy 01">Quầy 01</option>
            <option value="Quầy 02">Quầy 02</option>
            <option value="Quầy 03">Quầy 03</option>
            <option value="Quầy 04">Quầy 04</option>
          </select>
        </div>

        {!isFollowUp && (
          <>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Lý do khám *</label>
              <input
                type="text"
                required
                maxLength={255}
                value={reasonForVisit}
                onChange={(e) => setReasonForVisit(e.target.value)}
                placeholder="Lý do đến khám..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ngày khởi phát</label>
                <input
                  type="date"
                  value={symptomOnsetDate}
                  onChange={(e) => setSymptomOnsetDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mức độ đau (0 - 10)</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={painLevel}
                  onChange={(e) => setPainLevel(e.target.value)}
                  placeholder="0 - 10"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-emerald-900 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
                Bệnh nhân đồng ý các chính sách bắt buộc (xử lý dữ liệu y tế &amp; đồng thuận khám chữa bệnh)
              </span>
            </label>
          </>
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
