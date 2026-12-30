import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Receipt,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  ExternalLink,
  CreditCard,
  Banknote,
  User,
} from 'lucide-react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import { Badge } from '../../components/common/Badge';
import { ApiError } from '../../services/api';
import { patientService, type PatientResponse } from '../../services/patient/patient.service';
import { invoiceService, type InvoiceData } from '../../services/payment/invoice.service';
import { resolveAttachmentUrl } from '../../services/lab/lab-result.service';

type StatusFilter = 'all' | 'paid' | 'pending' | 'cancelled';

function formatMoney(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '0 đ';
  return `${num.toLocaleString('vi-VN')} đ`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInvoiceTypeLabel(invoice: InvoiceData): string {
  const type = (invoice.invoiceType || '').toLowerCase();
  if (type === 'consultation' || type === 'exam') return 'Phí khám bệnh';
  if (type === 'tests' || type === 'diagnostic' || type === 'lab' || type === 'paraclinical') {
    return 'Phí cận lâm sàng';
  }
  if (type === 'combined') return 'Phí khám & CLS';

  const hasTests = invoice.items?.some(
    (it) => it.itemType === 'tests' || it.itemType === 'diagnostic' || it.description?.toLowerCase().includes('cls'),
  );
  const hasConsult = invoice.items?.some(
    (it) => it.itemType === 'consultation' || it.description?.toLowerCase().includes('phí khám'),
  );
  if (hasTests && hasConsult) return 'Phí khám & CLS';
  if (hasTests) return 'Phí cận lâm sàng';
  if (hasConsult) return 'Phí khám bệnh';
  return 'Hóa đơn dịch vụ';
}

function getPaymentMethodLabel(invoice: InvoiceData): string | null {
  const paidPayment =
    invoice.payments?.find((p) => p.status === 'success') || invoice.payments?.[0];
  if (!paidPayment) return null;
  if (paidPayment.paymentMethod === 'cash') return 'Tiền mặt tại quầy';
  if (paidPayment.paymentMethod === 'bank_transfer') return 'Chuyển khoản VietQR (PayOS)';
  return paidPayment.paymentMethod;
}

function mapFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (err.status === 403) return 'Bạn chưa được cấp quyền xem danh sách hóa đơn này.';
    if (err.status === 404) return 'Không tìm thấy hóa đơn yêu cầu.';
  }
  return fallback;
}

