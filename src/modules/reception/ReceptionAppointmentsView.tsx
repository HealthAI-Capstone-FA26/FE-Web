import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  Calendar,
  Search,
  RotateCcw,
  CheckCircle2,
  Clock,
  UserCheck,
  XCircle,
  Eye,
  Ticket,
  Phone,
  Building2,
  Stethoscope,
  UserX,
  AlertTriangle,
  Loader2,
  Check,
  CreditCard,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  appointmentService,
  type AppointmentItem,
} from '../../services/appointment/appointment.service';
import { ReceptionAppointmentDetailModal } from './components/ReceptionAppointmentDetailModal';
import { Modal } from '../../components/common/Modal';
import { Mascot } from 'page-mascot';
import { ReceptionCancelAppointmentModal } from './components/ReceptionCancelAppointmentModal';
import { SyncPatientModal } from './components/SyncPatientModal';
import { Badge } from '../../components/common/Badge';
import { ConfirmMainPatientModal } from './components/ConfirmMainPatientModal';
import { ReceptionCheckInModal } from './components/ReceptionCheckInModal';
import { ReceptionPaymentModal } from './components/ReceptionPaymentModal';
import type { IntakeData } from './components/ReceptionIntakeModal';
import { invoiceService, type InvoiceData } from '../../services/payment/invoice.service';
import {
  encounterService,
  formatAssignedNurseMessage,
  type CompleteRegistrationResponse,
} from '../../services/encounter/encounter.service';
import { patientService } from '../../services/patient/patient.service';
import { chiefComplaintService } from '../../services/reception/chief-complaint.service';
import { consentService } from '../../services/consent/consent.service';
import {
  evaluateCheckInWindow,
  formatSlotTimeRange,
  formatTicketCode,
  getLocalDateString,
} from '../../utils/booking.utils';

type DatePreset = 'today' | 'tomorrow' | 'this_week' | 'all' | 'custom';

