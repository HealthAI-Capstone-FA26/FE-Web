import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar,
  Clock,
  User,
  Phone,
  CreditCard,
  Building2,
  Stethoscope,
  FileText,
  Ticket,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Printer,
  ArrowRight,
  UserX,
  Activity,
  ShieldCheck,
  Loader2,
  Volume2,
} from 'lucide-react';
import { type AppointmentItem } from '../../../services/appointment/appointment.service';
import { Badge } from '../../../components/common/Badge';
import {
  postTestConsultationService,
  type DiagnosisConclusionItem,
  type TreatmentConsultationItem,
} from '../../../services/doctor/post-test-consultation.service';
import { History, HeartPulse, ClipboardList, Info } from 'lucide-react';
import {
  encounterService,
  type EncounterItem,
  type EncounterVitalSession,
} from '../../../services/encounter/encounter.service';
import { queueTicketService } from '../../../services/queue/queue-ticket.service';
import { doctorService } from '../../../services/doctor/doctor.service';

interface ReceptionAppointmentDetailModalProps {
  isOpen: boolean;
  appointment: AppointmentItem | null;
  onClose: () => void;
  onConfirm?: (appointment: AppointmentItem) => void;
  onCheckIn?: (appointment: AppointmentItem) => void;
  onNoShow?: (appointment: AppointmentItem) => void;
  onCancel?: (appointment: AppointmentItem) => void;
  onSync?: (appointment: AppointmentItem) => void;
  onConfirmMain?: (appointment: AppointmentItem) => void;
  onCallQueueTicket?: () => void;
  onCancelAppointment?: () => void;
  queueTicketCode?: string;
  queueTicketId?: string;
}