export const PatientInvoicesView: React.FC = () => {
  const [patient, setPatient] = useState<PatientResponse | null>(null);
  const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setPdfError(null);
    try {
      const myPatients = await patientService.getMyPatients();
      const linked = Array.isArray(myPatients) ? myPatients[0] ?? null : null;
      setPatient(linked);

      if (!linked?.patientId) {
        setInvoices([]);
        return;
      }

      const list = await invoiceService.findMany({ patientId: linked.patientId });
      setInvoices(Array.isArray(list) ? list : []);
    } catch (err) {
      setInvoices([]);
      setErrorMsg(mapFriendlyError(err, 'Không thể tải danh sách hóa đơn. Vui lòng thử lại sau.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useWorkspaceRefresh(() => fetchData());

  const filteredInvoices = useMemo(() => {
    if (statusFilter === 'all') return invoices;
    return invoices.filter((inv) => inv.status === statusFilter);
  }, [invoices, statusFilter]);

  const counts = useMemo(
    () => ({
      all: invoices.length,
      paid: invoices.filter((i) => i.status === 'paid').length,
      pending: invoices.filter((i) => i.status === 'pending').length,
      cancelled: invoices.filter((i) => i.status === 'cancelled').length,
    }),
    [invoices],
  );

  const handleOpenPdf = async (invoice: InvoiceData) => {
    setPdfError(null);
    const directUrl = invoice.pdfFileUrl ? resolveAttachmentUrl(invoice.pdfFileUrl) : '';
    if (directUrl) {
      window.open(directUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setOpeningPdfId(invoice.invoiceId);
    try {
      const res = await invoiceService.getPdfUrl(invoice.invoiceId);
      const url = res?.url ? resolveAttachmentUrl(res.url) : '';
      if (!url) {
        setPdfError('Chưa có tệp PDF cho hóa đơn này. Vui lòng thử lại sau.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setPdfError(mapFriendlyError(err, 'Không thể mở tệp PDF hóa đơn. Vui lòng thử lại sau.'));
    } finally {
      setOpeningPdfId(null);
    }
  };

  const renderStatusBadge = (status: InvoiceData['status']) => {
    switch (status) {
      case 'paid':
        return (
          <Badge variant="success" size="sm" icon={false}>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Đã thanh toán
            </span>
          </Badge>
        );
      case 'pending':
        return (
          <Badge variant="warning" size="sm" icon={false} className="animate-none">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Chờ thanh toán
            </span>
          </Badge>
        );
      case 'cancelled':
        return (
          <Badge variant="critical" size="sm" icon={false} className="animate-none">
            <span className="inline-flex items-center gap-1">
              <XCircle className="w-3 h-3" />
              Đã hủy
            </span>
          </Badge>
        );
      case 'refunded':
        return (
          <Badge variant="neutral" size="sm" icon={false}>
            Đã hoàn tiền
          </Badge>
        );
      default:
        return (
          <Badge variant="neutral" size="sm" icon={false}>
            {status}
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 sm:pb-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl font-bold text-slate-900 leading-snug">
              Hóa Đơn &amp; Lịch Sử Thanh Toán
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
              Tra cứu hóa đơn phí khám bệnh, phí cận lâm sàng và tải biên lai PDF điện tử.
            </p>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {(
            [
              { key: 'all', label: `Tất cả (${counts.all})` },
              { key: 'paid', label: `Đã thanh toán (${counts.paid})` },
              { key: 'pending', label: `Chờ thanh toán (${counts.pending})` },
              { key: 'cancelled', label: `Đã hủy (${counts.cancelled})` },
            ] as Array<{ key: StatusFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold text-center transition-all cursor-pointer border ${
                statusFilter === tab.key
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Patient info bar */}
      {patient && (
        <div className="bg-white rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 border border-slate-200/80 shadow-2xs flex items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-semibold min-w-0">
            <User className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="truncate">
              <strong className="text-slate-900">{patient.fullName}</strong>{' '}
              <span className="text-slate-500">({filteredInvoices.length} hóa đơn)</span>
            </span>
          </div>
          {patient.patientCode && (
            <span className="font-mono text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100 shrink-0">
              {patient.patientCode}
            </span>
          )}
        </div>
      )}

      {/* Alerts */}
      {errorMsg && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-700 text-xs">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="font-medium">{errorMsg}</p>
        </div>
      )}

      {pdfError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-amber-800 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p className="font-medium">{pdfError}</p>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200/90 shadow-xs flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500 font-medium">Đang tải danh sách hóa đơn...</p>
        </div>
      ) : !patient ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-slate-200/90 shadow-xs space-y-2">
          <Receipt className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">Chưa có hồ sơ bệnh nhân liên kết</p>
          <p className="text-xs text-slate-500">
            Vui lòng tạo hoặc liên kết hồ sơ bệnh nhân để xem lịch sử hóa đơn thanh toán.
          </p>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 text-center border border-slate-200/90 shadow-xs space-y-2">
          <Receipt className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">Chưa có hóa đơn nào</p>
          <p className="text-xs text-slate-500">
            {statusFilter === 'all'
              ? 'Các hóa đơn phí khám và cận lâm sàng của bạn sẽ hiển thị tại đây.'
              : 'Không có hóa đơn nào thuộc trạng thái đang chọn.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredInvoices.map((inv) => {
            const methodLabel = getPaymentMethodLabel(inv);
            const isOpening = openingPdfId === inv.invoiceId;
            return (
              <div
                key={inv.invoiceId}
                className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3.5"
              >
                {/* Card Top */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-xs text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200">
                      {inv.invoiceCode}
                    </span>
                    {renderStatusBadge(inv.status)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {getInvoiceTypeLabel(inv)}
                    </span>
                    {inv.encounter?.encounterCode && (
                      <span className="font-mono font-medium text-slate-500">
                        • Ca {inv.encounter.encounterCode}
                      </span>
                    )}
                    <span>• {formatDateTime(inv.issuedAt || inv.createdAt)}</span>
                  </div>
                </div>

                {/* Line Items */}
                {Array.isArray(inv.items) && inv.items.length > 0 && (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-2">
                    {inv.items.map((item) => (
                      <div
                        key={item.invoiceItemId}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="text-slate-700 min-w-0">
                          <span className="font-medium">{item.description}</span>
                          {item.quantity > 1 && (
                            <span className="text-slate-400 ml-1">× {item.quantity}</span>
                          )}
                        </div>
                        <span className="font-semibold text-slate-900 shrink-0">
                          {formatMoney(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Footer: Total + Method + PDF button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs text-slate-500 font-medium">Tổng thanh toán:</span>
                      <span className="text-base font-extrabold text-emerald-700">
                        {formatMoney(inv.totalAmount)}
                      </span>
                    </div>
                    {methodLabel && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                        {methodLabel.includes('Tiền mặt') ? (
                          <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                        )}
                        <span>{methodLabel}</span>
                      </div>
                    )}
                  </div>

                  {inv.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={isOpening}
                      onClick={() => handleOpenPdf(inv)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-60 border-none"
                    >
                      {isOpening ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                      <span>{isOpening ? 'Đang mở PDF...' : 'Xem hóa đơn PDF'}</span>
                      {!isOpening && <ExternalLink className="w-3.5 h-3.5 opacity-80" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
