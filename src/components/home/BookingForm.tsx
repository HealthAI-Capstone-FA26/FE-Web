import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar as CalendarIcon,
  User,
  Check,
  ShieldAlert,
  ChevronDown,
  Stethoscope,
  Building2,
  Clock,
  Sparkles,
  Loader2,
  ShieldCheck,
  Mail,
  Phone,
  CreditCard,
  KeyRound,
  RefreshCw,
  Plus,
  X,
  AlertCircle,
} from 'lucide-react';
import { doctorService, type DepartmentResponse, type DoctorResponse } from '../../services/doctor/doctor.service';
import {
  appointmentService,
  type AppointmentSlotResponse,
  type OnlineBookingResponse,
  type PrepayQr,
} from '../../services/appointment/appointment.service';
import { formatVietnameseName } from '../../utils/name.utils';
import { PrepayQrPanel } from '../common/PrepayQrPanel';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getLocalDateString, isSlotPassed } from '../../utils/booking.utils';

const PENDING_BOOKING_STORAGE_KEY = 'guest_pending_booking';
const PENDING_BOOKING_TTL_MS = 30 * 60 * 1000;

interface SavedPendingBooking {
  booking: OnlineBookingResponse;
  createdAt: number;
  labels: {
    patientLabel: string;
    doctorLabel: string;
    slotLabel: string;
  };
}

