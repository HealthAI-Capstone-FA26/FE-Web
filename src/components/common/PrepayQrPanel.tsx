import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  Upload,
  AlertCircle,
  XCircle,
} from 'lucide-react';
import {
  appointmentService,
  type OnlineBookingResponse,
  type PrepayQr,
} from '../../services/appointment/appointment.service';
import { paymentTransactionService } from '../../services/payment/payment-transaction.service';
import { Modal } from './Modal';

interface PrepayQrPanelProps {
  booking: OnlineBookingResponse;
  patientLabel?: string;
  doctorLabel?: string;
  slotLabel?: string;
  onReset?: () => void;
  resetLabel?: string;
  variant?: 'dark' | 'light';
  enablePaymentPolling?: boolean;
  onPaymentSuccess?: () => void;
  onCancelSuccess?: () => void;
}

export const PrepayQrPanel: React.FC<PrepayQrPanelProps> = ({
  booking,
  patientLabel,
  doctorLabel,
  slotLabel,
  onReset,
  resetLabel = 'Đặt lịch khám mới',
  variant = 'dark',
  enablePaymentPolling = false,
  onPaymentSuccess,
  onCancelSuccess,
}) => {
  const [payment, setPayment] = useState<PrepayQr | null>(booking.payment ?? null);
  const [isPaid, setIsPaid] = useState(false);
  const [isCheckingPayment, setIsCheckingPayment] = useState(false);
  const [checkNotice, setCheckNotice] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const [showProofForm, setShowProofForm] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofReason, setProofReason] = useState('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [proofMessage, setProofMessage] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  const isDark = variant === 'dark';
  const amount = payment?.amount ?? booking.invoice?.totalAmount ?? 0;
  const qrValue =
    payment?.type === 'payos'
      ? payment.qrCode || payment.checkoutUrl
      : payment?.type === 'static'
        ? payment.qrData
        : '';

  const paymentId = payment?.type === 'payos' ? payment.paymentId : undefined;
  const canCheckPayment = (enablePaymentPolling && Boolean(paymentId)) || Boolean(booking.accessToken);

  // Kiểm tra thanh toán dùng chung cho cả Patient (GET /payments/:id) và Guest (POST /appointments/guest/payment-status)
  const checkIsPaidOnce = async (): Promise<boolean> => {
    if (enablePaymentPolling && paymentId) {
      const res = await paymentTransactionService.getById(paymentId);
      return res.status === 'success';
    }
    if (booking.accessToken) {
      const res = await appointmentService.guestGetPaymentStatus(booking.accessToken);
      return Boolean(res.paid);
    }
    return false;
  };

  // Polling trạng thái thanh toán mỗi 5 giây (cho cả Patient đã đăng nhập và Guest)
  useEffect(() => {
    if (!canCheckPayment || isPaid) return;

    let cancelled = false;
    const intervalId = setInterval(async () => {
      try {
        const paid = await checkIsPaidOnce();
        if (!cancelled && paid) {
          clearInterval(intervalId);
          appointmentService.invalidateCache();
          setIsPaid(true);
          onPaymentSuccess?.();
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời trong lúc polling
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [canCheckPayment, enablePaymentPolling, isPaid, paymentId, booking.accessToken, onPaymentSuccess]);

  const handleCheckPaymentNow = async () => {
    if (!canCheckPayment) return;
    setIsCheckingPayment(true);
    setCheckNotice(null);
    try {
      const paid = await checkIsPaidOnce();
      if (paid) {
        appointmentService.invalidateCache();
        setIsPaid(true);
        onPaymentSuccess?.();
      } else {
        setCheckNotice('Chưa nhận được xác nhận từ PayOS. Vui lòng đợi vài giây rồi thử lại.');
      }
    } catch (err: any) {
      setCheckNotice(err?.message || 'Không thể kiểm tra trạng thái thanh toán.');
    } finally {
      setIsCheckingPayment(false);
    }
  };

  const handleCancelAndReset = async () => {
    setIsCancelling(true);
    setCancelError(null);
    try {
      await appointmentService.cancelAppointment(
        booking.appointmentId,
        'Bệnh nhân hủy trước khi thanh toán để đặt lịch khác',
      );
      setShowCancelModal(false);
      onCancelSuccess?.();
      onReset?.();
    } catch (err: any) {
      setCancelError(err?.message || 'Không thể hủy lịch hẹn. Vui lòng thử lại.');
    } finally {
      setIsCancelling(false);
    }
  };

  if (isPaid) {
    return (
      <div className={`p-6 sm:p-8 space-y-5 text-center ${isDark ? 'text-white' : 'text-slate-800'}`}>
        <div
          className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto border ${
            isDark ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-600'
          }`}
        >
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1">
          <h4 className="text-xl font-bold uppercase tracking-tight">
            Thanh toán &amp; Đặt lịch thành công
          </h4>
          <p className={`text-xs ${isDark ? 'text-blue-100' : 'text-slate-600'}`}>
            Mã lịch hẹn đã được giữ chỗ chính thức:{' '}
            <strong className={`font-mono text-base ${isDark ? 'text-yellow-300' : 'text-blue-700'}`}>
              {booking.appointmentCode}
            </strong>
          </p>
        </div>

        {(patientLabel || doctorLabel || slotLabel) && (
          <div
            className={`space-y-1.5 text-left text-xs p-4 rounded-2xl border ${
              isDark ? 'bg-white/10 border-white/15 text-blue-50' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {patientLabel && (
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Bệnh nhân:</span>
                <span className="font-bold text-right">{patientLabel}</span>
              </div>
            )}
            {doctorLabel && (
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Bác sĩ:</span>
                <span className="font-bold text-right">{doctorLabel}</span>
              </div>
            )}
            {slotLabel && (
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Khung giờ:</span>
                <span className="font-bold text-right">{slotLabel}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 pt-1 border-t border-white/10">
              <span className="opacity-75">Trạng thái:</span>
              <span className={`font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                Đã thanh toán • Đã giữ chỗ
              </span>
            </div>
          </div>
        )}

        <div
          className={`text-[11px] rounded-xl p-3 border text-left ${
            isDark ? 'bg-black/15 border-white/10 text-blue-100' : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          Hệ thống đã gửi hóa đơn PDF và giấy hẹn qua email. Khi đến khám, vui lòng có mặt trước 15 phút và mang theo <strong>CCCD</strong> để lễ tân check-in vào thẳng hàng đợi đo sinh hiệu.
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className={`px-6 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider cursor-pointer transition-all ${
              isDark
                ? 'bg-white text-blue-900 hover:bg-yellow-400 hover:text-blue-950'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {resetLabel}
          </button>
        )}
      </div>
    );
  }

  const handleRegenerateQr = async () => {
    if (!booking.accessToken) return;
    setIsRegenerating(true);
    setQrError(null);
    try {
      const freshQr = await appointmentService.guestRegeneratePaymentQr(booking.accessToken);
      setPayment(freshQr);
    } catch (err: any) {
      setQrError(err?.message || 'Không thể tạo lại mã QR thanh toán.');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking.accessToken || !proofFile) return;
    setIsUploadingProof(true);
    setProofError(null);
    setProofMessage(null);
    try {
      await appointmentService.guestUploadPaymentProof(booking.accessToken, proofFile, proofReason);
      setProofMessage('Đã gửi ảnh chứng từ chuyển khoản! Lễ tân sẽ kiểm tra và xác nhận lịch hẹn cho bạn.');
      setProofFile(null);
      setProofReason('');
    } catch (err: any) {
      setProofError(err?.message || 'Không thể tải ảnh chứng từ lên. Vui lòng thử lại.');
    } finally {
      setIsUploadingProof(false);
    }
  };

  return (
    <div className={`p-5 sm:p-6 space-y-4 ${isDark ? 'text-white' : 'text-slate-800'}`}>
      <div className="text-center space-y-1.5">
        <div
          className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto border ${
            isDark ? 'bg-white/10 border-white/20 text-yellow-400' : 'bg-blue-50 border-blue-200 text-blue-600'
          }`}
        >
          <QrCode className="w-6 h-6" />
        </div>
        <h4 className="text-lg font-bold uppercase tracking-tight">
          Thanh toán để giữ chỗ lịch hẹn
        </h4>
        <p className={`text-xs ${isDark ? 'text-blue-100' : 'text-slate-600'}`}>
          Mã lịch hẹn:{' '}
          <strong className={`font-mono text-sm ${isDark ? 'text-yellow-300' : 'text-blue-700'}`}>
            {booking.appointmentCode}
          </strong>
          {booking.invoice?.invoiceCode && (
            <>
              {' • '}Hóa đơn: <strong className="font-mono">{booking.invoice.invoiceCode}</strong>
            </>
          )}
        </p>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-400/20 text-amber-300 border border-amber-300/40">
          Chờ thanh toán (chưa giữ chỗ cho tới khi giao dịch thành công)
        </div>
      </div>

      {(patientLabel || doctorLabel || slotLabel) && (
        <div
          className={`space-y-1.5 text-xs p-3.5 rounded-xl border ${
            isDark ? 'bg-white/10 border-white/15 text-blue-50' : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {patientLabel && (
            <div className="flex justify-between gap-2">
              <span className="opacity-75">Bệnh nhân:</span>
              <span className="font-bold text-right">{patientLabel}</span>
            </div>
          )}
          {doctorLabel && (
            <div className="flex justify-between gap-2">
              <span className="opacity-75">Bác sĩ:</span>
              <span className="font-bold text-right">{doctorLabel}</span>
            </div>
          )}
          {slotLabel && (
            <div className="flex justify-between gap-2">
              <span className="opacity-75">Khung giờ:</span>
              <span className="font-bold text-right">{slotLabel}</span>
            </div>
          )}
          <div className="flex justify-between gap-2 pt-1 border-t border-white/10">
            <span className="opacity-75">Số tiền thanh toán:</span>
            <span className={`font-black text-sm ${isDark ? 'text-yellow-300' : 'text-emerald-700'}`}>
              {Number(amount).toLocaleString('vi-VN')} đ
            </span>
          </div>
        </div>
      )}

      {/* Khu vực mã QR */}
      <div
        className={`rounded-2xl p-4 border text-center space-y-3 ${
          isDark ? 'bg-white text-slate-800 border-white/20' : 'bg-white border-slate-200'
        }`}
      >
        {qrValue ? (
          <div className="flex flex-col items-center gap-2">
            <QRCodeSVG value={qrValue} size={176} includeMargin />
            <p className="text-[11px] text-slate-600 font-medium">
              {payment?.type === 'payos'
                ? 'Quét mã QR bằng app ngân hàng để thanh toán qua PayOS'
                : 'Quét mã VietQR bằng app ngân hàng (QR tĩnh)'}
            </p>
          </div>
        ) : payment?.type === 'static' && payment.qrImageDataUrl ? (
          <img src={payment.qrImageDataUrl} alt="VietQR" className="w-44 h-44 mx-auto object-contain" />
        ) : (
          <div className="py-4 text-xs text-amber-700 bg-amber-50 rounded-xl px-3">
            Chưa tạo được mã QR ngay lúc này. Bạn có thể bấm "Tạo lại mã QR" bên dưới.
          </div>
        )}

        {payment && (
          <div className="text-[11px] text-slate-600 bg-slate-50 rounded-xl p-2.5 text-left space-y-1">
            {payment.accountNumber && (
              <div className="flex justify-between">
                <span>Số tài khoản:</span>
                <strong className="font-mono text-slate-800">{payment.accountNumber}</strong>
              </div>
            )}
            {payment.accountName && (
              <div className="flex justify-between">
                <span>Chủ tài khoản:</span>
                <strong className="text-slate-800">{payment.accountName}</strong>
              </div>
            )}
            <div className="flex justify-between">
              <span>Nội dung CK:</span>
              <strong className="font-mono text-blue-700">{payment.description}</strong>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2">
          {canCheckPayment && (
            <button
              type="button"
              onClick={handleCheckPaymentNow}
              disabled={isCheckingPayment}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isCheckingPayment ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isCheckingPayment ? 'Đang kiểm tra...' : 'Kiểm tra thanh toán ngay'}</span>
            </button>
          )}
          {payment?.type === 'payos' && payment.checkoutUrl && (
            <a
              href={payment.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              <span>Mở cổng PayOS</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {booking.accessToken && (
            <button
              type="button"
              onClick={handleRegenerateQr}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50 border border-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
              <span>{isRegenerating ? 'Đang tạo QR...' : 'Tạo lại mã QR'}</span>
            </button>
          )}
        </div>

        {qrError && <p className="text-xs text-rose-600 font-semibold">{qrError}</p>}
        {checkNotice && <p className="text-xs text-amber-700 font-semibold">{checkNotice}</p>}
      </div>

      {/* Upload chứng từ khi thanh toán kẹt (thu gọn mặc định) */}
      {booking.accessToken && (
        <div
          className={`rounded-2xl border text-left overflow-hidden ${
            isDark ? 'bg-black/20 border-white/15' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowProofForm((prev) => !prev)}
            className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer bg-transparent border-none text-inherit"
          >
            <span className="flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Đã chuyển khoản nhưng chưa thấy xác nhận? Gửi ảnh chứng từ</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                showProofForm ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showProofForm && (
            <form onSubmit={handleUploadProof} className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-white/10">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                className="block w-full text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-amber-400 file:text-slate-900 cursor-pointer"
              />

              <input
                type="text"
                maxLength={500}
                value={proofReason}
                onChange={(e) => setProofReason(e.target.value)}
                placeholder="Ghi chú thêm (VD: đã CK lúc 10:15, ngân hàng ACB...)"
                className="w-full px-3 py-1.5 rounded-lg text-xs text-slate-800 bg-white border border-slate-200 outline-none"
              />

              {proofMessage && (
                <div className="flex items-start gap-1.5 text-[11px] text-emerald-300 bg-emerald-500/20 px-2.5 py-1.5 rounded-lg">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{proofMessage}</span>
                </div>
              )}
              {proofError && (
                <div className="flex items-start gap-1.5 text-[11px] text-rose-200 bg-rose-500/25 px-2.5 py-1.5 rounded-lg">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{proofError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!proofFile || isUploadingProof}
                className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isUploadingProof ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{isUploadingProof ? 'Đang tải chứng từ...' : 'Gửi ảnh chứng từ cho lễ tân'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      <div
        className={`text-[11px] rounded-xl p-3 border ${
          isDark ? 'bg-black/15 border-white/10 text-blue-100' : 'bg-blue-50 border-blue-200 text-blue-800'
        }`}
      >
        Sau khi thanh toán thành công, lịch hẹn sẽ tự động chuyển sang <strong>Đã xác nhận</strong> và gửi hóa đơn PDF + giấy hẹn qua email. Khi đến phòng khám, vui lòng mang theo <strong>CCCD</strong> để lễ tân check-in vào thẳng phòng đo sinh hiệu.
      </div>

      {cancelError && (
        <div className="flex items-start gap-1.5 text-xs text-rose-200 bg-rose-500/25 px-3 py-2 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{cancelError}</span>
        </div>
      )}

      {onReset && (
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {enablePaymentPolling && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setShowCancelModal(true);
              }}
              disabled={isCancelling}
              className="px-5 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider cursor-pointer transition-all bg-rose-500/90 hover:bg-rose-500 text-white disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {isCancelling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>{isCancelling ? 'Đang hủy...' : 'Hủy lịch & Đặt lại'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            disabled={isCancelling}
            className={`px-6 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider cursor-pointer transition-all disabled:opacity-50 ${
              isDark
                ? 'bg-white text-blue-900 hover:bg-yellow-400 hover:text-blue-950'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {resetLabel}
          </button>
        </div>
      )}

      <Modal
        isOpen={showCancelModal}
        onClose={() => !isCancelling && setShowCancelModal(false)}
        title="Xác nhận hủy lịch hẹn"
      >
        <div className="space-y-4 text-slate-700">
          <p className="text-xs leading-relaxed">
            Bạn có chắc chắn muốn hủy lịch hẹn{' '}
            <strong className="font-mono text-slate-900">{booking.appointmentCode}</strong> để quay lại đặt lịch khám mới không?
          </p>

          {cancelError && (
            <div className="flex items-start gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cancelError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isCancelling}
              onClick={() => setShowCancelModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Giữ lại lịch
            </button>
            <button
              type="button"
              disabled={isCancelling}
              onClick={handleCancelAndReset}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {isCancelling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>{isCancelling ? 'Đang hủy...' : 'Xác nhận hủy & Đặt lại'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