export const ReceptionAppointmentsView: React.FC = () => {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Cập nhật đồng hồ định kỳ 30s để nút "Chưa tới giờ" tự mở sang "Check-in" khi tới khung giờ
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Filter States
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedChannel, setSelectedChannel] = useState<string>('ALL');
  const [selectedCounter, setSelectedCounter] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Quầy 01';
    return window.localStorage.getItem('reception_selected_counter') || 'Quầy 01';
  });
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customFromDate, setCustomFromDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [customToDate, setCustomToDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  // Modals & Action States
  const [selectedAppointmentForDetail, setSelectedAppointmentForDetail] =
    useState<AppointmentItem | null>(null);
  const [selectedAppointmentForCancel, setSelectedAppointmentForCancel] =
    useState<AppointmentItem | null>(null);
  const [selectedAppointmentForSync, setSelectedAppointmentForSync] =
    useState<AppointmentItem | null>(null);
  const [selectedAppointmentForConfirmMain, setSelectedAppointmentForConfirmMain] =
    useState<AppointmentItem | null>(null);
  const [selectedAppointmentForConfirm, setSelectedAppointmentForConfirm] =
    useState<AppointmentItem | null>(null);
  const [selectedAppointmentForCheckIn, setSelectedAppointmentForCheckIn] =
    useState<AppointmentItem | null>(null);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] =
    useState<InvoiceData | null>(null);
  const [selectedAppointmentForNoShow, setSelectedAppointmentForNoShow] =
    useState<AppointmentItem | null>(null);
  const [isProcessingActionId, setIsProcessingActionId] = useState<string | null>(null);

  // Toast notification
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Helper compute dates for query
  const getDateRange = useCallback((): { from?: string; to?: string } => {
    const today = new Date();
    const formatDate = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    if (datePreset === 'today') {
      const dStr = formatDate(today);
      return { from: dStr, to: dStr };
    }
    if (datePreset === 'tomorrow') {
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const dStr = formatDate(tomorrow);
      return { from: dStr, to: dStr };
    }
    if (datePreset === 'this_week') {
      const curr = new Date(today);
      const first = curr.getDate() - curr.getDay() + 1; // Monday
      const last = first + 6; // Sunday
      const monday = new Date(new Date(curr).setDate(first));
      const sunday = new Date(new Date(curr).setDate(last));
      return { from: formatDate(monday), to: formatDate(sunday) };
    }
    if (datePreset === 'custom') {
      return { from: customFromDate, to: customToDate };
    }
    // 'all'
    return {};
  }, [datePreset, customFromDate, customToDate]);

  // Fetch appointments
  const fetchAppointments = useCallback(async (force = true) => {
    try {
      setIsLoading(true);
      setError(null);
      const dateRange = getDateRange();
      const data = await appointmentService.getAppointments({
        from: dateRange.from,
        to: dateRange.to,
        status: selectedStatus === 'ALL' ? undefined : selectedStatus,
      }, force);
      setAppointments(data);
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách lịch hẹn:', err);
      setError(err.message || 'Không thể tải danh sách lịch hẹn từ máy chủ');
    } finally {
      setIsLoading(false);
    }
  }, [getDateRange, selectedStatus]);

  useEffect(() => {
    fetchAppointments(true);
  }, [fetchAppointments]);

  useWorkspaceRefresh(() => {
    appointmentService.invalidateCache();
    fetchAppointments(true);
  });

  // Tự động làm mới khi người dùng chuyển lại tab (window focus)
  useEffect(() => {
    const handleFocus = () => fetchAppointments(true);
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchAppointments]);

  // Định kỳ tự động đồng bộ mỗi 20 giây để phát hiện lịch hẹn online mới (tạm dừng khi tab ẩn)
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        fetchAppointments(true);
      }
    }, 35000);
    return () => clearInterval(timer);
  }, [fetchAppointments]);

  // Filtered appointments on client side (for search, channel, and sorted by newest first)
  const filteredAppointments = useMemo(() => {
    return appointments
      .filter((app) => {
        // Channel filter
        if (selectedChannel !== 'ALL' && app.bookingChannel !== selectedChannel) {
          return false;
        }

        // Search term filter
        if (searchTerm.trim()) {
          const query = searchTerm.toLowerCase().trim();
          const patientName = app.patient?.fullName?.toLowerCase() || '';
          const patientCode = app.patient?.patientCode?.toLowerCase() || '';
          const phone = app.patient?.phoneNumber || '';
          const cccd = app.patient?.identityNumber || '';
          const appCode = app.appointmentCode?.toLowerCase() || '';
          const doctorName = app.doctor?.fullName?.toLowerCase() || '';
          const deptName = app.department?.departmentName?.toLowerCase() || '';
          const ticketNum = formatTicketCode(app.queueTicket).toLowerCase();

          const match =
            patientName.includes(query) ||
            patientCode.includes(query) ||
            phone.includes(query) ||
            cccd.includes(query) ||
            appCode.includes(query) ||
            doctorName.includes(query) ||
            deptName.includes(query) ||
            ticketNum.includes(query);

          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Nếu xem ngày hôm nay, ưu tiên sắp xếp theo giờ khám tăng dần (chronological)
        if (datePreset === 'today') {
          const timeA = a.appointmentTime || '';
          const timeB = b.appointmentTime || '';
          if (timeA && timeB && timeA !== timeB) return timeA.localeCompare(timeB);
        }
        // Đưa lịch hẹn tạo mới nhất (createdAt giảm dần) lên đầu danh sách
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return (b.appointmentCode || '').localeCompare(a.appointmentCode || '');
      });
  }, [appointments, selectedChannel, searchTerm, datePreset]);

  // Metric stats
  const stats = useMemo(() => {
    const total = appointments.length;
    const pending = appointments.filter((a) => a.status === 'pending').length;
    const confirmed = appointments.filter((a) => a.status === 'confirmed').length;
    const checkedIn = appointments.filter((a) => a.status === 'checked_in').length;
    const inProgress = appointments.filter((a) => a.status === 'in_progress').length;
    const completed = appointments.filter((a) => a.status === 'completed').length;
    const cancelled = appointments.filter((a) => a.status === 'cancelled').length;
    const noShow = appointments.filter((a) => a.status === 'no_show').length;

    return {
      total,
      pending,
      confirmed,
      checkedIn,
      inProgress,
      activeIntake: checkedIn + inProgress,
      completed,
      cancelled,
      noShow,
    };
  }, [appointments]);

  // Quick action: Confirm Appointment (pending -> confirmed)
  const handleConfirmAppointment = async (app: AppointmentItem) => {
    try {
      setIsProcessingActionId(app.appointmentId);
      await appointmentService.confirmAppointment(app.appointmentId);
      showToast(`Đã xác nhận lịch hẹn ${app.appointmentCode} thành công!`);
      fetchAppointments();
    } catch (err: any) {
      console.error('Lỗi khi xác nhận lịch hẹn:', err);
      showToast(err.message || 'Không thể xác nhận lịch hẹn', 'error');
    } finally {
      setIsProcessingActionId(null);
    }
  };

  // Action: Open Check-in modal (CCCD + SĐT + Consent đối chiếu tại quầy)
  const handleCheckInAppointment = (app: AppointmentItem) => {
    setSelectedAppointmentForCheckIn(app);
  };

  // Action: Mở modal thanh toán cho lịch tái khám đã check-in (confirmed, chưa thu phí)
  const handleOpenFollowUpPayment = async (app: AppointmentItem) => {
    setIsProcessingActionId(app.appointmentId);
    try {
      const pendingInvoices = await invoiceService.findMany({
        appointmentId: app.appointmentId,
        status: 'pending',
      });
      const invoice =
        pendingInvoices[0] ??
        (await invoiceService.generate({ appointmentId: app.appointmentId }));
      setSelectedInvoiceForPayment(invoice);
    } catch (err: any) {
      showToast(
        err?.message || 'Không thể mở hoá đơn thanh toán. Vui lòng kiểm tra ở mục Viện phí.',
        'error',
      );
    } finally {
      setIsProcessingActionId(null);
    }
  };

  // Sau khi thanh toán phí tái khám: tạo Encounter (confirmed -> checked_in) + ghi intake + xếp hàng đợi Điều dưỡng
  const completeFollowUpAfterPaid = async (paidInvoice: InvoiceData | null) => {
    let apptId = paidInvoice?.appointmentId;
    if (!apptId && paidInvoice?.invoiceId) {
      try {
        const fresh = await invoiceService.findById(paidInvoice.invoiceId);
        apptId = fresh?.appointmentId;
      } catch {
        // Bỏ qua lỗi tải lại hóa đơn
      }
    }

    if (!apptId) {
      showToast('Thanh toán phí tái khám thành công!');
      fetchAppointments();
      return;
    }

    try {
      const createdEnc = await encounterService.createFromPaidAppointment(apptId);
      const encId = createdEnc.encounterId;
      let patientId = createdEnc.patientId;

      if (!patientId) {
        try {
          const detail = await encounterService.getEncounterById(encId);
          patientId = detail?.patientId;
        } catch {
          // Bỏ qua lỗi tra cứu patientId
        }
      }

      let intakeData: IntakeData | null = null;
      try {
        const stored = localStorage.getItem(`pending_intake_${apptId}`);
        if (stored) {
          intakeData = JSON.parse(stored) as IntakeData;
        }
      } catch {
        // Bỏ qua lỗi đọc localStorage
      }

      const matchedAppt = appointments.find((a) => a.appointmentId === apptId);
      const reasonForVisit =
        intakeData?.chiefComplaint?.reasonForVisit ||
        matchedAppt?.reasonForVisit ||
        'Tái khám theo lịch hẹn của bác sĩ';

      try {
        await chiefComplaintService.upsert(encId, {
          reasonForVisit,
          symptoms: intakeData?.chiefComplaint?.symptoms,
          inputChannel: 'receptionist_assisted',
        });
      } catch (ccErr) {
        console.warn('Lỗi ghi nhận lý do tái khám:', ccErr);
      }

      try {
        let idNum = intakeData?.identityVerification?.identityNumber || matchedAppt?.patient?.identityNumber;
        let insNum = intakeData?.identityVerification?.insuranceNumber || matchedAppt?.patient?.insuranceNumber;
        if ((!idNum || !insNum) && patientId) {
          try {
            const p = await patientService.getPatientById(patientId);
            if (!idNum) idNum = p?.identityNumber || undefined;
            if (!insNum) insNum = p?.insuranceNumber || undefined;
          } catch {
            // Bỏ qua lỗi tải hồ sơ bệnh nhân
          }
        }
        await encounterService.recordIdentityVerification(encId, {
          verificationMethod: intakeData?.identityVerification?.verificationMethod || 'national_id_card',
          verificationStatus: 'verified',
          identityNumber: idNum || undefined,
          insuranceNumber: insNum || undefined,
        });
      } catch (idErr) {
        console.warn('Lỗi ghi nhận xác minh danh tính tái khám:', idErr);
      }

      if (patientId) {
        try {
          await consentService.ensureSelectedAiConsents(patientId, encId, intakeData?.consents);
        } catch (csErr) {
          console.warn('Lỗi lưu cam kết bệnh nhân tái khám:', csErr);
        }
      }

      let registrationResult: CompleteRegistrationResponse | null = null;
      try {
        registrationResult = await encounterService.completeRegistration(encId);
      } catch (regErr) {
        console.warn('Lỗi completeRegistration tái khám:', regErr);
      }

      try {
        localStorage.removeItem(`pending_intake_${apptId}`);
      } catch {
        // Bỏ qua lỗi xóa storage
      }

      showToast(
        formatAssignedNurseMessage(
          registrationResult,
          'Đã thu phí tái khám, khởi tạo ca khám và chuyển sang hàng đợi Điều dưỡng thành công!',
        ),
      );
    } catch (err: any) {
      console.error('Lỗi tự động tạo Encounter sau thu phí tái khám:', err);
      showToast(
        err?.message || 'Đã thu phí thành công nhưng chưa tự khởi tạo được ca khám. Vui lòng kiểm tra ở mục Viện phí.',
        'error',
      );
    } finally {
      fetchAppointments();
    }
  };

  // Open No-show confirmation modal (confirmed -> no_show)
  const handleNoShowAppointment = (app: AppointmentItem) => {
    setSelectedAppointmentForNoShow(app);
  };

  const executeNoShowAppointment = async () => {
    const app = selectedAppointmentForNoShow;
    if (!app) return;

    try {
      setIsProcessingActionId(app.appointmentId);
      await appointmentService.markNoShowAppointment(app.appointmentId);
      showToast(`Đã ghi nhận vắng mặt cho lịch hẹn ${app.appointmentCode}`);
      setSelectedAppointmentForNoShow(null);
      fetchAppointments();
    } catch (err: any) {
      console.error('Lỗi khi báo vắng mặt:', err);
      showToast(err.message || 'Không thể ghi nhận vắng mặt', 'error');
    } finally {
      setIsProcessingActionId(null);
    }
  };

  // Format date helper (Timezone-safe)
  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '---';
    if (typeof dateStr === 'string' && dateStr.includes('-')) {
      const cleanDate = dateStr.slice(0, 10);
      const [y, m, d] = cleanDate.split('-');
      if (y && m && d && y.length === 4) {
        return `${d}/${m}/${y}`;
      }
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const formatSingleTime = (timeStr?: string): string => {
    if (!timeStr) return '';
    try {
      if (timeStr.includes('T')) {
        const d = new Date(timeStr);
        if (!isNaN(d.getTime())) {
          const hours = String(d.getUTCHours()).padStart(2, '0');
          const minutes = String(d.getUTCMinutes()).padStart(2, '0');
          return `${hours}:${minutes}`;
        }
      }
      if (timeStr.includes(':')) {
        return timeStr.slice(0, 5);
      }
    } catch {
      // ignore
    }
    return timeStr;
  };

  const formatSlotTime = (startTime?: string, endTime?: string) => {
    if (!startTime) return '---';
    const s = formatSingleTime(startTime);
    const e = formatSingleTime(endTime);
    return e ? `${s} - ${e}` : s;
  };

  // Status Badge Component
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3 h-3 text-amber-500" />
            Chờ xác nhận
          </span>
        );
      case 'confirmed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <Check className="w-3 h-3 text-blue-600" />
            Đã xác nhận
          </span>
        );
      case 'checked_in':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Đã check-in
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <Stethoscope className="w-3 h-3 text-purple-600" />
            Đang khám
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
            <CheckCircle2 className="w-3 h-3 text-teal-600" />
            Hoàn tất
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3 h-3 text-rose-500" />
            Đã hủy
          </span>
        );
      case 'no_show':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
            <UserX className="w-3 h-3 text-slate-500" />
            Vắng mặt
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Banner & Header */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <Mascot
            directions="/mascots/glasses-directions.webp"
            reactions="/mascots/glasses-reactions.webp"
            size={120}
            className="shrink-0"
          />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-slate-900">Danh Sách Lịch Hẹn & Tiếp Nhận</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200">
                Quầy Lễ Tân
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Theo dõi danh sách bệnh nhân đặt khám online & tại quầy, xác nhận lịch hẹn và check-in phát số thứ tự khám tự động.
            </p>
          </div>
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 block">Tổng lịch hẹn</span>
          <div className="text-xl font-black text-slate-900 mt-1 flex items-center justify-between">
            <span>{stats.total}</span>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
            Trong phạm vi ngày đã chọn
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-amber-800 block">Chờ xác nhận</span>
          <div className="text-xl font-black text-amber-700 mt-1 flex items-center justify-between">
            <span>{stats.pending}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <span className="text-[10px] text-amber-600 font-medium block mt-0.5">
            Cần lễ tân kiểm tra & duyệt
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-blue-200/80 bg-blue-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-blue-800 block">Đã xác nhận</span>
          <div className="text-xl font-black text-blue-700 mt-1 flex items-center justify-between">
            <span>{stats.confirmed}</span>
            <UserCheck className="w-4 h-4 text-blue-500" />
          </div>
          <span className="text-[10px] text-blue-600 font-medium block mt-0.5">
            Sẵn sàng check-in khi BN đến
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-emerald-800 block">Đã cấp số / Đang khám</span>
          <div className="text-xl font-black text-emerald-700 mt-1 flex items-center justify-between">
            <span>{stats.activeIntake}</span>
            <Ticket className="w-4 h-4 text-emerald-500" />
          </div>
          <span className="text-[10px] text-emerald-600 font-medium block mt-0.5">
            {stats.checkedIn} chờ khám • {stats.inProgress} đang khám
          </span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Date Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1 mr-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>Thời gian:</span>
            </span>

            {(
              [
                { id: 'today', label: 'Hôm nay' },
                { id: 'tomorrow', label: 'Ngày mai' },
                { id: 'this_week', label: 'Tuần này' },
                { id: 'all', label: 'Tất cả' },
                { id: 'custom', label: 'Tùy chọn' },
              ] as { id: DatePreset; label: string }[]
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${datePreset === preset.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo tên BN, CCCD, SĐT, mã lịch hẹn, số phiếu..."
              className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 border-none bg-transparent cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Secondary filters row (Custom date range + Status + Channel) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            {/* Status dropdown filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-bold">Trạng thái:</span>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="pending">⏳ Chờ xác nhận (pending)</option>
                <option value="confirmed">✅ Đã xác nhận (confirmed)</option>
                <option value="checked_in">🎫 Đã check-in (checked_in)</option>
                <option value="in_progress">🩺 Đang khám (in_progress)</option>
                <option value="completed">🎉 Đã hoàn tất (completed)</option>
                <option value="cancelled">❌ Đã hủy (cancelled)</option>
                <option value="no_show">🚫 Vắng mặt (no_show)</option>
              </select>
            </div>

            {/* Channel filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-bold">Kênh đặt:</span>
              <select
                value={selectedChannel}
                onChange={(e) => setSelectedChannel(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">Tất cả kênh</option>
                <option value="online">📱 Đặt Online</option>
                <option value="walk_in">🏥 Trực tiếp tại quầy</option>
                <option value="doctor_follow_up">🩺 Bác sĩ hẹn tái khám</option>
              </select>
            </div>

            {/* Counter selector (chọn sẵn từ ngoài giống bên gọi số) */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-bold">Quầy làm việc:</span>
              <select
                value={selectedCounter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedCounter(val);
                  if (typeof window !== 'undefined') {
                    window.localStorage.setItem('reception_selected_counter', val);
                  }
                }}
                className="bg-blue-50 border border-blue-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-blue-800 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="Quầy 01">Quầy 01</option>
                <option value="Quầy 02">Quầy 02</option>
                <option value="Quầy 03">Quầy 03</option>
                <option value="Quầy 04">Quầy 04</option>
              </select>
            </div>
          </div>

          {/* Custom Date Inputs if preset == custom */}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Từ:</span>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
              />
              <span className="text-slate-500 font-medium">Đến:</span>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>
      </div>

      {/* Main Appointments Table */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <span className="text-xs font-bold">Đang tải danh sách lịch hẹn từ máy chủ...</span>
          </div>
        ) : error ? (
          <div className="p-12 text-center text-rose-600 space-y-2">
            <AlertTriangle className="w-8 h-8 mx-auto text-rose-500" />
            <div className="text-sm font-bold">{error}</div>
            <button
              onClick={() => fetchAppointments(true)}
              className="mt-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer border-none"
            >
              Thử lại
            </button>
          </div>
        ) : filteredAppointments.length === 0 ? (
          <div className="p-16 text-center space-y-2 text-slate-400">
            <Calendar className="w-10 h-10 mx-auto text-slate-300" />
            <div className="text-sm font-extrabold text-slate-600">
              Không tìm thấy lịch hẹn nào phù hợp
            </div>
            <p className="text-xs text-slate-400">
              {searchTerm
                ? 'Hãy thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái.'
                : 'Chưa có lịch hẹn nào được ghi nhận trong khoảng thời gian này.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-[11px] font-extrabold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3.5 px-4">Mã Lịch Hẹn</th>
                  <th className="py-3.5 px-4">Bệnh Nhân</th>
                  <th className="py-3.5 px-4">Bác Sĩ Phụ Trách</th>
                  <th className="py-3.5 px-4">Thời Gian Hẹn</th>
                  <th className="py-3.5 px-4 text-center">Số Phiếu (STT)</th>
                  <th className="py-3.5 px-4 text-center">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredAppointments.map((app) => {
                  const isPending = app.status === 'pending';
                  const isConfirmed = app.status === 'confirmed';
                  const isProcessing = isProcessingActionId === app.appointmentId;

                  return (
                    <tr
                      key={app.appointmentId}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      {/* Appointment Code & Channel */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-extrabold font-mono text-blue-950">
                            {app.appointmentCode}
                          </span>
                          {app.appointmentType === 'follow_up' || app.bookingChannel === 'doctor_follow_up' ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-purple-100 text-purple-800 border border-purple-300">
                              Tái khám
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-sky-100 text-sky-800 border border-sky-300">
                              Lịch hẹn
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${app.bookingChannel === 'online'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : app.bookingChannel === 'doctor_follow_up'
                                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                          >
                            {app.bookingChannel === 'online' ? (
                              <>
                                <img src="/images/online_icon.png" alt="Online" className="w-3.5 h-3.5 object-contain" />
                                <span>Online</span>
                              </>
                            ) : app.bookingChannel === 'doctor_follow_up' ? (
                              <>
                                <Stethoscope className="w-3.5 h-3.5 text-purple-600" />
                                <span>BS hẹn tái khám</span>
                              </>
                            ) : (
                              <>
                                <img src="/images/counter_icon.png" alt="Tại quầy" className="w-3.5 h-3.5 object-contain" />
                                <span>Tại quầy</span>
                              </>
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Patient Info */}
                      <td className="py-3.5 px-4">
                        {!app.patientId && app.suggestedPatientId ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                                <AlertTriangle className="w-3 h-3 text-amber-600" />
                                Cần đối chiếu CCCD
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 font-semibold">
                              Khách vãng lai trùng hồ sơ cũ
                            </div>
                            <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                              Chờ đối chiếu thẻ bản cứng tại quầy
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                              <span>{app.patient?.fullName || '---'}</span>
                              {app.patient?.status === 'draft' && (
                                <span
                                  className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-yellow-100 text-yellow-800 border border-yellow-300"
                                  title="Hồ sơ tạm (Draft) tạo từ đặt lịch guest - cần xác nhận thành main"
                                >
                                  Draft
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                              {app.patient?.patientCode && (
                                <span className="font-mono text-blue-700 font-bold">
                                  {app.patient.patientCode}
                                </span>
                              )}
                              {app.patient?.phoneNumber && (
                                <span className="flex items-center gap-0.5">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  {app.patient.phoneNumber}
                                </span>
                              )}
                            </div>
                            {app.patient?.identityNumber && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                CCCD: {app.patient.identityNumber}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Doctor */}
                      <td className="py-3.5 px-4">
                        {app.doctor?.fullName ? (
                          <div>
                            <div className="font-bold text-slate-800 flex items-center gap-1.5">
                              <Stethoscope className="w-4 h-4 text-blue-600 shrink-0" />
                              <span>
                                {app.doctor.title ? `${app.doctor.title} ` : ''}
                                {app.doctor.fullName}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                            Chưa tạo phiếu tiếp nhận khám
                          </span>
                        )}
                      </td>

                      {/* Appointment Time & Slot */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span>{formatDateDisplay(app.appointmentDate)}</span>
                        </div>
                        <div className="text-[11px] font-bold text-teal-700 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-teal-500 shrink-0" />
                          <span>
                            {app.bookingChannel === 'walk_in'
                              ? 'Đăng ký tại quầy'
                              : formatSlotTime(
                                app.slot?.slotStartTime || app.appointmentTime,
                                app.slot?.slotEndTime
                              )}
                          </span>
                        </div>
                      </td>

                      {/* Queue Ticket Number (Phân biệt rõ Phiếu A và Phiếu B) */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {app.queueTicket ? (
                          (() => {
                            const prefix =
                              app.queueTicket.ticketPrefix ||
                              (app.bookingChannel === 'walk_in' ? 'B' : 'A');
                            const numStr = String(app.queueTicket.ticketNumber || 1).padStart(3, '0');
                            const isPrefixA = prefix === 'A';

                            return (
                              <span
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black font-mono shadow-2xs border ${isPrefixA
                                  ? 'bg-teal-50 text-teal-800 border-teal-300'
                                  : 'bg-amber-50 text-amber-900 border-amber-300'
                                  }`}
                                title={
                                  isPrefixA
                                    ? 'Phiếu A: Lịch đặt Online đã check-in'
                                    : 'Phiếu B: Đăng ký khám trực tiếp tại quầy'
                                }
                              >
                                <Ticket
                                  className={`w-3.5 h-3.5 ${isPrefixA ? 'text-teal-600' : 'text-amber-600'
                                    }`}
                                />
                                <span>
                                  {prefix}
                                  {numStr}
                                </span>
                              </span>
                            );
                          })()
                        ) : (
                          <span className="text-[11px] text-slate-400 italic font-normal">
                            Chưa cấp số
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {renderStatusBadge(app.status)}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Cột 1: Nút xem chi tiết (Cố định 32px) */}
                          <button
                            type="button"
                            onClick={() => setSelectedAppointmentForDetail(app)}
                            className="w-8 h-8 flex items-center justify-center p-0 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors border border-slate-200 cursor-pointer bg-white"
                            title="Xem chi tiết lịch hẹn"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Cột 2: Nút hành động chính (Cố định 130px) */}
                          {(() => {
                            const isFollowUp =
                              app.appointmentType === 'follow_up' ||
                              app.bookingChannel === 'doctor_follow_up';

                            if (isPending && app.bookingChannel !== 'walk_in' && !isFollowUp) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => setSelectedAppointmentForConfirm(app)}
                                  disabled={isProcessing}
                                  className="w-[130px] h-8 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-2xs flex items-center justify-center gap-1.5 border-none cursor-pointer disabled:opacity-50"
                                  title="Xác nhận lịch hẹn khám"
                                >
                                  {isProcessing ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  <span>Xác nhận</span>
                                </button>
                              );
                            }

                            if (isPending && app.bookingChannel === 'walk_in') {
                              return (
                                <span
                                  className="w-[130px] h-8 px-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold flex items-center justify-center"
                                  title="Lịch tại quầy sẽ tự động xác nhận sau khi thu tiền phí khám"
                                >
                                  Chờ thu phí
                                </span>
                              );
                            }

                            if (isFollowUp && isConfirmed && !app.queueTicket) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleOpenFollowUpPayment(app)}
                                  disabled={isProcessing}
                                  className="w-[130px] h-8 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all shadow-2xs flex items-center justify-center gap-1.5 border-none cursor-pointer disabled:opacity-50"
                                  title="Thu phí khám tái khám cho lịch hẹn đã check-in"
                                >
                                  {isProcessing ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CreditCard className="w-3.5 h-3.5" />
                                  )}
                                  <span>Thu phí</span>
                                </button>
                              );
                            }

                            if (((isConfirmed && !isFollowUp) || (isFollowUp && isPending)) && !app.queueTicket) {
                              const checkInWindow = evaluateCheckInWindow(app, new Date(nowTick));
                              const isTooEarly = checkInWindow === 'too_early';
                              const slotRange = app.slot
                                ? formatSlotTimeRange(app.slot.slotStartTime, app.slot.slotEndTime)
                                : '';
                              return (
                                <button
                                  type="button"
                                  onClick={() => !isTooEarly && handleCheckInAppointment(app)}
                                  disabled={isProcessing || isTooEarly}
                                  className={`w-[130px] h-8 text-xs font-bold rounded-xl transition-all shadow-2xs flex items-center justify-center gap-1.5 ${
                                    !isTooEarly
                                      ? 'text-white bg-emerald-600 hover:bg-emerald-700 border-none cursor-pointer disabled:opacity-50'
                                      : 'text-slate-500 bg-slate-100 cursor-not-allowed border border-slate-200'
                                  }`}
                                  title={
                                    isTooEarly
                                      ? slotRange
                                        ? `Chưa đến giờ khám của lịch hẹn (${slotRange}, ngày ${formatDateDisplay(app.appointmentDate)})`
                                        : `Chưa đến ngày hẹn (${formatDateDisplay(app.appointmentDate)})`
                                      : isFollowUp
                                        ? 'Check-in đối chiếu CCCD + SĐT và lập hoá đơn phí tái khám'
                                        : 'Tiếp nhận bệnh nhân & cấp số thứ tự vào hàng chờ khám'
                                  }
                                >
                                  {isProcessing ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : isTooEarly ? (
                                    <Clock className="w-3.5 h-3.5" />
                                  ) : (
                                    <UserCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isTooEarly ? 'Chưa tới giờ' : 'Check-in'}</span>
                                </button>
                              );
                            }

                            if (app.status === 'checked_in' || app.status === 'in_progress' || app.status === 'completed') {
                              return null;
                            }

                            if (!app.patientId && app.suggestedPatientId) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => setSelectedAppointmentForSync(app)}
                                  className="w-[130px] h-8 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all shadow-2xs flex items-center justify-center gap-1.5 border-none cursor-pointer"
                                  title="Đối chiếu Họ tên & SĐT để đồng bộ lịch hẹn vào hồ sơ có sẵn"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Đồng bộ HS</span>
                                </button>
                              );
                            }

                            if (app.queueTicket && app.status !== 'cancelled' && app.status !== 'no_show') {
                              return (
                                <div
                                  className="w-[130px] h-8 text-xs font-bold text-teal-800 bg-teal-50 rounded-xl border border-teal-200 flex items-center justify-center gap-1"
                                  title="Bệnh nhân đã có số thứ tự, đang đợi gọi tại quầy tiếp nhận"
                                >
                                  <Ticket className="w-3.5 h-3.5 text-teal-600" />
                                  <span>Chờ gọi số</span>
                                </div>
                              );
                            }

                            return null;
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

      {/* Confirm Appointment Modal */}
      {selectedAppointmentForConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="p-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">Xác Nhận Lịch Hẹn Khám</h3>
                  <p className="text-[11px] text-blue-100">
                    Mã lịch hẹn: {selectedAppointmentForConfirm.appointmentCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppointmentForConfirm(null)}
                disabled={isProcessingActionId === selectedAppointmentForConfirm.appointmentId}
                className="p-1 text-white/80 hover:text-white rounded-lg bg-transparent border-none cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Bệnh nhân:</span>
                    <span className="font-bold text-slate-900">
                      {selectedAppointmentForConfirm.patient?.fullName ||
                        selectedAppointmentForConfirm.suggestedPatient?.fullName ||
                        'Khách vãng lai (chưa đồng bộ)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Bác sĩ phụ trách:</span>
                    <span className="font-semibold text-slate-900">
                      {selectedAppointmentForConfirm.doctor?.user?.fullName ||
                        selectedAppointmentForConfirm.doctor?.fullName ||
                        'Chưa phân công'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Ngày hẹn:</span>
                    <span className="font-semibold text-slate-900">
                      {formatDateDisplay(selectedAppointmentForConfirm.appointmentDate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Khung giờ:</span>
                    <span className="font-semibold text-slate-900">
                      {selectedAppointmentForConfirm.slot?.slotStartTime
                        ? `${selectedAppointmentForConfirm.slot.slotStartTime.slice(0, 5)} - ${(selectedAppointmentForConfirm.slot.slotEndTime || '').slice(0, 5)}`
                        : (selectedAppointmentForConfirm.appointmentTime || '---').slice(0, 5)}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-600">
                Xác nhận chuyển lịch hẹn{' '}
                <strong className="text-slate-900">{selectedAppointmentForConfirm.appointmentCode}</strong>{' '}
                sang trạng thái <strong>Đã xác nhận</strong>?
              </p>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedAppointmentForConfirm(null)}
                  disabled={isProcessingActionId === selectedAppointmentForConfirm.appointmentId}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 border-none bg-transparent cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = selectedAppointmentForConfirm;
                    await handleConfirmAppointment(target);
                    setSelectedAppointmentForConfirm(null);
                  }}
                  disabled={isProcessingActionId === selectedAppointmentForConfirm.appointmentId}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 border-none cursor-pointer disabled:opacity-50"
                >
                  {isProcessingActionId === selectedAppointmentForConfirm.appointmentId ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang xác nhận...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Xác Nhận Lịch Hẹn</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      <ReceptionAppointmentDetailModal
        isOpen={!!selectedAppointmentForDetail}
        appointment={selectedAppointmentForDetail}
        onClose={() => setSelectedAppointmentForDetail(null)}
        onConfirm={(app) => {
          setSelectedAppointmentForDetail(null);
          setSelectedAppointmentForConfirm(app);
        }}
        onCheckIn={(app) => {
          handleCheckInAppointment(app);
          setSelectedAppointmentForDetail(null);
        }}
        onNoShow={(app) => {
          handleNoShowAppointment(app);
          setSelectedAppointmentForDetail(null);
        }}
        onCancel={(app) => {
          setSelectedAppointmentForDetail(null);
          setSelectedAppointmentForCancel(app);
        }}
        onSync={(app) => {
          setSelectedAppointmentForDetail(null);
          setSelectedAppointmentForSync(app);
        }}
        onConfirmMain={(app) => {
          setSelectedAppointmentForDetail(null);
          setSelectedAppointmentForConfirmMain(app);
        }}
      />

      {/* Check-in Modal (đối chiếu CCCD + SĐT + Consent tại quầy) */}
      <ReceptionCheckInModal
        isOpen={!!selectedAppointmentForCheckIn}
        appointment={selectedAppointmentForCheckIn}
        counterNumber={selectedCounter}
        onClose={() => setSelectedAppointmentForCheckIn(null)}
        onSuccess={(msg) => {
          showToast(msg);
          fetchAppointments();
        }}
        onFollowUpCheckedIn={(invoice) => {
          setSelectedInvoiceForPayment(invoice);
        }}
      />

      {/* Payment Modal (mở thu phí cho lịch tái khám đã check-in) */}
      <ReceptionPaymentModal
        isOpen={!!selectedInvoiceForPayment}
        invoice={selectedInvoiceForPayment}
        onClose={() => setSelectedInvoiceForPayment(null)}
        onPaymentSuccess={() => {
          const paidInvoice = selectedInvoiceForPayment;
          setSelectedInvoiceForPayment(null);
          void completeFollowUpAfterPaid(paidInvoice);
        }}
      />

      {/* Cancel Modal */}
      <ReceptionCancelAppointmentModal
        isOpen={!!selectedAppointmentForCancel}
        appointment={selectedAppointmentForCancel}
        onClose={() => setSelectedAppointmentForCancel(null)}
        onSuccess={() => {
          showToast('Đã hủy lịch hẹn thành công!');
          fetchAppointments();
        }}
      />

      {/* No-Show Confirmation Modal */}
      <Modal
        isOpen={!!selectedAppointmentForNoShow}
        onClose={() => !isProcessingActionId && setSelectedAppointmentForNoShow(null)}
        maxWidth="md"
        title="Xác Nhận Báo Vắng Mặt"
        subtitle={
          selectedAppointmentForNoShow
            ? `Mã lịch hẹn: ${selectedAppointmentForNoShow.appointmentCode}`
            : undefined
        }
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={!!isProcessingActionId}
              onClick={() => setSelectedAppointmentForNoShow(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer border-none"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!!isProcessingActionId}
              onClick={executeNoShowAppointment}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50"
            >
              {isProcessingActionId ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserX className="w-3.5 h-3.5" />
              )}
              <span>Xác nhận vắng mặt</span>
            </button>
          </div>
        }
      >
        <div className="space-y-2.5 text-xs text-slate-700">
          <p className="font-medium text-slate-600">
            Bạn có chắc chắn muốn đánh dấu vắng mặt cho lịch hẹn của bệnh nhân{' '}
            <strong className="text-slate-900">
              {selectedAppointmentForNoShow?.patient?.fullName ||
                selectedAppointmentForNoShow?.appointmentCode}
            </strong>
            ?
          </p>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>Sau khi xác nhận, trạng thái lịch hẹn sẽ chuyển sang "Vắng mặt" và không thể check-in nữa.</span>
          </div>
        </div>
      </Modal>

      {/* Sync Patient Modal (TH1: Khách vãng lai trùng khớp hồ sơ cũ) */}
      <SyncPatientModal
        isOpen={!!selectedAppointmentForSync}
        appointment={selectedAppointmentForSync}
        onClose={() => setSelectedAppointmentForSync(null)}
        onSuccess={() => {
          showToast('Đã đối chiếu và đồng bộ hồ sơ bệnh nhân thành công!');
          fetchAppointments();
        }}
      />

      {/* Confirm Main Patient Modal (TH2 & 3: Xác thực hồ sơ draft sang main) */}
      <ConfirmMainPatientModal
        isOpen={!!selectedAppointmentForConfirmMain}
        patient={selectedAppointmentForConfirmMain?.patient || null}
        appointmentCode={selectedAppointmentForConfirmMain?.appointmentCode}
        onClose={() => setSelectedAppointmentForConfirmMain(null)}
        onSuccess={() => {
          showToast('Đã xác thực hồ sơ bệnh nhân chính thức (Main) thành công!');
          fetchAppointments();
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold animate-in slide-in-from-bottom-5 text-white ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-100" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-100" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
