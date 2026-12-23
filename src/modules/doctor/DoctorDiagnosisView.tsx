import { formatAllergySummary } from '../../services/patient/patient-allergy.service';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QueueStatusFilter, type QueueStatusKey } from './components/QueueStatusFilter';
import {
  Search, CheckCircle2, Clock, FileText,
  Clipboard, BookOpen, AlertCircle, ArrowRight, User, Loader2,
  Eye, Image as ImageIcon, Check, ExternalLink, X, AlertTriangle, RefreshCw, Activity, FlaskConical, ChevronUp, ChevronDown
} from 'lucide-react';

import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import { icd10Service } from '../../services/icd10/icd10.service';
import {
  postTestConsultationService,
  formatFollowUpAppointment,
  type PostTestTimelineResponse,
  type FollowUpAppointmentInfo,
} from '../../services/doctor/post-test-consultation.service';
import { type TimelineEvent } from '../../services/doctor/case-timeline.service';
import { testOrderService, type TestCatalogItem } from '../../services/doctor/test-order.service';
import { encounterService, type EncounterItem } from '../../services/encounter/encounter.service';
import { appointmentService, type AppointmentSlotResponse } from '../../services/appointment/appointment.service';
import { resolveAttachmentUrl } from '../../services/lab/lab-result.service';
import { formatServiceName } from '../../utils/serviceName';
import { EmrTimelineModal } from './components/EmrTimelineModal';
import { EmrTimelineEvent } from './components/EmrTimelineEvent';
import { TestOrderCreationCard } from './components/TestOrderCreationCard';
import { buildIndexedEvents, type IndexedTimelineEvent } from './emrTimeline.utils';
import { useAuth } from '../../context/AuthContext';
import type { DoctorDateFilterMode } from './DoctorEMRView';
import { EcgWorkspacePage } from '../lab/ecg/EcgWorkspacePage';

import { Mascot } from 'page-mascot';

/* 
 * DESIGN READ:
 * Component Kind: Post-Test Cardiology Diagnosis & Treatment Consultation Panel (Mô-đun 8 / SE05)
 * Specialty: Cardiology Clinic Only (Phòng Khám Chuyên Khoa Tim Mạch)
 * Audience: Cardiologists reviewing completed paraclinical tests (Blood/Troponin, ECG, Echo, X-ray),
 *           selecting official ICD-10 cardiovascular diagnosis, and formulating treatment consultations.
 */

interface CurrentPatientInfo {
  id: string;
  encounterId: string;
  name: string;
  age: number | string;
  gender: 'Nam' | 'Nữ';
  dob: string;
  bloodType: string;
  allergies: string;
  history: string;
  symptoms: string;
  clinicalExam: string;
  existingDiagnosis?: {
    code: string;
    name: string;
    notes?: string;
    isPrimary?: boolean;
  };
  initialDiagnosis?: {
    code: string;
    name: string;
    notes?: string;
  };
  defaultAdvice: {
    explanation: string;
    plan: string;
    lifestyle: string;
    nutrition: string;
    followUpRequired: boolean;
    followUpIntervalDays: number;
  };
}

export interface DoctorDiagnosisViewProps {
  selectedEncounterId?: string;
  onNavigateTab?: (tabId: string) => void;
  dateFilterMode?: DoctorDateFilterMode;
  customDate?: string;
  subTabHeader?: React.ReactNode;
}

