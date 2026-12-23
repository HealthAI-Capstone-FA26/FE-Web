import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  CreditCard, RefreshCw, XCircle, AlertCircle,
  Loader2, Plus, Eye, CheckCircle2, Clock,
  Stethoscope, Layers, Receipt, FlaskConical
} from 'lucide-react';
import { Badge, type BadgeVariant } from '../../components/common/Badge';
import { DataTable, type Column } from '../../components/common/DataTable';
import { invoiceService, type InvoiceData } from '../../services/payment/invoice.service';
import {
  encounterService,
  formatAssignedNurseMessage,
  type CompleteRegistrationResponse,
  type EncounterItem,
} from '../../services/encounter/encounter.service';
import { patientService } from '../../services/patient/patient.service';
import { chiefComplaintService } from '../../services/reception/chief-complaint.service';
import { consentService } from '../../services/consent/consent.service';
import type { IntakeData } from './components/ReceptionIntakeModal';
import { ReceptionGenerateInvoiceModal } from './components/ReceptionGenerateInvoiceModal';
import { ReceptionPaymentModal } from './components/ReceptionPaymentModal';
import { ReceptionCancelInvoiceModal } from './components/ReceptionCancelInvoiceModal';
import { ReceptionAppointmentDetailModal } from './components/ReceptionAppointmentDetailModal';
import { appointmentService, type AppointmentItem } from '../../services/appointment/appointment.service';

// ─── Helpers ────────────────────────────────────────────────────────────────

const fmtVND = (amount: number | string) =>
  Number(amount).toLocaleString('vi-VN') + ' ₫';

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

// ─── Props ──────────────────────────────────────────────────────────────────

interface ReceptionBillingViewProps {
  /** Nếu undefined → hiển thị tất cả hóa đơn pending */
  filterStatus?: 'pending' | 'paid' | 'cancelled';
}

// ─── Component ──────────────────────────────────────────────────────────────

