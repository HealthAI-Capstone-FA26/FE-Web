import React, { useState, useMemo, useEffect } from 'react';
import {
  Users, CheckCircle2, UserPlus, Search, Eye,
  X, ShieldAlert, FileText,
  Calendar, Stethoscope, Clock, Loader2, Edit3, Mail, Phone, Shield, AlertCircle,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  ChevronDown, ChevronUp, HeartPulse, ClipboardList, Pill
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { patientService } from '../../services/patient/patient.service';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import { getPatientEncounterHistory, type EncounterItem } from '../../services/encounter/encounter.service';
import {
  postTestConsultationService,
  type DiagnosisConclusionItem,
  type TreatmentConsultationItem,
} from '../../services/doctor/post-test-consultation.service';
import { prescriptionService, type PrescriptionDetail } from '../../services/prescription/prescription.service';
import { appointmentService, type AppointmentItem } from '../../services/appointment/appointment.service';
import { formatUtcTime } from '../../utils/booking.utils';
import { EditPatientModal } from './EditPatientModal';
import { Mascot } from 'page-mascot';

/* 
 * DESIGN READ:
 * Component Kind: Patient Profile Management dashboard panel (Mô-đun 12)
 * Audience: ReceptionStaff / Admin managing hospital patient records.
 * Vibe: Premium medical SaaS dashboard layout, matching the screenshot exactly with search overlay,
 *       tabs (Patients, Medical Conditions, Care Programs), custom table columns, and duplicate check.
 *       Includes a timeline history view modal showing visit summaries and clinical reports.
 */

interface Visit {
  encounterId?: string;
  date: string;
  reason: string;
  diagnosis: string;
  doctor: string;
  specialty: string;
  prescription: string;
  notes?: string;
  vitalSignSessions?: EncounterItem['vitalSignSessions'];
}

interface VisitDetailState {
  loading: boolean;
  diagnoses: DiagnosisConclusionItem[];
  treatment: TreatmentConsultationItem | null;
  prescriptions: PrescriptionDetail[];
  followUpAppointments: AppointmentItem[];
}

interface Patient {
  patientId: string;
  mrn: string;
  name: string;
  age: number;
  gender: 'Nam' | 'Nữ' | string;
  email: string;
  phone: string;
  cccd: string;
  bhyt: string;
  dob: string;
  ethnicity?: string;
  address?: string;
  recentAction: string;
  doctor: string;
  specialty: string;
  ssn: string; // SSN/CCCD for mockup matches
  visitHistory: Visit[];
}

export interface ReceptionPatientsViewProps {
  onSelectPatientForWalkin?: (patient: any) => void;
}

export const ReceptionPatientsView: React.FC<ReceptionPatientsViewProps> = () => {
  const [patients, setPatients] = useState<Patient[]>(() => {
    const cached = patientService.getCachedPatients();
    if (cached && Array.isArray(cached)) {
      return cached.map((p: any) => {
        const birthYear = p.dateOfBirth ? new Date(p.dateOfBirth).getFullYear() : 1995;
        const computedAge = isNaN(birthYear) ? 30 : new Date().getFullYear() - birthYear;
        return {
          patientId: p.patientId || p.patientCode || p.id,
          mrn: p.patientCode || p.patientId || '',
          name: p.fullName || 'Chưa đặt tên',
          age: computedAge,
          gender: p.gender === 'male' || p.gender === 'Nam' ? 'Nam' : 'Nữ',
          email: p.email || '---',
          phone: p.phoneNumber || '---',
          cccd: p.identityNumber || '---',
          bhyt: p.insuranceNumber || '---',
          dob: p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : '---',
          ethnicity: p.ethnicity || 'Chưa cập nhật',
          address: p.address || 'Chưa cập nhật',
          recentAction: 'Khám sức khỏe',
          doctor: 'Chuyên khoa',
          specialty: 'Khám tổng quát',
          ssn: p.identityNumber || '---',
          visitHistory: [],
        };
      });
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !patientService.getCachedPatients();
  });
  const [searchTerm, setSearchTerm] = useState('');

  // Filter & Pagination States
  const [selectedFilterTab, setSelectedFilterTab] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(8);

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [isLoadingVisitHistory, setIsLoadingVisitHistory] = useState(false);
  const [expandedEncounterId, setExpandedEncounterId] = useState<string | null>(null);
  const [visitDetailsCache, setVisitDetailsCache] = useState<Record<string, VisitDetailState>>({});
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formGender, setFormGender] = useState<'Nam' | 'Nữ'>('Nam');
  const [formPhone, setFormPhone] = useState('');
  const [formCccd, setFormCccd] = useState('');
  const [formBhyt, setFormBhyt] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formEthnicity, setFormEthnicity] = useState('');


  // Validation errors
  const [validationError, setValidationError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Reset page when filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedFilterTab, pageSize]);

  const [fetchError, setFetchError] = useState<string | null>(null);

  const loadPatients = async (isSilent: boolean = false, forceRefresh: boolean = false) => {
    if (!isSilent) {
      setIsLoading(true);
    }
    setFetchError(null);
    try {
      const data = await patientService.getAllPatients(searchTerm || undefined, forceRefresh);
      if (Array.isArray(data)) {
        const mapped: Patient[] = data.map((p: any) => {
          const birthYear = p.dateOfBirth ? new Date(p.dateOfBirth).getFullYear() : 1995;
          const computedAge = isNaN(birthYear) ? 30 : new Date().getFullYear() - birthYear;
          return {
            patientId: p.patientId || p.patientCode || p.id,
            mrn: p.patientCode || p.patientId || '',
            name: p.fullName || 'Chưa đặt tên',
            age: computedAge,
            gender: p.gender === 'male' || p.gender === 'Nam' ? 'Nam' : 'Nữ',
            email: p.email || 'Chưa cập nhật',
            phone: p.phoneNumber || 'Chưa cập nhật',
            cccd: p.identityNumber || 'Chưa cập nhật',
            ssn: p.identityNumber || 'Chưa cập nhật',
            bhyt: p.insuranceNumber || 'Chưa cập nhật',
            dob: p.dateOfBirth ? String(p.dateOfBirth).split('T')[0] : '1995-01-01',
            ethnicity: p.ethnicity || 'Chưa cập nhật',
            address: p.address || 'Chưa cập nhật',
            recentAction: 'Hồ sơ tiếp nhận',
            doctor: 'Chưa chỉ định',
            specialty: 'Khoa Tiếp Nhận',
            visitHistory: []
          };
        });
        setPatients(mapped);
      } else {
        setPatients([]);
      }
    } catch (err: any) {
      console.log('Lỗi tải danh sách bệnh nhân từ Backend:', err);
      if (!isSilent) {
        setPatients([]);
        setFetchError(err?.message || 'Không thể kết nối đến máy chủ Backend.');
      }
    } finally {
      if (!isSilent) {
        setIsLoading(false);
      }
    }
  };

  // Fetch real patient list from Backend API (GET /patients)
  useEffect(() => {
    loadPatients();
  }, [searchTerm]);

  useWorkspaceRefresh(() => loadPatients(false, true));

  // Fetch encounter history when viewing a patient's detail modal
  const selectedPatientId = selectedPatient?.patientId;
  useEffect(() => {
    setExpandedEncounterId(null);
    if (!selectedPatientId) return;
    let cancelled = false;
    setIsLoadingVisitHistory(true);

    const statusVi: Record<string, string> = {
      arrived: 'Đã đến',
      registered: 'Đã tiếp nhận',
      waiting_for_doctor: 'Chờ bác sĩ',
      in_progress: 'Đang khám',
      awaiting_diagnostics: 'Chờ làm cận lâm sàng',
      diagnostics_in_progress: 'Đang thực hiện cận lâm sàng',
      awaiting_review: 'Chờ bác sĩ kết luận',
      finished: 'Đã hoàn tất',
      completed: 'Đã hoàn tất',
      cancelled: 'Đã hủy',
    };

    getPatientEncounterHistory(selectedPatientId)
      .then((encounters: EncounterItem[]) => {
        if (cancelled) return;
        const sorted = [...encounters].sort(
          (a, b) => new Date(b.arrivedAt).getTime() - new Date(a.arrivedAt).getTime()
        );
        const mappedVisits: Visit[] = sorted.map((enc) => {
          const d = new Date(enc.arrivedAt);
          const dateStr = Number.isNaN(d.getTime())
            ? enc.arrivedAt
            : d.toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
          const statusLabel = statusVi[enc.status] || enc.status;
          return {
            encounterId: enc.encounterId,
            date: `${dateStr} · ${enc.encounterCode}`,
            reason:
              enc.chiefComplaint?.reasonForVisit ||
              enc.chiefComplaint?.symptoms ||
              'Khám chuyên khoa Tim mạch',
            diagnosis: statusLabel,
            doctor: enc.doctor?.fullName || 'Chưa phân công',
            specialty: enc.department?.departmentName || 'Khoa Tim mạch',
            prescription: '',
            notes: enc.chiefComplaint?.symptoms || undefined,
            vitalSignSessions: enc.vitalSignSessions,
          };
        });
        setSelectedPatient((prev) =>
          prev && prev.patientId === selectedPatientId ? { ...prev, visitHistory: mappedVisits } : prev
        );
      })
      .catch(() => {
        // Giữ nguyên danh sách hiện tại nếu lỗi mạng
      })
      .finally(() => {
        if (!cancelled) setIsLoadingVisitHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPatientId]);

  const handleToggleVisitDetail = async (encounterId?: string) => {
    if (!encounterId) return;
    if (expandedEncounterId === encounterId) {
      setExpandedEncounterId(null);
      return;
    }

    setExpandedEncounterId(encounterId);
    if (visitDetailsCache[encounterId]) return;

    setVisitDetailsCache((prev) => ({
      ...prev,
      [encounterId]: { loading: true, diagnoses: [], treatment: null, prescriptions: [], followUpAppointments: [] },
    }));

    const [diagRes, treatRes, rxRes, apptRes] = await Promise.allSettled([
      postTestConsultationService.getDiagnosisConclusions(encounterId),
      postTestConsultationService.getTreatmentConsultation(encounterId),
      prescriptionService.findMany({ encounterId }),
      selectedPatient?.patientId
        ? appointmentService.getAppointments({ patientId: selectedPatient.patientId })
        : Promise.resolve([] as AppointmentItem[]),
    ]);

    const followUps =
      apptRes.status === 'fulfilled' && Array.isArray(apptRes.value)
        ? apptRes.value.filter((a) => a.sourceEncounterId === encounterId)
        : [];

    setVisitDetailsCache((prev) => ({
      ...prev,
      [encounterId]: {
        loading: false,
        diagnoses: diagRes.status === 'fulfilled' && Array.isArray(diagRes.value) ? diagRes.value : [],
        treatment: treatRes.status === 'fulfilled' ? treatRes.value : null,
        prescriptions: rxRes.status === 'fulfilled' && Array.isArray(rxRes.value) ? rxRes.value : [],
        followUpAppointments: followUps,
      },
    }));
  };

  // Filter patients based on search input & selected tab
  const filteredPatients = useMemo(() => {
    return patients.filter((p) => {
      const term = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !term ||
        (p.name || '').toLowerCase().includes(term) ||
        (p.mrn || '').toLowerCase().includes(term) ||
        (p.cccd || '').toLowerCase().includes(term) ||
        (p.phone || '').toLowerCase().includes(term);

      const matchesTab =
        selectedFilterTab === 'ALL' ||
        (selectedFilterTab === 'MALE' && p.gender === 'Nam') ||
        (selectedFilterTab === 'FEMALE' && p.gender === 'Nữ') ||
        (selectedFilterTab === 'BHYT' && p.bhyt && p.bhyt !== 'Không có' && p.bhyt !== 'Chưa cập nhật');

      return matchesSearch && matchesTab;
    });
  }, [patients, searchTerm, selectedFilterTab]);

  // Pagination calculation
  const totalPatients = filteredPatients.length;
  const totalPages = Math.max(1, Math.ceil(totalPatients / pageSize));

  const paginatedPatients = useMemo(() => {
    const startIdx = (currentPage - 1) * pageSize;
    return filteredPatients.slice(startIdx, startIdx + pageSize);
  }, [filteredPatients, currentPage, pageSize]);

  // Handle adding new patient with API call and duplicate checks
  const handleAddPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    // 1. Mandatory Fields Check
    if (!formName.trim()) {
      setValidationError('Họ và tên là bắt buộc.');
      return;
    }
    if (!formDob) {
      setValidationError('Ngày sinh là bắt buộc.');
      return;
    }
    if (!formPhone.trim()) {
      setValidationError('Số điện thoại là bắt buộc.');
      return;
    }
    if (!formCccd.trim()) {
      setValidationError('Số CCCD là bắt buộc.');
      return;
    }

    // 2. Client Duplicate Check by CCCD
    const duplicateCccd = patients.find(p => p.cccd === formCccd.trim());
    if (duplicateCccd) {
      setValidationError(`Trùng lặp hồ sơ! Số CCCD này đã được đăng ký cho bệnh nhân ${duplicateCccd.name} (Mã: ${duplicateCccd.mrn}).`);
      return;
    }

    // 3. Client Duplicate Check by BHYT (if entered)
    if (formBhyt.trim()) {
      const duplicateBhyt = patients.find(p => p.bhyt === formBhyt.trim());
      if (duplicateBhyt) {
        setValidationError(`Trùng lặp hồ sơ! Mã BHYT này đã được đăng ký cho bệnh nhân ${duplicateBhyt.name} (Mã: ${duplicateBhyt.mrn}).`);
        return;
      }
    }

    setIsSubmittingAdd(true);

    try {
      const payload = {
        fullName: formName.trim(),
        dateOfBirth: formDob,
        gender: formGender === 'Nam' ? 'male' as const : formGender === 'Nữ' ? 'female' as const : 'other' as const,
        phoneNumber: formPhone.trim(),
        identityNumber: formCccd.trim(),
        insuranceNumber: formBhyt.trim() || undefined,
        email: formEmail.trim() || undefined,
        address: formAddress.trim() || undefined,
        ethnicity: formEthnicity.trim() || undefined,
      };

      const res = await patientService.createPatient(payload);

      const birthYear = new Date(formDob).getFullYear();
      const currentYear = new Date().getFullYear();
      const calculatedAge = isNaN(birthYear) ? 30 : currentYear - birthYear;

      const createdPatient: Patient = {
        patientId: res.patientId || (res as any).id || formCccd,
        mrn: res.patientCode || (res as any).patientCode || formCccd,
        name: formName.trim(),
        age: calculatedAge,
        gender: formGender,
        email: formEmail.trim() || 'Chưa cập nhật',
        phone: formPhone.trim(),
        cccd: formCccd.trim(),
        ssn: formCccd.trim(),
        bhyt: formBhyt.trim() || 'Không có',
        dob: formDob,
        ethnicity: formEthnicity.trim() || 'Chưa cập nhật',
        address: formAddress.trim() || 'Chưa cập nhật',
        recentAction: 'Hồ sơ tiếp nhận',
        doctor: 'Chưa chỉ định',
        specialty: 'Khoa Tiếp Nhận',
        visitHistory: []
      };

      setPatients((prev) => [createdPatient, ...prev]);
      setSuccessMsg(`Tiếp nhận thành công! Đã tạo hồ sơ cho bệnh nhân ${formName.trim()}!`);
      setTimeout(() => setSuccessMsg(''), 4000);

      setIsAddModalOpen(false);
      setFormName('');
      setFormDob('');
      setFormGender('Nam');
      setFormPhone('');
      setFormCccd('');
      setFormBhyt('');
      setFormEmail('');
      setFormAddress('');
      setFormEthnicity('');
      setValidationError('');

      // Silent sync with backend
      loadPatients(true);
    } catch (err: any) {
      setValidationError(err?.message || 'Không thể tạo hồ sơ bệnh nhân trên hệ thống. Vui lòng kiểm tra lại.');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Header Card */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <Mascot
            directions="/mascots/glasses-directions.webp"
            reactions="/mascots/glasses-reactions.webp"
            size={120}
            className="shrink-0"
          />
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Quản Lý Hồ Sơ Bệnh Nhân & Bệnh Án
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Quản trị danh sách bệnh nhân, tra cứu thông tin hành chính, số CCCD/BHYT và lịch sử khám bệnh
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Thêm Bệnh Nhân Mới</span>
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { key: 'ALL', label: 'Tổng bệnh nhân', count: patients.length, icon: Users, color: 'text-blue-700 bg-blue-50' },
          { key: 'MALE', label: 'Bệnh nhân Nam', count: patients.filter(p => p.gender === 'Nam').length, icon: Users, color: 'text-indigo-700 bg-indigo-50' },
          { key: 'FEMALE', label: 'Bệnh nhân Nữ', count: patients.filter(p => p.gender === 'Nữ').length, icon: Users, color: 'text-rose-700 bg-rose-50' },
          { key: 'BHYT', label: 'Có thẻ BHYT', count: patients.filter(p => p.bhyt && p.bhyt !== 'Không có' && p.bhyt !== 'Chưa cập nhật').length, icon: Shield, color: 'text-emerald-700 bg-emerald-50' },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => setSelectedFilterTab(item.key)}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${selectedFilterTab === item.key
              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/10'
              : 'bg-white text-slate-800 border-slate-200/90 hover:border-blue-200 hover:bg-slate-50/50'
              }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-bold ${selectedFilterTab === item.key ? 'text-blue-100' : 'text-slate-500'}`}>
                {item.label}
              </span>
              <div
                className={`p-1.5 rounded-lg ${selectedFilterTab === item.key ? 'bg-white/20 text-white' : item.color}`}
              >
                <item.icon className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className={`text-xl font-black mt-2 ${selectedFilterTab === item.key ? 'text-white' : 'text-slate-900'}`}>
              {item.count}
            </div>
          </button>
        ))}
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Search Bar & Gender/BHYT Filter Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row gap-3 items-center justify-between bg-slate-50/30">
          <div className="relative w-full md:w-80">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo tên, mã MRN, CCCD, SĐT..."
              className="w-full pl-9 pr-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
            {[
              { id: 'ALL', label: 'Tất cả' },
              { id: 'MALE', label: 'Nam' },
              { id: 'FEMALE', label: 'Nữ' },
              { id: 'BHYT', label: 'Có BHYT' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedFilterTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all shrink-0 border cursor-pointer ${selectedFilterTab === tab.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content Table */}
        {isLoading ? (
          <div className="p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <span className="text-xs font-medium">Đang tải danh sách hồ sơ bệnh nhân...</span>
          </div>
        ) : fetchError ? (
          <div className="p-10 flex flex-col items-center justify-center gap-3 text-rose-600">
            <AlertCircle className="w-8 h-8" />
            <span className="text-xs font-bold">{fetchError}</span>
            <button
              onClick={() => loadPatients(false, true)}
              className="mt-2 px-4 py-1.5 text-xs font-bold text-white bg-blue-600 rounded-xl cursor-pointer border-none"
            >
              Thử lại
            </button>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <Users className="w-10 h-10 mx-auto text-slate-300" />
            <div className="text-xs font-bold text-slate-700">Không tìm thấy hồ sơ bệnh nhân nào</div>
            <p className="text-[11px] text-slate-400">Hãy thử đổi từ khóa tìm kiếm hoặc chọn bộ lọc khác.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-100 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Bệnh nhân</th>
                  <th className="py-3 px-4">Liên hệ</th>
                  <th className="py-3 px-4">Số CCCD / BHYT</th>
                  <th className="py-3 px-4">Hoạt động khám</th>
                  <th className="py-3 px-4 text-center">Trạng thái</th>
                  <th className="py-3 px-4 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedPatients.map((patient) => (
                  <tr key={patient.patientId || patient.mrn} className="hover:bg-slate-50/60 transition-colors">
                    {/* Patient Info */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-black text-xs shrink-0">
                          {patient.name ? patient.name.charAt(0).toUpperCase() : <Users className="w-5 h-5 text-slate-400" />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-xs truncate">{patient.name}</div>
                          <div className="text-[10px] text-slate-400 font-medium">
                            Mã BN: <span className="font-mono text-blue-700 font-bold">{patient.mrn}</span> • {patient.age} tuổi ({patient.gender})
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Contact */}
                    <td className="py-3.5 px-4 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{patient.email}</span>
                      </div>
                      {patient.phone && (
                        <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{patient.phone}</span>
                        </div>
                      )}
                    </td>

                    {/* CCCD / BHYT */}
                    <td className="py-3.5 px-4 space-y-0.5 font-mono text-slate-700">
                      <div><span className="text-[10px] text-slate-400 font-sans">CCCD:</span> {patient.cccd}</div>
                      <div><span className="text-[10px] text-slate-400 font-sans">BHYT:</span> {patient.bhyt}</div>
                    </td>

                    {/* Recent Action */}
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        {patient.recentAction}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        Hoạt động
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedPatient(patient)}
                          className="px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                          title="Xem chi tiết & lịch sử khám"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Xem</span>
                        </button>
                        <button
                          onClick={() => setEditingPatient(patient)}
                          className="px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition-colors inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                          title="Chỉnh sửa hồ sơ"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Sửa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {!isLoading && totalPatients > 0 && (
          <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/60">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
              <span>Hiển thị</span>
              <span className="font-bold text-slate-800">
                {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, totalPatients)}
              </span>
              <span>trên tổng số</span>
              <span className="font-bold text-slate-800">{totalPatients} bệnh nhân</span>

              <span className="mx-2 text-slate-300 hidden sm:inline">|</span>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Số dòng/trang:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value={5}>5 bệnh nhân</option>
                  <option value={8}>8 bệnh nhân</option>
                  <option value={10}>10 bệnh nhân</option>
                  <option value={15}>15 bệnh nhân</option>
                  <option value={20}>20 bệnh nhân</option>
                  <option value={9999}>Tất cả</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                title="Trang đầu"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                title="Trang trước"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {/* Page Numbers */}
              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((page) => page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1)
                  .map((page, idx, array) => {
                    const prevPage = array[idx - 1];
                    const hasGap = prevPage && page - prevPage > 1;

                    return (
                      <React.Fragment key={page}>
                        {hasGap && <span className="px-1 text-slate-400 text-xs">...</span>}
                        <button
                          onClick={() => setCurrentPage(page)}
                          className={`w-7 h-7 text-xs font-bold rounded-lg transition-colors border cursor-pointer ${currentPage === page
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                        >
                          {page}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                title="Trang sau"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage === totalPages}
                title="Trang cuối"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. POPUP MODAL: VIEW DETAILED RECORD & PATIENT VISIT HISTORY TIMELINE */}
      <AnimatePresence>
        {selectedPatient && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPatient(null)}
              className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm z-0"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative z-10 w-full max-w-4xl bg-white rounded-3xl shadow-2xl p-6 md:p-8 flex flex-col text-slate-800 max-h-[90vh] overflow-y-auto"
            >
              {/* Close Button */}
              <button
                onClick={() => setSelectedPatient(null)}
                className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-all cursor-pointer border-none bg-transparent"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Modal Header */}
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4 mb-6">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#0b3c8f]">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-800 uppercase tracking-tight">Hồ Sơ Chi Tiết & Lịch Sử Khám Bệnh</h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                    Bệnh nhân: {selectedPatient.name} • Mã bệnh án MRN: {selectedPatient.mrn}
                  </p>
                </div>
              </div>

              {/* Content Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">

                {/* Left Column: Administrative Information Summary */}
                <div className="lg:col-span-1 space-y-4 border-r border-slate-100 pr-0 lg:pr-6">
                  <div className="bg-slate-50/80 border border-slate-100 rounded-2xl p-4 space-y-3.5">
                    <h4 className="text-xs font-black text-slate-700 uppercase tracking-wide border-b border-slate-200 pb-1.5">
                      Thông tin hành chính
                    </h4>

                    <div className="space-y-2">
                      <div>
                        <span className="text-slate-400 block font-medium">Họ và tên</span>
                        <span className="font-extrabold text-slate-800">{selectedPatient.name}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Tuổi / Giới tính</span>
                        <span className="font-bold text-slate-800">{selectedPatient.age} tuổi, {selectedPatient.gender}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Ngày sinh</span>
                        <span className="font-semibold text-slate-800">{selectedPatient.dob}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Số điện thoại</span>
                        <span className="font-semibold text-slate-800 font-mono">{selectedPatient.phone}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Địa chỉ Email</span>
                        <span className="font-semibold text-slate-800">{selectedPatient.email}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Số CCCD / CMND</span>
                        <span className="font-semibold text-slate-800 font-mono">{selectedPatient.cccd}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Mã thẻ BHYT</span>
                        <span className="font-semibold text-slate-800 font-mono">{selectedPatient.bhyt}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Dân tộc</span>
                        <span className="font-semibold text-slate-800">{selectedPatient.ethnicity || 'Chưa cập nhật'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-medium">Địa chỉ</span>
                        <span className="font-semibold text-slate-800">{selectedPatient.address || 'Chưa cập nhật'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Visited Times Card */}
                  <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-100 rounded-2xl p-5 text-center shadow-xs">
                    <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-wider block mb-1">
                      Tổng số lượt khám tích lũy
                    </span>
                    <div className="text-4xl font-black text-[#0b3c8f] font-mono leading-none tracking-tight">
                      {String(selectedPatient.visitHistory.length).padStart(2, '0')}
                    </div>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">Lượt khám tại Phòng khám Tim mạch 4AM</span>
                  </div>
                </div>

                {/* Right Column: Medical Record Visit History Timeline */}
                <div className="lg:col-span-2 space-y-4">
                  <h4 className="text-xs font-black text-slate-700 uppercase tracking-wide border-b border-slate-100 pb-2 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    <span>Lịch sử khám bệnh những lần trước</span>
                  </h4>

                  {/* Vertical Timeline Container */}
                  <div className="max-h-[420px] overflow-y-auto pl-3 pr-2 py-2">
                    <div className="relative pl-6 border-l-2 border-indigo-100 space-y-6">
                    {isLoadingVisitHistory ? (
                      <div className="flex items-center gap-2 py-8 text-xs font-semibold text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                        <span>Đang tải lịch sử khám bệnh...</span>
                      </div>
                    ) : !selectedPatient.visitHistory || selectedPatient.visitHistory.length === 0 ? (
                      <div className="py-8 text-xs text-slate-400 italic">
                        Bệnh nhân chưa có lượt khám nào được ghi nhận.
                      </div>
                    ) : (
                      selectedPatient.visitHistory.map((visit, index) => {
                        const isExpanded = !!visit.encounterId && expandedEncounterId === visit.encounterId;
                        const detailState = visit.encounterId ? visitDetailsCache[visit.encounterId] : undefined;
                        const latestVital = visit.vitalSignSessions?.[0];
                        const getVitalVal = (...codes: string[]) => {
                          const obs = latestVital?.observations?.find((o) =>
                            o.item?.itemCode && codes.some((c) => c.toLowerCase() === o.item?.itemCode?.toLowerCase())
                          );
                          return obs?.observationValue;
                        };
                        const pulse = getVitalVal('HR', 'PULSE');
                        const bpSys = getVitalVal('SBP', 'BP_SYS', 'BP_SYSTOLIC');
                        const bpDia = getVitalVal('DBP', 'BP_DIA', 'BP_DIASTOLIC');
                        const temp = getVitalVal('TEMP', 'TEMPERATURE');
                        const spo2 = getVitalVal('SPO2');
                        const resp = getVitalVal('RR', 'RESP', 'RESPIRATORY_RATE');
                        const weight = getVitalVal('WEIGHT');
                        const height = getVitalVal('HEIGHT');

                        return (
                          <div key={visit.encounterId || index} className="relative group">

                            {/* Timeline Node Dot */}
                            <div className="absolute -left-[33px] top-1 w-4 h-4 rounded-full bg-white border-4 border-indigo-600 flex items-center justify-center group-hover:scale-125 transition-all shadow-xs" />

                            {/* Visit Card */}
                            <div className="bg-white hover:bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 shadow-xs transition-all space-y-2">
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                                <span className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-700">
                                  <Calendar className="w-3.5 h-3.5" />
                                  <span>{visit.date}</span>
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded">
                                    Lần khám {selectedPatient.visitHistory.length - index}
                                  </span>
                                  {visit.encounterId && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleVisitDetail(visit.encounterId)}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 transition-colors cursor-pointer"
                                    >
                                      {isExpanded ? (
                                        <>
                                          <ChevronUp className="w-3.5 h-3.5" />
                                          <span>Thu gọn</span>
                                        </>
                                      ) : (
                                        <>
                                          <ChevronDown className="w-3.5 h-3.5" />
                                          <span>Xem chi tiết</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="space-y-1 text-slate-700">
                                <p>
                                  <strong className="text-slate-800">Lý do khám:</strong> {visit.reason}
                                </p>
                                <p>
                                  <strong className="text-slate-800">Tình trạng lượt khám:</strong>{' '}
                                  <span className="text-[#0b3c8f] font-semibold">{visit.diagnosis}</span>
                                </p>
                                <p className="flex items-center gap-1 text-[11px] text-slate-500 font-semibold">
                                  <Stethoscope className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Bác sĩ phụ trách: {visit.doctor} ({visit.specialty})</span>
                                </p>
                              </div>

                              {(visit.prescription || visit.notes) && (
                                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100 space-y-1 text-[11px]">
                                  {visit.prescription && (
                                    <p>
                                      <strong className="text-slate-800 block">Đơn thuốc được kê:</strong>
                                      <span className="text-slate-600 font-mono leading-relaxed">{visit.prescription}</span>
                                    </p>
                                  )}
                                  {visit.notes && (
                                    <p className="text-slate-500 italic mt-1 text-[10px]">
                                      * Ghi chú tiếp nhận: {visit.notes}
                                    </p>
                                  )}
                                </div>
                              )}

                              {isExpanded && (
                                <div className="mt-3 pt-3 border-t border-slate-100 space-y-3 text-xs">
                                  {/* Sinh hiệu */}
                                  <div className="bg-rose-50/50 border border-rose-100 rounded-xl p-3 space-y-2">
                                    <div className="text-[11px] font-extrabold text-rose-800 flex items-center gap-1.5">
                                      <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
                                      <span>Chỉ số sinh hiệu</span>
                                    </div>
                                    {latestVital ? (
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                                        {bpSys !== undefined && bpDia !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Huyết áp</span>
                                            <strong className="text-slate-800">{bpSys}/{bpDia} mmHg</strong>
                                          </div>
                                        )}
                                        {pulse !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Mạch</span>
                                            <strong className="text-slate-800">{pulse} l/ph</strong>
                                          </div>
                                        )}
                                        {temp !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Nhiệt độ</span>
                                            <strong className="text-slate-800">{temp} °C</strong>
                                          </div>
                                        )}
                                        {spo2 !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">SpO2</span>
                                            <strong className="text-slate-800">{spo2} %</strong>
                                          </div>
                                        )}
                                        {resp !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Nhịp thở</span>
                                            <strong className="text-slate-800">{resp} l/ph</strong>
                                          </div>
                                        )}
                                        {height !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Chiều cao</span>
                                            <strong className="text-slate-800">{height} cm</strong>
                                          </div>
                                        )}
                                        {weight !== undefined && (
                                          <div className="bg-white px-2.5 py-1.5 rounded-lg border border-rose-100">
                                            <span className="text-slate-400 block text-[10px]">Cân nặng</span>
                                            <strong className="text-slate-800">{weight} kg</strong>
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <p className="text-[11px] text-slate-500 italic">Chưa ghi nhận chỉ số sinh hiệu.</p>
                                    )}
                                  </div>

                                  {detailState?.loading ? (
                                    <div className="flex items-center gap-2 py-3 text-[11px] text-slate-500 font-semibold">
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                                      <span>Đang tải chẩn đoán, điều trị và đơn thuốc...</span>
                                    </div>
                                  ) : (
                                    <>
                                      {/* Chẩn đoán & Điều trị */}
                                      <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-3 space-y-2">
                                        <div className="text-[11px] font-extrabold text-indigo-900 flex items-center gap-1.5">
                                          <ClipboardList className="w-3.5 h-3.5 text-indigo-600" />
                                          <span>Chẩn đoán & Kế hoạch điều trị</span>
                                        </div>

                                        {detailState?.diagnoses && detailState.diagnoses.length > 0 ? (
                                          <div className="space-y-1.5">
                                            {detailState.diagnoses.map((diag, dIdx) => (
                                              <div
                                                key={diag.diagnosisId || dIdx}
                                                className="bg-white p-2 rounded-lg border border-indigo-100 text-[11px]"
                                              >
                                                <div className="flex items-center gap-1.5 flex-wrap font-bold text-slate-800">
                                                  {diag.icd10Code && (
                                                    <span className="font-mono text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                                                      {diag.icd10Code}
                                                    </span>
                                                  )}
                                                  <span>{diag.diagnosisName || 'Chẩn đoán lâm sàng'}</span>
                                                  {diag.isPrimary && (
                                                    <span className="text-[9px] bg-rose-100 text-rose-700 font-extrabold px-1.5 py-0.5 rounded">
                                                      Chính
                                                    </span>
                                                  )}
                                                </div>
                                                {diag.notes && (
                                                  <p className="text-slate-500 mt-0.5">{diag.notes}</p>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        ) : (
                                          <p className="text-[11px] text-slate-500 italic">Chưa có kết luận chẩn đoán.</p>
                                        )}

                                        {detailState?.treatment?.treatmentPlan && (
                                          <div className="bg-white p-2 rounded-lg border border-indigo-100 text-[11px]">
                                            <span className="text-slate-400 block text-[10px] font-bold">Kế hoạch điều trị:</span>
                                            <p className="text-slate-800 mt-0.5">{detailState.treatment.treatmentPlan}</p>
                                          </div>
                                        )}
                                      </div>

                                      {/* Đơn thuốc */}
                                      {detailState?.prescriptions && detailState.prescriptions.length > 0 && (
                                        <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 space-y-2">
                                          <div className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1.5">
                                            <Pill className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Đơn thuốc đã kê</span>
                                          </div>
                                          {detailState.prescriptions.map((rx) => (
                                            <div
                                              key={rx.prescriptionId}
                                              className="bg-white p-2.5 rounded-lg border border-emerald-100 space-y-1.5 text-[11px]"
                                            >
                                              <div className="flex items-center justify-between">
                                                <span className="font-mono font-bold text-emerald-800">
                                                  {rx.prescriptionCode}
                                                </span>
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                                                  {rx.status === 'signed' ? 'Đã ký số' : rx.status === 'cancelled' ? 'Đã huỷ' : 'Bản nháp'}
                                                </span>
                                              </div>
                                              {rx.items && rx.items.length > 0 && (
                                                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                                                  {rx.items.map((item, iIdx) => (
                                                    <li key={item.prescriptionItemId || iIdx}>
                                                      <strong>{item.drug?.drugName || 'Thuốc'}</strong>
                                                      {item.dosage ? ` · ${item.dosage}` : ''}
                                                      {item.quantity ? ` (SL: ${item.quantity})` : ''}
                                                    </li>
                                                  ))}
                                                </ul>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {/* Lịch hẹn tái khám đã đặt */}
                                      {detailState?.followUpAppointments && detailState.followUpAppointments.length > 0 && (
                                        <div className="bg-purple-50/60 border border-purple-100 rounded-xl p-3 space-y-2">
                                          <div className="text-[11px] font-extrabold text-purple-900 flex items-center gap-1.5">
                                            <Calendar className="w-3.5 h-3.5 text-purple-600" />
                                            <span>Lịch hẹn tái khám</span>
                                          </div>
                                          {detailState.followUpAppointments.map((fu) => {
                                            const startTime = formatUtcTime(fu.slot?.slotStartTime || fu.appointmentTime);
                                            const endTime = fu.slot?.slotEndTime ? formatUtcTime(fu.slot.slotEndTime) : '';
                                            const timeRange = startTime ? (endTime ? `${startTime} - ${endTime}` : startTime) : '';
                                            const fuStatusMap: Record<string, string> = {
                                              pending: 'Chờ xác nhận',
                                              confirmed: 'Đã xác nhận',
                                              checked_in: 'Đã check-in',
                                              in_progress: 'Đang khám',
                                              completed: 'Đã hoàn thành',
                                              cancelled: 'Đã huỷ',
                                              no_show: 'Vắng mặt',
                                            };
                                            return (
                                              <div
                                                key={fu.appointmentId}
                                                className="bg-white p-2.5 rounded-lg border border-purple-100 space-y-1 text-[11px]"
                                              >
                                                <div className="flex items-center justify-between gap-2">
                                                  <span className="font-mono font-bold text-purple-800">
                                                    {fu.appointmentCode}
                                                  </span>
                                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                                                    {fuStatusMap[fu.status] || fu.status}
                                                  </span>
                                                </div>
                                                <p className="text-slate-700">
                                                  <strong>Thời gian:</strong>{' '}
                                                  {new Date(fu.appointmentDate).toLocaleDateString('vi-VN')}
                                                  {timeRange ? ` (${timeRange})` : ''}
                                                </p>
                                                {fu.doctor?.fullName && (
                                                  <p className="text-slate-600">
                                                    <strong>Bác sĩ:</strong> {fu.doctor.fullName}
                                                  </p>
                                                )}
                                                {fu.reasonForVisit && (
                                                  <p className="text-slate-500 italic">{fu.reasonForVisit}</p>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                          </div>
                        );
                      })
                    )}
                    </div>
                  </div>

                </div>

              </div>

              {/* Modal Footer */}
              <div className="flex justify-end pt-4 mt-6 border-t border-slate-100">
                <button
                  onClick={() => setSelectedPatient(null)}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl text-xs md:text-sm shadow-xs transition-all cursor-pointer border-none"
                >
                  Đóng hồ sơ
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 6. POPUP MODAL: NEW PATIENT REGISTRATION WITH DUPLICATE CHECKS */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">

            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm z-0"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative z-10 w-full max-w-[540px] bg-white rounded-3xl shadow-2xl p-6 md:p-8 flex flex-col text-slate-800"
            >

              {/* Close button */}
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-all cursor-pointer border-none bg-transparent"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Modal header */}
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4 mb-6">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#0b3c8f]">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm md:text-base text-slate-800 uppercase tracking-tight">Tiếp Nhận Bệnh Nhân Mới</h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Tạo hồ sơ bệnh án mới (MRN)</p>
                </div>
              </div>

              {/* Success Notification */}
              {successMsg ? (
                <div className="flex flex-col items-center justify-center py-8 text-center bg-emerald-50/50 border border-emerald-100 rounded-xl p-6">
                  <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-3" />
                  <h4 className="text-sm font-bold text-emerald-800 uppercase tracking-wide">Tiếp Nhận Thành Công</h4>
                  <p className="text-slate-600 text-xs mt-1.5 leading-relaxed max-w-sm">{successMsg}</p>
                </div>
              ) : (
                /* Form */
                <form onSubmit={handleAddPatient} className="space-y-4">

                  {/* Họ tên (Required) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Họ và tên <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Nhập họ và tên bệnh nhân (Ví dụ: Lê Hoài Nam)"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className={`w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 ${validationError && !formName ? 'border-red-400' : 'border-slate-200'
                        }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Ngày sinh (Required) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Ngày sinh <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={formDob}
                        onChange={(e) => setFormDob(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 ${validationError && !formDob ? 'border-red-400' : 'border-slate-200'
                          }`}
                      />
                    </div>

                    {/* Giới tính (Required) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Giới tính <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={formGender}
                        onChange={(e) => setFormGender(e.target.value as 'Nam' | 'Nữ')}
                        className="w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border border-slate-200 text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500"
                      >
                        <option value="Nam">Nam</option>
                        <option value="Nữ">Nữ</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Số điện thoại (Required) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Số điện thoại <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Nhập số điện thoại"
                        value={formPhone}
                        onChange={(e) => setFormPhone(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 ${validationError && !formPhone ? 'border-red-400' : 'border-slate-200'
                          }`}
                      />
                    </div>

                    {/* Email (Optional) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Địa chỉ Email
                      </label>
                      <input
                        type="email"
                        placeholder="Nhập email (Tùy chọn)"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        className="w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border border-slate-200 text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* CCCD (Required + Duplicate Checked) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Số CCCD / SSN <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Nhập số CCCD bệnh nhân"
                        value={formCccd}
                        onChange={(e) => setFormCccd(e.target.value)}
                        className={`w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 ${validationError && !formCccd ? 'border-red-400' : 'border-slate-200'
                          }`}
                      />
                    </div>

                    {/* BHYT (Optional + Duplicate Checked) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Mã thẻ BHYT
                      </label>
                      <input
                        type="text"
                        placeholder="Nhập mã thẻ BHYT (Tùy chọn)"
                        value={formBhyt}
                        onChange={(e) => setFormBhyt(e.target.value)}
                        className="w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border border-slate-200 text-xs md:text-sm outline-none focus:ring-2"
                      />
                    </div>
                  </div>

                  {/* Dân tộc (Optional) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Dân tộc
                    </label>
                    <input
                      type="text"
                      placeholder="VD: Kinh, Tày, Thái... (Tùy chọn)"
                      value={formEthnicity}
                      onChange={(e) => setFormEthnicity(e.target.value)}
                      className="w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border border-slate-200 text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500"
                    />
                  </div>

                  {/* Địa chỉ thường trú (Optional) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Địa chỉ thường trú
                    </label>
                    <input
                      type="text"
                      placeholder="Số nhà, Đường, Phường/Xã, Quận/Huyện, Tỉnh/TP (Tùy chọn)"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      className="w-full bg-white text-slate-800 font-semibold py-2 px-3.5 rounded-xl border border-slate-200 text-xs md:text-sm outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500"
                    />
                  </div>


                  {/* Validation Error Display */}
                  {validationError && (
                    <div className="text-xs text-red-500 font-semibold flex items-start gap-1.5 bg-red-50 p-3 rounded-xl border border-red-100 leading-normal">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{validationError}</span>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex gap-3 justify-end pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setIsAddModalOpen(false)}
                      className="px-4 py-2 border border-slate-200 text-slate-600 font-semibold rounded-xl text-xs md:text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      Hủy bỏ
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingAdd}
                      className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-xl text-xs md:text-sm shadow hover:shadow-md cursor-pointer border-none flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isSubmittingAdd ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang tiếp nhận...</span>
                        </>
                      ) : (
                        <span>Tiếp nhận</span>
                      )}
                    </button>
                  </div>

                </form>
              )}

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {successMsg && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-[9999] bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold border border-emerald-500"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-100 shrink-0" />
            <span>{successMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 6. POPUP MODAL: EDIT PATIENT PROFILE */}
      <EditPatientModal
        isOpen={!!editingPatient}
        onClose={() => setEditingPatient(null)}
        patient={editingPatient}
        onSuccess={(msg, updatedData) => {
          setSuccessMsg(msg || 'Cập nhật hồ sơ bệnh nhân thành công!');
          setTimeout(() => setSuccessMsg(''), 4000);

          if (updatedData && editingPatient) {
            setPatients((prev) =>
              prev.map((p) =>
                (p.patientId && p.patientId === editingPatient.patientId) ||
                  (p.mrn && p.mrn === editingPatient.mrn)
                  ? { ...p, ...updatedData }
                  : p
              )
            );
          }
          // Silent background sync with backend
          loadPatients(true, true);
        }}
      />

    </div>
  );
};
