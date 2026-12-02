import React, { useState, useEffect } from 'react';
import { Calendar, Clock, AlertCircle, Loader2, CheckCircle2 } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import {
  appointmentService,
  type AppointmentItem,
  type AppointmentSlotResponse,
} from '../../../services/appointment/appointment.service';
import { getLocalDateString, isSlotPassed, formatUtcTime } from '../../../utils/booking.utils';

interface RescheduleAppointmentModalProps {
  appointment: AppointmentItem;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const RescheduleAppointmentModal: React.FC<RescheduleAppointmentModalProps> = ({
  appointment,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const today = getLocalDateString();
  const initialDate = appointment.appointmentDate
    ? appointment.appointmentDate.slice(0, 10)
    : today;

  const [newDate, setNewDate] = useState<string>(initialDate < today ? today : initialDate);
  const [slots, setSlots] = useState<AppointmentSlotResponse[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const doctorId = appointment.doctorId || appointment.doctor?.doctorId;

  useEffect(() => {
    if (!isOpen) return;
    const nextInitDate = appointment.appointmentDate
      ? appointment.appointmentDate.slice(0, 10)
      : today;
    setNewDate(nextInitDate < today ? today : nextInitDate);
    setSelectedSlotId('');
    setReason('');
    setErrorMsg(null);
  }, [isOpen, appointment.appointmentId]);

  useEffect(() => {
    if (!isOpen || !doctorId || !newDate) {
      setSlots([]);
      setSelectedSlotId('');
      return;
    }

    let cancelled = false;
    const fetchSlots = async () => {
      try {
        setLoadingSlots(true);
        setSelectedSlotId('');
        const freeSlots = await appointmentService.getFreeSlots(doctorId, newDate);
        if (!cancelled) {
          setSlots(Array.isArray(freeSlots) ? freeSlots : []);
        }
      } catch {
        if (!cancelled) {
          setSlots([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingSlots(false);
        }
      }
    };

    fetchSlots();
    return () => {
      cancelled = true;
    };
  }, [isOpen, doctorId, newDate]);

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDate) {
      setErrorMsg('Vui lòng chọn ngày hẹn mới');
      return;
    }
    if (newDate < today) {
      setErrorMsg('Ngày hẹn mới không thể trong quá khứ');
      return;
    }
    if (!selectedSlotId) {
      setErrorMsg('Vui lòng chọn khung giờ làm việc còn trống của bác sĩ');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);
      await appointmentService.rescheduleAppointment(appointment.appointmentId, {
        slotId: selectedSlotId,
        appointmentDate: newDate,
        reason: reason.trim() || 'Bệnh nhân xin đổi ngày tái khám qua cổng thông tin',
      });
      onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể đổi lịch hẹn, vui lòng thử lại sau');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentTimeDisplay = formatUtcTime(
    appointment.slot?.slotStartTime || appointment.appointmentTime
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Đổi Lịch Hẹn Tái Khám"
      subtitle={`Mã lịch hẹn: ${appointment.appointmentCode} • Bác sĩ: ${appointment.doctor?.fullName || 'Bác sĩ phụ trách'}`}
    >
      <form onSubmit={handleReschedule} className="space-y-4 text-xs font-semibold">
        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="leading-snug">{errorMsg}</div>
          </div>
        )}

        <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1">
          <div className="text-[11px] text-blue-900 font-extrabold flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>Lịch hẹn hiện tại:</span>
          </div>
          <div className="text-slate-700 text-xs font-bold pl-5">
            {new Date(appointment.appointmentDate).toLocaleDateString('vi-VN')} {currentTimeDisplay ? `• Giờ: ${currentTimeDisplay}` : ''}
          </div>
          {appointment.reasonForVisit && (
            <div className="text-[11px] text-slate-500 pl-5">
              Nội dung: {appointment.reasonForVisit}
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label className="block text-slate-700 font-bold">
            Ngày hẹn mới (*):
          </label>
          <input
            type="date"
            min={today}
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            required
            className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-slate-800 outline-none focus:border-blue-600 bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-slate-700 font-bold flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>Chọn ca / khung giờ trống của bác sĩ (*):</span>
          </label>

          {loadingSlots ? (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Đang tải lịch làm việc của bác sĩ...</span>
            </div>
          ) : slots.length === 0 ? (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-[11px]">
              Bác sĩ không có ca làm việc hoặc đã hết khung giờ trống trong ngày này. Vui lòng chọn ngày khác.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {slots.map((s) => {
                  const startStr = formatUtcTime(s.slotStartTime);
                  const endStr = formatUtcTime(s.slotEndTime);
                  const isPassed = isSlotPassed(s.slotStartTime, newDate);
                  const isSelected = selectedSlotId === s.slotId;

                  if (isPassed) {
                    return (
                      <div
                        key={s.slotId}
                        title="Khung giờ này đã qua hoặc đã hết thời gian tiếp nhận"
                        className="py-2 px-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 flex items-center justify-between cursor-not-allowed opacity-60"
                      >
                        <span className="line-through">{startStr} - {endStr}</span>
                        <span className="text-[10px] uppercase">Hết giờ</span>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={s.slotId}
                      type="button"
                      onClick={() => setSelectedSlotId(s.slotId)}
                      className={`py-2 px-2.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                      }`}
                    >
                      <span className="font-bold">{startStr} - {endStr}</span>
                      <span className={`text-[10px] ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                        ({s.capacity - s.bookedCount})
                      </span>
                    </button>
                  );
                })}
              </div>
              {slots.length > 0 && slots.every((s) => isSlotPassed(s.slotStartTime, newDate)) && (
                <p className="text-[11px] text-amber-700 italic">
                  Các khung giờ hôm nay đã kết thúc, vui lòng chọn ngày tiếp theo.
                </p>
              )}
            </>
          )}
        </div>

        <div className="space-y-1">
          <label className="block text-slate-700 font-bold">
            Lý do xin dời lịch:
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="vd: Bận công tác đột xuất, có việc gia đình..."
            className="w-full p-2.5 rounded-xl border border-slate-200 font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer border-none"
          >
            Đóng
          </button>
          <button
            type="submit"
            disabled={isSubmitting || loadingSlots || !selectedSlotId}
            className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer border-none shadow-xs disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang xử lý...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Xác Nhận Đổi Lịch</span>
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};