export const ReceptionBillingView: React.FC<ReceptionBillingViewProps> = ({
  filterStatus = 'pending',
}) => {
  // ── State: danh sách hóa đơn ──────────────────────────────────────────────
  const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // ── State: phân loại hóa đơn (Tổng, Phí khám riêng, Phí xét nghiệm riêng, Khám + XN) ────
  const [selectedType, setSelectedType] = useState<'all' | 'consultation' | 'diagnostics' | 'combined'>('all');

  // Kênh đặt của lịch hẹn gắn với hóa đơn phí khám đang chờ thu
  const [apptChannelById, setApptChannelById] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = Array.from(
      new Set(
        invoices
          .filter((i) => i.status === 'pending' && i.appointmentId)
          .map((i) => i.appointmentId!)
      )
    );
    if (ids.length === 0) return;
    Promise.allSettled(ids.map((id) => appointmentService.getAppointmentById(id))).then((results) => {
      const map: Record<string, string> = {};
      results.forEach((r, index) => {
        map[ids[index]] = r.status === 'fulfilled' ? r.value?.bookingChannel || 'unknown' : 'unknown';
      });
      setApptChannelById((prev) => ({ ...prev, ...map }));
    });
  }, [invoices]);

  // Reset filter khi đổi tab
  useEffect(() => {
    setSelectedType('all');
  }, [filterStatus]);

  useWorkspaceRefresh(() => fetchInvoices());

  // ── State: các ca khám có chỉ định CLS chờ thu phí ────────────────────────
  const [pendingLabEncounters, setPendingLabEncounters] = useState<EncounterItem[]>([]);
  const [isQuickGeneratingId, setIsQuickGeneratingId] = useState<string | null>(null);

  // ── State: các modal ──────────────────────────────────────────────────────
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<InvoiceData | null>(null);

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [selectedInvoiceForCancel, setSelectedInvoiceForCancel] = useState<InvoiceData | null>(null);

  const [detailAppointment, setDetailAppointment] = useState<AppointmentItem | null>(null);
  const [loadingDetailInvoiceId, setLoadingDetailInvoiceId] = useState<string | null>(null);

  // Toast notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const [isCreatingEncounterId, setIsCreatingEncounterId] = useState<string | null>(null);
  const [apptStatusById, setApptStatusById] = useState<Record<string, string>>({});

  /** Xử lý hoàn tất đăng ký cho lịch hẹn đã thanh toán phí khám */
  const processPaidConsultationAppointment = async (apptId: string) => {
    // 1. Tạo Encounter từ appointment đã thanh toán
    const createdEnc = await encounterService.createFromPaidAppointment(apptId);
    const encId = createdEnc.encounterId;
    let patientId = createdEnc.patientId;

    if (!patientId) {
      try {
        const detail = await encounterService.getEncounterById(encId);
        patientId = detail?.patientId;
      } catch (e) {
        console.warn('Không thể tra cứu patientId từ encounter:', e);
      }
    }

    // 2. Tìm intakeData từ localStorage (đã lưu lúc lễ tân xác nhận tiếp nhận ở quầy gọi số)
    let intakeData: IntakeData | null = null;
    try {
      const stored = localStorage.getItem(`pending_intake_${apptId}`);
      if (stored) {
        intakeData = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Không thể đọc intakeData từ localStorage:', e);
    }

    if (intakeData) {
      // 2.1 Ghi nhận lý do khám lâm sàng & triệu chứng
      if (intakeData.chiefComplaint?.reasonForVisit) {
        try {
          await chiefComplaintService.upsert(encId, intakeData.chiefComplaint);
        } catch (ccErr) {
          console.warn('Lỗi ghi nhận lý do khám:', ccErr);
        }
      }

      // 2.2 Ghi nhận đối chiếu CCCD
      if (intakeData.identityVerification) {
        try {
          let idNum: string | undefined = intakeData.identityVerification.identityNumber;
          let insNum: string | undefined = intakeData.identityVerification.insuranceNumber;
          if ((!idNum || !insNum) && patientId) {
            try {
              const p = await patientService.getPatientById(patientId);
              if (!idNum) idNum = p?.identityNumber || undefined;
              if (!insNum) insNum = p?.insuranceNumber || undefined;
            } catch { }
          }
          await encounterService.recordIdentityVerification(encId, {
            ...intakeData.identityVerification,
            identityNumber: idNum || undefined,
            insuranceNumber: insNum || undefined,
          });
        } catch (idErr) {
          console.warn('Lỗi ghi nhận xác minh danh tính:', idErr);
        }
      }

      // 2.3 Ghi nhận cam kết y tế (Consent)
      if (patientId) {
        try {
          await consentService.ensureSelectedAiConsents(patientId, encId, intakeData.consents);
        } catch (csErr) {
          console.warn('Lỗi lưu cam kết bệnh nhân:', csErr);
        }
      }
    }

    // 3. Hoàn tất đăng ký tiếp nhận -> Chuyển status arrived -> registered -> Hàng đợi Điều dưỡng
    let registrationResult: CompleteRegistrationResponse | null = null;
    try {
      registrationResult = await encounterService.completeRegistration(encId);
    } catch (regErr: any) {
      console.warn('Lỗi completeRegistration tự động:', regErr);
    }

    // 4. Xóa dữ liệu tạm khỏi localStorage
    try {
      localStorage.removeItem(`pending_intake_${apptId}`);
    } catch {}

    return { encounter: createdEnc, registrationResult };
  };

  /** Tự động tạo Encounter cho hóa đơn phí khám đã thanh toán */
  const handleCreateEncounterForPaidInvoice = async (invoice: InvoiceData) => {
    let apptId = invoice.appointmentId;
    if (!apptId && invoice.invoiceId) {
      try {
        const fresh = await invoiceService.findById(invoice.invoiceId);
        apptId = fresh?.appointmentId;
      } catch (e) {
        console.warn('Lỗi tải hóa đơn chi tiết:', e);
      }
    }

    if (!apptId) {
      showToast('Hóa đơn này không có mã lịch hẹn để khởi tạo ca khám.', 'error');
      return;
    }

    setIsCreatingEncounterId(invoice.invoiceId);
    try {
      const { registrationResult } = await processPaidConsultationAppointment(apptId);
      showToast(
        formatAssignedNurseMessage(
          registrationResult,
          'Đã khởi tạo ca khám (Encounter) và chuyển sang phòng Điều dưỡng thành công!',
        ),
        'success',
      );
      await fetchInvoices();
    } catch (err: any) {
      console.error('Lỗi khởi tạo ca khám:', err);
      showToast(err?.message || 'Không thể tạo ca khám cho hóa đơn này.', 'error');
    } finally {
      setIsCreatingEncounterId(null);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Fetch danh sách hóa đơn
  // ─────────────────────────────────────────────────────────────────────────
  const fetchInvoices = useCallback(async () => {
    setIsLoadingList(true);
    setListError(null);
    try {
      if (filterStatus === 'pending') {
        const [pendingInvoices, allInvoices, awaitingDiag, diagInProgress, awaitingReview] = await Promise.all([
          invoiceService.findMany({ status: 'pending' }),
          invoiceService.findMany({}),
          encounterService.getEncounters({ status: 'awaiting_diagnostics' }).catch(() => [] as EncounterItem[]),
          encounterService.getEncounters({ status: 'diagnostics_in_progress' }).catch(() => [] as EncounterItem[]),
          encounterService.getEncounters({ status: 'awaiting_review' }).catch(() => [] as EncounterItem[]),
        ]);
        const labEncounters = [...awaitingDiag, ...diagInProgress, ...awaitingReview];
        setInvoices(pendingInvoices);

        // Các encounterId hiện đang có hoá đơn pending (chỉ ẩn những ca đang có sẵn HĐ pending ở bảng dưới)
        const pendingEncounterIds = new Set(
          pendingInvoices.map((inv) => inv.encounterId).filter(Boolean)
        );

        // Hiển thị các ca còn dịch vụ CLS chưa lập hoá đơn (kể cả khi đã có HĐ pending hoặc paid trước đó)
        setPendingLabEncounters(
          labEncounters.filter((e) => {
            const orders = (e as any).diagnosticOrders;
            if (Array.isArray(orders)) {
              return orders.some((o: any) => Array.isArray(o.items) && o.items.length > 0);
            }
            return !pendingEncounterIds.has(e.encounterId);
          })
        );
      } else {
        const data = await invoiceService.findMany({ status: filterStatus });
        setInvoices(data);
        setPendingLabEncounters([]);

        if (filterStatus === 'paid') {
          const orphanApptIds = Array.from(
            new Set(
              data
                .filter((inv) => inv.appointmentId && !inv.encounterId)
                .map((inv) => inv.appointmentId!)
            )
          );
          if (orphanApptIds.length > 0) {
            Promise.allSettled(
              orphanApptIds.map((id) => appointmentService.getAppointmentById(id))
            ).then((results) => {
              const map: Record<string, string> = {};
              results.forEach((r) => {
                if (r.status === 'fulfilled' && r.value?.appointmentId) {
                  map[r.value.appointmentId] = r.value.status;
                }
              });
              setApptStatusById(map);
            });
          } else {
            setApptStatusById({});
          }
        }
      }
    } catch (err: any) {
      setListError(err?.message || 'Không thể tải danh sách hóa đơn.');
    } finally {
      setIsLoadingList(false);
    }
  }, [filterStatus]);

  useWorkspaceRefresh(() => fetchInvoices());

  const handleQuickGenerateInvoice = async (encounterId: string) => {
    setIsQuickGeneratingId(encounterId);
    try {
      const newInvoice = await invoiceService.generate({ encounterId });
      await fetchInvoices();
      openPaymentModal(newInvoice);
    } catch (err: any) {
      showToast(err?.message || 'Không thể lập hóa đơn cho ca khám này.', 'error');
    } finally {
      setIsQuickGeneratingId(null);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  // ─── Thống kê & lọc theo loại hóa đơn (Khám riêng, Xét nghiệm riêng, Tổng) ───
  const stats = useMemo(() => {
    const consultationList = invoices.filter((i) => i.invoiceType === 'consultation');
    const diagnosticsList = invoices.filter(
      (i) => i.invoiceType === 'diagnostics' || i.invoiceType === 'tests'
    );
    const combinedList = invoices.filter(
      (i) => i.invoiceType === 'combined' || i.invoiceType === 'other'
    );

    const sumAmount = (list: InvoiceData[]) =>
      list.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0);

    return {
      all: { count: invoices.length, amount: sumAmount(invoices) },
      consultation: { count: consultationList.length, amount: sumAmount(consultationList) },
      diagnostics: { count: diagnosticsList.length, amount: sumAmount(diagnosticsList) },
      combined: { count: combinedList.length, amount: sumAmount(combinedList) },
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    if (filterStatus !== 'paid' || selectedType === 'all') return invoices;
    if (selectedType === 'consultation') {
      return invoices.filter((inv) => inv.invoiceType === 'consultation');
    }
    if (selectedType === 'diagnostics') {
      return invoices.filter(
        (inv) => inv.invoiceType === 'diagnostics' || inv.invoiceType === 'tests'
      );
    }
    if (selectedType === 'combined') {
      return invoices.filter(
        (inv) => inv.invoiceType === 'combined' || inv.invoiceType === 'other'
      );
    }
    return invoices;
  }, [invoices, selectedType, filterStatus]);

  // ─────────────────────────────────────────────────────────────────────────
  // Modal openers (Mở tức thì 0ms + Tải ngầm chi tiết)
  // ─────────────────────────────────────────────────────────────────────────
  const openPaymentModal = (invoice: InvoiceData) => {
    // 1. Mở modal ngay lập tức bằng dữ liệu sẵn có (0ms - siêu mượt)
    setSelectedInvoiceForPayment(invoice);
    setIsPaymentModalOpen(true);

    // 2. Chạy ngầm API GET /api/v1/invoices/{id} để đồng bộ dữ liệu mới nhất (nếu có)
    invoiceService.findById(invoice.invoiceId)
      .then((freshInvoice) => {
        setSelectedInvoiceForPayment(freshInvoice);
      })
      .catch((err) => {
        console.warn('Sử dụng dữ liệu hóa đơn hiện tại:', err);
      });
  };

  const openCancelModal = (invoice: InvoiceData) => {
    setSelectedInvoiceForCancel(invoice);
    setIsCancelModalOpen(true);
  };

  const handleViewAppointmentDetail = async (invoice: InvoiceData) => {
    if (!invoice.appointmentId) {
      showToast('Hóa đơn này chưa liên kết với lịch hẹn khám.', 'error');
      return;
    }
    setLoadingDetailInvoiceId(invoice.invoiceId);
    try {
      const appt = await appointmentService.getAppointmentById(invoice.appointmentId);
      setDetailAppointment(appt);
    } catch (err: any) {
      showToast(err?.message || 'Không thể tải chi tiết lịch hẹn.', 'error');
    } finally {
      setLoadingDetailInvoiceId(null);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Cấu hình cột bảng
  // ─────────────────────────────────────────────────────────────────────────
  const columns: Column<InvoiceData>[] = [
    {
      header: 'Mã Hóa Đơn',
      accessorKey: 'invoiceCode',
      cell: (row) => (
        <span className="font-mono font-bold text-blue-700 text-xs">
          {row.invoiceCode}
        </span>
      ),
    },
    {
      header: 'Bệnh Nhân',
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-bold text-slate-800 text-xs">
            {row.patient?.fullName || '—'}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            {row.patient?.patientCode && (
              <span className="font-mono text-blue-700 font-semibold">{row.patient.patientCode}</span>
            )}
            {row.patient?.phoneNumber && (
              <span>• {row.patient.phoneNumber}</span>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Loại',
      accessorKey: 'invoiceType',
      cell: (row) => {
        const typeMap: Record<string, { label: string; variant: BadgeVariant }> = {
          consultation: { label: 'Phí khám', variant: 'info' },
          diagnostics: { label: 'Xét nghiệm', variant: 'ai' },
          tests: { label: 'Xét nghiệm', variant: 'ai' },
          combined: { label: 'Khám + XN', variant: 'neutral' },
          other: { label: 'Khám + XN', variant: 'neutral' },
        };
        const conf = typeMap[row.invoiceType] || { label: row.invoiceType, variant: 'info' };
        return <Badge variant={conf.variant} size="sm">{conf.label}</Badge>;
      },
    },
    {
      header: 'Số Dịch Vụ',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.items?.length ?? 0} mục
        </span>
      ),
    },
    {
      header: 'Tổng Tiền',
      accessorKey: 'totalAmount',
      cell: (row) => (
        <span className="font-extrabold text-emerald-700 text-xs">
          {fmtVND(row.totalAmount)}
        </span>
      ),
    },
    {
      header: 'Ngày Lập',
      accessorKey: 'createdAt',
      cell: (row) => (
        <span className="text-xs text-slate-500">{fmtDate(row.createdAt)}</span>
      ),
    },
    {
      header: 'Trạng Thái',
      accessorKey: 'status',
      cell: (row) => {
        if (row.status === 'paid') {
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Đã thanh toán
            </span>
          );
        }
        if (row.status === 'pending') {
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
              <Clock className="w-3 h-3" />
              Chờ thanh toán
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
            <XCircle className="w-3 h-3" />
            Đã hủy
          </span>
        );
      },
    },
    {
      header: 'Thao Tác',
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          {row.status === 'pending' && (
            <>
              {row.appointmentId && (
                <button
                  type="button"
                  onClick={() => handleViewAppointmentDetail(row)}
                  disabled={loadingDetailInvoiceId === row.invoiceId}
                  title="Xem chi tiết lịch hẹn & bệnh nhân"
                  className="p-1.5 text-slate-500 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg cursor-pointer border-none transition-colors disabled:opacity-50"
                >
                  {loadingDetailInvoiceId === row.invoiceId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              )}
              {(() => {
                // Phí khám của lịch online chỉ thu qua PayOS do bệnh nhân tự thanh toán
                if (row.appointmentId) {
                  const channel = apptChannelById[row.appointmentId];
                  if (!channel) return <Loader2 className="w-4 h-4 animate-spin text-slate-400" />;
                  if (channel === 'online' && row.invoiceType === 'consultation') {
                    return <span className="text-[11px] font-bold text-amber-700">Chờ BN trả PayOS</span>;
                  }
                }
                return (
                  <button
                    type="button"
                    onClick={() => openPaymentModal(row)}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 border-none cursor-pointer transition-colors shadow-xs"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{apptChannelById[row.appointmentId || ''] === 'online' ? 'QR chuyển khoản' : 'Thanh toán'}</span>
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => openCancelModal(row)}
                title="Hủy hóa đơn"
                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer border-none bg-transparent transition-colors"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
          {(row.status === 'paid' || row.status === 'cancelled') && (
            <div className="flex items-center gap-1.5">
              {row.appointmentId && (
                <button
                  type="button"
                  onClick={() => handleViewAppointmentDetail(row)}
                  disabled={loadingDetailInvoiceId === row.invoiceId}
                  title="Xem chi tiết lịch hẹn & bệnh nhân"
                  className="p-1.5 text-slate-500 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg cursor-pointer border-none transition-colors disabled:opacity-50"
                >
                  {loadingDetailInvoiceId === row.invoiceId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              )}
              {row.status === 'paid' && (
                <button
                  type="button"
                  onClick={() => openPaymentModal(row)}
                  title="Xem hóa đơn & phiếu thu PDF"
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs rounded-xl flex items-center gap-1 border border-emerald-200 cursor-pointer transition-colors"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Xem hóa đơn</span>
                </button>
              )}
              {row.appointmentId && !row.encounterId && apptStatusById[row.appointmentId] === 'confirmed' && (
                <button
                  type="button"
                  onClick={() => handleCreateEncounterForPaidInvoice(row)}
                  disabled={isCreatingEncounterId === row.invoiceId}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 border-none cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                  title="Hóa đơn đã thu tiền nhưng chưa khởi tạo ca khám"
                >
                  {isCreatingEncounterId === row.invoiceId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Stethoscope className="w-3.5 h-3.5" />
                  )}
                  <span>Khởi tạo ca khám</span>
                </button>
              )}
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {filterStatus === 'paid'
              ? 'Hóa Đơn Đã Thanh Toán'
              : filterStatus === 'cancelled'
              ? 'Hóa Đơn Đã Hủy'
              : 'Thu Phí & Thanh Toán'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {filterStatus === 'paid'
              ? 'Tra cứu lịch sử, xem & in lại phiếu thu PDF.'
              : filterStatus === 'cancelled'
              ? 'Danh sách các hóa đơn đã hủy bỏ do bác sĩ đổi chỉ định.'
              : 'Tính chi phí dịch vụ, tạo mã QR PayOS và thu phí bệnh nhân.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {filterStatus === 'pending' && (
            <button
              type="button"
              onClick={() => setIsGenerateModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl border-none cursor-pointer transition-colors shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Lập hóa đơn mới</span>
            </button>
          )}
        </div>
      </div>

      {/* Error state */}
      {listError && (
        <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-2xl text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div>
            <p className="font-bold text-sm">Không tải được dữ liệu</p>
            <p className="text-xs">{listError}</p>
          </div>
          <button
            type="button"
            onClick={fetchInvoices}
            className="ml-auto px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold rounded-lg border-none cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Banner thông báo các ca khám có chỉ định cận lâm sàng đang chờ lập hoá đơn */}
      {filterStatus === 'pending' && pendingLabEncounters.length > 0 && (
        <div className="bg-purple-50/90 border border-purple-200/90 rounded-2xl p-4 space-y-3 shadow-2xs animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-purple-950 font-extrabold text-xs sm:text-sm">
              <FlaskConical className="w-4 h-4 text-purple-600 shrink-0" />
              <span>
                Có {pendingLabEncounters.length} bệnh nhân được Bác sĩ chỉ định cận lâm sàng đang chờ lập hóa đơn:
              </span>
            </div>
            <span className="text-[10px] bg-purple-200/80 text-purple-900 px-2.5 py-0.5 rounded-full font-bold">
              Chờ thu phí xét nghiệm
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingLabEncounters.map((enc) => (
              <div
                key={enc.encounterId}
                className="bg-white p-3.5 rounded-xl border border-purple-200 shadow-2xs flex items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {enc.patient?.fullName || 'Bệnh nhân'}
                  </div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1.5 font-medium">
                    <span className="font-mono bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded text-[10px]">
                      {enc.encounterCode}
                    </span>
                    <span className="truncate">• BS: {enc.doctor?.fullName || 'Chưa rõ'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleQuickGenerateInvoice(enc.encounterId)}
                  disabled={isQuickGeneratingId === enc.encounterId}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl border-none cursor-pointer flex items-center gap-1 shrink-0 transition-colors shadow-xs disabled:opacity-50"
                >
                  {isQuickGeneratingId === enc.encounterId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Receipt className="w-3.5 h-3.5" />
                  )}
                  <span>Lập HĐ Ngay</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Overview Stat Cards - Hiển thị phân loại rõ ràng Phí khám riêng và Phí xét nghiệm riêng */}
      {filterStatus === 'paid' && !isLoadingList && !listError && invoices.length > 0 && (
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${stats.combined.count > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3.5`}>
          {/* Card 1: Tổng */}
          <button
            type="button"
            onClick={() => setSelectedType('all')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              selectedType === 'all'
                ? 'bg-blue-50/80 border-blue-400 ring-2 ring-blue-500/20 shadow-xs'
                : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Tổng Tất Cả</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  selectedType === 'all' ? 'bg-blue-200 text-blue-800' : 'bg-slate-100 text-slate-600'
                }`}>
                  {stats.all.count}
                </span>
              </div>
              <p className="text-lg font-black text-slate-900">{fmtVND(stats.all.amount)}</p>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              selectedType === 'all' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600'
            }`}>
              <Receipt className="w-5 h-5" />
            </div>
          </button>

          {/* Card 2: Phí khám riêng */}
          <button
            type="button"
            onClick={() => setSelectedType('consultation')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              selectedType === 'consultation'
                ? 'bg-sky-50/80 border-sky-400 ring-2 ring-sky-500/20 shadow-xs'
                : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Phí Khám Riêng</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  selectedType === 'consultation' ? 'bg-sky-200 text-sky-800' : 'bg-slate-100 text-slate-600'
                }`}>
                  {stats.consultation.count}
                </span>
              </div>
              <p className="text-lg font-black text-sky-900">{fmtVND(stats.consultation.amount)}</p>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              selectedType === 'consultation' ? 'bg-sky-600 text-white' : 'bg-sky-50 text-sky-600'
            }`}>
              <Stethoscope className="w-5 h-5" />
            </div>
          </button>

          {/* Card 3: Phí xét nghiệm riêng */}
          <button
            type="button"
            onClick={() => setSelectedType('diagnostics')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
              selectedType === 'diagnostics'
                ? 'bg-purple-50/80 border-purple-400 ring-2 ring-purple-500/20 shadow-xs'
                : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Phí Xét Nghiệm Riêng</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  selectedType === 'diagnostics' ? 'bg-purple-200 text-purple-800' : 'bg-slate-100 text-slate-600'
                }`}>
                  {stats.diagnostics.count}
                </span>
              </div>
              <p className="text-lg font-black text-purple-900">{fmtVND(stats.diagnostics.amount)}</p>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              selectedType === 'diagnostics' ? 'bg-purple-600 text-white' : 'bg-purple-50 text-purple-600'
            }`}>
              <FlaskConical className="w-5 h-5" />
            </div>
          </button>

          {/* Card 4: Khám + Xét nghiệm (hỗn hợp nếu có) */}
          {stats.combined.count > 0 && (
            <button
              type="button"
              onClick={() => setSelectedType('combined')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                selectedType === 'combined'
                  ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                  : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Khám + Xét Nghiệm</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    selectedType === 'combined' ? 'bg-amber-200 text-amber-800' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {stats.combined.count}
                  </span>
                </div>
                <p className="text-lg font-black text-amber-900">{fmtVND(stats.combined.amount)}</p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                selectedType === 'combined' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-600'
              }`}>
                <Layers className="w-5 h-5" />
              </div>
            </button>
          )}
        </div>
      )}

      {/* Loading state / DataTable */}
      {isLoadingList ? (
        <div className="flex flex-col items-center justify-center py-16 space-y-3 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <p className="text-sm font-medium">Đang tải danh sách hóa đơn...</p>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={filteredInvoices}
          extraFilters={
            filterStatus === 'paid' ? (
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                {[
                  { id: 'all' as const, label: 'Tất cả (Tổng)', count: stats.all.count },
                  { id: 'consultation' as const, label: 'Phí khám riêng', count: stats.consultation.count },
                  { id: 'diagnostics' as const, label: 'Phí xét nghiệm riêng', count: stats.diagnostics.count },
                  ...(stats.combined.count > 0
                    ? [{ id: 'combined' as const, label: 'Khám + XN', count: stats.combined.count }]
                    : []),
                ].map((tab) => {
                  const active = selectedType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedType(tab.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all shrink-0 border cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                          active ? 'bg-blue-700/80 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : undefined
          }
          searchPlaceholder="Tìm theo mã hóa đơn, mã encounter..."
          emptyMessage={
            filterStatus === 'paid' && selectedType !== 'all'
              ? `Không có hóa đơn nào thuộc loại "${
                  selectedType === 'consultation'
                    ? 'Phí khám riêng'
                    : selectedType === 'diagnostics'
                    ? 'Phí xét nghiệm riêng'
                    : 'Khám + Xét nghiệm'
                }".`
              : filterStatus === 'pending'
              ? 'Không có hóa đơn nào đang chờ thanh toán.'
              : 'Không có hóa đơn nào.'
          }
        />
      )}

      {/* ── Modal 1: Lập hóa đơn mới ───────────────────────────────────────── */}
      <ReceptionGenerateInvoiceModal
        isOpen={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        onInvoiceCreated={(created) => {
          fetchInvoices();
          openPaymentModal(created);
        }}
        onSelectPendingInvoice={(inv) => {
          openPaymentModal(inv);
        }}
      />

      {/* ── Modal 2: Xử lý thanh toán ──────────────────────────────────────── */}
      <ReceptionPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedInvoiceForPayment(null);
        }}
        invoice={selectedInvoiceForPayment}
        onPaymentSuccess={async () => {
          const paidInv = selectedInvoiceForPayment;
          let apptId = paidInv?.appointmentId;

          // Nếu chưa có appointmentId trên state, tra cứu lại từ API findById
          if (!apptId && paidInv?.invoiceId) {
            try {
              const fresh = await invoiceService.findById(paidInv.invoiceId);
              apptId = fresh?.appointmentId;
            } catch (e) {
              console.warn('Lỗi tải chi tiết hóa đơn:', e);
            }
          }

          // Tự động tạo Encounter và chuyển tiếp nếu là hóa đơn phí khám ban đầu
          if (apptId && !paidInv?.encounterId) {
            try {
              const { registrationResult } = await processPaidConsultationAppointment(apptId);
              showToast(
                formatAssignedNurseMessage(
                  registrationResult,
                  'Đã thu tiền và tự động chuyển ca khám sang phòng Điều dưỡng thành công!',
                ),
                'success',
              );
            } catch (encErr) {
              console.error('Lỗi tự động tạo Encounter sau thanh toán:', encErr);
            }
          } else {
            showToast('Thanh toán hóa đơn thành công!', 'success');
          }
          await fetchInvoices();
        }}
        onCancelInvoice={(inv) => {
          setIsPaymentModalOpen(false);
          openCancelModal(inv);
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold animate-in slide-in-from-bottom-5 text-white ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-100" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-100" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* ── Modal 3: Xác nhận hủy hóa đơn ─────────────────────────────────── */}
      <ReceptionCancelInvoiceModal
        isOpen={isCancelModalOpen}
        onClose={() => {
          setIsCancelModalOpen(false);
          setSelectedInvoiceForCancel(null);
        }}
        invoice={selectedInvoiceForCancel}
        onCancelSuccess={() => {
          fetchInvoices();
        }}
      />
      {/* ── Modal 4: Chi tiết Lịch hẹn & Bệnh nhân của hóa đơn ────────────── */}
      {detailAppointment && (
        <ReceptionAppointmentDetailModal
          isOpen={!!detailAppointment}
          appointment={detailAppointment}
          onClose={() => setDetailAppointment(null)}
        />
      )}
    </div>
  );
};
