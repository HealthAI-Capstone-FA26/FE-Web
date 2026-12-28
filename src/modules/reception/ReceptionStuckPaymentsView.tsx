import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Loader2,
  XCircle,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  appointmentService,
  type AppointmentSlotResponse,
  type StuckPaymentItem,
} from '../../services/appointment/appointment.service';
import { doctorService } from '../../services/doctor/doctor.service';
import { resolveAttachmentUrl } from '../../services/lab/lab-result.service';
import { getLocalDateString } from '../../utils/booking.utils';

function formatAppointmentDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getStatusLabel(status?: string): string {
  switch (status) {
    case 'pending':
      return 'Chờ xác nhận';
    case 'confirmed':
      return 'Đã xác nhận';
    case 'checked_in':
      return 'Đã check-in';
    case 'completed':
      return 'Hoàn thành';
    case 'cancelled':
      return 'Đã hủy';
    case 'no_show':
      return 'Vắng mặt';
    default:
      return status || 'Chờ xử lý';
  }
}

export const ReceptionStuckPaymentsView: React.FC = () => {
  const [items, setItems] = useState<StuckPaymentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Confirm original slot modal state
  const [confirmItem, setConfirmItem] = useState<StuckPaymentItem | null>(null);

  // Change slot modal state
  const [changeSlotItem, setChangeSlotItem] = useState<StuckPaymentItem | null>(null);
  const [newDate, setNewDate] = useState<string>(getLocalDateString());
  const [availableSlots, setAvailableSlots] = useState<AppointmentSlotResponse[]>([]);
  const [selectedNewSlotId, setSelectedNewSlotId] = useState<string>('');
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Reject modal state
  const [rejectItem, setRejectItem] = useState<StuckPaymentItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await appointmentService.listStuckPayments();
      setItems(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err?.message || 'Không thể tải danh sách thanh toán kẹt', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  useWorkspaceRefresh(() => {
    void fetchItems();
  });

  useEffect(() => {
    if (!changeSlotItem || !newDate) {
      setAvailableSlots([]);
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedNewSlotId('');

    const loadSlots = async () => {
      try {
        if (changeSlotItem.doctor?.doctorId) {
          const res = await appointmentService.getFreeSlots(changeSlotItem.doctor.doctorId, newDate);
          if (!cancelled) setAvailableSlots(Array.isArray(res) ? res : []);
        } else {
          const docs = await doctorService.getDoctors();
          const doctorIds = (Array.isArray(docs) ? docs : [])
            .map((d) => d.doctorId)
            .filter(Boolean);
          const res = await appointmentService.getAggregatedFreeSlots(doctorIds, newDate);
          if (!cancelled) setAvailableSlots(Array.isArray(res) ? res : []);
        }
      } catch {
        if (!cancelled) setAvailableSlots([]);
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    };

    void loadSlots();
    return () => {
      cancelled = true;
    };
  }, [changeSlotItem, newDate]);

  const handleConfirmOriginalSubmit = async () => {
    if (!confirmItem) return;
    setProcessingId(confirmItem.appointmentId);
    try {
      await appointmentService.confirmStuckPayment(confirmItem.appointmentId);
      showToast(`Đã xác nhận thanh toán và giữ chỗ cho ${confirmItem.appointmentCode}!`);
      setConfirmItem(null);
      fetchItems();
    } catch (err: any) {
      showToast(err?.message || 'Không thể xác nhận slot cũ (có thể đã đầy hoặc quá giờ)', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleChangeSlotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeSlotItem || !selectedNewSlotId) return;
    setProcessingId(changeSlotItem.appointmentId);
    try {
      await appointmentService.changeStuckPaymentSlot(changeSlotItem.appointmentId, selectedNewSlotId);
      showToast(`Đã đổi slot mới và xác nhận lịch hẹn ${changeSlotItem.appointmentCode}!`);
      setChangeSlotItem(null);
      fetchItems();
    } catch (err: any) {
      showToast(err?.message || 'Không thể đổi slot và xác nhận thanh toán', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectItem || !rejectReason.trim()) return;
    setProcessingId(rejectItem.appointmentId);
    try {
      await appointmentService.rejectStuckPayment(rejectItem.appointmentId, rejectReason.trim());
      showToast(`Đã từ chối chứng từ của lịch hẹn ${rejectItem.appointmentCode}`);
      setRejectItem(null);
      setRejectReason('');
      fetchItems();
    } catch (err: any) {
      showToast(err?.message || 'Không thể từ chối chứng từ', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-bold text-white flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{toast.message}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Danh sách lịch online kẹt thanh toán chờ duyệt ({items.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Gồm các lịch đã upload ảnh chứng từ chuyển khoản hoặc đã ghi nhận thanh toán nhưng chưa giữ chỗ.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span>Đang tải danh sách thanh toán kẹt...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Hiện không có lịch hẹn nào bị kẹt thanh toán chờ duyệt.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {items.map((item) => {
            const isBusy = processingId === item.appointmentId;
            const proofUrl = item.paymentProofUrl ? resolveAttachmentUrl(item.paymentProofUrl) : null;
            const invoice = item.invoices?.[0];

            return (
              <div
                key={item.appointmentId}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200">
                      {item.appointmentCode}
                    </span>
                    <span className="font-bold text-slate-900">
                      {item.patient?.fullName || 'Khách vãng lai'}
                    </span>
                    {item.patient?.phoneNumber && (
                      <span className="text-slate-500">• {item.patient.phoneNumber}</span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      {getStatusLabel(item.status)}
                    </span>
                  </div>

                  <div className="text-slate-600">
                    Bác sĩ: <strong>{item.doctor?.fullName || 'Hệ thống tự điều phối'}</strong>
                    {formatAppointmentDate(item.slot?.slotStartTime || item.appointmentDate) && (
                      <>
                        {' • '}Ngày khám:{' '}
                        <strong>
                          {formatAppointmentDate(item.slot?.slotStartTime || item.appointmentDate)}
                        </strong>
                      </>
                    )}
                    {item.slot && (
                      <>
                        {' • '}Slot:{' '}
                        <strong>
                          {new Date(item.slot.slotStartTime).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'UTC',
                          })}{' '}
                          -{' '}
                          {new Date(item.slot.slotEndTime).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'UTC',
                          })}
                        </strong>
                      </>
                    )}
                    {invoice?.totalAmount != null && (
                      <>
                        {' • '}Số tiền:{' '}
                        <strong className="text-emerald-700">
                          {Number(invoice.totalAmount).toLocaleString('vi-VN')} đ
                        </strong>
                      </>
                    )}
                  </div>

                  {item.paymentProofNote && (
                    <div className="text-[11px] text-slate-600 italic">
                      Ghi chú khách: "{item.paymentProofNote}"
                    </div>
                  )}

                  {proofUrl && (
                    <div>
                      <a
                        href={proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Xem ảnh chứng từ chuyển khoản</span>
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmItem(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Xác nhận giữ slot</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setChangeSlotItem(item);
                      setNewDate(getLocalDateString());
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Đổi slot &amp; Duyệt</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setRejectItem(item);
                      setRejectReason('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Từ chối</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal xác nhận duyệt & giữ slot cũ */}
      <Modal
        isOpen={!!confirmItem}
        onClose={() => processingId !== confirmItem?.appointmentId && setConfirmItem(null)}
        title={`Xác nhận duyệt thanh toán • ${confirmItem?.appointmentCode || ''}`}
        subtitle="Kiểm tra kỹ thông tin chuyển khoản trước khi duyệt và giữ chỗ cho bệnh nhân."
      >
        {confirmItem && (
          <div className="space-y-4 text-xs">
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Bệnh nhân:</span>
                <strong className="text-slate-900">
                  {confirmItem.patient?.fullName || 'Khách vãng lai'}
                  {confirmItem.patient?.phoneNumber ? ` (${confirmItem.patient.phoneNumber})` : ''}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Bác sĩ:</span>
                <strong className="text-slate-900">
                  {confirmItem.doctor?.fullName || 'Hệ thống tự điều phối'}
                </strong>
              </div>
              {formatAppointmentDate(confirmItem.slot?.slotStartTime || confirmItem.appointmentDate) && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Ngày khám:</span>
                  <strong className="text-slate-900">
                    {formatAppointmentDate(confirmItem.slot?.slotStartTime || confirmItem.appointmentDate)}
                  </strong>
                </div>
              )}
              {confirmItem.slot && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Khung giờ giữ chỗ:</span>
                  <strong className="text-blue-700 font-mono">
                    {new Date(confirmItem.slot.slotStartTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}{' '}
                    -{' '}
                    {new Date(confirmItem.slot.slotEndTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}
                  </strong>
                </div>
              )}
              {confirmItem.invoices?.[0]?.totalAmount != null && (
                <div className="flex justify-between gap-3 pt-1.5 border-t border-emerald-200/70">
                  <span className="text-slate-600 font-semibold">Số tiền xác nhận:</span>
                  <strong className="text-emerald-700 text-sm">
                    {Number(confirmItem.invoices[0].totalAmount).toLocaleString('vi-VN')} đ
                  </strong>
                </div>
              )}
            </div>

            {confirmItem.paymentProofUrl && (
              <a
                href={resolveAttachmentUrl(confirmItem.paymentProofUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở ảnh chứng từ chuyển khoản</span>
              </a>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={processingId === confirmItem.appointmentId}
                onClick={() => setConfirmItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={processingId === confirmItem.appointmentId}
                onClick={handleConfirmOriginalSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {processingId === confirmItem.appointmentId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Xác nhận giữ slot</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal đổi slot */}
      <Modal
        isOpen={!!changeSlotItem}
        onClose={() => setChangeSlotItem(null)}
        title={`Đổi slot & Xác nhận • ${changeSlotItem?.appointmentCode || ''}`}
      >
        <form onSubmit={handleChangeSlotSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Chọn ngày khám mới</label>
            <input
              type="date"
              min={getLocalDateString()}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Chọn khung giờ còn trống</label>
            {loadingSlots ? (
              <p className="text-xs text-slate-500">Đang tải khung giờ trống...</p>
            ) : availableSlots.length === 0 ? (
              <p className="text-xs text-amber-700">Không có khung giờ trống cho ngày này.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {availableSlots.map((slot) => (
                  <button
                    key={slot.slotId}
                    type="button"
                    onClick={() => setSelectedNewSlotId(slot.slotId)}
                    className={`p-2.5 rounded-xl border text-xs font-bold cursor-pointer text-left ${
                      selectedNewSlotId === slot.slotId
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {new Date(slot.slotStartTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}{' '}
                    -{' '}
                    {new Date(slot.slotEndTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}
                    <span className="block text-[10px] opacity-80">
                      Còn {Math.max(0, (slot.capacity || 0) - (slot.bookedCount || 0))} chỗ
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setChangeSlotItem(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={!selectedNewSlotId || processingId === changeSlotItem?.appointmentId}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Xác nhận đổi slot
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal từ chối */}
      <Modal
        isOpen={!!rejectItem}
        onClose={() => setRejectItem(null)}
        title={`Từ chối chứng từ • ${rejectItem?.appointmentCode || ''}`}
      >
        <form onSubmit={handleRejectSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Lý do từ chối *</label>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ví dụ: Ảnh chứng từ mờ, không thấy mã giao dịch hoặc sai số tiền..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectItem(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={!rejectReason.trim() || processingId === rejectItem?.appointmentId}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Xác nhận từ chối
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
