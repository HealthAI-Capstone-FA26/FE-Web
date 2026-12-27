import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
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
import { formatVietnameseName } from '../../utils/name.utils';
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
  onPaymentUpdated?: (payment: PrepayQr) => void;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
  onPaymentUpdated,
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
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [isInvoiceExpired, setIsInvoiceExpired] = useState(false);
  const [hasCheckedUnpaid, setHasCheckedUnpaid] = useState(false);

  const proofStorageKey = `proof_submitted_${booking.appointmentCode}`;
  const [isProofSubmitted, setIsProofSubmitted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(proofStorageKey) === '1';
    } catch {
      return false;
    }
  });
  const [showProofForm, setShowProofForm] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofReason, setProofReason] = useState('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [proofMessage, setProofMessage] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  const isDark = variant === 'dark';
  const formattedPatientLabel = patientLabel
    ? patientLabel.replace(/^([^(]+)/, (namePart) => {
        const trailingSpace = /\s+$/.test(namePart) ? ' ' : '';
        return formatVietnameseName(namePart) + trailingSpace;
      })
    : undefined;
  const amount = payment?.amount ?? booking.invoice?.totalAmount ?? 0;
  const qrValue =
    payment?.type === 'payos'
      ? payment.qrCode || payment.checkoutUrl
      : payment?.type === 'static'
        ? payment.qrData
        : '';

  const paymentId = payment?.type === 'payos' ? payment.paymentId : undefined;
  const canCheckPayment = (enablePaymentPolling && Boolean(paymentId)) || Boolean(booking.accessToken);
  const isStaticQr = payment?.type === 'static';
  const isQrExpired = payment?.type === 'payos' && remainingSeconds === 0;
  const shouldShowProofSection =
    Boolean(booking.accessToken) && !isInvoiceExpired && (isStaticQr || isQrExpired || hasCheckedUnpaid);

  // Tự mở sẵn form upload chứng từ khi fallback sang VietQR tĩnh
  useEffect(() => {
    if (isStaticQr) {
      setShowProofForm(true);
    }
  }, [isStaticQr]);

  // Đếm ngược thời hạn mã QR PayOS (dựa trên payment.expiresAt)
  useEffect(() => {
    if (payment?.type !== 'payos' || !payment.expiresAt) {
      setRemainingSeconds(null);
      return;
    }

    const expireMs = new Date(payment.expiresAt).getTime();
    const calcRemaining = () => Math.max(0, Math.floor((expireMs - Date.now()) / 1000));

    const initial = calcRemaining();
    setRemainingSeconds(initial);
    if (initial <= 0) return;

    const timerId = setInterval(() => {
      const next = calcRemaining();
      setRemainingSeconds(next);
      if (next <= 0) {
        clearInterval(timerId);
      }
    }, 1000);

    return () => clearInterval(timerId);
  }, [payment]);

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

  // Kiểm tra 1 lần ngay khi mở/reload trang (kể cả VietQR tĩnh) để nếu lễ tân đã duyệt thì tự chuyển sang thành công ngay
  useEffect(() => {
    if (!canCheckPayment || isPaid || isInvoiceExpired) return;
    let cancelled = false;
    checkIsPaidOnce()
      .then((paid) => {
        if (!cancelled && paid) {
          try {
            localStorage.removeItem(proofStorageKey);
          } catch {}
          appointmentService.invalidateCache();
          setIsPaid(true);
          onPaymentSuccess?.();
        }
      })
      .catch(() => {
        // Bỏ qua lỗi mạng tạm thời
      });
    return () => {
      cancelled = true;
    };
  }, [canCheckPayment, isPaid, isInvoiceExpired, proofStorageKey]);

  // Polling trạng thái thanh toán định kỳ (cho cả Patient đã đăng nhập và Guest)
  // Với VietQR tĩnh: chỉ polling khi khách đã gửi ảnh chứng từ
  useEffect(() => {
    if (!canCheckPayment || isPaid || isQrExpired || isInvoiceExpired) return;
    if (isStaticQr && !isProofSubmitted) return;

    let cancelled = false;
    const pollOnce = async () => {
      try {
        const paid = await checkIsPaidOnce();
        if (!cancelled && paid) {
          try {
            localStorage.removeItem(proofStorageKey);
          } catch {}
          appointmentService.invalidateCache();
          setIsPaid(true);
          onPaymentSuccess?.();
          return true;
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời trong lúc polling
      }
      return false;
    };

    const intervalId = setInterval(async () => {
      const done = await pollOnce();
      if (done) clearInterval(intervalId);
    }, isProofSubmitted ? 8000 : 5000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [canCheckPayment, enablePaymentPolling, isPaid, isQrExpired, isInvoiceExpired, isStaticQr, isProofSubmitted, paymentId, booking.accessToken, onPaymentSuccess, proofStorageKey]);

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
        setHasCheckedUnpaid(true);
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
            {formattedPatientLabel && (
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Bệnh nhân:</span>
                <span className="font-bold text-right">{formattedPatientLabel}</span>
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
      onPaymentUpdated?.(freshQr);
      setHasCheckedUnpaid(false);
      setCheckNotice(null);
      if (freshQr.type !== 'static') {
        setShowProofForm(false);
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      const normalized = msg.toLowerCase();
      if (
        normalized.includes('30 phút') ||
        normalized.includes('quá hạn') ||
        normalized.includes('không tìm thấy lịch hẹn') ||
        normalized.includes('không tìm thấy hoá đơn') ||
        normalized.includes('không tìm thấy hóa đơn')
      ) {
        setIsInvoiceExpired(true);
        setQrError(null);
      } else {
        setQrError(msg || 'Không thể tạo lại mã QR thanh toán.');
      }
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
      try {
        localStorage.setItem(proofStorageKey, '1');
      } catch {}
      setIsProofSubmitted(true);
    } catch (err: any) {
      setProofError(err?.message || 'Không thể tải ảnh chứng từ lên. Vui lòng thử lại.');
    } finally {
      setIsUploadingProof(false);
    }
  };

  if (isProofSubmitted && !isPaid) {
    return (
      <div className={`p-5 sm:p-6 space-y-4 ${isDark ? 'text-white' : 'text-slate-800'}`}>
        <div className="text-center space-y-2">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto border ${
              isDark
                ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-300'
                : 'bg-emerald-50 border-emerald-200 text-emerald-600'
            }`}
          >
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h4 className="text-lg font-extrabold uppercase tracking-tight">
            Đã gửi ảnh chứng từ thành công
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
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-300/40">
            Đang chờ Lễ tân xác minh giao dịch
          </div>
        </div>

        {(patientLabel || doctorLabel || slotLabel) && (
          <div
            className={`space-y-1.5 text-xs p-3.5 rounded-xl border ${
              isDark ? 'bg-white/10 border-white/15 text-blue-50' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {formattedPatientLabel && (
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Bệnh nhân:</span>
                <span className="font-bold text-right">{formattedPatientLabel}</span>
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

        <div
          className={`rounded-2xl p-4 border text-xs leading-relaxed space-y-2 ${
            isDark
              ? 'bg-white text-slate-700 border-white/20'
              : 'bg-emerald-50/70 text-slate-700 border-emerald-200'
          }`}
        >
          <p className="font-bold text-emerald-800">
            Cảm ơn bạn đã gửi ảnh chứng từ chuyển khoản!
          </p>
          <p>
            Lễ tân phòng khám đang đối chiếu giao dịch và sẽ gửi <strong>thông báo kết quả xác minh</strong> (kèm giấy hẹn &amp; hóa đơn PDF nếu được duyệt) trực tiếp qua <strong>email</strong> bạn đã đăng ký.
          </p>
          <p className="text-[11px] text-slate-500">
            Bạn có thể yên tâm đóng trang này mà không ảnh hưởng đến quá trình xác minh lịch hẹn.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem(proofStorageKey);
              } catch {}
              setIsProofSubmitted(false);
              setShowProofForm(true);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors border ${
              isDark
                ? 'bg-white/10 hover:bg-white/20 text-white border-white/25'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            Gửi lại ảnh chứng từ khác
          </button>
          {onReset && (
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem(proofStorageKey);
                } catch {}
                onReset();
              }}
              className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs uppercase tracking-wider cursor-pointer transition-colors shadow-xs"
            >
              {resetLabel}
            </button>
          )}
        </div>
      </div>
    );
  }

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
        {isInvoiceExpired ? (
          <div className="py-5 px-3 space-y-3">
            <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h5 className="text-sm font-bold text-rose-700 uppercase">
                Đơn đặt lịch đã quá hạn thanh toán 30 phút
              </h5>
              <p className="text-xs text-slate-600 leading-relaxed">
                Hoá đơn thanh toán của lịch hẹn này đã hết hiệu lực và không thể tạo lại mã QR mới. Vui lòng đặt lại lịch khám mới để tiếp tục.
              </p>
            </div>
            {onReset && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
              >
                <span>{resetLabel}</span>
              </button>
            )}
          </div>
        ) : (
          <>
        {payment?.type === 'payos' && remainingSeconds !== null && (
          <div className="space-y-1.5 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                  remainingSeconds <= 120
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {isQrExpired
                    ? 'Mã QR đã hết hạn'
                    : `Mã QR hết hạn sau ${formatCountdown(remainingSeconds)}`}
                </span>
              </div>
              {payment.checkoutUrl && !isQrExpired && (
                <a
                  href={payment.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-bold transition-colors"
                >
                  <span>Mở cổng PayOS</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <p className="text-[10.5px] text-slate-500 text-center">
              Mã QR có hiệu lực 10 phút. Bạn có thể tạo lại mã QR trong vòng 30 phút kể từ lúc đặt lịch.
            </p>
          </div>
        )}

        {isStaticQr && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 text-left flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Cổng thanh toán PayOS đang gián đoạn. Vui lòng chuyển khoản đúng nội dung bên dưới và <strong>gửi ảnh chứng từ</strong> để lễ tân xác nhận lịch hẹn.
            </span>
          </div>
        )}

        {qrValue ? (
          <div className="flex flex-col items-center gap-2">
            <div className="relative inline-flex items-center justify-center">
              <div className={isQrExpired ? 'blur-sm opacity-40 select-none pointer-events-none' : ''}>
                <QRCodeSVG value={qrValue} size={176} includeMargin />
              </div>
              {isQrExpired && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/75 rounded-xl px-3 text-center">
                  <AlertCircle className="w-6 h-6 text-rose-600 mb-1" />
                  <span className="text-xs font-bold text-rose-700 leading-snug">
                    Mã QR đã hết hạn
                    <br />
                    Vui lòng tạo mã mới
                  </span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-600 font-medium">
              {payment?.type === 'payos'
                ? isQrExpired
                  ? 'Hết thời gian thanh toán của mã QR này. Bấm "Tạo lại mã QR" bên dưới để tiếp tục.'
                  : 'Quét mã QR bằng app ngân hàng để thanh toán qua PayOS'
                : 'Quét mã VietQR bằng ứng dụng ngân hàng'}
            </p>
          </div>
        ) : payment?.type === 'static' && payment.qrImage ? (
          <img src={payment.qrImage} alt="VietQR" className="w-44 h-44 mx-auto object-contain" />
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

        {!isStaticQr && (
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
            {booking.accessToken && (
              <button
                type="button"
                onClick={handleRegenerateQr}
                disabled={isRegenerating}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors ${
                  isQrExpired
                    ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                <span>{isRegenerating ? 'Đang tạo QR...' : 'Tạo lại mã QR'}</span>
              </button>
            )}
          </div>
        )}

        {qrError && <p className="text-xs text-rose-600 font-semibold">{qrError}</p>}
        {checkNotice && <p className="text-xs text-amber-700 font-semibold">{checkNotice}</p>}
          </>
        )}
      </div>

      {/* Upload chứng từ: mở sẵn cho VietQR tĩnh; ẩn ở PayOS khi QR còn hạn để tránh spam */}
      {shouldShowProofSection && (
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
              <span>
                {isStaticQr
                  ? 'Gửi ảnh chứng từ chuyển khoản để lễ tân xác nhận'
                  : 'Đã bị trừ tiền nhưng chưa thấy xác nhận? Gửi ảnh chứng từ'}
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                showProofForm ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showProofForm && (
            <form onSubmit={handleUploadProof} className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-white/10">
              {!isStaticQr && (
                <p className={`text-[10.5px] ${isDark ? 'text-amber-200/90' : 'text-amber-700'}`}>
                  Chỉ gửi ảnh chứng từ nếu tài khoản ngân hàng của bạn <strong>đã bị trừ tiền</strong>.
                </p>
              )}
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
        {isStaticQr ? (
          <>
            Sau khi chuyển khoản và gửi ảnh chứng từ, lễ tân sẽ kiểm tra, chuyển lịch hẹn sang <strong>Đã xác nhận</strong> và gửi hóa đơn PDF + giấy hẹn qua email. Khi đến phòng khám, vui lòng mang theo <strong>CCCD</strong> để lễ tân check-in, sau đó đi thẳng vào gặp <strong>Y tá</strong> để đo sinh hiệu.
          </>
        ) : (
          <>
            Sau khi thanh toán thành công, lịch hẹn sẽ tự động chuyển sang <strong>Đã xác nhận</strong> và gửi hóa đơn PDF + giấy hẹn qua email. Khi đến phòng khám, vui lòng mang theo <strong>CCCD</strong> để lễ tân check-in, sau đó đi thẳng vào gặp <strong>Y tá</strong> để đo sinh hiệu.
          </>
        )}
      </div>

      {cancelError && (
        <div className="flex items-start gap-1.5 text-xs text-rose-200 bg-rose-500/25 px-3 py-2 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{cancelError}</span>
        </div>
      )}

      {onReset && !isInvoiceExpired && (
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