export const ReceptionAppointmentDetailModal: React.FC<ReceptionAppointmentDetailModalProps> = ({
  isOpen,
  appointment,
  onClose,
  onConfirm,
  onCheckIn,
  onNoShow,
  onCancel,
  onSync,
  onConfirmMain,
  onCallQueueTicket,
  onCancelAppointment,
  queueTicketCode,
  queueTicketId,
}) => {
  const [encounter, setEncounter] = useState<EncounterItem | null>(null);
  const [isLoadingEncounter, setIsLoadingEncounter] = useState<boolean>(false);
  const [sourceEncounter, setSourceEncounter] = useState<EncounterItem | null>(null);
  const [sourceDiagnoses, setSourceDiagnoses] = useState<DiagnosisConclusionItem[]>([]);
  const [sourceTreatment, setSourceTreatment] = useState<TreatmentConsultationItem | null>(null);
  const [isLoadingSource, setIsLoadingSource] = useState<boolean>(false);
  const [doctorEmail, setDoctorEmail] = useState<string | null>(null);
  const [assignedNurseInfo, setAssignedNurseInfo] = useState<{
    queueOrder: number;
    status: string;
    nurse: { userId: string; email: string; fullName?: string | null } | null;
  } | null>(null);

  useEffect(() => {
    if (isOpen && appointment) {
      const encId = (appointment as any).encounterId || (appointment as any).encounter?.encounterId;
      if (encId) {
        setIsLoadingEncounter(true);
        encounterService
          .getEncounterById(encId)
          .then((data) => setEncounter(data))
          .catch(() => setEncounter(null))
          .finally(() => setIsLoadingEncounter(false));
      } else if (appointment.patientId) {
        setIsLoadingEncounter(true);
        encounterService
          .getEncounters({ patientId: appointment.patientId })
          .then((list) => {
            if (Array.isArray(list) && list.length > 0) {
              const match = list.find((e) => e.appointmentId === appointment.appointmentId);
              setEncounter(match || null);
            } else {
              setEncounter(null);
            }
          })
          .catch(() => setEncounter(null))
          .finally(() => setIsLoadingEncounter(false));
      } else {
        setEncounter(null);
      }

      // Tải thông tin y tá triage được phân công cho phiếu khám (nếu đã có QueueTicket)
      const ticketId = queueTicketId || appointment.queueTicket?.ticketId;
      if (ticketId) {
        queueTicketService
          .getAssignedNurse(ticketId)
          .then((res) => setAssignedNurseInfo(res?.triageAssignment ?? null))
          .catch(() => setAssignedNurseInfo(null));
      } else {
        setAssignedNurseInfo(null);
      }

      // Lấy email bác sĩ (ưu tiên có sẵn trong appointment, nếu thiếu thì gọi getDoctorById)
      const inlineDoctorEmail = appointment.doctor?.user?.email || (appointment.doctor as any)?.email || null;
      if (inlineDoctorEmail) {
        setDoctorEmail(inlineDoctorEmail);
      } else if (appointment.doctorId) {
        doctorService
          .getDoctorById(appointment.doctorId)
          .then((doc) => setDoctorEmail((doc as any)?.user?.email || (doc as any)?.email || null))
          .catch(() => setDoctorEmail(null));
      } else {
        setDoctorEmail(null);
      }

      // Tải chi tiết ca khám gốc đối với ca tái khám
      const sourceEncId = (appointment as any).sourceEncounterId || (appointment as any).sourceEncounter?.encounterId;
      if (sourceEncId) {
        setIsLoadingSource(true);
        Promise.allSettled([
          encounterService.getEncounterById(sourceEncId),
          postTestConsultationService.getDiagnosisConclusions(sourceEncId),
          postTestConsultationService.getTreatmentConsultation(sourceEncId),
        ]).then(([encRes, diagRes, treatRes]) => {
          if (encRes.status === 'fulfilled') setSourceEncounter(encRes.value);
          if (diagRes.status === 'fulfilled') setSourceDiagnoses(diagRes.value || []);
          if (treatRes.status === 'fulfilled') setSourceTreatment(treatRes.value);
        }).finally(() => {
          setIsLoadingSource(false);
        });
      } else {
        setSourceEncounter(null);
        setSourceDiagnoses([]);
        setSourceTreatment(null);
      }
    } else {
      setEncounter(null);
      setSourceEncounter(null);
      setSourceDiagnoses([]);
      setSourceTreatment(null);
      setAssignedNurseInfo(null);
    }
  }, [isOpen, appointment, queueTicketId]);

  if (!isOpen || !appointment) return null;

  // Format date helper
  const formatDateVN = (dateStr?: string) => {
    if (!dateStr) return '---';
    if (typeof dateStr === 'string' && dateStr.includes('-')) {
      const cleanDate = dateStr.slice(0, 10);
      const [y, m, d] = cleanDate.split('-');
      if (y && m && d && y.length === 4) {
        const localDate = new Date(Number(y), Number(m) - 1, Number(d));
        return localDate.toLocaleDateString('vi-VN', {
          weekday: 'long',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
      }
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('vi-VN', {
      weekday: 'long',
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

  const formatTimeSlot = (startTime?: string, endTime?: string, bookingChannel?: string) => {
    if (bookingChannel === 'at_hospital') return 'Đăng ký tại quầy';
    if (!startTime) return 'Theo lịch hẹn';
    const s = formatSingleTime(startTime);
    const e = formatSingleTime(endTime);
    return e ? `${s} - ${e}` : s;
  };

  // Status mapping
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            Chờ xác nhận
          </span>
        );
      case 'confirmed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
            Đã xác nhận
          </span>
        );
      case 'checked_in':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Đã tiếp nhận (Đang chờ khám)
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <Stethoscope className="w-3.5 h-3.5 text-purple-600" />
            Đang khám
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
            Hoàn tất khám
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5 text-rose-500" />
            Đã hủy
          </span>
        );
      case 'no_show':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-300">
            <UserX className="w-3.5 h-3.5 text-slate-500" />
            Vắng mặt / Quá giờ
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  const handlePrintTicket = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-blue-300 font-bold border border-white/10">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-white">
                  {appointment.appointmentType === 'follow_up' || appointment.bookingChannel === 'doctor_follow_up'
                    ? 'Chi Tiết Lịch Tái Khám'
                    : 'Chi Tiết Lịch Hẹn Khám'}
                </h3>
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-blue-500/30 text-blue-200 font-bold border border-blue-400/30">
                  {appointment.bookingChannel === 'online' ? (
                    <>
                      <img src="/images/online_icon.png" alt="Online" className="w-3.5 h-3.5 object-contain" />
                      <span>Đặt Online</span>
                    </>
                  ) : appointment.bookingChannel === 'doctor_follow_up' ? (
                    <>
                      <Calendar className="w-3.5 h-3.5 text-blue-200" />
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
              <p className="text-xs text-blue-200 font-mono mt-0.5">
                Mã lịch hẹn: <span className="font-bold text-white">{appointment.appointmentCode}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white p-2 rounded-xl hover:bg-white/10 transition-colors border-none bg-transparent cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Status & Queue Ticket Banner */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Trạng thái lịch hẹn</div>
              <div className="mt-1.5">{getStatusBadge(appointment.status)}</div>
            </div>

            {appointment.queueTicket ? (
              (() => {
                const prefix =
                  appointment.queueTicket.ticketPrefix ||
                  (appointment.bookingChannel === 'at_hospital' ? 'B' : 'A');
                const numStr = String(appointment.queueTicket.ticketNumber || 1).padStart(3, '0');
                const isPrefixA = prefix === 'A';

                return (
                  <div
                    className={`p-2.5 px-4 rounded-2xl flex items-center gap-3 shadow-md ${isPrefixA
                      ? 'bg-teal-600 text-white'
                      : 'bg-amber-600 text-white'
                      }`}
                  >
                    <Ticket className="w-6 h-6 text-white/80" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-white/80">
                        {isPrefixA ? 'Phiếu Khám (Online)' : 'Phiếu Khám (Tại Quầy)'}
                      </div>
                      <div className="text-xl font-black font-mono leading-none tracking-tight">
                        {prefix}
                        {numStr}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : appointment.status === 'confirmed' ? (
              <div className="p-2.5 px-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Bệnh nhân đã xác nhận, sẵn sàng bấm Check-in để cấp số</span>
              </div>
            ) : null}
          </div>

          {/* Block 1: Patient Information */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
              <User className="w-4 h-4 text-blue-600" />
              <span>Thông Tin Bệnh Nhân Tiếp Nhận</span>
            </div>

            {!appointment.patientId && appointment.suggestedPatientId ? (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-800 font-bold">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Khách vãng lai trùng hồ sơ cũ — Cần đối chiếu CCCD</span>
                </div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Lịch hẹn này chưa gán hồ sơ bệnh nhân chính thức. Vui lòng kiểm tra thẻ CCCD/CMND gốc của người bệnh
                  và bấm nút <strong>"Đối Chiếu CCCD & Đồng Bộ"</strong> bên dưới.
                </p>
                {appointment.suggestedReason && (
                  <div className="text-[10px] text-amber-700 font-mono">
                    Khớp hệ thống: {appointment.suggestedReason}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 font-medium block">Họ và tên:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-slate-900 text-sm">{appointment.patient?.fullName || '---'}</span>
                    {appointment.patient?.status === 'draft' && (
                      <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-yellow-100 text-yellow-800 border border-yellow-300">
                        Draft
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Mã hồ sơ BN:</span>
                  <span className="font-mono font-bold text-blue-700">{appointment.patient?.patientCode || '---'}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Số điện thoại liên hệ:</span>
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {appointment.patient?.phoneNumber || 'Chưa cập nhật'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Số CCCD / Định danh:</span>
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                    {appointment.patient?.identityNumber || 'Chưa có CCCD'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Ngày sinh:</span>
                  <span className="font-semibold text-slate-800">
                    {appointment.patient?.dateOfBirth ? formatDateVN(appointment.patient.dateOfBirth) : '---'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Giới tính:</span>
                  <span className="font-semibold text-slate-800">
                    {appointment.patient?.gender === 'male'
                      ? 'Nam'
                      : appointment.patient?.gender === 'female'
                        ? 'Nữ'
                        : appointment.patient?.gender || '---'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Dân tộc:</span>
                  <span className="font-semibold text-slate-800">
                    {appointment.patient?.ethnicity || 'Chưa cập nhật'}
                  </span>
                </div>
                {appointment.patient?.insuranceNumber && (
                  <div>
                    <span className="text-slate-400 font-medium block">Mã thẻ BHYT:</span>
                    <span className="font-mono font-bold text-emerald-700">{appointment.patient.insuranceNumber}</span>
                  </div>
                )}
                {appointment.patient?.address && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 font-medium block">Địa chỉ thường trú:</span>
                    <span className="text-slate-800 font-medium">{appointment.patient.address}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Block 2: Doctor & Assigned Nurse */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
              <Stethoscope className="w-4 h-4 text-blue-600" />
              <span>Bác Sĩ & Điều Dưỡng Phụ Trách</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="text-slate-400 font-medium block">Bác sĩ khám:</span>
                {appointment.doctor?.fullName ? (
                  <div className="mt-1">
                    <span className="font-extrabold text-slate-900 text-sm">
                      {appointment.doctor.title ? `${appointment.doctor.title} ` : ''}
                      {appointment.doctor.fullName}
                    </span>
                    {doctorEmail && (
                      <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                        {doctorEmail}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 mt-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Chưa tạo phiếu tiếp nhận khám (Lễ tân chỉ định khi tiếp đón)
                  </span>
                )}
              </div>

              <div>
                <span className="text-slate-400 font-medium block">Điều dưỡng: </span>
                {assignedNurseInfo?.nurse ? (
                  <div className="mt-1">
                    <span className="font-extrabold text-slate-900 text-sm">
                      {assignedNurseInfo.nurse.fullName || assignedNurseInfo.nurse.email}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                      STT: <strong className="text-teal-700 font-mono">#{assignedNurseInfo.queueOrder}</strong>
                      {' • '}
                      {assignedNurseInfo.status === 'done'
                        ? 'Đã đo sinh hiệu'
                        : assignedNurseInfo.status === 'in_progress'
                          ? 'Đang đo sinh hiệu'
                          : assignedNurseInfo.status === 'called'
                            ? 'Đã gọi đo'
                            : 'Đang chờ đo'}
                    </span>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 mt-1 rounded-md text-[11px] font-medium bg-slate-50 text-slate-500 border border-slate-200">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    Chưa phân công (Chờ hoàn tất tiếp nhận / thu phí)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Block 3: Appointment Date & Slot */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
              <Clock className="w-4 h-4 text-teal-600" />
              <span>Thời Gian Khám Đã Đặt</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400 font-medium block">Ngày hẹn khám:</span>
                <span className="font-extrabold text-slate-900 capitalize">
                  {formatDateVN(appointment.appointmentDate)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Khung giờ (Slot):</span>
                <span className="font-extrabold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200 inline-block mt-0.5">
                  {formatTimeSlot(
                    appointment.slot?.slotStartTime,
                    appointment.slot?.slotEndTime,
                    appointment.bookingChannel
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Block 4: Chief Complaint / Reason for visit */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <FileText className="w-4 h-4 text-amber-600" />
                <span>Lý Do Khám & Triệu Chứng Ban Đầu</span>
              </div>
              {typeof encounter?.chiefComplaint?.painLevel === 'number' && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${encounter.chiefComplaint.painLevel >= 7
                    ? 'bg-rose-100 text-rose-700 border border-rose-200'
                    : encounter.chiefComplaint.painLevel >= 4
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                >
                  🔥 Mức đau: {encounter.chiefComplaint.painLevel}/10
                </span>
              )}
            </div>

            {encounter?.chiefComplaint ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5 text-slate-800">
                <div>
                  <span className="text-[11px] font-bold text-slate-400 block">Lý do đến khám:</span>
                  <span className="text-sm font-extrabold text-slate-900">
                    {encounter.chiefComplaint.reasonForVisit || appointment.reasonForVisit || 'Khám bệnh'}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] font-bold text-slate-400 block">Ngày bắt đầu triệu chứng:</span>
                  <span className="font-semibold text-slate-800">
                    {encounter.chiefComplaint.symptomOnsetDate
                      ? encounter.chiefComplaint.symptomOnsetDate.slice(0, 10)
                      : 'Chưa ghi nhận'}
                  </span>
                </div>

                <div className="sm:col-span-2">
                  <span className="text-[11px] font-bold text-slate-400 block">Triệu chứng lâm sàng mô tả:</span>
                  <p className="mt-1 p-2.5 bg-slate-50 rounded-xl border border-slate-100 font-medium text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {encounter.chiefComplaint.symptoms || appointment.reasonForVisit || 'Không có ghi chú triệu chứng đặc biệt.'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-slate-700 font-medium bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap leading-relaxed">
                {appointment.reasonForVisit || 'Không có ghi chú triệu chứng trước.'}
              </p>
            )}
          </div>

          {/* Block: Hồ sơ lượt khám ban đầu đối với ca tái khám */}
          {(appointment.appointmentType === 'follow_up' || appointment.bookingChannel === 'doctor_follow_up' || (appointment as any).sourceEncounterId) && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-50/70 to-indigo-50/50 border-2 border-purple-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-purple-200/80 pb-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-purple-700" />
                  <span className="font-extrabold text-purple-950 text-xs sm:text-sm">
                    Hồ Sơ Lượt Khám Ban Đầu (Cơ Sở Chỉ Định Tái Khám)
                  </span>
                </div>
                {sourceEncounter && (
                  <span className="font-mono text-[10px] font-bold text-purple-700 bg-white px-2 py-0.5 rounded-md border border-purple-200">
                    Mã ca: {sourceEncounter.encounterCode}
                  </span>
                )}
              </div>

              {isLoadingSource ? (
                <div className="py-6 text-center space-y-2">
                  <Loader2 className="w-5 h-5 text-purple-600 animate-spin mx-auto" />
                  <span className="text-[11px] text-purple-700 font-medium">Đang tải chi tiết ca khám ban đầu...</span>
                </div>
              ) : sourceEncounter ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3 rounded-xl border border-purple-100">
                    <div>
                      <span className="text-slate-400 font-medium block">Bác sĩ khám ban đầu:</span>
                      <strong className="text-slate-800">{sourceEncounter.doctor?.fullName || 'Bác sĩ chuyên khoa'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 font-medium block">Thời gian ca khám:</span>
                      <span className="text-slate-800 font-semibold">
                        {sourceEncounter.arrivedAt ? formatDateVN(sourceEncounter.arrivedAt) : '---'}
                      </span>
                    </div>
                  </div>

                  {sourceDiagnoses.length > 0 && (
                    <div className="bg-white p-3 rounded-xl border border-purple-100 space-y-2">
                      <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                        <ClipboardList className="w-3.5 h-3.5 text-purple-600" />
                        <span>Chẩn đoán kết luận từ Bác sĩ:</span>
                      </span>
                      <div className="space-y-1.5">
                        {sourceDiagnoses.map((diag) => (
                          <div
                            key={diag.diagnosisId}
                            className="flex items-start gap-2 bg-purple-50/50 p-2 rounded-lg border border-purple-100 text-xs"
                          >
                            <span className="font-mono font-bold text-purple-700 bg-white px-2 py-0.5 rounded border border-purple-200 shrink-0">
                              {diag.icd10Code}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900">{diag.diagnosisName}</span>
                                {diag.isPrimary && (
                                  <span className="text-[9px] bg-red-100 text-red-700 font-extrabold px-1.5 py-0.2 rounded">
                                    Chính
                                  </span>
                                )}
                              </div>
                              {diag.notes && <p className="text-[11px] text-slate-500 mt-0.5">{diag.notes}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {sourceTreatment && (
                    <div className="bg-white p-3 rounded-xl border border-purple-100 space-y-2">
                      {sourceTreatment.followUpRequired && (
                        <div className="p-2 bg-purple-100/70 rounded-lg border border-purple-200">
                          <span className="text-[10px] font-bold text-purple-800 uppercase tracking-wider block">
                            Chỉ định tái khám từ Bác sĩ:
                          </span>
                          <p className="text-purple-950 font-bold text-xs mt-0.5">
                            Bác sĩ yêu cầu tái khám theo dõi
                            {sourceTreatment.followUpIntervalDays
                              ? ` sau ${sourceTreatment.followUpIntervalDays} ngày`
                              : ''}
                          </p>
                        </div>
                      )}

                      {sourceTreatment.treatmentPlan && (
                        <div>
                          <span className="text-slate-400 block text-[11px] font-medium">Kế hoạch điều trị:</span>
                          <p className="text-slate-800 leading-relaxed font-medium bg-slate-50 p-2 rounded-lg border border-slate-100 mt-0.5">
                            {sourceTreatment.treatmentPlan}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 bg-white rounded-xl border border-purple-100 text-slate-600 text-[11px] leading-relaxed flex items-start gap-2">
                  <Info className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>Lịch tái khám do Bác sĩ chỉ định từ lượt khám trước trong bệnh án điện tử.</span>
                </div>
              )}
            </div>
          )}

          {/* Cancel Reason (if cancelled) */}
          {appointment.status === 'cancelled' && appointment.cancelReason && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-1">
              <div className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>Lý do hủy lịch:</span>
              </div>
              <p className="text-xs text-rose-700 font-medium">{appointment.cancelReason}</p>
            </div>
          )}

          {/* Block 5: Encounter & Vital Signs Details (from GET /api/v1/encounters/:id) */}
          {isLoadingEncounter ? (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center py-6 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-teal-600" />
              <span className="text-[11px] font-medium">Đang tải dữ liệu ca khám & sinh hiệu chi tiết...</span>
            </div>
          ) : encounter ? (
            (() => {
              const latestVitalSession: EncounterVitalSession | undefined =
                encounter.vitalSignSessions && encounter.vitalSignSessions.length > 0
                  ? encounter.vitalSignSessions[0]
                  : undefined;

              const getObservationValue = (...codes: string[]): string | number | undefined => {
                if (!latestVitalSession) return undefined;
                const obs = latestVitalSession.observations?.find((o) =>
                  o.item?.itemCode && codes.some((c) => c.toLowerCase() === o.item?.itemCode?.toLowerCase())
                );
                return obs?.observationValue;
              };

              const hasVitals = !!latestVitalSession;
              const pulse = getObservationValue('HR', 'PULSE');
              const bpSys = getObservationValue('SBP', 'BP_SYS', 'BP_SYSTOLIC');
              const bpDia = getObservationValue('DBP', 'BP_DIA', 'BP_DIASTOLIC');
              const temp = getObservationValue('TEMP', 'TEMPERATURE');
              const spo2 = getObservationValue('SPO2');
              const resp = getObservationValue('RR', 'RESP', 'RESPIRATORY_RATE');
              const height = getObservationValue('HEIGHT');
              const weight = getObservationValue('WEIGHT');
              const bmi = getObservationValue('BMI');

              return (
                <div className="p-4 rounded-2xl bg-white border border-teal-200/80 shadow-xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-teal-600" />
                      <span className="font-bold text-slate-900 text-xs">Hồ Sơ Ca Khám & Sinh Hiệu (Encounter EMR)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                        Mã ca: {encounter.encounterCode}
                      </span>
                      {(() => {
                        const statusMap: Record<string, { label: string; variant: 'success' | 'info' | 'warning' | 'critical' }> = {
                          arrived: { label: 'Đang tiếp nhận', variant: 'warning' },
                          registered: { label: 'Chờ đo sinh hiệu', variant: 'warning' },
                          waiting_for_doctor: { label: 'Chờ bác sĩ khám', variant: 'info' },
                          in_progress: { label: 'Đang khám', variant: 'info' },
                          awaiting_diagnostics: { label: 'Chờ thực hiện CLS', variant: 'warning' },
                          diagnostics_in_progress: { label: 'Đang thực hiện CLS', variant: 'info' },
                          awaiting_review: { label: 'Đã có kết quả CLS', variant: 'info' },
                          finished: { label: 'Đã khám xong', variant: 'success' },
                          completed: { label: 'Đã khám xong', variant: 'success' },
                          cancelled: { label: 'Đã hủy', variant: 'critical' },
                        };
                        const meta = statusMap[encounter.status] || { label: encounter.status, variant: 'warning' as const };
                        return (
                          <Badge variant={meta.variant} size="sm">
                            {meta.label}
                          </Badge>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Vitals Summary Grid */}
                  <div>
                    <div className="text-[11px] font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                      <span>Chỉ số sinh hiệu đo gần nhất từ Điều dưỡng:</span>
                      {hasVitals ? (
                        <span className="text-[10px] font-normal text-slate-400">
                          Đo lúc:{' '}
                          {latestVitalSession?.measuredAt?.slice(11, 16) ||
                            latestVitalSession?.createdAt?.slice(11, 16) ||
                            '---'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full">
                          Chưa có dữ liệu sinh hiệu
                        </span>
                      )}
                    </div>

                    {hasVitals ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Huyết áp</span>
                          <span className="font-extrabold text-blue-900">
                            {bpSys && bpDia ? `${bpSys}/${bpDia}` : '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">mmHg</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Mạch (Nhịp tim)</span>
                          <span className="font-extrabold text-rose-700">
                            {pulse ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">bpm</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Thân nhiệt</span>
                          <span className="font-extrabold text-amber-700">
                            {temp ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">°C</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">SpO2 (Oxy máu)</span>
                          <span
                            className={`font-extrabold ${spo2 && Number(spo2) < 95 ? 'text-rose-600' : 'text-teal-700'
                              }`}
                          >
                            {spo2 ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">%</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Chiều cao</span>
                          <span className="font-bold text-slate-800">
                            {height ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">cm</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Cân nặng</span>
                          <span className="font-bold text-slate-800">
                            {weight ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">kg</span>
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Chỉ số BMI</span>
                          <span className="font-bold text-slate-800">
                            {bmi ?? '---'}
                          </span>
                        </div>

                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/60">
                          <span className="text-[10px] text-slate-400 block font-medium">Nhịp thở</span>
                          <span className="font-bold text-slate-800">
                            {resp ?? '---'}{' '}
                            <span className="text-[9px] font-normal text-slate-400">lần/phút</span>
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-[11px]">
                        Lượt khám này chưa ghi nhận đo sinh hiệu từ Điều dưỡng.
                      </div>
                    )}
                  </div>

                  {/* Identity verification logs */}
                  {encounter.identityVerifications && encounter.identityVerifications.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                        <span>Lịch sử xác minh giấy tờ danh tính:</span>
                      </span>
                      <div className="space-y-1">
                        {encounter.identityVerifications.map((iv) => (
                          <div
                            key={iv.verificationId}
                            className="flex items-center justify-between p-1.5 bg-slate-50 rounded-lg text-[10px]"
                          >
                            <span className="font-semibold text-slate-700 uppercase">
                              {iv.verificationMethod.replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`font-bold ${iv.verificationStatus === 'verified'
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                                }`}
                            >
                              {iv.verificationStatus === 'verified'
                                ? '✓ Đã xác thực CCCD'
                                : '✗ Không khớp'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            {appointment.queueTicket && (
              <button
                type="button"
                onClick={handlePrintTicket}
                className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                <span>In phiếu khám</span>
              </button>
            )}

            {(appointment.status === 'pending' || appointment.status === 'confirmed') && onCancel && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCancel(appointment);
                }}
                className="px-3.5 py-2 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-all cursor-pointer"
              >
                Hủy lịch
              </button>
            )}

            {appointment.status === 'confirmed' && onNoShow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNoShow(appointment);
                }}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 border-none rounded-xl transition-all cursor-pointer"
              >
                Báo vắng mặt
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-all cursor-pointer"
            >
              Đóng
            </button>

            {/* Nút Hủy lịch hẹn (khi chưa thanh toán / pending) */}
            {appointment.status === 'pending' && onCancelAppointment && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCancelAppointment();
                }}
                className="px-4 py-2 text-xs font-bold text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>Hủy Lịch Hẹn</span>
              </button>
            )}

            {/* Nút Gọi số nhanh từ modal */}
            {onCallQueueTicket && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCallQueueTicket();
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-all shadow-sm flex items-center gap-1.5 border-none cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>Gọi Số {queueTicketCode ? `(${queueTicketCode})` : ''}</span>
              </button>
            )}

            {/* TH1: Nút đối chiếu CCCD nếu chưa có patientId */}
            {!appointment.patientId && appointment.suggestedPatientId && onSync && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSync(appointment);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all shadow-sm flex items-center gap-1.5 border-none cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Đối Chiếu CCCD & Đồng Bộ</span>
              </button>
            )}

            {/* TH2 & 3: Nút xác thực draft sang main (chỉ hiện cho lịch online/guest; walk_in tự chuyển khi thu tiền) */}
            {appointment.patient?.status === 'draft' && appointment.bookingChannel !== 'walk_in' && onConfirmMain && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onConfirmMain(appointment);
                }}
                className="px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <User className="w-4 h-4 text-emerald-600" />
                <span>Xác Thực Hồ Sơ (Draft → Main)</span>
              </button>
            )}

            {appointment.status === 'pending' && appointment.bookingChannel !== 'walk_in' && appointment.patientId && onConfirm && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onConfirm(appointment);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-sm flex items-center gap-1.5 border-none cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Xác Nhận Lịch</span>
              </button>
            )}

            {appointment.status === 'confirmed' && appointment.patientId && !appointment.queueTicket && onCheckIn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCheckIn(appointment);
                }}
                className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all shadow-md flex items-center gap-1.5 border-none cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Tiếp Nhận & Check-in (Cấp STT)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
