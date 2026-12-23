import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Megaphone,
  Volume2,
  RefreshCw,
  CheckCircle2,
  Clock,
  Building2,
  Users,
  Search,
  Check,
  AlertCircle,
  VolumeX,
  Calendar,
  ShieldCheck,
  Eye,
  Stethoscope,
  Ticket,
  CreditCard,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { Modal } from '../../components/common/Modal';
import { LiquidChromeButton } from '../../components/common/LiquidChromeButton';
import { queueTicketService, type QueueTicketItem } from '../../services/queue/queue-ticket.service';
import { doctorService, type DoctorResponse } from '../../services/doctor/doctor.service';
import {
  encounterService,
  formatAssignedNurseMessage,
  type CompleteRegistrationResponse,
} from '../../services/encounter/encounter.service';
import { getVietnameseVoice, speakVietnameseText } from '../../utils/vietnameseTts';
import { invoiceService, type InvoiceData } from '../../services/payment/invoice.service';
import { appointmentService, type AppointmentItem } from '../../services/appointment/appointment.service';
import { patientService } from '../../services/patient/patient.service';
import { chiefComplaintService } from '../../services/reception/chief-complaint.service';
import { consentService } from '../../services/consent/consent.service';
import { IdentityVerificationHistoryModal } from './components/IdentityVerificationHistoryModal';
import { ReceptionIntakeModal, type IntakeData } from './components/ReceptionIntakeModal';
import { ReceptionPaymentModal } from './components/ReceptionPaymentModal';
import { ReceptionAppointmentDetailModal } from './components/ReceptionAppointmentDetailModal';

// Helper phát tiếng chuông phát thanh bệnh viện (3 nốt nhạc) dùng Web Audio API
const playQueueChime = (): Promise<void> => {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        resolve();
        return;
      }
      const ctx = new AudioCtx();

      // Nốt nhạc chuông bệnh viện: C5 (523.25Hz), E5 (659.25Hz), G5 (783.99Hz)
      const notes = [
        { freq: 523.25, duration: 0.22, time: 0 },
        { freq: 659.25, duration: 0.22, time: 0.18 },
        { freq: 783.99, duration: 0.45, time: 0.36 },
      ];

      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.time);

        gain.gain.setValueAtTime(0.01, ctx.currentTime + n.time);
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + n.time + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n.time + n.duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(ctx.currentTime + n.time);
        osc.stop(ctx.currentTime + n.time + n.duration);
      });

      setTimeout(() => {
        ctx.close().catch(() => { });
        resolve();
      }, 800);
    } catch (e) {
      console.warn('Lỗi Web Audio API:', e);
      resolve();
    }
  });
};

// Helper đọc loa phát thanh gọi số bằng tiếng Việt (Web Speech API + Google TTS Fallback)
const speakQueueAnnouncement = (
  ticketCode: string,
  patientName?: string,
  counterName?: string,
  selectedVoiceURI?: string
) => {
  // Đọc mã số tách rời ký tự để rõ ràng hơn (VD: "B001" -> "B 0 0 1")
  const formattedCode = ticketCode.split('').join(' ');
  const counterStr = counterName || 'Quầy tiếp nhận';
  const isGeneric = !patientName || patientName === 'Bệnh nhân chưa đặt tên' || patientName.includes('vãng lai');
  const nameStr = isGeneric ? 'quý khách' : `bệnh nhân ${patientName}`;

  // Câu phát thanh chuẩn bệnh viện: "Xin mời quý khách / bệnh nhân Nguyễn Văn A, số thứ tự B 0 0 1, đến Quầy 01"
  const textToSpeak = `Xin mời ${nameStr}, số thứ tự ${formattedCode}, đến ${counterStr}.`;

  // Phát nhạc chuông trước, sau đó phát câu đọc
  playQueueChime().then(() => {
    speakVietnameseText(textToSpeak, selectedVoiceURI);
  });
};

// Helper lấy ngày hiện tại theo giờ địa phương (tránh lệch timezone UTC)
const getLocalDateString = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Phiếu đang được quầy khác phục vụ ("Quầy 01", "01", "1" được coi là cùng một quầy)
const isAtOtherCounter = (ticket: QueueTicketItem, counter: string) => {
  const toNumber = (v?: string | null) => Number((v || '').replace(/\D/g, ''));
  const owner = toNumber(ticket.counterNumber);
  return ticket.status === 'called' && owner > 0 && owner !== toNumber(counter);
};