export const DoctorDiagnosisView: React.FC<DoctorDiagnosisViewProps> = ({
  selectedEncounterId,
  onNavigateTab,
  dateFilterMode = 'today',
  customDate,
  subTabHeader,
}) => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isTabActive = searchParams.get('tab') === 'icd10-diagnosis';

  const navigateTab = useCallback(
    (tabId: string) => {
      if (onNavigateTab) {
        onNavigateTab(tabId);
      } else {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', tabId);
          return next;
        });
      }
    },
    [onNavigateTab, setSearchParams]
  );

  const [selectedPatientId, setSelectedPatientId] = useState(() => {
    return selectedEncounterId || localStorage.getItem('doctor_selected_patient_id') || '';
  });

  useEffect(() => {
    if (selectedEncounterId && selectedEncounterId !== selectedPatientId) {
      setSelectedPatientId(selectedEncounterId);
    }
  }, [selectedEncounterId]);

  const effectiveCustomDate = useMemo(() => {
    if (customDate) return customDate;
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, [customDate]);

  const [apiEncounters, setApiEncounters] = useState<EncounterItem[]>([]);
  const [isLoadingEncounters, setIsLoadingEncounters] = useState(false);
  const [timelineData, setTimelineData] = useState<PostTestTimelineResponse | null>(null);
  const [isLoadingTimeline, setIsLoadingTimeline] = useState(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState(false);
  const [isEmrTimelineCollapsed, setIsEmrTimelineCollapsed] = useState(false);
  const [isEcgModalOpen, setIsEcgModalOpen] = useState(false);
  const [selectedEcgRecordingId, setSelectedEcgRecordingId] = useState<string | undefined>(undefined);
  const [timelineLastUpdatedAt, setTimelineLastUpdatedAt] = useState<Date | null>(null);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [previewAttachmentUrl, setPreviewAttachmentUrl] = useState<string | null>(null);
  const [selectedTimelineStep, setSelectedTimelineStep] = useState<IndexedTimelineEvent | null>(null);
  const [selectedLabEvent, setSelectedLabEvent] = useState<TimelineEvent | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<QueueStatusKey>('all');

  // Thống kê số lượng theo nhóm trạng thái cho Hàng đợi
  const queueCounts = useMemo(() => {
    return {
      all: apiEncounters.length,
      waiting: apiEncounters.filter((e) => !e.status || e.status === 'waiting_for_doctor' || e.status === 'pending').length,
      in_progress: apiEncounters.filter((e) => e.status === 'in_progress' || e.status === 'awaiting_diagnostics' || e.status === 'diagnostics_in_progress').length,
      awaiting_review: apiEncounters.filter((e) => e.status === 'awaiting_review').length,
      finished: apiEncounters.filter((e) => e.status === 'finished' || e.status === 'completed').length,
    };
  }, [apiEncounters]);


  // Cache timeline data theo encounterId
  const timelineCache = useRef<Map<string, PostTestTimelineResponse>>(new Map());
  const fetchEncountersReqIdRef = useRef<number>(0);

  const handleSelectPatientId = (id: string) => {
    setSelectedPatientId(id);
    localStorage.setItem('doctor_selected_patient_id', id);
  };

  // Tải danh sách ca khám thực tế từ API encounters
  const fetchEncounters = useCallback(async () => {
    const reqId = ++fetchEncountersReqIdRef.current;
    try {
      setIsLoadingEncounters(true);
      let dateParams: { date?: string; from?: string; to?: string } = {};
      const d = new Date();
      const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      if (dateFilterMode === 'today') {
        dateParams = { date: todayStr };
      } else if (dateFilterMode === 'yesterday') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
        dateParams = { date: yesterdayStr };
      } else if (dateFilterMode === '7days') {
        const s = new Date();
        s.setDate(s.getDate() - 6);
        const sevenDaysAgoStr = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
        dateParams = { from: sevenDaysAgoStr, to: todayStr };
      } else if (dateFilterMode === 'custom' && effectiveCustomDate) {
        dateParams = { date: effectiveCustomDate };
      }

      const data = await encounterService.getEncounters({
        ...(user?.doctorId ? { doctorId: user.doctorId } : {}),
        ...dateParams,
      });
      if (reqId !== fetchEncountersReqIdRef.current) return;
      if (Array.isArray(data)) {
        setApiEncounters(data);
        const currentSaved = selectedEncounterId || localStorage.getItem('doctor_selected_patient_id');
        const match = data.find((e) => e.encounterId === currentSaved || e.encounterCode === currentSaved);
        if (match) {
          setSelectedPatientId(match.encounterId);
        } else if (currentSaved) {
          setSelectedPatientId(currentSaved);
        } else if (data.length > 0) {
          setSelectedPatientId(data[0].encounterId);
          localStorage.setItem('doctor_selected_patient_id', data[0].encounterId);
        } else {
          setSelectedPatientId('');
          localStorage.removeItem('doctor_selected_patient_id');
        }
      }
    } catch (err) {
      console.warn('Lỗi khi tải danh sách ca khám:', err);
    } finally {
      if (reqId === fetchEncountersReqIdRef.current) {
        setIsLoadingEncounters(false);
      }
    }
  }, [user?.doctorId, dateFilterMode, effectiveCustomDate]);

  useEffect(() => {
    fetchEncounters();
  }, [fetchEncounters]);

  // Đồng bộ selectedPatientId từ localStorage (khi chọn bệnh nhân ở Tab khác)
  useEffect(() => {
    const handleStorage = () => {
      const val = localStorage.getItem('doctor_selected_patient_id') || '';
      if (val !== selectedPatientId) {
        setSelectedPatientId(val);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('doctor-patient-selected', handleStorage);
    const interval = setInterval(handleStorage, 1000);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('doctor-patient-selected', handleStorage);
      clearInterval(interval);
    };
  }, [selectedPatientId]);

  // Tìm ca khám thật tương ứng với selectedPatientId
  const activeEncounter = useMemo(() => {
    return apiEncounters.find(
      (e) =>
        e.encounterId === selectedPatientId ||
        e.encounterCode === selectedPatientId ||
        e.patient?.patientCode === selectedPatientId ||
        e.patient?.patientId === selectedPatientId
    );
  }, [apiEncounters, selectedPatientId]);

  const activeEncounterId = activeEncounter?.encounterId;

  // Lọc danh sách ca khám theo trạng thái & từ khóa tìm kiếm (Tên, mã LK, mã BN, SĐT)
  const filteredEncounters = useMemo(() => {
    let result = apiEncounters;
    if (statusFilter === 'waiting') {
      result = result.filter(e => !e.status || e.status === 'waiting_for_doctor' || e.status === 'pending');
    } else if (statusFilter === 'in_progress') {
      result = result.filter(e => e.status === 'in_progress' || e.status === 'awaiting_diagnostics' || e.status === 'diagnostics_in_progress');
    } else if (statusFilter === 'awaiting_review') {
      result = result.filter(e => e.status === 'awaiting_review');
    } else if (statusFilter === 'finished') {
      result = result.filter(e => e.status === 'finished' || e.status === 'completed');
    }

    const term = searchTerm.trim().toLowerCase();
    if (!term) return result;
    return result.filter((enc) => {
      const nameMatch = enc.patient?.fullName?.toLowerCase().includes(term);
      const encCodeMatch = enc.encounterCode?.toLowerCase().includes(term);
      const patCodeMatch = enc.patient?.patientCode?.toLowerCase().includes(term);
      const phoneMatch = enc.patient?.phoneNumber?.toLowerCase().includes(term);
      const idMatch = enc.encounterId?.toLowerCase().includes(term);
      return Boolean(nameMatch || encCodeMatch || patCodeMatch || phoneMatch || idMatch);
    });
  }, [apiEncounters, statusFilter, searchTerm]);

  // Gom toàn bộ kết quả cận lâm sàng từ EMR timeline
  const labResultsSummary = useMemo(() => {
    if (!timelineData?.timeline) return [];
    return timelineData.timeline.filter((event) => event.type === 'lab_result');
  }, [timelineData]);

  // Gom tất cả các chỉ số đo có isAbnormal === true
  const abnormalParameters = useMemo(() => {
    return labResultsSummary.flatMap((event) => {
      const values = event.data?.values || [];
      const testTitle = event.data?.testType?.testName || event.data?.testName || event.summary || 'Xét nghiệm';
      return values
        .filter((v: any) => v.isAbnormal)
        .map((v: any) => ({
          ...v,
          testTitle,
        }));
    });
  }, [labResultsSummary]);

  // Gom tất cả hình ảnh tệp đính kèm (ECG, X-quang, Siêu âm...)
  const allParaclinicalAttachments = useMemo(() => {
    return labResultsSummary.flatMap((event) => {
      const attachments = event.data?.attachments || [];
      const testTitle = event.data?.testType?.testName || event.data?.testName || event.summary || 'Hình ảnh CĐHA';
      return attachments.map((att: any) => ({
        ...att,
        testTitle,
      }));
    });
  }, [labResultsSummary]);


  // Fetch timeline có cache
  const fetchTimeline = useCallback(async (encounterId: string, forceRefresh = false) => {
    setTimelineError(null);
    const hasCached = timelineCache.current.has(encounterId);
    if (!forceRefresh && hasCached) {
      setTimelineData(timelineCache.current.get(encounterId)!);
      setIsLoadingTimeline(false);
      setTimelineLastUpdatedAt(new Date());
      postTestConsultationService.getTimeline(encounterId)
        .then((res) => {
          timelineCache.current.set(encounterId, res);
          setTimelineData((prev) =>
            prev?.encounter?.encounterId === encounterId ? res : prev
          );
          setTimelineLastUpdatedAt(new Date());
        })
        .catch(() => { /* silent fail */ });
      return;
    }
    if (!hasCached) {
      setTimelineData(null);
      setIsLoadingTimeline(true);
    }
    try {
      const res = await postTestConsultationService.getTimeline(encounterId);
      timelineCache.current.set(encounterId, res);
      setTimelineData((prev) => {
        return activeEncounterId === encounterId ? res : prev;
      });
      setTimelineLastUpdatedAt(new Date());
    } catch (err) {
      console.warn('Lỗi tải timeline ca khám:', err);
      setTimelineError(err instanceof Error ? err.message : 'Không tải được tiến trình bệnh án điện tử.');
      if (!hasCached) {
        setTimelineData(null);
      }
    } finally {
      setIsLoadingTimeline(false);
    }
  }, [activeEncounterId]);

  useEffect(() => {
    if (!activeEncounterId) {
      setTimelineData(null);
      return;
    }
    fetchTimeline(activeEncounterId);
  }, [activeEncounterId, fetchTimeline]);

  // Tự động làm mới timeline mỗi khi bác sĩ chuyển sang tab Chẩn đoán bệnh (vì WorkspaceContainer giữ tab mounted)
  useEffect(() => {
    if (isTabActive && activeEncounterId) {
      fetchTimeline(activeEncounterId, true);
    }
  }, [isTabActive, activeEncounterId, fetchTimeline]);

  useWorkspaceRefresh(() => {
    if (activeEncounterId) {
      fetchTimeline(activeEncounterId, true);
    }
  });

  // Tải trước ngầm 2-3 ca tiếp theo trong hàng đợi
  useEffect(() => {
    if (!activeEncounterId || apiEncounters.length === 0) return;

    let isCancelled = false;
    const currentIndex = apiEncounters.findIndex(
      (e) => e.encounterId === activeEncounterId || e.encounterCode === activeEncounterId
    );

    const nextEncounters = apiEncounters
      .slice(currentIndex >= 0 ? currentIndex + 1 : 0, (currentIndex >= 0 ? currentIndex + 1 : 0) + 3)
      .filter((e) => e.encounterId && !timelineCache.current.has(e.encounterId));

    if (nextEncounters.length === 0) return;

    const timer = setTimeout(async () => {
      for (const enc of nextEncounters) {
        if (isCancelled) break;
        try {
          const prefetchData = await postTestConsultationService.getTimeline(enc.encounterId);
          if (!isCancelled) {
            timelineCache.current.set(enc.encounterId, prefetchData);
          }
        } catch {
          // Bỏ qua lỗi ngầm
        }
      }
    }, 800);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [activeEncounterId, apiEncounters]);

  // Form states cho Chẩn đoán ICD-10 chính thức
  const [icd10Search, setIcd10Search] = useState('');
  const [selectedIcd, setSelectedIcd] = useState<{ code: string; name: string }>({
    code: '',
    name: '',
  });
  const [diagnosisNotes, setDiagnosisNotes] = useState('');
  const [isPrimaryDiagnosis, setIsPrimaryDiagnosis] = useState(true);

  // Form states cho Tư vấn Điều trị (Treatment Consultation)
  const [expNote, setExpNote] = useState('');
  const [planNote, setPlanNote] = useState('');
  const [lifeNote, setLifeNote] = useState('');
  const [nutritionNote, setNutritionNote] = useState('');
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpIntervalDays, setFollowUpIntervalDays] = useState<number>(14);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [availableSlots, setAvailableSlots] = useState<AppointmentSlotResponse[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  // Lịch hẹn tái khám đã đặt cho ca khám (GET treatment-consultation → encounter.followUpAppointment)
  const [bookedFollowUp, setBookedFollowUp] = useState<FollowUpAppointmentInfo | null>(null);
  const [isRescheduling, setIsRescheduling] = useState(false);

  // Chỉ định thêm CLS sau khi có kết quả xét nghiệm (tạo Order mới)
  const [isAddClsModalOpen, setIsAddClsModalOpen] = useState(false);
  const [clsServicesCatalog, setClsServicesCatalog] = useState<TestCatalogItem[]>([]);
  const [orderedClsServiceIds, setOrderedClsServiceIds] = useState<Set<string>>(new Set());
  const [isLoadingClsServices, setIsLoadingClsServices] = useState(false);
  const [selectedClsTypeIds, setSelectedClsTypeIds] = useState<string[]>([]);
  const [clsOrderNotes, setClsOrderNotes] = useState('');
  const [isSubmittingClsOrder, setIsSubmittingClsOrder] = useState(false);
  const [clsSuccessMsg, setClsSuccessMsg] = useState<string | null>(null);
  const [clsErrorMsg, setClsErrorMsg] = useState<string | null>(null);

  const fetchOrderedClsServiceIds = useCallback(async (encounterId: string) => {
    try {
      const orders = await testOrderService.getTestOrdersByEncounter(encounterId);
      const ids = new Set<string>();
      for (const order of orders || []) {
        if (order.status === 'cancelled') continue;
        for (const item of order.items || []) {
          if (item.status !== 'cancelled') {
            const sid = item.service?.serviceId || item.serviceId || item.testTypeId;
            if (sid) ids.add(sid);
          }
        }
      }
      setOrderedClsServiceIds(ids);
    } catch {
      setOrderedClsServiceIds(new Set());
    }
  }, []);

  useEffect(() => {
    if (clsServicesCatalog.length > 0) return;
    let mounted = true;
    setIsLoadingClsServices(true);
    testOrderService
      .getAvailableServices()
      .then((list) => {
        if (mounted && list?.length) setClsServicesCatalog(list);
      })
      .catch((err) => console.warn('Không thể tải danh mục CLS:', err))
      .finally(() => {
        if (mounted) setIsLoadingClsServices(false);
      });
    return () => {
      mounted = false;
    };
  }, [clsServicesCatalog.length]);

  useEffect(() => {
    if (!activeEncounterId) {
      setOrderedClsServiceIds(new Set());
      return;
    }
    void fetchOrderedClsServiceIds(activeEncounterId);
  }, [activeEncounterId, fetchOrderedClsServiceIds]);

  const allClsCatalogOrdered = useMemo(() => {
    if (clsServicesCatalog.length === 0) return false;
    return clsServicesCatalog.every(
      (item) =>
        orderedClsServiceIds.has(item.serviceId || item.testTypeId) ||
        orderedClsServiceIds.has(item.testTypeId),
    );
  }, [clsServicesCatalog, orderedClsServiceIds]);

  const clsTotalEstimatedCost = useMemo(() => {
    return clsServicesCatalog
      .filter((item) => selectedClsTypeIds.includes(item.testTypeId))
      .reduce((sum, item) => sum + item.price, 0);
  }, [selectedClsTypeIds, clsServicesCatalog]);

  const handleToggleClsItem = (typeId: string) => {
    setSelectedClsTypeIds((prev) =>
      prev.includes(typeId) ? prev.filter((id) => id !== typeId) : [...prev, typeId]
    );
  };

  const handleOpenAddClsModal = () => {
    setSelectedClsTypeIds([]);
    setClsOrderNotes('');
    setClsSuccessMsg(null);
    setClsErrorMsg(null);
    setIsAddClsModalOpen(true);
  };

  const handleSubmitAdditionalClsOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEncounterId || selectedClsTypeIds.length === 0) return;

    setIsSubmittingClsOrder(true);
    setClsSuccessMsg(null);
    setClsErrorMsg(null);
    try {
      const diagEvents = (timelineData?.timeline || []).filter((t) => t.type === 'diagnosis');
      const initialDiag = diagEvents.find((t) => t.data?.diagnosisType === 'initial') || diagEvents[0];
      let diagnosisId: string | undefined = initialDiag?.data?.diagnosisId;

      if (!diagnosisId) {
        const orders = await testOrderService.getTestOrdersByEncounter(activeEncounterId);
        diagnosisId = orders?.[0]?.diagnosisId;
      }

      if (!diagnosisId) {
        throw new Error('Không tìm thấy chẩn đoán sơ bộ (initial) của ca khám để tạo phiếu chỉ định mới.');
      }

      const itemsPayload = selectedClsTypeIds.map((typeId) => {
        const catalogItem = clsServicesCatalog.find((c) => c.testTypeId === typeId);
        return {
          serviceId: catalogItem?.serviceId || typeId,
          testTypeId: typeId,
          wasAiSuggested: false,
        };
      });

      const created = await testOrderService.createTestOrder(activeEncounterId, {
        diagnosisId,
        notes: clsOrderNotes.trim() || undefined,
        items: itemsPayload,
      });

      setClsSuccessMsg(`Đã tạo phiếu chỉ định mới ${created.orderCode} thành công!`);
      setSelectedClsTypeIds([]);
      setClsOrderNotes('');
      setIsAddClsModalOpen(false);
      await Promise.all([
        fetchTimeline(activeEncounterId, true),
        fetchEncounters(),
        fetchOrderedClsServiceIds(activeEncounterId),
      ]);
    } catch (err: any) {
      const errMsg = err?.data?.message || err?.message || 'Không thể tạo phiếu chỉ định mới.';
      setClsErrorMsg(errMsg);
    } finally {
      setIsSubmittingClsOrder(false);
    }
  };

  const fetchBookedFollowUp = useCallback(async (encounterId: string) => {
    const consult = await postTestConsultationService.getTreatmentConsultation(encounterId);
    const appt = consult?.encounter?.followUpAppointment;
    const isActiveAppt = Boolean(appt && appt.status !== 'cancelled');
    setBookedFollowUp(isActiveAppt ? appt! : null);
    if (consult?.followUpRequired) {
      setFollowUpRequired(true);
      if (consult.followUpIntervalDays) setFollowUpIntervalDays(consult.followUpIntervalDays);
    }
    return isActiveAppt ? appt! : null;
  }, []);

  useEffect(() => {
    setBookedFollowUp(null);
    setIsRescheduling(false);
    if (!activeEncounterId) return;
    let cancelled = false;
    postTestConsultationService.getTreatmentConsultation(activeEncounterId).then((consult) => {
      if (cancelled) return;
      const appt = consult?.encounter?.followUpAppointment;
      setBookedFollowUp(appt && appt.status !== 'cancelled' ? appt : null);
    });
    return () => {
      cancelled = true;
    };
  }, [activeEncounterId]);

  const [isSubmitSuccess, setIsSubmitSuccess] = useState(false);

  // Thông tin tổng hợp của bệnh nhân hiện tại
  const currentPatient = useMemo<CurrentPatientInfo | null>(() => {
    const validTimeline = timelineData?.encounter?.encounterId === activeEncounterId ? timelineData : null;

    if (!activeEncounter && !validTimeline?.patient) {
      return null;
    }

    const enc = activeEncounter;
    const pat = validTimeline?.patient || enc?.patient;

    let age: number | string = '—';
    let dob = 'Chưa rõ';
    if (pat?.dateOfBirth) {
      const birth = new Date(pat.dateOfBirth);
      dob = birth.toLocaleDateString('vi-VN');
      const diff = Date.now() - birth.getTime();
      age = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
    }

    const gender = (pat?.gender === 'female' ? 'Nữ' : 'Nam') as 'Nam' | 'Nữ';
    const bloodType = pat?.bloodType || 'Chưa rõ';

    const allergies = validTimeline?.allergies?.length
      ? validTimeline.allergies.map((a: any) => formatAllergySummary(a.allergyText || a.allergenName)).join('; ')
      : 'Chưa ghi nhận dị ứng';

    const history = validTimeline?.medicalHistories?.length
      ? validTimeline.medicalHistories.map((h) => h.conditionName).join(', ')
      : 'Chưa ghi nhận tiền sử';

    // Trích xuất các sự kiện từ timeline đúng ca khám (Chỉ lấy chẩn đoán chính thức 'final' cho ô chẩn đoán chính thức; chẩn đoán 'initial' hiển thị riêng ở khung sơ bộ)
    const diagEvents = (validTimeline?.timeline || []).filter((t) => t.type === 'diagnosis');
    const diagEvent = [...diagEvents].reverse().find((t) => t.data?.diagnosisType === 'final');
    const clinicalExamEvent = validTimeline?.timeline?.find((t) => t.type === 'clinical_examination');
    const chiefComplaintEvent = validTimeline?.timeline?.find((t) => t.type === 'chief_complaint');
    const consultEvent = validTimeline?.timeline?.find((t) => t.type === 'treatment_consultation');

    const symptoms =
      chiefComplaintEvent?.data?.symptoms ||
      chiefComplaintEvent?.data?.reasonForVisit ||
      activeEncounter?.chiefComplaint?.symptoms ||
      activeEncounter?.chiefComplaint?.reasonForVisit ||
      'Chưa ghi nhận triệu chứng';

    const clinicalExamParts = [
      clinicalExamEvent?.data?.auscultationFindings ? `Nghe tim phổi: ${clinicalExamEvent.data.auscultationFindings}` : '',
      clinicalExamEvent?.data?.inspectionFindings ? `Nhìn: ${clinicalExamEvent.data.inspectionFindings}` : '',
      clinicalExamEvent?.data?.palpationFindings ? `Sờ: ${clinicalExamEvent.data.palpationFindings}` : '',
      clinicalExamEvent?.data?.percussionFindings ? `Gõ: ${clinicalExamEvent.data.percussionFindings}` : '',
      clinicalExamEvent?.data?.patientPosition ? `Tư thế: ${clinicalExamEvent.data.patientPosition}` : '',
      clinicalExamEvent?.data?.clinicalNotes ? `Nhận định: ${clinicalExamEvent.data.clinicalNotes}` : '',
      clinicalExamEvent?.data?.examinationFindings,
    ].filter(Boolean);

    const clinicalExam = clinicalExamParts.length > 0 ? clinicalExamParts.join(' | ') : 'Chưa có kết quả khám lâm sàng';

    const existingDiagnosis = diagEvent?.data?.icd10Code || diagEvent?.data?.icd10?.icd10Code
      ? {
        code: diagEvent.data.icd10Code || diagEvent.data.icd10.icd10Code,
        name: diagEvent.data.diagnosisName || diagEvent.data.icd10?.descriptionVi || diagEvent.data.icd10?.descriptionEn || '',
        notes: diagEvent.data.notes || diagEvent.data.clinicalNotes || '',
        isPrimary: diagEvent.data.isPrimary ?? true,
      }
      : undefined;

    const initialDiagEvent = [...diagEvents].reverse().find((t) => t.data?.diagnosisType === 'initial');
    const initialDiagnosis = initialDiagEvent?.data?.icd10Code || initialDiagEvent?.data?.icd10?.icd10Code
      ? {
        code: initialDiagEvent.data.icd10Code || initialDiagEvent.data.icd10.icd10Code,
        name: initialDiagEvent.data.diagnosisName || initialDiagEvent.data.icd10?.descriptionVi || initialDiagEvent.data.icd10?.descriptionEn || '',
        notes: initialDiagEvent.data.notes || initialDiagEvent.data.clinicalNotes || '',
      }
      : undefined;

    const defaultAdvice = {
      explanation: consultEvent?.data?.conditionExplanation || '',
      plan: consultEvent?.data?.treatmentPlan || '',
      lifestyle: consultEvent?.data?.lifestyleAdvice || '',
      nutrition: consultEvent?.data?.nutritionAdvice || '',
      followUpRequired: Boolean(consultEvent?.data?.followUpRequired),
      followUpIntervalDays: consultEvent?.data?.followUpIntervalDays || 14,
    };

    return {
      id: enc?.encounterCode || pat?.patientCode || enc?.encounterId || 'N/A',
      encounterId: activeEncounterId || enc?.encounterId || '',
      name: pat?.fullName || 'Bệnh nhân',
      age,
      gender,
      dob,
      bloodType,
      allergies,
      history,
      symptoms,
      clinicalExam,
      existingDiagnosis,
      initialDiagnosis,
      defaultAdvice,
    };
  }, [activeEncounter, timelineData, activeEncounterId]);

  // Reset form khi bác sĩ đổi ca khám
  useEffect(() => {
    setExpNote('');
    setPlanNote('');
    setLifeNote('');
    setNutritionNote('');
    setFollowUpRequired(false);
    setFollowUpIntervalDays(14);
    setSelectedSlotId('');
    setAvailableSlots([]);
    setSelectedIcd({
      code: '',
      name: '',
    });
    setDiagnosisNotes('');
    setIsPrimaryDiagnosis(true);
    setIcd10Search('');
    setIsSubmitSuccess(false);
    setSubmitError(null);
  }, [activeEncounterId]);

  // Điền dữ liệu từ timeline nếu ca khám đã có chẩn đoán hoặc tư vấn trước đó
  useEffect(() => {
    if (!timelineData || !currentPatient) return;

    if (currentPatient.defaultAdvice.explanation || currentPatient.defaultAdvice.plan) {
      setExpNote(currentPatient.defaultAdvice.explanation);
      setPlanNote(currentPatient.defaultAdvice.plan);
      setLifeNote(currentPatient.defaultAdvice.lifestyle);
      setNutritionNote(currentPatient.defaultAdvice.nutrition);
      setFollowUpRequired(currentPatient.defaultAdvice.followUpRequired);
      setFollowUpIntervalDays(currentPatient.defaultAdvice.followUpIntervalDays || 14);
    }

    if (currentPatient.existingDiagnosis?.code) {
      setSelectedIcd({
        code: currentPatient.existingDiagnosis.code,
        name: currentPatient.existingDiagnosis.name,
      });
      if (currentPatient.existingDiagnosis.notes) {
        setDiagnosisNotes(currentPatient.existingDiagnosis.notes);
      }
      if (currentPatient.existingDiagnosis.isPrimary !== undefined) {
        setIsPrimaryDiagnosis(currentPatient.existingDiagnosis.isPrimary);
      }
    }
  }, [timelineData, currentPatient]);

  // Trạng thái ca khám đã kết thúc (finished / completed)
  const isEncounterFinished =
    activeEncounter?.status === 'finished' ||
    activeEncounter?.status === 'completed' ||
    timelineData?.encounter?.status === 'finished';

  // Autocomplete tra cứu mã ICD-10
  const [searchResults, setSearchResults] = useState<Array<{ code: string; name: string }>>([]);
  const [isSearchingIcd, setIsSearchingIcd] = useState(false);

  useEffect(() => {
    if (!icd10Search.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearchingIcd(true);
        const apiResults = await icd10Service.searchIcd10({ search: icd10Search.trim(), limit: 20 });
        if (apiResults && apiResults.length > 0) {
          setSearchResults(
            apiResults.map((r) => ({
              code: r.icd10Code,
              name: r.icd10NameVi || r.icd10Name,
            }))
          );
        } else {
          setSearchResults([]);
        }
      } catch (err) {
        console.warn('Lỗi tra cứu ICD-10:', err);
        setSearchResults([]);
      } finally {
        setIsSearchingIcd(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [icd10Search]);

  const handleSelectIcd = (item: { code: string; name: string }) => {
    setSelectedIcd(item);
    setIcd10Search('');
  };

  // Tính ngày tái khám dự kiến hiển thị cho người dùng
  const computedFollowUpDate = useMemo(() => {
    if (!followUpRequired || !followUpIntervalDays) return null;
    const target = new Date();
    target.setDate(target.getDate() + Number(followUpIntervalDays));
    return target.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }, [followUpRequired, followUpIntervalDays]);

  // Định dạng YYYY-MM-DD để gọi API lấy slot
  const targetDateStr = useMemo(() => {
    if (!followUpRequired || !followUpIntervalDays) return '';
    const target = new Date();
    target.setDate(target.getDate() + Number(followUpIntervalDays));
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const d = String(target.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [followUpRequired, followUpIntervalDays]);

  // Tải danh sách slot trống của bác sĩ theo ngày tái khám dự kiến
  useEffect(() => {
    if (!followUpRequired || !user?.doctorId || !targetDateStr || (bookedFollowUp && !isRescheduling)) {
      setAvailableSlots([]);
      setSelectedSlotId('');
      return;
    }
    let cancelled = false;
    setIsLoadingSlots(true);
    appointmentService
      .getFreeSlots(user.doctorId, targetDateStr)
      .then((slots) => {
        if (!cancelled) {
          const list = slots || [];
          setAvailableSlots(list);
          if (list.length > 0) {
            setSelectedSlotId((prev) => (list.some((s) => s.slotId === prev) ? prev : list[0].slotId));
          } else {
            setSelectedSlotId('');
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('Lỗi khi tải ca khám trống:', err);
          setAvailableSlots([]);
          setSelectedSlotId('');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSlots(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [followUpRequired, user?.doctorId, targetDateStr, bookedFollowUp, isRescheduling]);

  const existingFinalDiagnosis = useMemo(() => {
    const validTimeline = timelineData?.encounter?.encounterId === activeEncounterId ? timelineData : null;
    if (!validTimeline?.timeline) return null;
    const finalEvents = validTimeline.timeline.filter(
      (ev) => ev.type === 'diagnosis' && ev.data?.diagnosisType === 'final' && ev.data?.diagnosisId,
    );
    if (finalEvents.length === 0) return null;
    const primary = finalEvents.find((ev) => ev.data?.isPrimary) || finalEvents[finalEvents.length - 1];
    return {
      diagnosisId: primary.data.diagnosisId as string,
      icd10Code: primary.data.icd10Code as string | undefined,
    };
  }, [timelineData, activeEncounterId]);

  // Lưu Chẩn đoán & Tư vấn điều trị
  const handleSaveDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (isEncounterFinished) {
      setSubmitError('Ca khám này đã hoàn tất (Đã xong), không thể lưu hoặc chỉnh sửa kết luận chẩn đoán.');
      return;
    }

    if (!activeEncounterId) {
      setSubmitError('Vui lòng chọn một ca khám trước khi lưu.');
      return;
    }

    if (!selectedIcd.code) {
      setSubmitError('Vui lòng chọn một mã bệnh ICD-10 chẩn đoán chính thức.');
      return;
    }

    if (!expNote.trim()) {
      setSubmitError('Vui lòng nhập nội dung giải thích tình trạng bệnh cho bệnh nhân.');
      return;
    }

    if (!planNote.trim()) {
      setSubmitError('Vui lòng nhập phương án điều trị đề xuất.');
      return;
    }

    // Giữ nguyên lịch tái khám nếu đã đặt trước đó (việc đặt lịch tái khám được thực hiện tại Bước 3 ở Tab Kê đơn)
    const hasExistingFollowUp = Boolean(bookedFollowUp && bookedFollowUp.status !== 'cancelled');
    const followUpSlotToSave = hasExistingFollowUp ? bookedFollowUp?.slotId : undefined;

    setIsSubmitting(true);
    try {
      // 1. Giữ nguyên mã ICD-10 gần nhất -> PATCH cập nhật bản ghi đó; đổi mã ICD-10 khác -> POST tạo mới để giữ lịch sử
      const isSameAsLatestFinal =
        Boolean(existingFinalDiagnosis?.diagnosisId) &&
        existingFinalDiagnosis?.icd10Code === selectedIcd.code;

      if (isSameAsLatestFinal && existingFinalDiagnosis) {
        await postTestConsultationService.updateDiagnosisConclusion(
          activeEncounterId,
          existingFinalDiagnosis.diagnosisId,
          {
            icd10Code: selectedIcd.code,
            diagnosisName: selectedIcd.name,
            isPrimary: isPrimaryDiagnosis,
            notes: diagnosisNotes.trim(),
          },
        );
      } else {
        await postTestConsultationService.createDiagnosisConclusion(activeEncounterId, {
          icd10Code: selectedIcd.code,
          diagnosisName: selectedIcd.name,
          isPrimary: isPrimaryDiagnosis,
          notes: diagnosisNotes.trim() || undefined,
        });
      }

      // 2. Lưu tư vấn điều trị (PUT /post-test-consultation/encounters/:id/treatment-consultation)
      await postTestConsultationService.upsertTreatmentConsultation(activeEncounterId, {
        conditionExplanation: expNote.trim(),
        treatmentPlan: planNote.trim(),
        lifestyleAdvice: lifeNote.trim() || undefined,
        nutritionAdvice: nutritionNote.trim() || undefined,
        followUpRequired: hasExistingFollowUp,
        followUpIntervalDays: hasExistingFollowUp ? Number(followUpIntervalDays) : undefined,
        followUpSlotId: followUpSlotToSave,
      });

      setIsSubmitSuccess(true);
      setIsRescheduling(false);
      await fetchBookedFollowUp(activeEncounterId).catch(() => null);

      // Refresh timeline ngầm (giữ nguyên dữ liệu hiện tại trong lúc đồng bộ để không nháy trắng / nháy cảnh báo)
      await fetchTimeline(activeEncounterId, true);
      window.dispatchEvent(new CustomEvent('workspace-refresh'));

      // Tự động chuyển tiếp sang Tab Kê đơn thuốc (Tab 3) sau 1.2s
      setTimeout(() => {
        setIsSubmitSuccess(false);
        navigateTab('prescription');
      }, 1200);
    } catch (err: any) {

      console.error('Lỗi khi lưu kết luận chẩn đoán & tư vấn:', err);
      const errMsg = err?.data?.message || err?.message || 'Có lỗi xảy ra khi lưu kết luận chẩn đoán.';
      setSubmitError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 w-full text-slate-800 animate-in fade-in duration-200">

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

        {/* Left column: Module Banner + Always-Visible Lab Results & EMR Timeline (5 cols) */}
        <div className="lg:col-span-5 space-y-4">

          {/* Module Title Banner (ngang với cột trái kết quả xét nghiệm) */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-center gap-3">
              <Mascot
                directions="/mascots/mydoctor-directions.png"
                reactions="/mascots/mydoctor-reactions.png"
                size={76}
                className="shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  Kết Luận Chẩn Đoán &amp; Tư Vấn Phác Đồ Tim Mạch
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Đối chiếu kết quả xét nghiệm, điện tim ECG; ra quyết định chẩn đoán ICD-10 và tư vấn điều trị.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-1.5 text-xs font-bold text-blue-900">
              <User className="w-4 h-4 text-blue-700 shrink-0" />
              <span className="truncate">
                {activeEncounter || currentPatient
                  ? (() => {
                    const name = timelineData?.patient?.fullName || activeEncounter?.patient?.fullName || currentPatient?.name;
                    const pCode = timelineData?.patient?.patientCode || activeEncounter?.patient?.patientCode;
                    const encCode = timelineData?.encounter?.encounterCode || activeEncounter?.encounterCode;
                    const codeDetails = [pCode, encCode].filter(Boolean).join(' • ');
                    return `Bệnh nhân: ${name}${codeDetails ? ` (${codeDetails})` : ''}`;
                  })()
                  : 'Chưa chọn bệnh nhân'}
              </span>
            </div>
          </div>


          {/* Inline EMR Timeline Card (Thu gọn: chỉ hiện tiêu đề + thời gian, bấm để xem chi tiết) */}
          {(() => {
            const validTl =
              timelineData?.encounter?.encounterId === activeEncounterId ? timelineData : null;
            const indexedEvents = buildIndexedEvents(validTl?.timeline || []);
            const splitEvents = indexedEvents.flatMap((item) => {
              if (
                (item.event.type === 'test_order' || item.event.type === 'diagnostic_order') &&
                Array.isArray(item.data.items) &&
                item.data.items.length >= 2
              ) {
                return item.data.items.map((subItem, subIdx) => {
                  const subName = formatServiceName(
                    subItem.service?.serviceName || subItem.testType?.testName || 'Xét nghiệm'
                  );
                  return {
                    ...item,
                    key: `${item.key}-sub-${subIdx}`,
                    event: {
                      ...item.event,
                      summary: subName,
                    },
                    data: {
                      ...item.data,
                      items: [subItem],
                      serviceName: subName,
                      testName: subName,
                    },
                  };
                });
              }
              return [item];
            });
            const eventCount = splitEvents.length;
            const updatedTimeText = timelineLastUpdatedAt
              ? timelineLastUpdatedAt.toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              })
              : null;

            return (
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-3.5">
                <div className={`flex items-center justify-between gap-2 ${isEmrTimelineCollapsed ? '' : 'border-b border-slate-100 pb-2.5'}`}>
                  <div
                    onClick={() => setIsEmrTimelineCollapsed((prev) => !prev)}
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer select-none flex-1"
                  >
                    <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold tracking-tight text-slate-900 truncate uppercase">
                        Tiến trình bệnh án điện tử (EMR)
                      </h3>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {!activeEncounterId
                          ? 'Chọn một ca khám để xem tiến trình'
                          : isLoadingTimeline
                            ? 'Đang đồng bộ...'
                            : `${eventCount} bước${updatedTimeText ? ` • Cập nhật ${updatedTimeText}` : ''}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeEncounterId && !isEmrTimelineCollapsed && (
                      <button
                        type="button"
                        onClick={() => {
                          timelineCache.current.delete(activeEncounterId);
                          void fetchTimeline(activeEncounterId);
                        }}
                        disabled={isLoadingTimeline}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                        title="Cập nhật tiến trình EMR"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingTimeline ? 'animate-spin text-blue-600' : ''}`} />
                        <span>Cập nhật</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsEmrTimelineCollapsed((prev) => !prev)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer border-none"
                      title={isEmrTimelineCollapsed ? 'Mở Tiến trình bệnh án điện tử (EMR)' : 'Thu gọn Tiến trình bệnh án điện tử (EMR)'}
                      aria-label={isEmrTimelineCollapsed ? 'Mở Tiến trình EMR' : 'Thu gọn Tiến trình EMR'}
                    >
                      {isEmrTimelineCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {!isEmrTimelineCollapsed && (
                  <>

                {!activeEncounterId ? (
                  <p className="text-xs text-slate-400 text-center py-4">Chưa chọn bệnh nhân.</p>
                ) : isLoadingTimeline && indexedEvents.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Đang tải tiến trình EMR...</span>
                  </div>
                ) : indexedEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">Chưa có sự kiện nào trong tiến trình.</p>
                ) : (
                  <div className="max-h-[540px] overflow-y-auto custom-scrollbar pl-5 pr-1 py-1">
                    <div className="relative border-l-2 border-slate-200 space-y-2.5">
                      {splitEvents.map((item, idx) => {
                          const handleStepClick = () => {
                            if (item.event.type === 'ecg_recording' || item.event.type === 'ecg_ai_analysis') {
                              const recId =
                                (item.data as Record<string, any>)?.recordingId ||
                                (item.data as Record<string, any>)?.ecgRecordingId ||
                                (item.data as Record<string, any>)?.id;
                              setSelectedEcgRecordingId(typeof recId === 'string' ? recId : undefined);
                              setIsEcgModalOpen(true);
                              return;
                            }
                            if (item.event.type === 'lab_result' || item.event.type === 'diagnostic_result') {
                              setSelectedLabEvent(item.event);
                              return;
                            }
                            if (item.event.type === 'test_order' || item.event.type === 'diagnostic_order') {
                              const singleOrderItem = item.data.items?.[0];
                              const targetOrderItemId = singleOrderItem?.orderItemId;
                              const targetName = (
                                singleOrderItem?.service?.serviceName ||
                                singleOrderItem?.testType?.testName ||
                                item.data.serviceName ||
                                item.data.testName ||
                                item.event.summary ||
                                ''
                              )
                                .trim()
                                .toLowerCase();

                              const matchingResult = (validTl?.timeline || []).find((ev) => {
                                if (ev.type !== 'lab_result' && ev.type !== 'diagnostic_result') return false;
                                const evData = ev.data as Record<string, any> | undefined;
                                if (targetOrderItemId && evData?.orderItemId === targetOrderItemId) return true;
                                const evName = (
                                  evData?.serviceName ||
                                  evData?.testName ||
                                  evData?.testType?.testName ||
                                  ev.summary ||
                                  ''
                                )
                                  .trim()
                                  .toLowerCase();
                                return Boolean(targetName && evName && (evName.includes(targetName) || targetName.includes(evName)));
                              });

                              if (matchingResult) {
                                setSelectedLabEvent(matchingResult);
                                return;
                              }

                              const isOrderEcg =
                                /điện tâm đồ|electrocardiogram|\becg\b/i.test(targetName) ||
                                String((singleOrderItem?.testType as any)?.modality || '').toLowerCase() === 'ecg';
                              const matchingEcgEvent = isOrderEcg
                                ? (validTl?.timeline || []).find(
                                    (ev) => ev.type === 'ecg_recording' || ev.type === 'ecg_ai_analysis',
                                  )
                                : undefined;
                              if (matchingEcgEvent) {
                                const evData = matchingEcgEvent.data as Record<string, any> | undefined;
                                const recId =
                                  evData?.recordingId ||
                                  evData?.ecgRecordingId ||
                                  evData?.id;
                                setSelectedEcgRecordingId(typeof recId === 'string' ? recId : undefined);
                                setIsEcgModalOpen(true);
                                return;
                              }
                            }
                            setSelectedTimelineStep(item);
                          };

                          return (
                            <EmrTimelineEvent
                              key={item.key}
                              item={item}
                              index={idx}
                              forceExpanded={null}
                              defaultExpanded={false}
                              compactMode
                              onCardClick={handleStepClick}
                              onViewLabDetail={(ev) => setSelectedLabEvent(ev)}
                              onOpenImageLightbox={(url) => setPreviewAttachmentUrl(url)}
                            />
                          );
                        })}
                    </div>
                  </div>
                )}
                  </>
                )}
              </div>
            );
          })()}

        {/* Left column continuation: Lab Results Summary (always visible when patient selected) */}
        {currentPatient && (
          <div className="space-y-4">
            {/* 1. Paraclinical Readiness & Completion Progress Banner */}
            <div className="space-y-3">
              {activeEncounter?.status === 'finished' || activeEncounter?.status === 'completed' ? (
                <div className="p-4 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-50 border border-blue-400/50 rounded-2xl flex items-start gap-3 shadow-xs">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-600/20">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-black text-blue-950 uppercase tracking-tight">
                        Ca khám đã hoàn tất &amp; đóng hồ sơ bệnh án
                      </h4>
                      <span className="text-[10px] font-black text-blue-800 bg-blue-200/80 px-2 py-0.5 rounded-full shrink-0">
                        Đã xong
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-800 mt-1 leading-relaxed">
                      Lượt khám này đã được Bác sĩ kết luận chẩn đoán, tư vấn điều trị và đóng ca khám chính thức trên hệ thống EMR.
                    </p>
                  </div>
                </div>
              ) : timelineData?.readyForConclusion || activeEncounter?.status === 'awaiting_review' ? (
                <div className="p-4 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-50 border border-emerald-500/40 rounded-2xl flex items-start gap-3 shadow-xs">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/20">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h4 className="text-xs font-black text-emerald-950 uppercase tracking-tight">
                        Đã đủ điều kiện ra kết luận chẩn đoán chính thức
                      </h4>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-black text-emerald-800 bg-emerald-200/80 px-2 py-0.5 rounded-full">
                          100% Hoàn tất
                        </span>
                        {!isEncounterFinished && !allClsCatalogOrdered && (
                          <button
                            type="button"
                            onClick={handleOpenAddClsModal}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            + Chỉ định thêm CLS
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">
                      {timelineData?.paraclinicalProgress
                        ? `Tất cả ${timelineData.paraclinicalProgress.totalOrders} dịch vụ Cận lâm sàng đã có kết quả chính thức từ các phòng chức năng.`
                        : 'Tất cả các dịch vụ Cận lâm sàng đã có kết quả chính thức từ các phòng chức năng.'}
                    </p>
                    {clsSuccessMsg && (
                      <p className="text-[11px] font-bold text-blue-700 mt-1.5">
                        {clsSuccessMsg}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-amber-50 border border-amber-400/50 rounded-2xl flex items-start gap-3 shadow-xs">
                  <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-black text-amber-950 uppercase tracking-tight">
                        Đang chờ kết quả cận lâm sàng
                      </h4>
                      {timelineData?.paraclinicalProgress && (
                        <span className="text-[10px] font-black text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded-full font-mono shrink-0">
                          {timelineData.paraclinicalProgress.completedOrders}/{timelineData.paraclinicalProgress.totalOrders} Dịch vụ
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                      Vẫn còn chỉ định cận lâm sàng đang trong quá trình thực hiện tại phòng chức năng. Nút kết luận chính thức sẽ mở khi tất cả kết quả đã hoàn tất.
                    </p>
                  </div>
                </div>
              )}

              {/* Paraclinical Progress Stats Card */}
              {timelineData?.paraclinicalProgress && (
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-600" />
                    <span className="text-slate-600">Tiến độ CLS:</span>
                    <span className="font-extrabold text-slate-900">
                      {timelineData.paraclinicalProgress.completedOrders} / {timelineData.paraclinicalProgress.totalOrders} phiếu
                    </span>
                  </div>

                  <div className="w-36 bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${timelineData.paraclinicalProgress.percentCompleted}%` }}
                    />
                  </div>

                  {timelineData.unresolvedAlerts && timelineData.unresolvedAlerts.total > 0 && (
                    <div className="flex items-center gap-1.5 text-rose-700 bg-rose-50 px-2.5 py-1 rounded-xl border border-rose-200 font-bold text-[11px]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Có {timelineData.unresolvedAlerts.total} cảnh báo bất thường</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        </div>

        {/* Right column: Official ICD-10 Diagnosis & Treatment Consultation (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {subTabHeader}
          {!currentPatient ? (
            <div className="bg-white p-12 rounded-3xl border border-slate-200/90 text-center space-y-4 shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
                <User className="w-8 h-8" />
              </div>
              <h4 className="text-base font-extrabold text-slate-800">Chưa chọn ca khám bệnh nhân</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Vui lòng chọn một ca khám từ danh sách hàng đợi bên trái để kiểm tra kết quả cận lâm sàng, thiết lập chẩn đoán ICD-10 và hồ sơ tư vấn điều trị.
              </p>
            </div>
          ) : (
            <>
              <form onSubmit={handleSaveDiagnosis} className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-xs space-y-6">
                <fieldset disabled={isEncounterFinished} className="space-y-6 border-none p-0 m-0 disabled:opacity-85">

                  {/* Section A: Official ICD-10 Cardiovascular Diagnosis */}
                  <div className="space-y-4">
                    <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                        <Clipboard className="w-4 h-4 text-rose-600" />
                        <span>1. Kết Luận Chẩn Đoán Chuyên Khoa Tim Mạch (Mã ICD-10)</span>
                      </h3>
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isPrimaryDiagnosis}
                          onChange={(e) => setIsPrimaryDiagnosis(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                        />
                        <span>Chẩn đoán chính (Primary)</span>
                      </label>
                    </div>

                    {/* Chẩn đoán sơ bộ ban đầu (tham chiếu đối chiếu) */}
                    {currentPatient?.initialDiagnosis && (
                      <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="space-y-0.5 text-xs">
                          <span className="text-[10px] font-extrabold text-amber-800 uppercase tracking-wider block">
                            Chẩn đoán sơ bộ ban đầu
                          </span>
                          <div className="font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                            <span className="font-mono px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold">
                              {currentPatient.initialDiagnosis.code}
                            </span>
                            <span>{currentPatient.initialDiagnosis.name}</span>
                          </div>
                          {currentPatient.initialDiagnosis.notes && (
                            <p className="text-[11px] text-slate-600">
                              Ghi chú sơ bộ: {currentPatient.initialDiagnosis.notes}
                            </p>
                          )}
                        </div>
                        {!isEncounterFinished && selectedIcd.code !== currentPatient.initialDiagnosis.code && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectIcd({
                                code: currentPatient.initialDiagnosis!.code,
                                name: currentPatient.initialDiagnosis!.name,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                          >
                            Áp dụng mã này
                          </button>
                        )}
                      </div>
                    )}

                    {/* Search bar for full ICD-10 catalog */}
                    <div className="space-y-2">
                      <label className="block text-xs font-extrabold text-slate-700">
                        Tra cứu mã bệnh ICD-10 mở rộng:
                      </label>
                      <div className="relative">
                        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Nhập mã bệnh hoặc tên bệnh lý (Ví dụ: I25, Đau ngực, Nhồi máu cơ tim)..."
                          value={icd10Search}
                          onChange={(e) => setIcd10Search(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 focus:bg-white bg-slate-50/60 transition-all placeholder:text-slate-400"
                        />
                      </div>

                      {icd10Search && (
                        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white max-h-48 overflow-y-auto shadow-lg text-xs font-bold divide-y divide-slate-100 z-10 relative animate-in fade-in duration-100">
                          {isSearchingIcd ? (
                            <div className="p-3.5 text-center text-slate-400 font-medium">
                              Đang tra cứu danh mục ICD-10...
                            </div>
                          ) : searchResults.length > 0 ? (
                            searchResults.map((item) => (
                              <div
                                key={item.code}
                                onClick={() => handleSelectIcd(item)}
                                className="p-3 hover:bg-rose-50 cursor-pointer flex justify-between items-center text-slate-700"
                              >
                                <div>
                                  <span className="font-mono bg-rose-50 text-rose-800 border border-rose-200 px-2 py-0.5 rounded mr-2">
                                    {item.code}
                                  </span>
                                  <span>{item.name}</span>
                                </div>
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                              </div>
                            ))
                          ) : (
                            <div className="p-3.5 text-center text-slate-400 font-medium">
                              Không tìm thấy mã bệnh khớp từ khóa "{icd10Search}".
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Selected ICD-10 Card */}
                    {selectedIcd.code ? (
                      <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl flex items-center justify-between text-xs font-bold text-slate-900 shadow-2xs">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                            <BookOpen className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="text-blue-800 font-semibold block text-[10px] uppercase tracking-wider">
                              Mã bệnh lý chính thức đã chọn:
                            </span>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="font-mono bg-blue-700 text-white px-2.5 py-0.5 rounded-md text-xs font-black">
                                {selectedIcd.code}
                              </span>
                              <span className="text-slate-900 font-extrabold text-sm">{selectedIcd.name}</span>
                            </div>
                          </div>
                        </div>
                        <Badge variant={isPrimaryDiagnosis ? 'normal' : 'info'} size="sm">
                          {isPrimaryDiagnosis ? 'Chẩn đoán chính' : 'Chẩn đoán phụ'}
                        </Badge>
                      </div>
                    ) : (
                      <div className="p-4 bg-slate-50/80 border border-dashed border-slate-300 rounded-2xl flex items-center gap-3 text-xs text-slate-500">
                        <div className="w-9 h-9 rounded-xl bg-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-slate-700 block">Chưa chọn mã bệnh lý chính thức</span>
                          <span className="text-[11px] text-slate-500">
                            Vui lòng tra cứu và chọn mã bệnh ở ô tìm kiếm
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Clinical diagnostic notes */}
                    <div className="space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700">
                        Ghi chú chẩn đoán lâm sàng & phân tích cận lâm sàng:
                      </label>
                      <textarea
                        rows={2}
                        maxLength={255}
                        value={diagnosisNotes}
                        onChange={(e) => setDiagnosisNotes(e.target.value)}
                        placeholder="Ví dụ: Siêu âm tim EF 48%, ST chênh xuống V4-V6, men tim Troponin I trong giới hạn an toàn..."
                        className="w-full p-3 rounded-xl border border-slate-200 font-semibold outline-none focus:border-blue-600 text-xs text-slate-800 bg-white"
                      />
                    </div>
                  </div>

                  {/* Section B: Treatment Consultation Form */}
                  <div className="space-y-4 border-t border-slate-100 pt-5">
                    <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-tight flex items-center gap-1.5">
                      <Clipboard className="w-4 h-4 text-blue-700" />
                      <span>2. Hồ Sơ Tư Vấn Điều Trị & Phác Đồ Tim Mạch</span>
                    </h4>

                    {/* Condition explanation */}
                    <div className="space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700">
                        1. Giải thích tình trạng bệnh lý (*):
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={expNote}
                        onChange={(e) => setExpNote(e.target.value)}
                        placeholder="Giải thích rõ nguyên nhân, mức độ thiếu máu cơ tim / suy tim / tăng huyết áp để bệnh nhân hiểu..."
                        className="w-full p-3 rounded-xl border border-slate-200 font-semibold outline-none focus:border-blue-600 text-xs text-slate-800 bg-white"
                      />
                    </div>

                    {/* Treatment plan */}
                    <div className="space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700">
                        2. Phương án điều trị đề xuất (*):
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={planNote}
                        onChange={(e) => setPlanNote(e.target.value)}
                        placeholder="Phác đồ điều trị nội khoa, kiểm soát huyết áp, dùng thuốc kháng đông, theo dõi cơn đau thắt ngực..."
                        className="w-full p-3 rounded-xl border border-slate-200 font-semibold outline-none focus:border-blue-600 text-xs text-slate-800 bg-white"
                      />
                    </div>

                    {/* Lifestyle advice */}
                    <div className="space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700">
                        3. Lời khuyên sinh hoạt & vận động:
                      </label>
                      <textarea
                        rows={2}
                        value={lifeNote}
                        onChange={(e) => setLifeNote(e.target.value)}
                        placeholder="Vận động nhẹ nhàng, đi bộ 30 phút mỗi ngày, hạn chế gắng sức nặng, bỏ thuốc lá, tránh căng thẳng..."
                        className="w-full p-3 rounded-xl border border-slate-200 font-semibold outline-none focus:border-blue-600 text-xs text-slate-800 bg-white"
                      />
                    </div>

                    {/* Nutrition advice */}
                    <div className="space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700">
                        4. Chế độ dinh dưỡng tim mạch:
                      </label>
                      <textarea
                        rows={2}
                        value={nutritionNote}
                        onChange={(e) => setNutritionNote(e.target.value)}
                        placeholder="Ăn nhạt (giảm muối dưới 2g/ngày), hạn chế mỡ động vật & phủ tạng, tăng cường rau xanh, trái cây và cá béo..."
                        className="w-full p-3 rounded-xl border border-slate-200 font-semibold outline-none focus:border-blue-600 text-xs text-slate-800 bg-white"
                      />
                    </div>
                  </div>

                  {/* Submit Error Toast */}
                  {submitError && (
                    <div className="text-xs text-rose-600 font-semibold flex items-center gap-1.5 bg-rose-50 p-3 rounded-xl border border-rose-200 animate-in fade-in duration-200">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {/* Submit Success Toast */}
                  {isSubmitSuccess && (
                    <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5 bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 animate-in fade-in duration-200">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                      <span>Đã lưu kết luận chẩn đoán ICD-10 và hồ sơ tư vấn điều trị thành công! Chuyển thông tin tự động sang kê đơn thuốc.</span>
                    </div>
                  )}

                </fieldset>

                {/* Submit button / Finished footer (outside disabled fieldset so button stays clickable) */}
                <div className="pt-2 flex flex-col sm:flex-row items-end sm:items-center justify-between gap-3">
                  {isEncounterFinished ? (
                    <div className="w-full text-xs text-slate-700 bg-slate-100 px-4 py-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-600">
                        Ca khám đã hoàn tất &amp; đóng hồ sơ bệnh án (Đã xong). Hồ sơ chẩn đoán &amp; tư vấn đã được khóa.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeEncounterId) {
                            localStorage.setItem('doctor_selected_patient_id', activeEncounterId);
                          }
                          navigateTab('prescription');
                        }}
                        className="px-3.5 py-1.5 bg-white text-blue-700 hover:bg-blue-50 border border-slate-300 rounded-lg font-bold text-xs cursor-pointer transition-colors shadow-2xs shrink-0"
                      >
                        Xem đơn thuốc &rarr;
                      </button>
                    </div>
                  ) : (
                    <>
                      {!isLoadingTimeline && !isSubmitting && !isSubmitSuccess && timelineData && !timelineData.readyForConclusion && (
                        <div className="text-xs text-amber-800 bg-amber-50 px-3.5 py-2 rounded-xl border border-amber-200 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Chưa đủ điều kiện: Cần hoàn tất tất cả cận lâm sàng để ra kết luận chính thức.</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting || !timelineData?.readyForConclusion}
                        className="px-6 py-3.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer border-none flex items-center gap-2 uppercase tracking-wide transition-all active:scale-98"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Đang lưu chẩn đoán &amp; tư vấn...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{existingFinalDiagnosis ? 'Cập nhật' : 'Ghi nhận kết luận'}</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </form>
            </>
          )}

        </div>

      </div>

      {/* Modal Tiến trình bệnh án điện tử (EMR Timeline) */}
      <EmrTimelineModal
        isOpen={isTimelineOpen}
        onClose={() => setIsTimelineOpen(false)}
        data={timelineData?.encounter?.encounterId === activeEncounterId ? timelineData : null}
        isLoading={isLoadingTimeline}
        errorMessage={timelineError}
        lastUpdatedAt={timelineLastUpdatedAt}
        onRefresh={() => {
          if (!activeEncounterId) return;
          timelineCache.current.delete(activeEncounterId);
          void fetchTimeline(activeEncounterId, true);
        }}
        onViewLabDetail={(ev) => setSelectedLabEvent(ev)}
      />

      <Modal
        isOpen={isEcgModalOpen}
        onClose={() => {
          setIsEcgModalOpen(false);
          setSelectedEcgRecordingId(undefined);
        }}
        title="Điện tâm đồ & ECG Anomaly"
        subtitle="Kết quả cận lâm sàng chi tiết trong Tiến trình EMR"
        maxWidth="6xl"
      >
        {activeEncounterId && (
          <EcgWorkspacePage
            key={activeEncounterId}
            defaultMode="anomaly"
            encounterId={activeEncounterId}
            initialRecordingId={selectedEcgRecordingId}
            hideTaskSelector
          />
        )}
      </Modal>

      {/* Modal Chi tiết 1 Step trên EMR Timeline */}
      <Modal
        isOpen={Boolean(selectedTimelineStep)}
        onClose={() => setSelectedTimelineStep(null)}
        title="Chi Tiết Bước Trong Tiến Trình Bệnh Án (EMR)"
        subtitle={
          selectedTimelineStep?.event.occurredAt
            ? `Thời gian ghi nhận: ${new Date(selectedTimelineStep.event.occurredAt).toLocaleString('vi-VN')}`
            : undefined
        }
        maxWidth="2xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedTimelineStep(null)}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs rounded-xl cursor-pointer border-none"
          >
            Đóng
          </button>
        }
      >
        {selectedTimelineStep && (
          <div className="pl-5 py-1">
            <div className="relative border-l-2 border-slate-200">
              <EmrTimelineEvent
                item={selectedTimelineStep}
                index={0}
                forceExpanded={true}
                defaultExpanded={true}
                onViewLabDetail={(ev) => {
                  setSelectedTimelineStep(null);
                  setSelectedLabEvent(ev);
                }}
                onOpenImageLightbox={(url) => setPreviewAttachmentUrl(url)}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Chi Tiết Kết Quả Xét Nghiệm (Lab Result Detail) */}
      <Modal
        isOpen={!!selectedLabEvent}
        onClose={() => setSelectedLabEvent(null)}
        title={
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
            <FlaskConical className="w-5 h-5 text-amber-600" />
            <span>Chi Tiết Kết Quả: {selectedLabEvent?.data?.testName || 'Xét nghiệm'}</span>
          </div>
        }
        subtitle={
          selectedLabEvent
            ? `Thời gian: ${new Date(selectedLabEvent.occurredAt).toLocaleString('vi-VN')} • Trạng thái: ${selectedLabEvent.data?.labResult?.resultStatus === 'final'
              ? 'Đã có kết quả chính thức'
              : selectedLabEvent.data?.labResult?.resultStatus === 'corrected'
                ? 'Đã đính chính'
                : 'Kết quả sơ bộ'
            }`
            : undefined
        }
        maxWidth={
          selectedLabEvent &&
          (selectedLabEvent.type === 'ecg_recording' ||
            selectedLabEvent.type === 'ecg_ai_analysis' ||
            String(selectedLabEvent.data?.modality || '').toLowerCase() === 'ecg' ||
            /điện tâm đồ|electrocardiogram|\becg\b/i.test(
              String(
                selectedLabEvent.data?.serviceName ||
                  selectedLabEvent.data?.testName ||
                  selectedLabEvent.summary ||
                  '',
              ),
            ))
            ? '6xl'
            : '4xl'
        }
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="text-[11px] text-slate-500 font-medium">
              Dữ liệu được đồng bộ trực tiếp từ phòng Xét nghiệm Lab
            </div>
            <button
              type="button"
              onClick={() => setSelectedLabEvent(null)}
              className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs rounded-xl cursor-pointer border-none"
            >
              Đóng
            </button>
          </div>
        }
      >
        {selectedLabEvent && (() => {
          const labRes = selectedLabEvent.data?.result || selectedLabEvent.data?.labResult;
          const testTitle = selectedLabEvent.data?.serviceName || selectedLabEvent.data?.testName || selectedLabEvent.summary;
          const categoryName = selectedLabEvent.data?.modality || selectedLabEvent.data?.panelGroup || selectedLabEvent.data?.category || 'Chung';
          const isEcgResult =
            String(selectedLabEvent.data?.modality || '').toLowerCase() === 'ecg' ||
            /điện tâm đồ|electrocardiogram|\becg\b/i.test(String(testTitle || ''));
          const values = labRes?.values || [];
          const attachments = labRes?.attachments || [];
          const abnormalCount = values.filter((v: any) => v.isAbnormal).length;

          return (
            <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-0.5">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase">Tên xét nghiệm</span>
                  <div className="text-xs font-black text-slate-800">{testTitle}</div>
                  <div className="text-[10px] text-slate-400 font-mono">Nhóm: {categoryName}</div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-0.5">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase">Tổng số thông số</span>
                  <div className="text-xs font-black text-slate-800">{values.length} chỉ số đo</div>
                  <div className="text-[10px]">
                    {abnormalCount > 0 ? (
                      <span className="text-rose-600 font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> {abnormalCount} bất thường
                      </span>
                    ) : (
                      <span className="text-emerald-600 font-bold flex items-center gap-1">
                        <Check className="w-3 h-3" /> Tất cả bình thường
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-0.5">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase">Trạng thái phê duyệt</span>
                  <div>
                    <Badge variant={labRes?.resultStatus === 'final' ? 'normal' : 'warning'} size="sm">
                      {labRes?.resultStatus === 'final' ? 'Đã có kết quả chính thức' : labRes?.resultStatus === 'corrected' ? 'Đã đính chính' : 'Sơ bộ'}
                    </Badge>
                  </div>
                  {labRes?.resultedAt && (
                    <div className="text-[10px] text-slate-500 font-medium">
                      Ngày trả: {new Date(labRes.resultedAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })} ({new Date(labRes.resultedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})
                    </div>
                  )}
                </div>
              </div>

              {isEcgResult && activeEncounterId && (
                <div className="space-y-2">
                  <h5 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-rose-600" />
                    <span>Sơ đồ Điện tâm đồ (ECG) &amp; Phân tích bất thường AI</span>
                  </h5>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
                    <EcgWorkspacePage
                      key={`${activeEncounterId}-${selectedLabEvent.occurredAt || 'ecg'}`}
                      defaultMode="anomaly"
                      encounterId={activeEncounterId}
                      hideTaskSelector
                    />
                  </div>
                </div>
              )}

              {(!isEcgResult || values.length > 0) && (
              <div className="space-y-2">
                <h5 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Clipboard className="w-3.5 h-3.5 text-blue-600" />
                  <span>Bảng phân tích các chỉ số xét nghiệm ({values.length})</span>
                </h5>

                {values.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    Chưa có danh sách chỉ số chi tiết cho xét nghiệm này.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Tên chỉ số</th>
                          <th className="py-2.5 px-3 text-center">Kết quả đo</th>
                          <th className="py-2.5 px-3">Đơn vị</th>
                          <th className="py-2.5 px-3 text-center">Đánh giá</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {values.map((v: any) => {
                          const enumOpt = Array.isArray(v.parameter?.allowedValues)
                            ? v.parameter.allowedValues.find((opt: any) =>
                              typeof opt === 'string' ? opt === v.valueText : opt?.value === v.valueText
                            )
                            : undefined;
                          const enumLabel = enumOpt
                            ? typeof enumOpt === 'string'
                              ? enumOpt
                              : enumOpt.label ?? enumOpt.value
                            : v.valueText;
                          const valDisplay =
                            v.valueNumeric !== null && v.valueNumeric !== undefined
                              ? v.valueNumeric
                              : typeof v.valueBoolean === 'boolean'
                                ? v.valueBoolean
                                  ? 'Có'
                                  : 'Không'
                                : enumLabel || '—';
                          return (
                            <tr key={v.resultValueId || v.parameterId} className={v.isAbnormal ? 'bg-rose-50/70 font-semibold' : 'hover:bg-slate-50'}>
                              <td className="py-2 px-3 text-slate-800 font-bold">
                                {v.parameter?.parameterName || v.parameter?.parameterCode || 'Chỉ số'}
                              </td>
                              <td className={`py-2 px-3 text-center font-black ${v.isAbnormal ? 'text-rose-700 text-sm' : 'text-slate-900'}`}>
                                {valDisplay}
                              </td>
                              <td className="py-2 px-3 text-slate-500 font-mono text-[11px]">
                                {v.parameter?.unit || '—'}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {v.isAbnormal ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                                    <AlertTriangle className="w-3 h-3 text-rose-600" />
                                    Bất thường
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    Bình thường
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              )}

              {attachments.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h5 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-purple-600" />
                    <span>Hình ảnh / Tệp đính kèm ({attachments.length})</span>
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {attachments.map((att: any) => {
                      const isImg = att.fileType?.includes('image') || att.fileType?.includes('xray') || att.fileUrl?.match(/\.(jpg|jpeg|png|webp|gif)/i);
                      return (
                        <div
                          key={att.attachmentId}
                          className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs hover:border-blue-400 transition-all"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isImg ? (
                              <ImageIcon className="w-4 h-4 text-purple-600 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                            )}
                            <span className="font-semibold text-slate-800 truncate text-[11px]">
                              {att.description || att.fileType || 'Tệp kết quả'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewAttachmentUrl(resolveAttachmentUrl(att.fileUrl))}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer border-none shrink-0"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Xem tệp</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(labRes?.technicianNotes || labRes?.overallConclusion) && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  {labRes?.technicianNotes && (
                    <div className="text-xs text-amber-900 bg-amber-50/80 p-3 rounded-xl border border-amber-200">
                      <strong>Ghi chú kỹ thuật viên:</strong> {labRes.technicianNotes}
                    </div>
                  )}
                  {labRes?.overallConclusion && (
                    <div className="text-xs text-blue-950 bg-blue-50/80 p-3 rounded-xl border border-blue-200">
                      <strong>Kết luận chung:</strong> {labRes.overallConclusion}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Modal Phóng To / Xem Tệp Đính Kèm Cận Lâm Sàng */}
      {previewAttachmentUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl text-white">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-extrabold flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <span>Xem tệp / hình ảnh cận lâm sàng</span>
              </h4>
              <div className="flex items-center gap-2">
                <a
                  href={previewAttachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở tab mới</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachmentUrl(null)}
                  className="text-slate-400 hover:text-white p-1 rounded-full hover:bg-slate-800 transition-colors cursor-pointer border-none bg-transparent"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-black/40 min-h-[300px]">
              {previewAttachmentUrl.match(/\.(jpg|jpeg|png|webp|gif|svg)/i) ? (
                <img
                  src={previewAttachmentUrl}
                  alt="Kết quả cận lâm sàng"
                  className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg border border-slate-800"
                />
              ) : (
                <div className="text-center space-y-3 p-8">
                  <FileText className="w-12 h-12 mx-auto text-blue-400" />
                  <p className="text-xs text-slate-300">Tệp định dạng tài liệu (PDF / File xuất)</p>
                  <a
                    href={previewAttachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Tải về hoặc Xem trong tab mới</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Chỉ định thêm CLS (tạo phiếu Order mới sau khi có kết quả xét nghiệm) */}
      <Modal
        isOpen={isAddClsModalOpen}
        onClose={() => !isSubmittingClsOrder && setIsAddClsModalOpen(false)}
        title="Chỉ định thêm Cận lâm sàng (Tạo phiếu mới)"
        subtitle={currentPatient ? `Bệnh nhân: ${currentPatient.name}` : undefined}
        maxWidth="4xl"
      >
        <TestOrderCreationCard
          services={clsServicesCatalog}
          isLoadingServices={isLoadingClsServices}
          selectedTestTypeIds={selectedClsTypeIds}
          onToggleCatalogItem={handleToggleClsItem}
          totalEstimatedCost={clsTotalEstimatedCost}
          orderNotes={clsOrderNotes}
          setOrderNotes={setClsOrderNotes}
          isSubmittingOrder={isSubmittingClsOrder}
          submitSuccessMsg={clsSuccessMsg}
          submitErrorMsg={clsErrorMsg}
          onSubmitOrder={handleSubmitAdditionalClsOrder}
          disabledServiceIds={orderedClsServiceIds}
          titleOverride="Chọn dịch vụ Cận lâm sàng bổ sung"
          subtitleOverride="Các dịch vụ chỉ định tại đây sẽ được tạo thành một phiếu chỉ định mới và chuyển sang quầy thu phí."
          submitButtonLabel="Tạo phiếu chỉ định mới & Chuyển Thu phí"
        />
      </Modal>

    </div>
  );
};
