import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  AlertCircle,
  Loader2,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  Filter,
} from 'lucide-react';
import {
  auditLogService,
  type AuditActionCode,
  type AuditLogItem,
  type AuditOutcomeCode,
  type PatientAccessActorSummary,
} from '../../services/audit-log/audit-log.service';
import { userService, type UserItemResponse } from '../../services/user/user.service';
import { appointmentService } from '../../services/appointment/appointment.service';
import { patientService } from '../../services/patient/patient.service';

const ACTION_OPTIONS: { value: '' | AuditActionCode; label: string }[] = [
  { value: '', label: 'Tất cả hành động' },
  { value: 'read', label: 'Đọc (read)' },
  { value: 'create', label: 'Tạo mới (create)' },
  { value: 'update', label: 'Cập nhật (update)' },
  { value: 'delete', label: 'Xóa (delete)' },
  { value: 'sign', label: 'Ký số (sign)' },
  { value: 'export', label: 'Xuất file (export)' },
  { value: 'print', label: 'In (print)' },
  { value: 'login', label: 'Đăng nhập (login)' },
  { value: 'login_failed', label: 'Đăng nhập lỗi (login_failed)' },
];

const OUTCOME_OPTIONS: { value: '' | AuditOutcomeCode; label: string }[] = [
  { value: '', label: 'Tất cả kết quả' },
  { value: 'success', label: 'Thành công (success)' },
  { value: 'denied', label: 'Từ chối 401/403 (denied)' },
  { value: 'error', label: 'Lỗi >=400 (error)' },
];

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Quản trị viên',
  DOCTOR: 'Bác sĩ',
  NURSE: 'Điều dưỡng',
  RECEPTIONIST: 'Lễ tân',
  LAB_STAFF: 'KTV Xét nghiệm',
  PATIENT: 'Bệnh nhân',
  anonymous: 'Khách (chưa đăng nhập)',
};

const RESOURCE_LABELS: Record<string, string> = {
  auth: 'Xác thực / Đăng nhập',
  users: 'Tài khoản người dùng',
  patients: 'Hồ sơ bệnh nhân',
  appointments: 'Lịch hẹn khám',
  'queue-tickets': 'Số thứ tự tiếp đón',
  encounters: 'Lượt khám bệnh',
  'triage-queue': 'Hàng đợi đo sinh hiệu',
  'vital-sessions': 'Chỉ số sinh hiệu',
  allergies: 'Dị ứng bệnh nhân',
  'medical-history': 'Tiền sử bệnh',
  consents: 'Phiếu đồng ý (Consent)',
  'doctor-examination': 'Khám tim mạch & Chỉ định',
  'post-test-consultation': 'Kết luận & Tư vấn sau XN',
  'lab-tasks': 'Nhiệm vụ xét nghiệm/CLS',
  'lab-results': 'Kết quả xét nghiệm/CLS',
  'lab-attachments': 'Tệp đính kèm CLS',
  'result-alerts': 'Cảnh báo kết quả CLS',
  'ecg-recordings': 'Bản ghi điện tâm đồ (ECG)',
  'ecg-analyses': 'Phân tích AI ECG',
  'ecg-anomaly-events': 'Bất thường AI ECG',
  prescriptions: 'Đơn thuốc',
  invoices: 'Hóa đơn',
  payments: 'Thanh toán',
  notifications: 'Thông báo',
  'audit-logs': 'Nhật ký hệ thống (Audit)',
};