const ReceptionQueueCallingBoard: React.FC = () => {
  const todayStr = getLocalDateString();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedCounter, setSelectedCounter] = useState<string>(
    () => window.localStorage.getItem('reception_selected_counter') || 'Quầy 01'
  );
  useEffect(() => {
    window.localStorage.setItem('reception_selected_counter', selectedCounter);
  }, [selectedCounter]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'all' | 'waiting' | 'called' | 'done' | 'closed'>('waiting');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [isAudioEnabled, setIsAudioEnabled] = useState<boolean>(true);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('google_tts_vi');

  useEffect(() => {
    const updateVoices = () => {
      if ('speechSynthesis' in window) {
        const vList = window.speechSynthesis.getVoices();
        setAvailableVoices(vList);
        const defaultVi = vList.find(
          (v) =>
            v.lang.toLowerCase().startsWith('vi') ||
            v.name.toLowerCase().includes('tiếng việt') ||
            v.name.toLowerCase().includes('vietnamese')
        );
        if (defaultVi) {
          setSelectedVoiceURI(defaultVi.voiceURI);
        } else {
          setSelectedVoiceURI('google_tts_vi');
        }
      } else {
        setSelectedVoiceURI('google_tts_vi');
      }
    };

    updateVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  const [tickets, setTickets] = useState<QueueTicketItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorResponse[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCallingNext, setIsCallingNext] = useState<boolean>(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // State Modal Tiếp Đón & Khai Báo Lâm Sàng Ban Đầu (Chief Complaint & Intake)
  const [intakeModalTicket, setIntakeModalTicket] = useState<QueueTicketItem | null>(null);

  // ── State luồng thanh toán phí khám trước khi tạo Encounter ──────────────
  // Ticket đang chờ xử lý thanh toán
  const [pendingPaymentTicket, setPendingPaymentTicket] = useState<QueueTicketItem | null>(null);
  // Invoice phí khám (consultation) của ticket đó — null nếu chưa tạo
  const [consultationInvoice, setConsultationInvoice] = useState<InvoiceData | null>(null);
  // true khi đang gọi API kiểm tra / tạo invoice
  const [isCheckingInvoice, setIsCheckingInvoice] = useState<string | null>(null);
  // Modal thanh toán
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // State Modal Xem Lịch Sử Xác Minh Danh Tính (Chức năng 6 GET)
  const [historyModalEncounterId, setHistoryModalEncounterId] = useState<string | null>(null);
  const [historyModalPatientName, setHistoryModalPatientName] = useState<string>('');
  const [historyModalPatientIdentity, setHistoryModalPatientIdentity] = useState<string>('');
  const [historyModalEncounterCode, setHistoryModalEncounterCode] = useState<string>('');
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);

  // State Modal Xem Chi Tiết Lịch Khám & Gọi Số
  const [detailModalAppointment, setDetailModalAppointment] = useState<AppointmentItem | null>(null);
  const [detailModalTicket, setDetailModalTicket] = useState<QueueTicketItem | null>(null);

  // State Modal Hủy số thứ tự (PATCH /queue-tickets/:id/cancel)
  const [cancelModalTicket, setCancelModalTicket] = useState<QueueTicketItem | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isCancellingTicket, setIsCancellingTicket] = useState<boolean>(false);

  // State Modal xác nhận Bỏ số thứ tự (PATCH /queue-tickets/:id/skip)
  const [skipModalTicket, setSkipModalTicket] = useState<QueueTicketItem | null>(null);
  const [isSkippingTicket, setIsSkippingTicket] = useState<boolean>(false);

  // State Modal Hủy lịch hẹn chưa thanh toán ngay tại bảng Gọi số (PATCH /appointments/:id/cancel)
  const [cancelApptTicket, setCancelApptTicket] = useState<QueueTicketItem | null>(null);
  const [cancelApptReason, setCancelApptReason] = useState<string>('');
  const [isCancellingAppt, setIsCancellingAppt] = useState<boolean>(false);


  const [notification, setNotification] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  useEffect(() => {
    const fetchMeta = async () => {
      try {
        const docs = await doctorService.getDoctors();
        setDoctors(docs);
      } catch (err) {
        console.error('Lỗi tải danh mục bác sĩ:', err);
      }
    };
    fetchMeta();
  }, []);

  const fetchTickets = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const queryDate = selectedDate || getLocalDateString();
      const query = {
        date: queryDate,
        departmentId: selectedDepartmentId !== 'all' ? selectedDepartmentId : undefined,
      };
      const [data, pendingInvs] = await Promise.all([
        queueTicketService.getQueueTickets(query),
        invoiceService.findMany({ status: 'pending' }).catch(() => [] as InvoiceData[]),
      ]);
      setPendingPaymentInvoices(Array.isArray(pendingInvs) ? pendingInvs : []);
      setTickets(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Lỗi tải danh sách hàng đợi:', err);
      showToast(err.message || 'Không thể tải danh sách hàng đợi', 'error');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [selectedDepartmentId, selectedDate]);

  useEffect(() => {
    fetchTickets();
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchTickets(true);
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [fetchTickets]);

  // Realtime Socket.IO (/queue-display) đồng bộ khi có vé mới, gọi số, hoàn tất, hủy số hoặc bỏ số
  useEffect(() => {
    const rawApiUrl: string = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1';
    let socketBaseUrl = 'http://localhost:3000';
    try {
      const parsed = new URL(rawApiUrl);
      socketBaseUrl = `${parsed.protocol}//${parsed.host}`;
    } catch {
      // giữ fallback
    }

    const queryDate = selectedDate || getLocalDateString();
    const socket: Socket = io(`${socketBaseUrl}/queue-display`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });

    const handleTicketRemovedOrUpdated = (payload: { ticketId?: string; status?: QueueTicketItem['status'] }) => {
      if (payload?.ticketId && (payload.status === 'cancelled' || payload.status === 'skipped')) {
        setTickets((prev) =>
          prev.map((t) => (t.ticketId === payload.ticketId ? { ...t, status: payload.status! } : t))
        );
      }
      fetchTickets(true);
    };

    socket.on('connect', () => {
      socket.emit('subscribe', { date: queryDate });
    });
    socket.on('queue-ticket-issued', () => fetchTickets(true));
    socket.on('queue-ticket-called', () => fetchTickets(true));
    socket.on('queue-ticket-done', () => fetchTickets(true));
    socket.on('queue-ticket-cancelled', handleTicketRemovedOrUpdated);
    socket.on('queue-ticket-skipped', handleTicketRemovedOrUpdated);

    return () => {
      socket.disconnect();
    };
  }, [selectedDate, fetchTickets]);

  const formatTicketCode = (ticket: QueueTicketItem) => {
    const numStr = String(ticket.ticketNumber).padStart(3, '0');
    return `${ticket.ticketPrefix}${numStr}`;
  };

  // BE trả slotStartTime / slotEndTime dạng UTC giả (giờ bệnh viện), nên đọc theo UTC
  const formatSlotTimeUtc = (iso?: string | null): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  };

  const formatSlotEndFallbackUtc = (startIso: string, endIso?: string | null): string => {
    if (endIso) return formatSlotTimeUtc(endIso);
    const d = new Date(startIso);
    if (Number.isNaN(d.getTime())) return '';
    const end = new Date(d.getTime() + 120 * 60_000);
    return `${String(end.getUTCHours()).padStart(2, '0')}:${String(end.getUTCMinutes()).padStart(2, '0')}`;
  };

  const stats = useMemo(() => {
    const waiting = tickets.filter((t) => t.status === 'waiting');
    const called = tickets.filter((t) => t.status === 'called');
    const done = tickets.filter((t) => t.status === 'done');
    const closed = tickets.filter((t) => t.status === 'skipped' || t.status === 'cancelled');
    return {
      waitingCount: waiting.length,
      calledCount: called.length,
      doneCount: done.length,
      closedCount: closed.length,
      totalCount: tickets.length,
      nextTicket: waiting[0] || null,
      currentServingTicket: called.find((t) => !isAtOtherCounter(t, selectedCounter)) || null,
    };
  }, [tickets, selectedCounter]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (activeTab === 'waiting' && t.status !== 'waiting') return false;
      if (activeTab === 'called' && t.status !== 'called') return false;
      if (activeTab === 'done' && t.status !== 'done') return false;
      if (activeTab === 'closed' && t.status !== 'skipped' && t.status !== 'cancelled') return false;

      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase();
        const code = formatTicketCode(t).toLowerCase();
        const patName = t.appointment?.patient?.fullName?.toLowerCase() || '';
        const patPhone = t.appointment?.patient?.phoneNumber || '';
        const deptName = t.department?.departmentName?.toLowerCase() || '';
        if (!code.includes(kw) && !patName.includes(kw) && !patPhone.includes(kw) && !deptName.includes(kw)) {
          return false;
        }
      }
      return true;
    });
  }, [tickets, activeTab, searchKeyword]);

  const handleReplayAudio = (ticket: QueueTicketItem) => {
    const code = formatTicketCode(ticket);
    showToast(`Đã phát lại loa gọi số ${code}!`, 'info');
    speakQueueAnnouncement(
      code,
      ticket.appointment?.patient?.fullName,
      ticket.counterNumber || selectedCounter,
      selectedVoiceURI
    );
  };

  const handleCallNext = async () => {
    if (!stats.nextTicket) {
      showToast('Hiện tại không còn bệnh nhân nào đang chờ trong hàng đợi', 'info');
      return;
    }
    setIsCallingNext(true);
    try {
      const calledTicket = await queueTicketService.callNext(selectedCounter);
      const code = formatTicketCode(calledTicket);
      const matchedTicket = tickets.find((t) => t.ticketId === calledTicket.ticketId);
      const patientName =
        matchedTicket?.appointment?.patient?.fullName ||
        calledTicket.appointment?.patient?.fullName;

      showToast(`Đã gọi số ${code} đến ${selectedCounter}!`, 'success');
      fetchTickets(true);

      if (isAudioEnabled) {
        speakQueueAnnouncement(
          code,
          patientName,
          selectedCounter,
          selectedVoiceURI
        );
      }
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi gọi số tiếp theo', 'error');
      fetchTickets(true);
    } finally {
      setIsCallingNext(false);
    }
  };

  const handleCallSpecificTicket = async (ticket: QueueTicketItem) => {
    // Nếu phiếu đã ở trạng thái đang gọi ('called'), chỉ phát lại âm thanh mà không gửi API đổi trạng thái để tránh lỗi BE
    if (ticket.status === 'called') {
      handleReplayAudio(ticket);
      return;
    }

    if (stats.nextTicket && ticket.ticketId !== stats.nextTicket.ticketId) {
      showToast(
        `Hàng đợi hoạt động theo thứ tự ưu tiên: cần gọi số đầu hàng đợi (${formatTicketCode(stats.nextTicket)}) trước`,
        'info'
      );
      return;
    }

    setActionLoadingId(ticket.ticketId);
    try {
      await queueTicketService.callTicket(ticket.ticketId, selectedCounter);
      const code = formatTicketCode(ticket);
      showToast(`Đã gọi số ${code} đến ${selectedCounter}!`, 'success');
      fetchTickets(true);

      if (isAudioEnabled) {
        speakQueueAnnouncement(
          code,
          ticket.appointment?.patient?.fullName,
          selectedCounter,
          selectedVoiceURI
        );
      }
    } catch (err: any) {
      if (err.message?.includes('called')) {
        handleReplayAudio(ticket);
      } else {
        showToast(err.message || 'Lỗi khi gọi số', 'error');
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSkipTicket = (ticket: QueueTicketItem) => {
    setSkipModalTicket(ticket);
  };

  const handleConfirmSkipTicket = async () => {
    if (!skipModalTicket) return;
    const code = formatTicketCode(skipModalTicket);
    setIsSkippingTicket(true);
    try {
      await queueTicketService.skipTicket(skipModalTicket.ticketId);
      showToast(`Đã bỏ số ${code} (khách không đến). Chỗ của khung giờ đã được trả lại.`, 'info');
      setSkipModalTicket(null);
      fetchTickets(true);
    } catch (err: any) {
      showToast(err?.message || `Không thể bỏ số ${code}. Vui lòng tải lại danh sách.`, 'error');
      setSkipModalTicket(null);
      fetchTickets(true);
    } finally {
      setIsSkippingTicket(false);
    }
  };

  const handleOpenCancelModal = (ticket: QueueTicketItem) => {
    setCancelModalTicket(ticket);
    setCancelReason('');
  };

  const handleConfirmCancelTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalTicket) return;
    const trimmedReason = cancelReason.trim();
    if (!trimmedReason) {
      showToast('Vui lòng nhập lý do hủy số (tối đa 255 ký tự).', 'error');
      return;
    }

    const code = formatTicketCode(cancelModalTicket);
    setIsCancellingTicket(true);
    try {
      await queueTicketService.cancelTicket(cancelModalTicket.ticketId, trimmedReason);
      showToast(`Đã hủy số ${code}. Chỗ của khung giờ đã được trả lại.`, 'info');
      setCancelModalTicket(null);
      setCancelReason('');
      fetchTickets(true);
    } catch (err: any) {
      showToast(err?.message || `Không thể hủy số ${code}.`, 'error');
      fetchTickets(true);
    } finally {
      setIsCancellingTicket(false);
    }
  };

  const handleOpenCancelApptModal = (ticket: QueueTicketItem) => {
    setCancelApptTicket(ticket);
    setCancelApptReason('Bệnh nhân từ chối khám do không phù hợp chi phí');
  };

  const handleConfirmCancelAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    const apptId = cancelApptTicket?.appointmentId || cancelApptTicket?.appointment?.appointmentId;
    if (!cancelApptTicket || !apptId) return;
    const reason = cancelApptReason.trim();
    if (!reason) {
      showToast('Vui lòng nhập lý do hủy lịch hẹn.', 'error');
      return;
    }

    const code = formatTicketCode(cancelApptTicket);
    setIsCancellingAppt(true);
    try {
      await appointmentService.cancelAppointment(apptId, reason);
      showToast(`Đã hủy lịch hẹn của số ${code} và trả lại chỗ trống cho slot.`, 'info');
      setCancelApptTicket(null);
      setCancelApptReason('');
      fetchTickets(true);
    } catch (err: any) {
      showToast(err?.message || `Không thể hủy lịch hẹn của số ${code}.`, 'error');
    } finally {
      setIsCancellingAppt(false);
    }
  };

  /**
   * Điểm vào chính khi lễ tân bấm "Tiếp nhận xong" trên một ticket đang ở 'called'.
   *
   * Quy trình chuẩn:
   * 1. Mở ReceptionIntakeModal để đối chiếu danh tính, ghi nhận triệu chứng & tạo Encounter.
   * 2. Sau khi tạo Encounter thành công, handleIntakeSuccess sẽ tự động kiểm tra/tạo hóa đơn và mở modal thanh toán.
   */
  const handleServeTicket = (ticket: QueueTicketItem) => {
    if (isAtOtherCounter(ticket, selectedCounter)) {
      showToast(`Số này đang được phục vụ tại ${ticket.counterNumber}.`, 'error');
      return;
    }
    // Mở trực tiếp Modal Tiếp Đón & Khai Báo Lâm Sàng Ban Đầu (hỗ trợ cả Online A-xxx và Vãng lai B-xxx)
    setIntakeModalTicket(ticket);
  };

  // Lưu appointmentId và encounterId đang chờ thanh toán để tạo Encounter / hoàn tất tiếp đón
  const [pendingAppointmentId, setPendingAppointmentId] = useState<string | null>(null);
  const [pendingEncounterId, setPendingEncounterId] = useState<string | null>(null);
  const [pendingIntakeData, setPendingIntakeData] = useState<IntakeData | null>(null);
  const [isIssuingWalkinTicket, setIsIssuingWalkinTicket] = useState<boolean>(false);

  /** Cấp nhanh số vãng lai tại quầy (dành cho lễ tân cấp hộ) */
  const handleQuickIssueWalkInTicket = async () => {
    setIsIssuingWalkinTicket(true);
    try {
      const newT = await queueTicketService.issueAtHospitalTicket();
      const code = `${newT.ticketPrefix}${String(newT.ticketNumber).padStart(3, '0')}`;
      showToast(`Đã cấp số thứ tự mới: ${code}`, 'success');
      fetchTickets(true);
    } catch (err: any) {
      showToast(err.message || 'Lỗi cấp số thứ tự', 'error');
    } finally {
      setIsIssuingWalkinTicket(false);
    }
  };

  /**
   * Helper nạp đầy đủ thông tin lâm sàng, xác minh danh tính và chính sách cam kết (Consent)
   * vào Encounter trước khi gọi completeRegistration để chuyển sang hàng đợi Điều dưỡng
   */
  const completeEncounterRegistration = async (
    targetEncounter: { encounterId: string; patientId?: string },
    intakeData?: IntakeData | null
  ) => {
    const encId = targetEncounter.encounterId;
    let pId = targetEncounter.patientId || intakeData?.patientId;
    let patientDetail: any = null;

    if (!pId) {
      try {
        const encDetail = await encounterService.getEncounterById(encId);
        pId = encDetail?.patientId;
        patientDetail = encDetail?.patient;
      } catch (e) {
        console.warn('Không thể tra cứu chi tiết encounter để lấy patientId:', e);
      }
    }

    if (pId && !patientDetail) {
      try {
        patientDetail = await patientService.getPatientById(pId);
      } catch (pErr) {
        console.warn('Không thể tải chi tiết bệnh nhân:', pErr);
      }
    }

    const patientIdentityNumber =
      intakeData?.identityVerification?.identityNumber ||
      patientDetail?.identityNumber ||
      undefined;
    const patientInsuranceNumber =
      intakeData?.identityVerification?.insuranceNumber ||
      patientDetail?.insuranceNumber ||
      undefined;

    if (intakeData) {
      // 1. Ghi nhận lý do khám & triệu chứng ban đầu (Chief Complaint)
      if (intakeData.chiefComplaint?.reasonForVisit) {
        try {
          await chiefComplaintService.upsert(encId, intakeData.chiefComplaint);
        } catch (ccErr) {
          console.warn('Lỗi ghi nhận lý do khám ban đầu:', ccErr);
        }
      }

      // 2. Ghi nhận log xác minh danh tính
      if (intakeData.identityVerification) {
        try {
          await encounterService.recordIdentityVerification(encId, {
            ...intakeData.identityVerification,
            identityNumber: patientIdentityNumber,
            insuranceNumber: patientInsuranceNumber,
          });
        } catch (idErr) {
          console.warn('Lỗi ghi nhận xác minh danh tính:', idErr);
        }
      }

      // 3. Ghi nhận các cam kết/chính sách bắt buộc (Consents)
      if (pId) {
        try {
          await consentService.ensureSelectedAiConsents(
            pId,
            encId,
            intakeData.consents
          );
        } catch (csErr) {
          console.warn('Lỗi lưu chính sách cam kết của bệnh nhân:', csErr);
        }
      }
    } else {
      // Nếu không có intakeData (vd: thanh toán lại từ danh sách phiếu)
      if (patientIdentityNumber) {
        try {
          await encounterService.recordIdentityVerification(encId, {
            verificationMethod: 'national_id_card',
            verificationStatus: 'verified',
            identityNumber: patientIdentityNumber,
            insuranceNumber: patientInsuranceNumber,
          });
        } catch (idErr) {
          console.warn('Lỗi ghi nhận xác minh danh tính bổ sung:', idErr);
        }
      }
    }

    // 4. Kiểm tra đầy đủ điều kiện và chuyển trạng thái Encounter: arrived -> registered
    // (Backend tự động chuyển Patient.status từ draft -> main và đẩy vào TriageQueueEntry)
    return await encounterService.completeRegistration(encId);
  };

  /** Sau khi tiếp nhận thành công -> tự động mở hóa đơn phí khám để thu tiền */
  const handleIntakeSuccess = async (result?: any) => {
    fetchTickets(true);
    if (!result) return;

    const appointmentId = typeof result === 'object' ? result.appointment?.appointmentId : null;
    const invoice = typeof result === 'object' ? result.invoice : null;
    const encounterId = typeof result === 'object' ? (result.encounterId || result.encounter?.encounterId) : (typeof result === 'string' ? result : null);
    const intakeData = typeof result === 'object' ? result.intakeData : null;

    if (intakeData) setPendingIntakeData(intakeData);
    if (appointmentId) setPendingAppointmentId(appointmentId);
    if (encounterId) setPendingEncounterId(encounterId);

    try {
      let finalInvoice: InvoiceData | null = invoice || null;

      // Nếu trong result chưa có invoice, tìm theo appointmentId hoặc encounterId
      if (!finalInvoice) {
        if (appointmentId) {
          const invoices = await invoiceService.findMany({ appointmentId });
          finalInvoice = invoices.find((inv) => inv.status !== 'cancelled') || null;
          if (!finalInvoice) {
            finalInvoice = await invoiceService.generate({ appointmentId });
          }
        } else if (encounterId) {
          const invoices = await invoiceService.findMany({ encounterId });
          finalInvoice = invoices.find((inv) => inv.status !== 'cancelled') || null;
          if (!finalInvoice) {
            finalInvoice = await invoiceService.generate({ encounterId });
          }
        }
      }

      // Nếu hóa đơn chưa thanh toán -> mở modal thu tiền viện phí
      if (finalInvoice && finalInvoice.status !== 'paid') {
        setConsultationInvoice(finalInvoice);
        setIsPaymentModalOpen(true);
      } else if (finalInvoice && finalInvoice.status === 'paid') {
        // Nếu đã thanh toán từ trước (online)
        if (appointmentId) {
          const createdEnc = await encounterService.createFromPaidAppointment(appointmentId);
          const regRes = await completeEncounterRegistration(createdEnc, intakeData);
          showToast(
            formatAssignedNurseMessage(regRes, 'Hồ sơ đã thanh toán, đã tự động chuyển sang phòng Điều dưỡng đo sinh hiệu!'),
            'success',
          );
          fetchTickets(true);
        } else if (encounterId) {
          const regRes = await completeEncounterRegistration({ encounterId, patientId: intakeData?.patientId }, intakeData);
          showToast(
            formatAssignedNurseMessage(regRes, 'Hồ sơ đã thanh toán, đã tự động chuyển sang phòng Điều dưỡng đo sinh hiệu!'),
            'success',
          );
          fetchTickets(true);
        }
      }
    } catch (err: any) {
      console.warn('Lỗi kiểm tra/mở hóa đơn sau khi tiếp nhận:', err);
      showToast('Đã lưu thông tin tiếp đón, nhưng chưa mở được hóa đơn phí khám. Vui lòng thử lại!', 'error');
    }
  };

  const [isOpeningPaymentTicketId, setIsOpeningPaymentTicketId] = useState<string | null>(null);
  const [paidTicketIds, setPaidTicketIds] = useState<Set<string>>(new Set());
  const [pendingPaymentInvoices, setPendingPaymentInvoices] = useState<InvoiceData[]>([]);

  /** Mở lại modal thu tiền phí khám cho một phiếu tiếp nhận đã xong nhưng chưa thanh toán */
  const handleOpenPaymentForTicket = async (ticket: QueueTicketItem) => {
    const apptId = ticket.appointmentId || ticket.appointment?.appointmentId;
    const pId = ticket.appointment?.patientId || ticket.appointment?.patient?.patientId;

    if (!apptId && !pId) {
      showToast('Phiếu này chưa liên kết lịch hẹn hoặc hồ sơ bệnh nhân.', 'error');
      return;
    }

    setIsOpeningPaymentTicketId(ticket.ticketId);
    try {
      // 1. Kiểm tra trước trong danh sách pendingPaymentInvoices đã có sẵn
      let unpaidInvoice = pendingPaymentInvoices.find(
        (inv) =>
          inv.status === 'pending' &&
          ((apptId && inv.appointmentId === apptId) ||
            (pId && inv.patientId === pId && inv.invoiceType === 'consultation'))
      );

      // 2. Nếu chưa tìm thấy, gọi API findMany theo appointmentId hoặc patientId
      if (!unpaidInvoice) {
        let invoices = apptId ? await invoiceService.findMany({ appointmentId: apptId }) : [];
        if ((!invoices || invoices.length === 0) && pId) {
          invoices = await invoiceService.findMany({ patientId: pId });
        }
        unpaidInvoice = invoices.find((inv) => inv.status !== 'cancelled' && inv.status !== 'paid');

        if (!unpaidInvoice) {
          const paidInvoice = invoices.find((inv) => inv.status === 'paid');
          if (paidInvoice) {
            setPaidTicketIds((prev) => new Set(prev).add(ticket.ticketId));
            showToast('Lượt khám này đã hoàn tất thanh toán.', 'info');
            return;
          }
        }
      }

      if (unpaidInvoice) {
        if (apptId) setPendingAppointmentId(apptId);
        setPendingPaymentTicket(ticket);
        setConsultationInvoice(unpaidInvoice);
        try {
          if (apptId) {
            const stored = localStorage.getItem(`pending_intake_${apptId}`);
            if (stored) {
              setPendingIntakeData(JSON.parse(stored));
            }
          }
        } catch (e) {
          console.warn('Lỗi khôi phục intakeData từ localStorage:', e);
        }
        setIsPaymentModalOpen(true);
      } else {
        showToast('Chưa có hóa đơn viện phí cho lượt khám này.', 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'Không thể kiểm tra hóa đơn cho phiếu này.', 'error');
    } finally {
      setIsOpeningPaymentTicketId(null);
    }
  };

  /** Sau khi thanh toán thành công → tạo encounter từ appointment và hoàn tất chuyển hàng đợi điều dưỡng */
  const handlePaymentSuccess = async () => {
    const apptId = pendingAppointmentId || consultationInvoice?.appointmentId;
    const encId = pendingEncounterId || consultationInvoice?.encounterId;
    const pId = consultationInvoice?.patientId || pendingIntakeData?.patientId;

    let intakeToApply = pendingIntakeData;
    if (!intakeToApply && apptId) {
      try {
        const stored = localStorage.getItem(`pending_intake_${apptId}`);
        if (stored) {
          intakeToApply = JSON.parse(stored);
        }
      } catch (e) {
        console.warn('Lỗi đọc intakeData từ localStorage:', e);
      }
    }

    try {
      if (apptId) {
        // Tạo Encounter chính thức sau khi examination fee của Appointment đã thanh toán
        const createdEnc = await encounterService.createFromPaidAppointment(apptId);
        // Chỉ gọi complete-registration nếu encounter đang ở trạng thái arrived
        let regRes: CompleteRegistrationResponse | null = null;
        if (!createdEnc?.status || createdEnc.status === 'arrived') {
          regRes = await completeEncounterRegistration(createdEnc, intakeToApply);
        }
        try {
          localStorage.removeItem(`pending_intake_${apptId}`);
        } catch { }
        if (pendingPaymentTicket?.ticketId) {
          setPaidTicketIds((prev) => new Set(prev).add(pendingPaymentTicket.ticketId));
        }
        showToast(
          formatAssignedNurseMessage(
            regRes,
            'Thu tiền viện phí thành công! Bệnh nhân đã được chuyển sang phòng Điều dưỡng đo sinh hiệu.',
          ),
          'success',
        );
      } else if (encId) {
        const regRes = await completeEncounterRegistration({ encounterId: encId, patientId: pId }, intakeToApply);
        showToast(
          formatAssignedNurseMessage(
            regRes,
            'Thu tiền viện phí thành công! Bệnh nhân đã được chuyển sang phòng Điều dưỡng đo sinh hiệu.',
          ),
          'success',
        );
      } else {
        showToast('Thu tiền viện phí thành công!', 'success');
      }
    } catch (err: any) {
      console.error('Lỗi khi hoàn tất chuyển hàng đợi điều dưỡng:', err);
      const missingDetails = err?.data?.missing || err?.missing;
      const missingText = Array.isArray(missingDetails) && missingDetails.length > 0
        ? `Thiếu các bước: ${missingDetails.join(', ')}.`
        : '';
      showToast(
        `Thanh toán thành công nhưng chưa hoàn tất chuyển hàng đợi điều dưỡng: ${err?.message || 'Có lỗi xảy ra'}. ${missingText}`,
        'error'
      );
    } finally {
      setIsPaymentModalOpen(false);
      setPendingPaymentTicket(null);
      setConsultationInvoice(null);
      setPendingEncounterId(null);
      setPendingAppointmentId(null);
      setPendingIntakeData(null);
      fetchTickets(true);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast notification */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-[9999] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-xl text-sm font-medium transition-all duration-300 ${notification.type === 'success'
            ? 'bg-emerald-600 text-white shadow-emerald-500/20'
            : notification.type === 'error'
              ? 'bg-rose-600 text-white shadow-rose-500/20'
              : 'bg-slate-800 text-white shadow-slate-900/20'
            }`}
        >
          {notification.type === 'success' && <CheckCircle2 className="w-5 h-5 flex-shrink-0" />}
          {notification.type === 'error' && <AlertCircle className="w-5 h-5 flex-shrink-0" />}
          {notification.type === 'info' && <Megaphone className="w-5 h-5 flex-shrink-0" />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header & Bộ điều khiển quầy tiếp nhận */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-white to-slate-100 border border-slate-200/90 flex items-center justify-center text-slate-700 shadow-xs">
                <Megaphone className="w-5 h-5 stroke-[1.8]" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                  Bảng Điều Phối & Gọi Số Trực Tiếp
                </h2>
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Hàng đợi gọi số theo thứ tự FIFO thuần (ai cấp số trước được gọi trước)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Thiết lập Quầy & Khoa phòng */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Quầy:</span>
              <select
                value={selectedCounter}
                onChange={(e) => setSelectedCounter(e.target.value)}
                aria-label="Chọn quầy phục vụ"
                className="bg-transparent text-sm font-semibold text-slate-800 outline-none cursor-pointer"
              >
                <option value="Quầy 01">Quầy 01</option>
                <option value="Quầy 02">Quầy 02</option>
                <option value="Quầy 03">Quầy 03</option>
                <option value="Quầy 04">Quầy 04</option>
              </select>
            </div>

            {/* Bộ chọn Ngày hàng đợi */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <Calendar className="w-4 h-4 text-slate-500" />
              <input
                type="date"
                value={selectedDate}
                max={todayStr}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (!nextDate || nextDate > todayStr) {
                    setSelectedDate(todayStr);
                    return;
                  }
                  setSelectedDate(nextDate);
                }}
                aria-label="Chọn ngày hàng đợi"
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer tabular-nums"
                title="Chọn ngày hàng đợi khám (tối đa hôm nay)"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider hidden sm:inline">Giọng:</span>
              <select
                value={selectedVoiceURI}
                onChange={(e) => {
                  setSelectedVoiceURI(e.target.value);
                  speakQueueAnnouncement('TEST', 'Thử Giọng Đọc', selectedCounter, e.target.value);
                }}
                aria-label="Chọn giọng đọc phát thanh"
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[150px] sm:max-w-[200px] truncate"
              >
                <option value="google_tts_vi">Tiếng Việt Chuẩn (AI Voice)</option>
                {availableVoices.map((v) => {
                  const isVi = v.lang.toLowerCase().startsWith('vi') || v.name.toLowerCase().includes('vietnamese') || v.name.toLowerCase().includes('tiếng việt');
                  return (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {isVi ? '⭐ ' : ''}{v.name.replace(/Microsoft |Google /g, '')} ({v.lang})
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              onClick={() => {
                const nextState = !isAudioEnabled;
                setIsAudioEnabled(nextState);
                if (nextState) {
                  speakQueueAnnouncement('TEST', 'Thử Âm Thanh', selectedCounter, selectedVoiceURI);
                }
              }}
              title={isAudioEnabled ? 'Âm thanh tự động: Đang BẬT (Bấm để TẮT)' : 'Âm thanh tự động: Đang TẮT (Bấm để BẬT)'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${isAudioEnabled
                ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200/80'
                : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
            >
              {isAudioEnabled ? <Volume2 className="w-4 h-4 text-slate-700" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              <span>{isAudioEnabled ? 'Âm loa: Bật' : 'Âm loa: Tắt'}</span>
            </button>

            <button
              onClick={handleQuickIssueWalkInTicket}
              disabled={isIssuingWalkinTicket}
              title="Phát nhanh số thứ tự cho khách vãng lai tại quầy"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>{isIssuingWalkinTicket ? 'Đang cấp số...' : '+ Cấp số vãng lai'}</span>
            </button>

            <button
              onClick={() => fetchTickets(false)}
              disabled={isLoading}
              title="Làm mới hàng đợi"
              aria-label="Làm mới dữ liệu hàng đợi"
              className="p-2 text-slate-600 hover:text-teal-600 bg-slate-50 hover:bg-teal-50 border border-slate-200 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-teal-600' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* HERO SECTION: Bảng điều khiển Gọi Số Trực Tiếp */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* CỘT TRÁI: Số ĐANG ĐƯỢC GỌI TẠI QUẦY */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 text-slate-900 border border-teal-200/80 shadow-[0_12px_32px_-12px_rgba(13,148,136,0.16)] relative overflow-hidden flex flex-col justify-between">
          {/* Ambient depth: mesh gradient nhẹ + micro dot pattern đồng bộ light-mode */}
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              backgroundImage:
                'radial-gradient(circle at 92% 10%, rgba(20, 184, 166, 0.12) 0%, transparent 45%), radial-gradient(circle at 8% 95%, rgba(6, 182, 212, 0.08) 0%, transparent 40%)',
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none opacity-[0.35]"
            style={{
              backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          <div className="relative z-10">
            {/* Header bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      stats.currentServingTicket ? 'bg-emerald-400' : 'bg-teal-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                      stats.currentServingTicket ? 'bg-emerald-500' : 'bg-teal-500'
                    }`}
                  />
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wider text-teal-800">
                  Đang phục vụ tại {selectedCounter}
                </span>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border tabular-nums ${
                  stats.currentServingTicket?.calledAt
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                    : 'bg-slate-50 text-slate-600 border-slate-200/80'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    stats.currentServingTicket?.calledAt ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {stats.currentServingTicket?.calledAt
                  ? `Đã gọi lúc ${new Date(stats.currentServingTicket.calledAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Sẵn sàng phục vụ'}
              </span>
            </div>

            {stats.currentServingTicket ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div
                      className={`text-4xl sm:text-5xl font-black tracking-tight font-mono tabular-nums px-4 py-2.5 rounded-2xl border shadow-xs ${
                        stats.currentServingTicket.ticketPrefix === 'A'
                          ? 'bg-gradient-to-br from-teal-50 to-cyan-50 text-teal-700 border-teal-200'
                          : 'bg-gradient-to-br from-amber-50 to-orange-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {formatTicketCode(stats.currentServingTicket)}
                    </div>
                    <div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug">
                        {stats.currentServingTicket.ticketPrefix === 'B' && !stats.currentServingTicket.appointment
                          ? 'Khách vãng lai (Lấy số tại quầy/Kiosk)'
                          : (stats.currentServingTicket.appointment?.patient?.fullName || 'Bệnh nhân chưa đặt tên')}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1 tabular-nums">
                        {stats.currentServingTicket.ticketPrefix === 'B' && !stats.currentServingTicket.appointment ? (
                          <span className="text-amber-700 font-semibold">
                            Chưa có hồ sơ • Bấm "Hoàn Tất Tiếp Nhận & Chuyển Khám" để chọn hoặc tạo hồ sơ
                          </span>
                        ) : (
                          <>
                            <span>
                              CCCD:{' '}
                              <strong className="font-semibold text-slate-800">
                                {stats.currentServingTicket.appointment?.patient?.identityNumber || '---'}
                              </strong>
                            </span>
                            <span className="text-slate-300">•</span>
                            <span>
                              SĐT:{' '}
                              <strong className="font-semibold text-slate-800">
                                {stats.currentServingTicket.appointment?.patient?.phoneNumber || '---'}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`self-start inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-lg font-bold uppercase tracking-wider border ${
                      stats.currentServingTicket.ticketPrefix === 'A'
                        ? 'bg-teal-50 text-teal-700 border-teal-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {stats.currentServingTicket.ticketPrefix === 'A' ? (
                      <>
                        <img src="/images/online_icon.png" alt="Online" className="w-4 h-4 object-contain" />
                        <span>Đặt Online</span>
                      </>
                    ) : (
                      <>
                        <img src="/images/counter_icon.png" alt="Tại quầy" className="w-4 h-4 object-contain" />
                        <span>Tại Quầy</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Thông tin khám */}
                <div className="bg-slate-50/90 rounded-xl p-4 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div>
                    <span className="text-slate-500 font-medium block mb-0.5">Mã lịch hẹn</span>
                    <span className="font-mono font-bold text-teal-700 tabular-nums">
                      {stats.currentServingTicket.appointment?.appointmentCode || '---'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium block mb-0.5">Bác sĩ phụ trách</span>
                    <span className="font-semibold text-slate-800">
                      {stats.currentServingTicket.appointment?.doctor?.user?.fullName ||
                        stats.currentServingTicket.appointment?.doctor?.fullName ||
                        '(Chưa gán bác sĩ)'}
                    </span>
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-200/70">
                    <span className="text-slate-500 font-medium block mb-0.5">Lý do khám / Triệu chứng</span>
                    <span className="text-slate-700">
                      {stats.currentServingTicket.appointment?.reasonForVisit || 'Khám tổng quát theo yêu cầu'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-7 px-4 flex flex-col items-center justify-center text-center">
                <div className="relative mb-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-teal-50 to-cyan-50 border border-teal-200/80 shadow-xs flex items-center justify-center">
                    <Megaphone className="w-7 h-7 text-teal-600" />
                  </div>
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-teal-700 shadow-2xs tabular-nums">
                    {selectedCounter.replace(/\D/g, '') || '01'}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-800 tracking-tight">
                  Chưa có số thứ tự nào đang được gọi
                </h4>
                <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
                  {stats.waitingCount > 0
                    ? `Hiện có ${stats.waitingCount} bệnh nhân đang chờ. Chọn "Gọi số tiếp theo" ở bảng bên phải để bắt đầu tiếp đón.`
                    : 'Hàng chờ hiện tại đang trống. Khi bệnh nhân lấy số tại Kiosk hoặc đặt lịch đến check-in, thông tin sẽ hiển thị tại đây.'}
                </p>

                <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-600 tabular-nums">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  <span>Đang chờ trong hàng đợi: {stats.waitingCount} lượt</span>
                </div>
              </div>
            )}
          </div>

          {/* Nút thao tác của Thẻ Đang Phục Vụ */}
          {stats.currentServingTicket && (
            <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-4 mt-5 border-t border-slate-100">
              <button
                onClick={() => handleReplayAudio(stats.currentServingTicket!)}
                disabled={actionLoadingId === stats.currentServingTicket.ticketId}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-100 hover:bg-slate-200/80 text-slate-700 hover:text-slate-900 rounded-xl text-xs font-bold transition-all duration-200 active:scale-[0.98] cursor-pointer border border-slate-200/80"
              >
                <Volume2 className="w-4 h-4 text-teal-600" />
                <span>Phát Lại Âm Thanh</span>
              </button>

              <button
                onClick={() => handleServeTicket(stats.currentServingTicket!)}
                disabled={actionLoadingId === stats.currentServingTicket.ticketId || isCheckingInvoice === stats.currentServingTicket.ticketId}
                className="flex-2 flex items-center justify-center gap-2 py-2.5 px-4 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white rounded-xl text-xs font-bold transition-all duration-200 active:scale-[0.98] shadow-md shadow-teal-600/20 cursor-pointer disabled:opacity-60"
              >
                {isCheckingInvoice === stats.currentServingTicket.ticketId ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Đang kiểm tra...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Hoàn Tất Tiếp Nhận & Chuyển Khám</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* CỘT PHẢI: NÚT GỌI SỐ TIẾP THEO & BỆNH NHÂN TIẾP THEO */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Bệnh nhân tiếp theo trong hàng chờ
              </h3>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800">
                Dự kiến tiếp theo
              </span>
            </div>

            {stats.nextTicket ? (
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 mb-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-2xl font-bold font-mono px-3 py-1 rounded-xl ${stats.nextTicket.ticketPrefix === 'A'
                        ? 'bg-teal-100 text-teal-800 border border-teal-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                    >
                      {formatTicketCode(stats.nextTicket)}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">
                        {stats.nextTicket.appointment?.patient?.fullName || 'Bệnh nhân'}
                      </h4>
                      <p className="text-xs text-slate-500 font-mono">
                        {stats.nextTicket.appointment?.appointmentCode
                          ? `Mã lịch hẹn: ${stats.nextTicket.appointment.appointmentCode}`
                          : 'Lấy số tại quầy'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded ${stats.nextTicket.ticketPrefix === 'A'
                      ? 'bg-teal-50 text-teal-700'
                      : 'bg-amber-50 text-amber-700'
                      }`}
                  >
                    {stats.nextTicket.ticketPrefix === 'A' ? (
                      <>
                        <img src="/images/online_icon.png" alt="Online" className="w-3.5 h-3.5 object-contain" />
                        <span>Online</span>
                      </>
                    ) : (
                      <>
                        <img src="/images/counter_icon.png" alt="Tại quầy" className="w-3.5 h-3.5 object-contain" />
                        <span>Tại quầy</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50 rounded-xl p-5 text-center border border-dashed border-slate-200 mb-5">
                <p className="text-xs text-slate-500 font-medium">Hàng chờ hiện tại đang trống.</p>
              </div>
            )}
          </div>

          {/* NÚT GỌI SỐ TO NỔI BẬT (Tactile Liquid-Chrome & Crystal Knob) */}
          <LiquidChromeButton
            onClick={handleCallNext}
            disabled={!stats.nextTicket || isCallingNext}
            isActive={isCallingNext}
            label={isCallingNext ? 'ĐANG KÍCH HOẠT GỌI SỐ...' : 'GỌI SỐ TIẾP THEO'}
            icon={<Megaphone className={`w-4 h-4 ${isCallingNext ? 'animate-bounce' : ''}`} />}
          />
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">Đang chờ gọi</span>
            <p className="text-xl font-bold text-slate-800">{stats.waitingCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">Đang tại quầy</span>
            <p className="text-xl font-bold text-slate-800">{stats.calledCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">Đã tiếp nhận</span>
            <p className="text-xl font-bold text-slate-800">{stats.doneCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center font-bold">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">Tổng phát hôm nay</span>
            <p className="text-xl font-bold text-slate-800">{stats.totalCount}</p>
          </div>
        </div>
      </div>

      {/* DANH SÁCH HÀNG ĐỢI CHI TIẾT */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Bộ lọc & Thanh tìm kiếm */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab('waiting')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'waiting'
                ? 'bg-white text-amber-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Đang chờ ({stats.waitingCount})
            </button>
            <button
              onClick={() => setActiveTab('called')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'called'
                ? 'bg-white text-teal-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Đang gọi ({stats.calledCount})
            </button>
            <button
              onClick={() => setActiveTab('done')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'done'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Đã xong ({stats.doneCount})
            </button>
            <button
              onClick={() => setActiveTab('closed')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'closed'
                ? 'bg-white text-rose-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Đã bỏ / Hủy ({stats.closedCount})
            </button>
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Tất cả ({stats.totalCount})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 transform -translate-y-1/2" />
            <input
              type="text"
              placeholder="Tìm theo mã số, tên BN, SĐT..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition"
            />
          </div>
        </div>

        {/* Table list */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Số Phiếu (STT)</th>
                <th className="py-3 px-4">Bệnh Nhân</th>
                <th className="py-3 px-4">Kênh Đặt</th>
                <th className="py-3 px-4">Lịch Khám & Bác Sĩ</th>
                <th className="py-3 px-4">Quầy / Thời Gian</th>
                <th className="py-3 px-4">Trạng Thái</th>
                <th className="py-3 px-4 text-center">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading && tickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-teal-600" />
                    <span>Đang tải danh sách hàng đợi...</span>
                  </td>
                </tr>
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <span>Không có số thứ tự nào phù hợp bộ lọc hiện tại.</span>
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => {
                  const code = formatTicketCode(ticket);
                  const isWaiting = ticket.status === 'waiting';
                  const isCalled = ticket.status === 'called';
                  const isDone = ticket.status === 'done';
                  const isSkipped = ticket.status === 'skipped';
                  const isCancelled = ticket.status === 'cancelled';
                  const ticketApptId = ticket.appointmentId || ticket.appointment?.appointmentId;
                  const ticketPatientId = ticket.appointment?.patientId || ticket.appointment?.patient?.patientId;
                  const isAppointmentCancelled = ticket.appointment?.status === 'cancelled';
                  const hasUnpaidInvoice =
                    !isAppointmentCancelled &&
                    pendingPaymentInvoices.some(
                      (inv) =>
                        inv.status === 'pending' &&
                        ((ticketApptId && inv.appointmentId === ticketApptId) ||
                          (ticketPatientId && inv.patientId === ticketPatientId && inv.invoiceType === 'consultation'))
                    );

                  const isAlreadyPaid = Boolean(
                    ticket.appointment?.encounter?.encounterId ||
                    (ticket.appointment as any)?.encounterId ||
                    ticket.appointment?.status === 'checked_in' ||
                    ticket.appointment?.status === 'in_progress' ||
                    ticket.appointment?.status === 'completed' ||
                    paidTicketIds.has(ticket.ticketId)
                  );

                  return (
                    <tr
                      key={ticket.ticketId}
                      className={`hover:bg-slate-50/80 transition ${isCalled ? 'bg-teal-50/40' : ''
                        }`}
                    >
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg font-mono font-bold text-xs ${ticket.ticketPrefix === 'A'
                            ? 'bg-teal-100 text-teal-800 border border-teal-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                            }`}
                        >
                          {code}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-800">
                          {ticket.ticketPrefix === 'B' && !ticket.appointment?.patient?.fullName
                            ? 'Khách vãng lai (Lấy số tại chỗ)'
                            : (ticket.appointment?.patient?.fullName || 'Chưa có thông tin')}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ticket.appointment?.patient?.phoneNumber ? (
                            <span>SĐT: {ticket.appointment.patient.phoneNumber}</span>
                          ) : (
                            <span className="text-amber-600 font-medium">Chờ quầy khai báo hồ sơ</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${ticket.ticketPrefix === 'A'
                            ? 'bg-sky-50 text-sky-700 border border-sky-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                        >
                          {ticket.ticketPrefix === 'A' ? (
                            <>
                              <img src="/images/online_icon.png" alt="Online" className="w-3.5 h-3.5 object-contain" />
                              <span>Đặt Online</span>
                            </>
                          ) : (
                            <>
                              <img src="/images/counter_icon.png" alt="Tại quầy" className="w-3.5 h-3.5 object-contain" />
                              <span>Tại Quầy</span>
                            </>
                          )}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        {ticket.appointment?.appointmentCode ? (
                          <div className="font-mono font-bold text-blue-900 text-[11px] flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-teal-600 shrink-0" />
                            <span>{ticket.appointment.appointmentCode}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400 font-medium">
                            Khám tại quầy
                          </div>
                        )}
                        <div className="mt-0.5">
                          {ticket.appointment?.doctor?.user?.fullName ||
                            ticket.appointment?.doctor?.fullName ? (
                            <div className="text-[11px] font-medium text-slate-700 flex items-center gap-1">
                              <Stethoscope className="w-3 h-3 text-blue-600 shrink-0" />
                              <span>
                                {ticket.appointment.doctor.user?.fullName || ticket.appointment.doctor.fullName}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                              Chưa tạo phiếu tiếp nhận khám
                            </span>
                          )}
                        </div>
                        {ticket.appointment?.reasonForVisit && (
                          <div
                            className="text-[10px] text-slate-400 truncate max-w-[200px] mt-0.5"
                            title={ticket.appointment.reasonForVisit}
                          >
                            Lý do: {ticket.appointment.reasonForVisit}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-700">
                          {ticket.counterNumber || '---'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ticket.calledAt
                            ? `Gọi: ${new Date(ticket.calledAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                            : `Cấp: ${new Date(ticket.issuedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`}
                        </div>
                        {ticket.slotStartTime && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200/80 text-[10px] font-bold">
                              <Clock className="w-2.5 h-2.5" />
                              <span>
                                Khung: {formatSlotTimeUtc(ticket.slotStartTime)} –{' '}
                                {formatSlotEndFallbackUtc(ticket.slotStartTime, ticket.slotEndTime)}
                              </span>
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {isWaiting && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" />
                            <span>Đang chờ</span>
                          </span>
                        )}
                        {isCalled && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800 animate-pulse">
                            <Megaphone className="w-3 h-3" />
                            <span>Đang gọi</span>
                          </span>
                        )}
                        {isDone && (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Đã xong</span>
                            </span>
                            {isAppointmentCancelled && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                <XCircle className="w-2.5 h-2.5" />
                                <span>Lịch đã hủy</span>
                              </span>
                            )}
                          </div>
                        )}
                        {isSkipped && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                            <SkipForward className="w-3 h-3" />
                            <span>Đã bỏ số</span>
                          </span>
                        )}
                        {isCancelled && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                            <XCircle className="w-3 h-3" />
                            <span>Đã hủy</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          {/* Nút Xem chi tiết lịch khám để gọi số */}
                          {ticket.appointment && (
                            <button
                              type="button"
                              onClick={() => {
                                setDetailModalTicket(ticket);
                                setDetailModalAppointment(ticket.appointment || null);
                              }}
                              title="Xem chi tiết lịch hẹn để gọi số"
                              className="p-1.5 text-slate-500 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}

                          {isDone && hasUnpaidInvoice && ticket.appointment && (
                            <button
                              type="button"
                              onClick={() => handleOpenPaymentForTicket(ticket)}
                              disabled={isOpeningPaymentTicketId === ticket.ticketId}
                              title="Thu tiền viện phí"
                              className="p-1.5 text-blue-600 hover:text-white bg-blue-50 hover:bg-blue-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                            >
                              {isOpeningPaymentTicketId === ticket.ticketId ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <CreditCard className="w-4 h-4" />
                              )}
                            </button>
                          )}

                          {isWaiting && (() => {
                            const isHeadTicket = stats.nextTicket?.ticketId === ticket.ticketId;
                            return (
                              <>
                                <button
                                  onClick={() => handleCallSpecificTicket(ticket)}
                                  disabled={!isHeadTicket || actionLoadingId === ticket.ticketId}
                                  title={
                                    isHeadTicket
                                      ? 'Gọi số đầu hàng đợi'
                                      : `Cần gọi số đầu hàng đợi (${stats.nextTicket ? formatTicketCode(stats.nextTicket) : ''}) trước`
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs ${
                                    isHeadTicket
                                      ? 'bg-teal-600 hover:bg-teal-700 text-white cursor-pointer disabled:opacity-50'
                                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  }`}
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                  <span>Gọi số</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSkipTicket(ticket)}
                                  disabled={actionLoadingId === ticket.ticketId}
                                  title="Bỏ số (khách không đến)"
                                  className="p-1.5 text-amber-700 hover:text-white bg-amber-50 hover:bg-amber-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                                >
                                  <SkipForward className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCancelModal(ticket)}
                                  disabled={actionLoadingId === ticket.ticketId}
                                  title="Hủy số thứ tự"
                                  className="p-1.5 text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            );
                          })()}

                          {isCalled && isAtOtherCounter(ticket, selectedCounter) && (
                            <span className="text-[11px] font-semibold text-slate-400">
                              Đang phục vụ tại {ticket.counterNumber}
                            </span>
                          )}

                          {isCalled && !isAtOtherCounter(ticket, selectedCounter) && (
                            <>
                              <button
                                onClick={() => handleReplayAudio(ticket)}
                                disabled={actionLoadingId === ticket.ticketId}
                                title="Gọi lại loa"
                                className="p-1.5 text-slate-600 hover:text-teal-700 bg-slate-100 hover:bg-teal-50 rounded-lg transition cursor-pointer"
                              >
                                <Volume2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleServeTicket(ticket)}
                                disabled={actionLoadingId === ticket.ticketId || isCheckingInvoice === ticket.ticketId}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                              >
                                {isCheckingInvoice === ticket.ticketId ? (
                                  <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>Đang kiểm tra...</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Nhập thông tin</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSkipTicket(ticket)}
                                disabled={actionLoadingId === ticket.ticketId}
                                title="Bỏ số (khách không đến)"
                                className="p-1.5 text-amber-700 hover:text-white bg-amber-50 hover:bg-amber-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                              >
                                <SkipForward className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenCancelModal(ticket)}
                                disabled={actionLoadingId === ticket.ticketId}
                                title="Hủy số thứ tự"
                                className="p-1.5 text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}

                          {isDone && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  let encId =
                                    ticket.appointment?.encounter?.encounterId ||
                                    ticket.appointment?.encounters?.[0]?.encounterId;
                                  let encCode =
                                    ticket.appointment?.encounter?.encounterCode ||
                                    ticket.appointment?.encounters?.[0]?.encounterCode ||
                                    '';

                                  if (!encId && ticket.appointment?.patientId) {
                                    try {
                                      const encList = await encounterService.getEncounters({
                                        patientId: ticket.appointment.patientId,
                                      });
                                      if (encList && encList.length > 0) {
                                        encId = encList[0].encounterId;
                                        encCode = encList[0].encounterCode;
                                      }
                                    } catch (e) {
                                      console.warn('Không thể tải ca khám:', e);
                                    }
                                  }

                                  if (encId) {
                                    setHistoryModalEncounterId(encId);
                                    setHistoryModalPatientName(ticket.appointment?.patient?.fullName || '');
                                    setHistoryModalPatientIdentity(ticket.appointment?.patient?.identityNumber || '');
                                    setHistoryModalEncounterCode(encCode);
                                    setIsHistoryModalOpen(true);
                                  } else {
                                    showToast('Chưa tìm thấy mã lượt khám cho bệnh nhân này', 'info');
                                  }
                                }}
                                title="Xem lịch sử xác minh danh tính"
                                className="px-2.5 py-1 text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200/90 rounded-lg transition cursor-pointer flex items-center gap-1.5 font-bold text-xs shadow-2xs"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                                <span>Lịch sử XM</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL TIẾP ĐÓN & KHAI BÁO LÂM SÀNG BAN ĐẦU (CHIEF COMPLAINT & INTAKE) */}
      <ReceptionIntakeModal
        isOpen={Boolean(intakeModalTicket)}
        onClose={() => setIntakeModalTicket(null)}
        ticket={intakeModalTicket}
        counterNumber={selectedCounter}
        doctors={doctors}
        onSuccess={handleIntakeSuccess}
        showToast={showToast}
      />

      {/* MODAL THANH TOÁN PHÍ KHÁM (CONSULTATION INVOICE) — hiện ra TRƯỚC ReceptionIntakeModal */}
      <ReceptionPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPendingPaymentTicket(null);
          setConsultationInvoice(null);
        }}
        invoice={consultationInvoice}
        onPaymentSuccess={handlePaymentSuccess}
      />

      {/* MODAL XEM LỊCH SỬ XÁC MINH DANH TÍNH (GET /encounters/:id/identity-verifications) */}
      <IdentityVerificationHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        encounterId={historyModalEncounterId}
        patientName={historyModalPatientName}
        patientIdentityNumber={historyModalPatientIdentity}
        encounterCode={historyModalEncounterCode}
        onVerificationCreated={() => {
          fetchTickets(true);
        }}
      />

      {/* MODAL XEM CHI TIẾT LỊCH HẸN & GỌI SỐ */}
      {detailModalAppointment && (
        <ReceptionAppointmentDetailModal
          isOpen={!!detailModalAppointment}
          appointment={detailModalAppointment}
          onClose={() => {
            setDetailModalAppointment(null);
            setDetailModalTicket(null);
          }}
          onCallQueueTicket={
            detailModalTicket &&
            detailModalTicket.status === 'waiting' &&
            detailModalTicket.ticketId === stats.nextTicket?.ticketId
              ? () => handleCallSpecificTicket(detailModalTicket)
              : undefined
          }
          onCancelAppointment={
            detailModalTicket &&
            detailModalTicket.status === 'done' &&
            detailModalAppointment.status === 'pending' &&
            !paidTicketIds.has(detailModalTicket.ticketId)
              ? () => handleOpenCancelApptModal(detailModalTicket)
              : undefined
          }
          queueTicketCode={detailModalTicket ? formatTicketCode(detailModalTicket) : undefined}
          queueTicketId={detailModalTicket?.ticketId}
        />
      )}
      {/* Modal Hủy lịch hẹn chưa thanh toán ngay tại bảng Gọi số */}
      <Modal
        isOpen={!!cancelApptTicket}
        onClose={() => {
          if (!isCancellingAppt) {
            setCancelApptTicket(null);
            setCancelApptReason('');
          }
        }}
        title={`Hủy lịch hẹn của số ${cancelApptTicket ? formatTicketCode(cancelApptTicket) : ''}`}
      >
        <form onSubmit={handleConfirmCancelAppt} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Bệnh nhân chưa thanh toán phí khám. Khi xác nhận hủy, lịch hẹn sẽ chuyển sang trạng thái đã hủy và{' '}
            <strong>trả lại 1 chỗ trống</strong> cho khung giờ của bác sĩ.
          </p>
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Lý do hủy lịch hẹn <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={cancelApptReason}
              onChange={(e) => setCancelApptReason(e.target.value)}
              maxLength={255}
              rows={3}
              required
              placeholder="Ví dụ: Bệnh nhân từ chối khám do không phù hợp chi phí..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isCancellingAppt}
              onClick={() => {
                setCancelApptTicket(null);
                setCancelApptReason('');
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={isCancellingAppt || !cancelApptReason.trim()}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isCancellingAppt ? 'Đang hủy...' : 'Xác nhận hủy lịch hẹn'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal xác nhận Bỏ số thứ tự (skip) */}
      <Modal
        isOpen={!!skipModalTicket}
        onClose={() => {
          if (!isSkippingTicket) setSkipModalTicket(null);
        }}
        title={`Xác nhận bỏ số ${skipModalTicket ? formatTicketCode(skipModalTicket) : ''}`}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Bạn có chắc chắn muốn bỏ số{' '}
            <strong className="text-slate-900">
              {skipModalTicket ? formatTicketCode(skipModalTicket) : ''}
            </strong>{' '}
            (bệnh nhân không đến khi gọi)? Chỗ của khung giờ sẽ được trả lại ngay cho người khác bốc số.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isSkippingTicket}
              onClick={() => setSkipModalTicket(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={isSkippingTicket}
              onClick={handleConfirmSkipTicket}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSkippingTicket ? 'Đang xử lý...' : 'Xác nhận bỏ số'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal nhập lý do hủy số thứ tự */}
      <Modal
        isOpen={!!cancelModalTicket}
        onClose={() => {
          if (!isCancellingTicket) {
            setCancelModalTicket(null);
            setCancelReason('');
          }
        }}
        title={`Hủy số thứ tự ${cancelModalTicket ? formatTicketCode(cancelModalTicket) : ''}`}
      >
        <form onSubmit={handleConfirmCancelTicket} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Lý do hủy số <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              maxLength={255}
              rows={3}
              required
              placeholder="Ví dụ: Bệnh nhân đổi ý không khám nữa..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
            <div className="text-right text-[11px] text-slate-400">
              {cancelReason.length}/255 ký tự
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isCancellingTicket}
              onClick={() => {
                setCancelModalTicket(null);
                setCancelReason('');
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={isCancellingTicket || !cancelReason.trim()}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isCancellingTicket ? 'Đang hủy...' : 'Xác nhận hủy số'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const ReceptionQueueCallingWorkspaceView: React.FC = () => {
  const tabs: WorkspaceTab[] = [
    {
      id: 'calling-board',
      label: 'Bảng Điều Phối & Gọi Số',
      icon: Megaphone,
      badge: 'Live',
      component: <ReceptionQueueCallingBoard />,
    },
  ];

  return (
    <WorkspaceContainer
      title="Điều Phối & Gọi Số Hồ Sơ"
      subtitle="Hệ thống gọi số thứ tự tiếp nhận bệnh nhân theo thứ tự FIFO thuần"
      icon={Megaphone}
      tabs={tabs}
      defaultTabId="calling-board"
    />
  );
};