function readSavedPendingBooking(): SavedPendingBooking | null {
  try {
    const raw = localStorage.getItem(PENDING_BOOKING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPendingBooking;
    if (!parsed?.booking?.appointmentId || !parsed?.createdAt) {
      localStorage.removeItem(PENDING_BOOKING_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.createdAt >= PENDING_BOOKING_TTL_MS) {
      localStorage.removeItem(PENDING_BOOKING_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    localStorage.removeItem(PENDING_BOOKING_STORAGE_KEY);
    return null;
  }
}

function clearSavedPendingBooking(): void {
  try {
    localStorage.removeItem(PENDING_BOOKING_STORAGE_KEY);
  } catch {
    // Bỏ qua lỗi storage (vd: private mode)
  }
}

export const BookingForm = () => {
  const location = useLocation();
  const { isLoggedIn, user } = useAuth();
  const stateDoctorId = (location.state as any)?.doctorId;
  const stateDeptId = (location.state as any)?.departmentId;

  // Dynamic API Lists
  const [departments, setDepartments] = useState<DepartmentResponse[]>([]);
  const [filteredDoctors, setFilteredDoctors] = useState<DoctorResponse[]>([]);
  const [slots, setSlots] = useState<AppointmentSlotResponse[]>([]);

  // Selection State
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return getLocalDateString(tomorrow);
  });
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [reasonForVisit, setReasonForVisit] = useState<string>('');

  // Guest Patient Info State (No login required)
  const [fullName, setFullName] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [identityNumber, setIdentityNumber] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [dateOfBirth, setDateOfBirth] = useState<string>('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');

  // Step State: form -> otp -> payment (QR prepay)
  const [step, setStep] = useState<'form' | 'otp' | 'payment'>('form');

  // Guest Email OTP State
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpCode = otpDigits.join('');
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [otpTargetEmail, setOtpTargetEmail] = useState<string>('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState<boolean>(false);
  const [isResendingOtp, setIsResendingOtp] = useState<boolean>(false);
  const [resendCooldown, setResendCooldown] = useState<number>(0);

  // Loading & Error States
  const [loadingInit, setLoadingInit] = useState<boolean>(true);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [createdBooking, setCreatedBooking] = useState<OnlineBookingResponse | null>(null);
  const [savedLabels, setSavedLabels] = useState<SavedPendingBooking['labels'] | null>(null);

  // Tự động focus vào ô OTP đầu tiên khi chuyển sang bước nhập OTP
  useEffect(() => {
    if (step === 'otp') {
      const timer = setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
      return () => clearTimeout(timer);
    }
  }, [step]);

  // Đếm ngược thời gian chờ gửi lại OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Khôi phục phiên thanh toán Guest nếu lỡ F5 hoặc đóng tab mở lại trong vòng 30 phút
  useEffect(() => {
    const saved = readSavedPendingBooking();
    if (saved) {
      setCreatedBooking(saved.booking);
      setSavedLabels(saved.labels);
      setStep('payment');
    }
  }, []);



  // 1. Fetch Doctors directly (Cardiology clinic)
  useEffect(() => {
    const fetchInit = async () => {
      try {
        setLoadingInit(true);
        const docList = await doctorService.getDoctors();
        const activeDocs = Array.isArray(docList) ? docList.filter((d) => d.isActive) : [];
        setFilteredDoctors(activeDocs);

        if (activeDocs.length > 0) {
          if (stateDoctorId && activeDocs.some((d) => d.doctorId === stateDoctorId)) {
            setSelectedDoctorId(stateDoctorId);
          } else {
            setSelectedDoctorId('');
          }
        } else {
          setSelectedDoctorId('');
          setSlots([]);
          setSelectedSlotId('');
        }
      } catch (err) {
        console.error('Failed to load doctors for booking form:', err);
      } finally {
        setLoadingInit(false);
      }
    };
    fetchInit();
  }, [stateDoctorId]);

  // Cuộn mượt tới form nếu được chuyển hướng từ trang Chuyên gia
  useEffect(() => {
    if (stateDoctorId || stateDeptId) {
      const timer = setTimeout(() => {
        const el = document.getElementById('booking-form-section');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [stateDoctorId, stateDeptId]);



  const loadSlotsForSelection = useCallback(
    async (doctorId: string, date: string, docs: DoctorResponse[]) => {
      if (!date || (!doctorId && docs.length === 0)) {
        return [] as AppointmentSlotResponse[];
      }
      if (doctorId) {
        const freeSlots = await appointmentService.getFreeSlots(doctorId, date);
        return Array.isArray(freeSlots) ? freeSlots : [];
      }
      return appointmentService.getAggregatedFreeSlots(
        docs.map((d) => d.doctorId),
        date,
      );
    },
    [],
  );

  // Load free slots when doctor, date, or active doctor list changes
  useEffect(() => {
    if (!selectedDate || (!selectedDoctorId && filteredDoctors.length === 0)) {
      setSlots([]);
      setSelectedSlotId('');
      return;
    }

    let cancelled = false;
    const fetchSlots = async () => {
      try {
        setLoadingSlots(true);
        setSelectedSlotId('');
        const freeSlots = await loadSlotsForSelection(selectedDoctorId, selectedDate, filteredDoctors);
        if (!cancelled) {
          setSlots(freeSlots);
        }
      } catch (err) {
        if (!cancelled) {
          setSlots([]);
          setSelectedSlotId('');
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
  }, [selectedDoctorId, selectedDate, filteredDoctors, loadSlotsForSelection]);

  // Form Validation
  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};

    if (!fullName.trim()) newErrors.fullName = 'Vui lòng nhập họ và tên';
    if (!identityNumber.trim()) {
      newErrors.identityNumber = 'Vui lòng nhập số CCCD/CMND';
    } else if (!/^[0-9A-Za-z]{9,20}$/.test(identityNumber.trim())) {
      newErrors.identityNumber = 'Số CCCD/CMND không hợp lệ (9-20 ký tự)';
    }
    if (!dateOfBirth) {
      newErrors.dateOfBirth = 'Vui lòng chọn ngày sinh';
    } else if (dateOfBirth > getLocalDateString()) {
      newErrors.dateOfBirth = 'Ngày sinh không được ở tương lai';
    }
    if (!phoneNumber.trim()) {
      newErrors.phoneNumber = 'Vui lòng nhập số điện thoại';
    } else if (!/^(0|\+84)[0-9]{8,10}$/.test(phoneNumber.trim())) {
      newErrors.phoneNumber = 'Số điện thoại không đúng định dạng Việt Nam';
    }

    if (!email.trim()) {
      newErrors.email = 'Vui lòng nhập địa chỉ email để nhận mã OTP, hóa đơn và giấy hẹn';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      newErrors.email = 'Địa chỉ email không đúng định dạng';
    }

    if (!selectedSlotId) {
      newErrors.selectedSlotId = 'Vui lòng chọn khung giờ khám còn trống';
    } else {
      const chosen = slots.find((s) => s.slotId === selectedSlotId);
      if (!chosen || isSlotPassed(chosen.slotStartTime, selectedDate)) {
        newErrors.selectedSlotId = 'Khung giờ bạn chọn đã kết thúc, vui lòng chọn khung giờ khác';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const resetOtpDigits = () => setOtpDigits(['', '', '', '', '', '']);

  const handleOtpDigitChange = (index: number, rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '');
    if (otpError) setOtpError(null);

    if (!digits) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      if (digits.length === 1) {
        next[index] = digits;
      } else {
        for (let i = 0; i < digits.length && index + i < 6; i++) {
          next[index + i] = digits[i];
        }
      }
      return next;
    });

    const nextIndex = Math.min(index + digits.length, 5);
    otpInputRefs.current[nextIndex]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    if (otpError) setOtpError(null);

    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    otpInputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const buildGuestBookingPayload = () => ({
    fullName: fullName.trim(),
    phoneNumber: phoneNumber.trim(),
    identityNumber: identityNumber.trim(),
    email: email.trim(),
    dateOfBirth,
    gender,
    ...(selectedDoctorId ? { doctorId: selectedDoctorId } : {}),
    slotId: selectedSlotId,
    reasonForVisit: reasonForVisit.trim() || 'Chưa điền',
    priority: 'normal' as const,
  });

  // Step 1: Submit Form -> Request Email OTP
  const handleGuestBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      setIsSubmitting(true);
      setErrors({});

      const res = await appointmentService.guestRequestOtp(buildGuestBookingPayload());

      setOtpTargetEmail(res.email || email.trim());
      resetOtpDigits();
      setOtpError(null);
      setOtpNotice(res.message || `Đã gửi mã OTP xác thực tới email ${email.trim()}`);
      setResendCooldown(60);
      setStep('otp');
    } catch (err: any) {
      const msgLower = String(err?.message || '').toLowerCase();
      const isSlotConflict =
        (err?.status === 409 && !msgLower.includes('cccd')) ||
        msgLower.includes('đầy') ||
        msgLower.includes('đã được đặt');
      if (isSlotConflict && selectedDate) {
        setSelectedSlotId('');
        loadSlotsForSelection(selectedDoctorId, selectedDate, filteredDoctors)
          .then((s) => setSlots(s))
          .catch(() => {});
      }
      setErrors({ submit: err?.message || 'Không thể gửi mã OTP đặt lịch. Vui lòng kiểm tra lại thông tin.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 2: Verify Email OTP -> Create pending appointment, invoice & PayOS QR
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setOtpError('Vui lòng nhập đúng 6 chữ số mã OTP.');
      return;
    }

    try {
      setIsVerifyingOtp(true);
      setOtpError(null);

      const res = await appointmentService.guestVerifyOtp({
        phoneNumber: phoneNumber.trim(),
        otp: cleanedOtp,
        email: email.trim(),
      });

      const doctorObj = filteredDoctors.find((d) => d.doctorId === selectedDoctorId);
      const slotObj = slots.find((s) => s.slotId === selectedSlotId);
      const labels: SavedPendingBooking['labels'] = {
        patientLabel: `${fullName.trim()} (${phoneNumber.trim()})`,
        doctorLabel: doctorObj ? doctorObj.fullName : 'Hệ thống tự điều phối',
        slotLabel: slotObj
          ? `${new Date(slotObj.slotStartTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} - ${new Date(slotObj.slotEndTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}, ${new Date(selectedDate).toLocaleDateString('vi-VN')}`
          : selectedDate,
      };
      try {
        localStorage.setItem(
          PENDING_BOOKING_STORAGE_KEY,
          JSON.stringify({ booking: res, createdAt: Date.now(), labels } satisfies SavedPendingBooking),
        );
      } catch {
        // Bỏ qua nếu trình duyệt chặn storage
      }

      setSavedLabels(labels);
      setCreatedBooking(res);
      resetOtpDigits();
      setOtpNotice(null);
      setStep('payment');
    } catch (err: any) {
      const msgLower = String(err?.message || '').toLowerCase();
      const isSlotConflict =
        err?.status === 409 ||
        msgLower.includes('đầy') ||
        msgLower.includes('đã được đặt');
      if (isSlotConflict && selectedDate) {
        setSelectedSlotId('');
        loadSlotsForSelection(selectedDoctorId, selectedDate, filteredDoctors)
          .then((s) => setSlots(s))
          .catch(() => {});
      }
      setOtpError(err?.message || 'Mã OTP không chính xác hoặc đã hết hạn. Vui lòng thử lại.');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // Resend Email OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isResendingOtp) return;
    try {
      setIsResendingOtp(true);
      setOtpError(null);
      const res = await appointmentService.guestRequestOtp(buildGuestBookingPayload());
      setOtpTargetEmail(res.email || email.trim());
      resetOtpDigits();
      setOtpNotice(res.message || `Đã gửi lại mã OTP tới email ${email.trim()}`);
      setResendCooldown(60);
    } catch (err: any) {
      setOtpError(err?.message || 'Không thể gửi lại mã OTP. Vui lòng thử lại sau ít phút.');
    } finally {
      setIsResendingOtp(false);
    }
  };

  const handleReset = () => {
    clearSavedPendingBooking();
    setSavedLabels(null);
    setStep('form');
    setCreatedBooking(null);
    setErrors({});
    resetOtpDigits();
    setOtpTargetEmail('');
    setOtpError(null);
    setOtpNotice(null);
    setResendCooldown(0);
    setReasonForVisit('');
    setSelectedSlotId('');
  };

  const handlePaymentUpdated = useCallback((freshQr: PrepayQr) => {
    const saved = readSavedPendingBooking();
    if (!saved) return;
    const updatedBooking = { ...saved.booking, payment: freshQr };
    try {
      localStorage.setItem(
        PENDING_BOOKING_STORAGE_KEY,
        JSON.stringify({ ...saved, booking: updatedBooking } satisfies SavedPendingBooking),
      );
    } catch {
      // Bỏ qua lỗi storage
    }
    setCreatedBooking(updatedBooking);
  }, []);

  const currentDept = departments.find((d) => d.departmentId === selectedDeptId);
  const currentDoctor = filteredDoctors.find((d) => d.doctorId === selectedDoctorId);
  const currentSlot = slots.find((s) => s.slotId === selectedSlotId);

  return (
    <div className="bg-slate-100/60 p-3 rounded-[2rem] border border-slate-200/50 shadow-md w-full max-w-xl mx-auto relative">
      <div className="text-white rounded-[calc(2rem-0.625rem)] flex flex-col h-auto relative z-10">
        {/* Glowing background */}
        <div className="absolute inset-0 rounded-[calc(2rem-0.625rem)] overflow-hidden pointer-events-none z-0 bg-[#0b3c8f]">
          <div className="absolute inset-[2px] rounded-[calc(2rem-0.625rem-2px)] bg-gradient-to-b from-blue-600 to-blue-700 z-[1]" />
          <div className="absolute w-[280px] h-[250px] bg-white blur-[50px] -left-16 -top-16 opacity-35 z-[2] animate-pulse" />
        </div>

        {/* Content Wrapper */}
        <div className="relative z-10 flex flex-col w-full h-full">
          {/* Form Title Header */}
          <div className="bg-[#0b3c8f]/95 py-4 px-6 border-b border-blue-500/20 text-center rounded-t-[calc(2rem-0.625rem)]">
            <h3 className="font-bold text-sm uppercase tracking-wider text-white flex items-center justify-center gap-2">
              <Stethoscope className="w-4 h-4 text-blue-300" />
              <span>Đăng ký khám bệnh trực tuyến</span>
            </h3>
          </div>

          <AnimatePresence mode="wait">
            {/* STEP 1: FORM GUEST BOOKING */}
            {step === 'form' && (
              <motion.form
                key="guest-form"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onSubmit={handleGuestBookingSubmit}
                className="p-6 space-y-4 flex flex-col"
              >
                {isLoggedIn && (
                  <div className="p-3 bg-blue-500/30 border border-blue-400/40 rounded-xl flex items-center justify-between text-xs text-blue-100 gap-2">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-yellow-300 shrink-0" />
                      <span>
                        Bạn đang đăng nhập: <strong>{user?.name || user?.fullName}</strong>.
                      </span>
                    </div>
                    <a
                      href="/benh-nhan/lich-hen"
                      className="bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold px-2.5 py-1 rounded-lg shrink-0 text-[11px] transition-colors"
                    >
                      Đặt qua tài khoản →
                    </a>
                  </div>
                )}

                {errors.submit && (
                  <div className="p-3 bg-yellow-400/20 border border-yellow-300/40 rounded-xl flex items-center gap-2 text-yellow-200 text-xs">
                    <ShieldAlert className="w-4 h-4 text-yellow-300 shrink-0" />
                    <span>{errors.submit}</span>
                  </div>
                )}

                {/* KHUNG 1: THÔNG TIN KHÁCH HÀNG (GUEST) */}
                <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3">
                  <span className="font-bold text-blue-100 uppercase tracking-wider block text-[11px]">
                    * 1. Thông tin người đăng ký (Không cần đăng nhập)
                  </span>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">Họ và tên *</label>
                      <input
                        type="text"
                        placeholder="Nguyễn Văn A"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        onBlur={(e) => setFullName(formatVietnameseName(e.target.value))}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none border ${errors.fullName ? 'border-yellow-400' : 'border-transparent'
                          }`}
                      />
                      {errors.fullName && <span className="text-[10px] text-yellow-300 block mt-0.5">{errors.fullName}</span>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">Số điện thoại *</label>
                      <input
                        type="tel"
                        placeholder="0901234567"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none border ${errors.phoneNumber ? 'border-yellow-400' : 'border-transparent'
                          }`}
                      />
                      {errors.phoneNumber && <span className="text-[10px] text-yellow-300 block mt-0.5">{errors.phoneNumber}</span>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1 truncate" title="Email nhận mã OTP, hóa đơn & giấy hẹn">
                        Email nhận OTP &amp; giấy hẹn *
                      </label>
                      <input
                        type="email"
                        placeholder="guest@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none border ${errors.email ? 'border-yellow-400' : 'border-transparent'
                          }`}
                      />
                      {errors.email && <span className="text-[10px] text-yellow-300 block mt-0.5">{errors.email}</span>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">
                        Số CCCD / CMND *
                      </label>
                      <input
                        type="text"
                        placeholder="079090001234"
                        value={identityNumber}
                        onChange={(e) => setIdentityNumber(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none border ${errors.identityNumber ? 'border-yellow-400' : 'border-transparent'
                          }`}
                      />
                      {errors.identityNumber && <span className="text-[10px] text-yellow-300 block mt-0.5">{errors.identityNumber}</span>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">Ngày sinh *</label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        max={getLocalDateString()}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none border ${errors.dateOfBirth ? 'border-yellow-400' : 'border-transparent'}`}
                      />
                      {errors.dateOfBirth && <span className="text-[10px] text-yellow-300 block mt-0.5">{errors.dateOfBirth}</span>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">Giới tính *</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value as any)}
                        className="w-full bg-white text-slate-800 font-semibold py-2 px-3 rounded-lg text-xs outline-none"
                      >
                        <option value="male">Nam</option>
                        <option value="female">Nữ</option>
                        <option value="other">Khác</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* KHUNG 2: VẤN ĐỀ SỨC KHỎE CẦN KHÁM */}
                <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-2.5">
                  <span className="font-bold text-blue-100 uppercase tracking-wider block text-[11px]">
                    2. Vấn đề sức khỏe cần khám (Không bắt buộc)
                  </span>

                  <textarea
                    placeholder="Mô tả triệu chứng hoặc lý do khám... (VD: Đau tức ngực trái, khó thở khi gắng sức, hồi hộp tim đập nhanh, tăng huyết áp...)"
                    rows={2.5}
                    maxLength={255}
                    value={reasonForVisit}
                    onChange={(e) => setReasonForVisit(e.target.value)}
                    className="w-full bg-white text-slate-800 font-semibold p-3 rounded-lg text-xs outline-none resize-none focus:ring-2 focus:ring-yellow-400"
                  />
                </div>

                {/* KHUNG 3: CHỌN BÁC SĨ TIM MẠCH & KHUNG GIỜ */}
                <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3 font-sans">
                  <span className="font-bold text-blue-100 uppercase tracking-wider block text-[11px]">
                    3. Bác sĩ phụ trách & Lịch khám
                  </span>

                  {/* Bác sĩ Tim mạch */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">
                      Bác sĩ Tim Mạch phụ trách (Không bắt buộc)
                    </label>
                    <div className="relative">
                      <select
                        value={selectedDoctorId}
                        onChange={(e) => setSelectedDoctorId(e.target.value)}
                        disabled={filteredDoctors.length === 0}
                        className="w-full bg-white text-slate-800 font-semibold py-2 pl-3 pr-8 rounded-lg text-xs outline-none appearance-none disabled:bg-white/80"
                      >
                        {filteredDoctors.length === 0 ? (
                          <option value="">Chưa có bác sĩ thuộc khoa này</option>
                        ) : (
                          <>
                            <option value="">Không chọn bác sĩ (Hệ thống tự điều phối)</option>
                            {filteredDoctors.map((doc) => (
                              <option key={doc.doctorId} value={doc.doctorId}>
                                {doc.fullName}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {/* Ngày & Slot */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-blue-100 mb-1">Ngày & Khung giờ khám *</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="date"
                        value={selectedDate}
                        min={getLocalDateString()}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="w-full bg-white text-slate-800 font-semibold py-2 px-2.5 rounded-lg text-xs outline-none"
                      />
                      <div className="sm:col-span-2">
                        {loadingSlots ? (
                          <div className="bg-white/80 p-2 rounded-lg text-slate-600 text-xs text-center flex items-center justify-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0b3c8f]" /> Tải khung giờ...
                          </div>
                        ) : slots.length === 0 ? (
                          <div className="bg-white/80 p-2 rounded-lg text-slate-500 text-[11px] text-center">
                            Không có slot trống ngày này
                          </div>
                        ) : (
                          <div>
                            <div className="grid grid-cols-2 gap-1 max-h-28 overflow-y-auto pr-1">
                              {slots.map((s) => {
                                const startTime = new Date(s.slotStartTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
                                const endTime = new Date(s.slotEndTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
                                const isPassed = isSlotPassed(s.slotStartTime, selectedDate);
                                const isSelected = selectedSlotId === s.slotId;

                                if (isPassed) {
                                  return (
                                    <div
                                      key={s.slotId}
                                      title="Khung giờ này đã qua hoặc đã hết thời gian tiếp nhận"
                                      className="py-1 px-2 rounded text-[11px] font-medium transition-all flex items-center justify-between border bg-white/10 text-white/40 border-white/10 cursor-not-allowed select-none opacity-50"
                                    >
                                      <span className="line-through decoration-white/30">{startTime}-{endTime}</span>
                                      <span className="text-[9px] text-white/50 uppercase font-semibold">Hết giờ</span>
                                    </div>
                                  );
                                }

                                return (
                                  <button
                                    key={s.slotId}
                                    type="button"
                                    onClick={() => setSelectedSlotId(s.slotId)}
                                    className={`py-1 px-2 rounded text-[11px] font-bold transition-all flex items-center justify-between border cursor-pointer ${isSelected
                                      ? 'bg-white text-[#0b3c8f] border-white shadow-xs'
                                      : 'bg-white/20 text-white border-white/20 hover:bg-white/30'
                                      }`}
                                  >
                                    <span>{startTime}-{endTime}</span>
                                    <span className="text-[9px] opacity-80 font-normal">({s.capacity - s.bookedCount})</span>
                                  </button>
                                );
                              })}
                            </div>
                            {slots.length > 0 && slots.every((s) => isSlotPassed(s.slotStartTime, selectedDate)) && (
                              <p className="text-[10px] text-yellow-300 mt-1 italic">
                                Các khung giờ hôm nay đã kết thúc, vui lòng chọn ngày tiếp theo.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* SUBMIT BUTTON */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting || !selectedSlotId}
                    className="w-full bg-[#0b3c8f] hover:bg-[#072a6b] text-white font-bold py-3.5 rounded-xl uppercase tracking-wider shadow-md hover:shadow-lg transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 border border-blue-500/20 text-xs md:text-sm disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-yellow-400" />
                        <span>Nhận mã OTP xác thực →</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 2: EMAIL OTP VERIFICATION */}
            {step === 'otp' && (
              <motion.form
                key="otp-step"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                onSubmit={handleVerifyOtp}
                className="p-6 space-y-5 flex flex-col"
              >
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-white/10 border border-white/20 text-yellow-300 flex items-center justify-center mx-auto">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold uppercase tracking-wide text-white">
                    Xác thực mã OTP qua Email
                  </h4>
                  <p className="text-xs text-blue-100 leading-relaxed">
                    Mã xác thực gồm 6 chữ số đã được gửi tới{' '}
                    <strong className="text-yellow-300 break-all">{otpTargetEmail || email}</strong>.
                    Vui lòng kiểm tra hộp thư (kể cả thư rác/Spam) để hoàn tất đặt lịch.
                  </p>
                </div>

                {otpNotice && !otpError && (
                  <div className="p-3 bg-emerald-400/15 border border-emerald-300/30 rounded-xl flex items-center gap-2 text-emerald-100 text-xs">
                    <Mail className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>{otpNotice}</span>
                  </div>
                )}

                {otpError && (
                  <div className="p-3 bg-yellow-400/20 border border-yellow-300/40 rounded-xl flex items-center gap-2 text-yellow-200 text-xs">
                    <ShieldAlert className="w-4 h-4 text-yellow-300 shrink-0" />
                    <span>{otpError}</span>
                  </div>
                )}

                <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-3">
                  <label className="block text-[10px] font-bold uppercase text-blue-100 text-center tracking-wider">
                    Nhập mã OTP (6 chữ số)
                  </label>
                  <div className="grid grid-cols-6 gap-2 max-w-[320px] mx-auto">
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          otpInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        aria-label={`Chữ số OTP thứ ${index + 1}`}
                        value={digit}
                        onChange={(e) => handleOtpDigitChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onPaste={handleOtpPaste}
                        onFocus={(e) => e.target.select()}
                        className="w-full aspect-square bg-white text-slate-900 font-mono font-bold text-center text-xl sm:text-2xl rounded-xl outline-none border-2 border-transparent focus:border-yellow-400 focus:ring-2 focus:ring-yellow-400/50 transition-all shadow-xs"
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-blue-100/90 pt-1">
                    <span>SĐT đăng ký: <strong className="text-white">{phoneNumber}</strong></span>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={resendCooldown > 0 || isResendingOtp}
                      className="inline-flex items-center gap-1 font-bold text-yellow-300 hover:text-yellow-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isResendingOtp ? 'animate-spin' : ''}`} />
                      <span>
                        {resendCooldown > 0 ? `Gửi lại sau ${resendCooldown}s` : 'Gửi lại mã OTP'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={isVerifyingOtp || otpCode.length !== 6}
                    className="w-full bg-[#0b3c8f] hover:bg-[#072a6b] text-white font-bold py-3.5 rounded-xl uppercase tracking-wider shadow-md hover:shadow-lg transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 border border-blue-500/20 text-xs md:text-sm disabled:opacity-50"
                  >
                    {isVerifyingOtp ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4 text-yellow-400" />
                        <span>Xác nhận OTP &amp; Tạo mã thanh toán QR</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOtpError(null);
                      setOtpNotice(null);
                      setStep('form');
                    }}
                    disabled={isVerifyingOtp}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold text-blue-100 hover:text-white hover:bg-white/10 border border-white/15 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    ← Quay lại chỉnh sửa thông tin
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 3: PREPAY QR VIEW */}
            {step === 'payment' && createdBooking && (
              <motion.div
                key="payment-step"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
              >
                <PrepayQrPanel
                  booking={createdBooking}
                  patientLabel={savedLabels?.patientLabel ?? `${fullName} (${phoneNumber})`}
                  doctorLabel={savedLabels?.doctorLabel ?? (currentDoctor ? currentDoctor.fullName : 'Bác sĩ trực khoa')}
                  slotLabel={
                    savedLabels?.slotLabel ??
                    (currentSlot
                      ? `${new Date(currentSlot.slotStartTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} - ${new Date(currentSlot.slotEndTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}, ${new Date(selectedDate).toLocaleDateString('vi-VN')}`
                      : selectedDate)
                  }
                  onPaymentSuccess={clearSavedPendingBooking}
                  onPaymentUpdated={handlePaymentUpdated}
                  onReset={handleReset}
                  resetLabel="Đăng ký lịch khám mới"
                  variant="dark"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