const ACTION_LABELS: Record<string, string> = {
  read: 'Xem',
  create: 'Tạo mới',
  update: 'Cập nhật',
  delete: 'Xóa',
  sign: 'Ký số',
  export: 'Xuất file',
  print: 'In phiếu',
  login: 'Đăng nhập',
  login_failed: 'Đăng nhập thất bại',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PatientLookupOption {
  patientId: string;
  patientCode?: string;
  fullName: string;
  phoneNumber?: string;
}

function getRoleLabel(role?: string | null, actorType?: string): string {
  if (role && ROLE_LABELS[role]) return ROLE_LABELS[role];
  if (role) return role;
  if (actorType === 'ai_service') return 'AI Service';
  if (actorType === 'system') return 'Hệ thống';
  return '—';
}

function getActionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

function getResourceLabel(resourceType: string): string {
  return RESOURCE_LABELS[resourceType] || resourceType;
}

function getResourceEntityLabel(log: AuditLogItem): string {
  const route = typeof log.changes?.route === 'string' ? log.changes.route : '';
  if (route.includes('/diagnoses/:id')) return 'Chẩn đoán';
  if (route.includes('/test-orders/:id')) return 'Phiếu chỉ định CLS';
  if (route.includes('/test-order-items/:id')) return 'Mục chỉ định CLS';
  if (route.includes('/prescriptions/:id/items/:id')) return 'Thuốc trong đơn';
  if (route.includes('/prescriptions/:id')) return 'Đơn thuốc';
  if (route.includes('/lab-results/:id/attachments')) return 'Kết quả CLS';
  if (route.includes('/lab-attachments/:id')) return 'Tệp đính kèm CLS';
  if (route.includes('/lab-results/:id')) return 'Kết quả CLS';
  if (route.includes('/lab-tasks/:id/ecg-recordings')) return 'Nhiệm vụ CLS';
  if (route.includes('/lab-tasks/:id')) return 'Nhiệm vụ CLS';
  if (route.includes('/ecg-recordings/:id')) return 'Bản ghi ECG';
  if (route.includes('/ecg-analyses/:id')) return 'Phân tích AI ECG';
  if (route.includes('/ecg-anomaly-events/:id')) return 'Sự kiện bất thường ECG';
  if (route.includes('/vital-sessions/:id')) return 'Phiên đo sinh hiệu';
  if (route.includes('/triage-queue/:id')) return 'Lượt chờ đo sinh hiệu';
  if (route.includes('/queue-tickets/:id')) return 'Phiếu số thứ tự';
  if (route.includes('/appointments/:id')) return 'Lịch hẹn khám';
  if (route.includes('/encounters/:id')) return 'Lượt khám bệnh';
  if (route.includes('/patients/:id')) return 'Hồ sơ bệnh nhân';
  if (route.includes('/invoices/:id')) return 'Hóa đơn';
  if (route.includes('/payments/')) return 'Giao dịch thanh toán';
  if (route.includes('/consents/:id')) return 'Phiếu đồng ý';
  if (route.includes('/allergies/:id')) return 'Dị ứng';
  if (route.includes('/medical-history/:id')) return 'Tiền sử bệnh';
  if (route.includes('/users/:id')) return 'Tài khoản người dùng';
  if (route.includes('/roles/:id')) return 'Vai trò (Role)';
  if (route.includes('/doctors/:id')) return 'Bác sĩ';
  if (route.includes('/doctor-schedules/:id')) return 'Lịch làm việc bác sĩ';
  return getResourceLabel(log.resourceType);
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}

function OutcomeBadge({ outcome }: { outcome: string }) {
  const styles: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    denied: 'bg-amber-50 text-amber-700 border-amber-200',
    error: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const cls = styles[outcome] || 'bg-slate-50 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${cls}`}>
      {outcome}
    </span>
  );
}

export const AdminAuditLogsView: React.FC = () => {
  const [subMode, setSubMode] = useState<'logs' | 'patient-history'>('logs');

  // State cho danh sách audit logs
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [resourceType, setResourceType] = useState('');
  const [action, setAction] = useState<'' | AuditActionCode>('');
  const [outcome, setOutcome] = useState<'' | AuditOutcomeCode>('');
  const [actorUserId, setActorUserId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [encounterId, setEncounterId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Modal chi tiết
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  // Map userId -> UserItemResponse để hiển thị Họ tên thay vì UUID
  const [userMap, setUserMap] = useState<Record<string, UserItemResponse>>({});
  const [usersList, setUsersList] = useState<UserItemResponse[]>([]);

  useEffect(() => {
    userService
      .getUsers()
      .then((list) => {
        setUsersList(list || []);
        const map: Record<string, UserItemResponse> = {};
        for (const u of list || []) {
          map[u.userId] = u;
        }
        setUserMap(map);
      })
      .catch(() => {
        // Nếu không tải được danh sách user thì vẫn hiển thị fallback bình thường
      });
  }, []);

  const renderActorCell = (actorUserId: string | null, actorRole: string | null, actorType?: string) => {
    const matchedUser = actorUserId ? userMap[actorUserId] : undefined;
    const roleText = getRoleLabel(actorRole, actorType);

    if (matchedUser) {
      return (
        <div>
          <div className="font-medium text-slate-800">{matchedUser.fullName}</div>
          <div className="text-xs text-slate-500">
            {roleText} • {matchedUser.email}
          </div>
        </div>
      );
    }

    if (!actorUserId) {
      return (
        <div>
          <div className="font-medium text-slate-700">{roleText}</div>
          <div className="text-xs text-slate-400">Không có tài khoản</div>
        </div>
      );
    }

    return (
      <div>
        <div className="font-medium text-slate-800">{roleText}</div>
        <div className="text-xs text-slate-500 font-mono truncate max-w-[180px]" title={actorUserId}>
          {actorUserId}
        </div>
      </div>
    );
  };

  // State cho tra cứu lịch sử truy cập bệnh nhân (theo tên, mã BN hoặc UUID)
  const [historySearchText, setHistorySearchText] = useState('');
  const [matchedPatients, setMatchedPatients] = useState<PatientLookupOption[]>([]);
  const [selectedPatientInfo, setSelectedPatientInfo] = useState<PatientLookupOption | null>(null);
  const [historyActors, setHistoryActors] = useState<PatientAccessActorSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historySearchedId, setHistorySearchedId] = useState<string | null>(null);

  const fetchLogs = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError(null);
      try {
        const res = await auditLogService.query({
          resourceType: resourceType || undefined,
          action: action || undefined,
          outcome: outcome || undefined,
          actorUserId: actorUserId || undefined,
          patientId: patientId || undefined,
          encounterId: encounterId || undefined,
          from: fromDate ? new Date(fromDate).toISOString() : undefined,
          to: toDate ? new Date(toDate).toISOString() : undefined,
          page: targetPage,
          limit,
        });
        setItems(res.items || []);
        setTotal(res.total || 0);
        setPage(res.page || targetPage);
      } catch (err: any) {
        setError(err?.message || 'Không thể tải nhật ký hệ thống (Audit Log)');
      } finally {
        setLoading(false);
      }
    },
    [page, resourceType, action, outcome, actorUserId, patientId, encounterId, fromDate, toDate],
  );

  useEffect(() => {
    if (subMode === 'logs') {
      fetchLogs(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLogs(1);
  };

  const handleResetFilters = () => {
    setResourceType('');
    setAction('');
    setOutcome('');
    setActorUserId('');
    setPatientId('');
    setEncounterId('');
    setFromDate('');
    setToDate('');
  };

  const loadPatientHistoryById = async (patient: PatientLookupOption) => {
    setHistoryLoading(true);
    setHistoryError(null);
    setSelectedPatientInfo(patient);
    try {
      const res = await auditLogService.getPatientAccessHistory(patient.patientId);
      setHistoryActors(res.actors || []);
      setHistorySearchedId(res.patientId || patient.patientId);
    } catch (err: any) {
      setHistoryError(err?.message || 'Không thể tra cứu lịch sử truy cập bệnh nhân');
      setHistoryActors([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const searchPatientsByName = async (keyword: string): Promise<PatientLookupOption[]> => {
    const q = keyword.trim().toLowerCase();
    const map = new Map<string, PatientLookupOption>();

    // Thử gọi /patients (nếu role có quyền) và /appointments (ADMIN luôn có quyền đọc)
    try {
      const patients = await patientService.getAllPatients(keyword.trim());
      for (const p of patients || []) {
        if (p.patientId && !map.has(p.patientId)) {
          map.set(p.patientId, {
            patientId: p.patientId,
            patientCode: p.patientCode,
            fullName: p.fullName,
            phoneNumber: p.phoneNumber,
          });
        }
      }
    } catch {
      // Bỏ qua nếu role ADMIN không có patient:read:group
    }

    if (map.size === 0) {
      try {
        const appts = await appointmentService.getAppointments({ search: keyword.trim() });
        for (const a of appts || []) {
          const p = a.patient;
          if (p?.patientId && !map.has(p.patientId)) {
            const match =
              !q ||
              p.fullName?.toLowerCase().includes(q) ||
              p.patientCode?.toLowerCase().includes(q) ||
              p.phoneNumber?.toLowerCase().includes(q);
            if (match) {
              map.set(p.patientId, {
                patientId: p.patientId,
                patientCode: p.patientCode,
                fullName: p.fullName,
                phoneNumber: p.phoneNumber,
              });
            }
          }
        }
      } catch {
        // Ignore
      }
    }

    return Array.from(map.values());
  };

  const handleSearchPatientHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = historySearchText.trim();
    if (!raw) {
      setHistoryError('Vui lòng nhập tên bệnh nhân, mã BN hoặc Patient ID');
      return;
    }

    setHistoryError(null);
    setMatchedPatients([]);

    if (UUID_REGEX.test(raw)) {
      await loadPatientHistoryById({ patientId: raw, fullName: raw });
      return;
    }

    setHistoryLoading(true);
    try {
      const candidates = await searchPatientsByName(raw);
      if (candidates.length === 0) {
        setHistoryError(`Không tìm thấy bệnh nhân nào khớp với "${raw}"`);
        setHistoryActors([]);
        setHistorySearchedId(null);
        setSelectedPatientInfo(null);
      } else if (candidates.length === 1) {
        await loadPatientHistoryById(candidates[0]);
      } else {
        setMatchedPatients(candidates);
        setHistorySearchedId(null);
        setHistoryActors([]);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubMode('logs')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              subMode === 'logs'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            Nhật ký hệ thống
          </button>
          <button
            type="button"
            onClick={() => setSubMode('patient-history')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              subMode === 'patient-history'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            Ai đã xem hồ sơ bệnh nhân
          </button>
        </div>

        {subMode === 'logs' && (
          <button
            type="button"
            onClick={() => fetchLogs(page)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        )}
      </div>

      {subMode === 'logs' ? (
        <>
          {/* Filter Bar */}
          <form
            onSubmit={handleFilterSubmit}
            className="bg-white p-4 rounded-xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Filter className="w-4 h-4 text-sky-600" />
              Bộ lọc Audit Log
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder="Chức năng (vd: patients, encounters)"
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <select
                value={action}
                onChange={(e) => setAction(e.target.value as '' | AuditActionCode)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as '' | AuditOutcomeCode)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                {OUTCOME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={actorUserId}
                onChange={(e) => setActorUserId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                <option value="">Tất cả người dùng</option>
                {usersList.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.fullName} ({getRoleLabel(u.actorRole)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Patient ID (UUID)"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <input
                type="text"
                placeholder="Encounter ID (UUID)"
                value={encounterId}
                onChange={(e) => setEncounterId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <input
                type="datetime-local"
                title="Từ thời điểm"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <input
                type="datetime-local"
                title="Đến thời điểm"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3 py-1.5 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Xóa bộ lọc
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-50"
              >
                <Search className="w-4 h-4" />
                Tìm kiếm
              </button>
            </div>
          </form>

          {error && (
            <div className="flex items-center gap-2 p-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <tr>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3">Người thực hiện (Họ tên / Vai trò)</th>
                    <th className="px-4 py-3">Hành động</th>
                    <th className="px-4 py-3">Chức năng</th>
                    <th className="px-4 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                        Đang tải nhật ký hệ thống...
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Không có bản ghi audit log nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr key={String(item.auditId)} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                          {formatDateTime(item.occurredAt)}
                        </td>
                        <td className="px-4 py-3">
                          {renderActorCell(item.actorUserId, item.actorRole, item.actorType)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded">
                            {getActionLabel(item.action)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{getResourceLabel(item.resourceType)}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedLog(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xem
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50 text-sm text-slate-600">
              <span>
                Tổng: <strong>{total}</strong> bản ghi (Trang {page}/{totalPages})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => fetchLogs(page - 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 bg-white rounded-lg hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Trước
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => fetchLogs(page + 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 bg-white rounded-lg hover:bg-slate-100 disabled:opacity-40"
                >
                  Sau
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Patient Access History */
        <div className="space-y-4">
          <form
            onSubmit={handleSearchPatientHistory}
            className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              placeholder="Nhập tên bệnh nhân, mã BN hoặc Patient ID..."
              value={historySearchText}
              onChange={(e) => setHistorySearchText(e.target.value)}
              className="flex-1 min-w-[260px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={historyLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-50"
            >
              {historyLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              Tra cứu
            </button>
          </form>

          {historyError && (
            <div className="flex items-center gap-2 p-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{historyError}</span>
            </div>
          )}

          {matchedPatients.length > 1 && (
            <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Tìm thấy {matchedPatients.length} bệnh nhân phù hợp — chọn bệnh nhân để xem lịch sử truy cập:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {matchedPatients.map((p) => (
                  <button
                    key={p.patientId}
                    type="button"
                    onClick={() => {
                      setMatchedPatients([]);
                      void loadPatientHistoryById(p);
                    }}
                    className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-sky-400 hover:bg-sky-50 transition-colors"
                  >
                    <div className="text-sm font-medium text-slate-800">{p.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {p.patientCode ? `Mã BN: ${p.patientCode}` : ''}
                      {p.patientCode && p.phoneNumber ? ' • ' : ''}
                      {p.phoneNumber ? `SĐT: ${p.phoneNumber}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {historySearchedId && !historyLoading && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-sm font-medium text-slate-700">
                Lịch sử truy cập bệnh nhân:{' '}
                <span className="font-semibold text-slate-900">
                  {selectedPatientInfo?.fullName && selectedPatientInfo.fullName !== historySearchedId
                    ? `${selectedPatientInfo.fullName}${selectedPatientInfo.patientCode ? ` (${selectedPatientInfo.patientCode})` : ''}`
                    : historySearchedId}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <tr>
                      <th className="px-4 py-3">Người truy cập</th>
                      <th className="px-4 py-3">Vai trò</th>
                      <th className="px-4 py-3">Hành động</th>
                      <th className="px-4 py-3">Kết quả</th>
                      <th className="px-4 py-3">Số lần</th>
                      <th className="px-4 py-3">Lần gần nhất</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyActors.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          Chưa ghi nhận lượt truy cập nào cho bệnh nhân này.
                        </td>
                      </tr>
                    ) : (
                      historyActors.map((a, idx) => {
                        const matched = a.actorUserId ? userMap[a.actorUserId] : undefined;
                        return (
                          <tr key={`${a.actorUserId}-${a.action}-${a.outcome}-${idx}`} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              {matched ? (
                                <div>
                                  <div className="font-medium text-slate-800">{matched.fullName}</div>
                                  <div className="text-xs text-slate-500">{matched.email}</div>
                                </div>
                              ) : (
                                <span className="font-mono text-xs text-slate-700">
                                  {a.actorUserId || 'Khách (anonymous)'}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-800">{getRoleLabel(a.actorRole)}</td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded">
                                {getActionLabel(a.action)}
                              </span>
                            </td>
                          <td className="px-4 py-3">
                            <OutcomeBadge outcome={a.outcome} />
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{a.count}</td>
                          <td className="px-4 py-3 text-slate-600">{formatDateTime(a.lastAccessAt)}</td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-800">
                Chi tiết Audit Log #{String(selectedLog.auditId)}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-slate-500">Thời gian:</span>{' '}
                <span className="font-medium">{formatDateTime(selectedLog.occurredAt)}</span>
              </div>
              <div>
                <span className="text-slate-500">Kết quả:</span>{' '}
                <OutcomeBadge outcome={selectedLog.outcome} />
              </div>
              <div>
                <span className="text-slate-500">Người thực hiện:</span>{' '}
                <span className="font-medium">
                  {selectedLog.actorUserId && userMap[selectedLog.actorUserId]
                    ? `${userMap[selectedLog.actorUserId].fullName} (${getRoleLabel(selectedLog.actorRole, selectedLog.actorType)})`
                    : `${getRoleLabel(selectedLog.actorRole, selectedLog.actorType)}`}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Actor User ID:</span>{' '}
                <span className="font-mono text-xs">{selectedLog.actorUserId || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Hành động:</span>{' '}
                <span className="font-medium">{getActionLabel(selectedLog.action)}</span>
              </div>
              <div>
                <span className="text-slate-500">Chức năng:</span>{' '}
                <span className="font-medium">{getResourceLabel(selectedLog.resourceType)}</span>
              </div>
              <div>
                <span className="text-slate-500">
                  {selectedLog.resourceId
                    ? `ID (${getResourceEntityLabel(selectedLog)}):`
                    : 'Resource ID:'}
                </span>{' '}
                <span className="font-mono text-xs">
                  {selectedLog.resourceId || '— (Không gắn bản ghi cụ thể)'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Patient ID:</span>{' '}
                <span className="font-mono text-xs">{selectedLog.patientId || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Encounter ID:</span>{' '}
                <span className="font-mono text-xs">{selectedLog.encounterId || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">IP Address:</span>{' '}
                <span className="font-mono text-xs">{selectedLog.ipAddress || '—'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Request ID:</span>{' '}
                <span className="font-mono text-xs">{selectedLog.requestId || '—'}</span>
              </div>
              {selectedLog.accessReason && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Access Reason:</span>{' '}
                  <span>{selectedLog.accessReason}</span>
                </div>
              )}
              {selectedLog.userAgent && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">User-Agent:</span>{' '}
                  <span className="text-xs text-slate-600 break-all">{selectedLog.userAgent}</span>
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase mb-1.5">
                Changes / Metadata (JSON)
              </div>
              <pre className="p-3 bg-slate-900 text-slate-100 rounded-xl text-xs overflow-x-auto">
                {JSON.stringify(selectedLog.changes, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
