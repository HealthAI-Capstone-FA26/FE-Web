import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { User, Stethoscope, ArrowLeft, CheckCircle2, AlertTriangle, AlertCircle, Trash2, Loader2, Lock, FlaskConical } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { Mascot } from 'page-mascot';
import {
  encounterService, isExamPaused,
  type EncounterItem,
  type NursePatientRow,
} from '../../services/encounter/encounter.service';
import { NurseMedicalHistoryModal } from '../nurse/components/NurseMedicalHistoryModal';
import { EncounterDetailAllergiesTab } from '../nurse/components/tabs/EncounterDetailAllergiesTab';
import {
  patientAllergyService,
  type PatientAllergyItem,
  formatAllergySummary,
} from '../../services/patient/patient-allergy.service';
import {
  appointmentService,
  type AppointmentItem,
} from '../../services/appointment/appointment.service';
import {
  testOrderService,
  clinicalExamService,
  doctorAiService,
  caseTimelineService,
  initialDiagnosisService,
  extractPrimaryInitialDiagnosisText,
  type TestCatalogItem,
  type TestOrderDetail,
  type CaseOverviewData,
} from '../../services/doctor';
import { invoiceService, resolveEncounterLabPaymentState } from '../../services/payment/invoice.service';

// Modular Sub-Components
import type { PatientEMR, PatientWorkflowState } from './types';
import { PatientAdministrativeCard } from './components/PatientAdministrativeCard';

interface PatientEncounterCache {
  caseOverview: CaseOverviewData | null;
  encounterDetail: EncounterItem | null;
  allergies?: PatientAllergyItem[];
  clinicalExam?: {
    patientPosition?: string;
    inspectionFindings?: string;
    palpationFindings?: string;
    percussionFindings?: string;
    auscultationFindings?: string;
    examinationFindings?: string;
    clinicalNotes?: string;
    status?: string;
    preliminaryDiag?: string;
  } | null;
}

// Bộ nhớ đệm cấp Module duy trì xuyên suốt phiên làm việc ngay cả khi component unmount do chuyển Route Sidebar
const globalEncounterCache: Record<string, PatientEncounterCache> = {};
let globalApiEncounters: EncounterItem[] = [];
let globalPatientWorkflowStates: Record<string, PatientWorkflowState> = {};
let globalLastSelectedPatientId: string = '';

import { ClinicalExamForm } from './components/ClinicalExamForm';
import { TestOrderCreationCard } from './components/TestOrderCreationCard';
import { TestOrderHistoryList } from './components/TestOrderHistoryList';
import { OnHoldBanner, ResolveExceptionModal } from '../../components/lab-exception';
import type { LabTaskItem } from '../../services/lab/lab-task.service';
import { useOnHoldLabTasks } from '../../hooks/useOnHoldLabTasks';

import { useAuth } from '../../context/AuthContext';

export type DoctorDateFilterMode = 'today' | 'yesterday' | '7days' | 'all' | 'custom';

export interface DoctorEMRViewProps {
  selectedEncounterId?: string;
  onNavigateTab?: (tabId: string) => void;
  dateFilterMode?: DoctorDateFilterMode;
  customDate?: string;
}

export const DoctorEMRView: React.FC<DoctorEMRViewProps> = ({
  selectedEncounterId,
  onNavigateTab,
  dateFilterMode = 'today',
  customDate,
}) => {
  const { user } = useAuth();
  const [, setSearchParams] = useSearchParams();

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

  const [selectedPatientId, setSelectedPatientId] = useState<string>(() => {
    return selectedEncounterId || localStorage.getItem('doctor_selected_patient_id') || globalLastSelectedPatientId || '';
  });

  const [isMedicalHistoryModalOpen, setIsMedicalHistoryModalOpen] = useState<boolean>(false);
  const [isAllergyModalOpen, setIsAllergyModalOpen] = useState<boolean>(false);

  // Tab con nội bộ: 'clinical_exam' (Khám lâm sàng & Chẩn đoán sơ bộ) | 'test_orders' (Chỉ định CLS & Phiếu xét nghiệm)
  const [activeSubTab, setActiveSubTab] = useState<'clinical_exam' | 'test_orders'>('clinical_exam');

  const effectiveCustomDate = useMemo(() => {
    if (customDate) return customDate;
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, [customDate]);

  const [apiEncounters, setApiEncounters] = useState<EncounterItem[]>(() => globalApiEncounters);
  const [isLoadingApi, setIsLoadingApi] = useState<boolean>(() => globalApiEncounters.length === 0);
  const fetchRequestIdRef = useRef<number>(0);

  // 1. Fetch encounters từ GET /api/v1/encounters, lọc theo doctorId và ngày khám
  const fetchEncounters = useCallback(() => {
    if (globalApiEncounters.length === 0) {
      setIsLoadingApi(true);
    }
    const doctorId = user?.doctorId;
    const reqId = ++fetchRequestIdRef.current;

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

    encounterService
      .getEncounters({
        ...(doctorId ? { doctorId } : {}),
        ...dateParams,
      })
      .then((data) => {
        if (reqId !== fetchRequestIdRef.current) return;
        if (Array.isArray(data)) {
          globalApiEncounters = data;
          setApiEncounters(data);
          if (data.length > 0) {
            setSelectedPatientId((prevId) => {
              const desiredId =
                selectedEncounterId ||
                localStorage.getItem('doctor_selected_patient_id') ||
                prevId;
              const matched = data.find(
                (e) =>
                  e.encounterId === desiredId ||
                  e.encounterCode === desiredId ||
                  e.patient?.patientCode === desiredId
              );
              if (matched) return matched.encounterId;
              // Nếu bác sĩ đã chọn đích danh 1 ca khám (VD từ danh sách bệnh nhân), không tự ghi đè về ca đầu tiên
              if (desiredId) return desiredId;
              const nextId = data[0].encounterId;
              globalLastSelectedPatientId = nextId;
              localStorage.setItem('doctor_selected_patient_id', nextId);
              return nextId;
            });
          } else {
            const desiredId =
              selectedEncounterId || localStorage.getItem('doctor_selected_patient_id') || '';
            if (!desiredId) {
              setSelectedPatientId('');
              globalLastSelectedPatientId = '';
              localStorage.removeItem('doctor_selected_patient_id');
              setExistingTestOrders([]);
            }
          }
        }
      })
      .catch((err) => {
        console.warn('Lỗi khi tải ca khám bác sĩ từ API:', err);
      })
      .finally(() => {
        if (reqId === fetchRequestIdRef.current) {
          setIsLoadingApi(false);
        }
      });
  }, [user?.doctorId, dateFilterMode, effectiveCustomDate]);

  useEffect(() => {
    fetchEncounters();
    // Tự động đồng bộ ca mới mỗi 30 giây (tạm dừng khi tab ẩn để tiết kiệm băng thông)
    const interval = setInterval(() => {
      if (document.hidden) return;
      fetchEncounters();
    }, 30000);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        fetchEncounters();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', fetchEncounters);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', fetchEncounters);
    };
  }, [fetchEncounters]);

  // Đồng bộ trạng thái quy trình (Chờ đóng phí / Đã đóng phí • Chờ Lab / Đã có kết quả Lab)
  // Chỉ kiểm tra cho các ca đang trong tiến trình CLS và tạm dừng khi tab ẩn
  useEffect(() => {
    if (document.hidden || apiEncounters.length === 0) return;

    // Chỉ lọc các ca thực sự đang chờ cận lâm sàng (không query các ca đã kết thúc, đã hủy hoặc đã hoàn tất)
    const activeDiagnosticsEncounters = apiEncounters.filter(
      (enc) =>
        enc.status === 'awaiting_diagnostics' ||
        enc.status === 'diagnostics_in_progress' ||
        enc.status === 'in_progress'
    );

    activeDiagnosticsEncounters.forEach(async (enc) => {
      const key = enc.encounterId;
      // Nếu đã có kết quả hoàn tất trước đó thì bỏ qua không query lại
      if (patientWorkflowStates[key] === 'completed') return;

      try {
        const [orders, invoices] = await Promise.all([
          testOrderService.getTestOrdersByEncounter(enc.encounterId),
          invoiceService.findMany({ encounterId: enc.encounterId }).catch(() => []),
        ]);
        const state = resolveEncounterLabPaymentState(orders, invoices);
        if (state) {
          setPatientWorkflowStates((prev) => {
            const next = {
              ...prev,
              [key]: prev[key] === 'completed' ? 'completed' : state,
            };
            globalPatientWorkflowStates = next;
            return next;
          });
        }
      } catch {
        // ignore
      }
    });
  }, [apiEncounters]);

  const [reloadCounter, setReloadCounter] = useState<number>(0);

  // Bộ nhớ đệm (Cache) lưu trữ dữ liệu ca khám của các bệnh nhân đã mở (Method B)
  const encounterCacheRef = useRef<Record<string, PatientEncounterCache>>(globalEncounterCache);

  // Tải trước dị ứng và thông tin ca khám đang chọn nếu chưa có trong cache (không preload ồ ạt toàn bộ danh sách)
  useEffect(() => {
    if (!selectedPatientId || apiEncounters.length === 0) return;
    const enc = apiEncounters.find(
      (e) =>
        e.encounterId === selectedPatientId ||
        e.encounterCode === selectedPatientId ||
        e.patient?.patientCode === selectedPatientId
    );
    if (!enc) return;

    const encId = enc.encounterId;
    const patId = enc.patient?.patientId || enc.patientId;
    const patCode = enc.patient?.patientCode;

    if (!encounterCacheRef.current[encId]?.caseOverview) {
      clinicalExamService.getCaseOverview(encId).then((overview) => {
        encounterCacheRef.current[encId] = {
          ...encounterCacheRef.current[encId],
          caseOverview: overview,
        };
        if (patCode) encounterCacheRef.current[patCode] = encounterCacheRef.current[encId];
        if (enc.encounterCode) encounterCacheRef.current[enc.encounterCode] = encounterCacheRef.current[encId];
        globalEncounterCache[encId] = encounterCacheRef.current[encId];
      }).catch(() => { });
    }

    if (patId && encounterCacheRef.current[encId]?.allergies === undefined) {
      patientAllergyService.getAllergies(patId).then((allergies) => {
        const list = Array.isArray(allergies) ? allergies : [];
        encounterCacheRef.current[encId] = {
          ...encounterCacheRef.current[encId],
          allergies: list,
        };
        if (patCode) encounterCacheRef.current[patCode] = encounterCacheRef.current[encId];
        if (enc.encounterCode) encounterCacheRef.current[enc.encounterCode] = encounterCacheRef.current[encId];
        globalEncounterCache[encId] = encounterCacheRef.current[encId];
      }).catch(() => { });
    }
  }, [selectedPatientId, apiEncounters]);

  const handleSelectPatientId = (id: string, forceRefresh = false) => {
    // Lưu nháp ca khám hiện tại vào cache trước khi chuyển sang ca khác
    if (selectedPatientId && selectedPatientId !== id) {
      const prevEncId = currentPatient?.encounterId || selectedPatientId;
      encounterCacheRef.current[prevEncId] = {
        ...encounterCacheRef.current[prevEncId],
        clinicalExam: {
          patientPosition,
          inspectionFindings,
          palpationFindings,
          percussionFindings,
          auscultationFindings,
          examinationFindings: auscultationFindings,
          clinicalNotes,
          status: encounterCacheRef.current[prevEncId]?.clinicalExam?.status,
          preliminaryDiag,
        },
      };
      encounterCacheRef.current[selectedPatientId] = encounterCacheRef.current[prevEncId];
    }

    setSelectedPatientId(id);
    globalLastSelectedPatientId = id;
    localStorage.setItem('doctor_selected_patient_id', id);

    // Kiểm tra xem ca khám này đã có trong Cache chưa
    const cached = !forceRefresh
      ? (encounterCacheRef.current[id] || globalEncounterCache[id] || Object.values(globalEncounterCache).find(
        (c) =>
          c.encounterDetail?.encounterId === id ||
          c.encounterDetail?.encounterCode === id ||
          c.encounterDetail?.patient?.patientCode === id
      ))
      : undefined;

    if (cached) {
      // ✅ 0ms TỨC THÌ: Lấy ngay từ bộ nhớ đệm, không cần hiển thị loading
      setCaseOverview(cached.caseOverview);
      setSelectedEncounterDetail(cached.encounterDetail);
      const patId = cached.encounterDetail?.patientId || cached.encounterDetail?.patient?.patientId || cached.caseOverview?.patient?.patientId || combinedPatientsMap[id]?.patientId;
      setPatientAllergiesState(cached.allergies ? { patientId: patId || '', list: cached.allergies } : { patientId: patId || '', list: [] });
      setPatientPosition(cached.clinicalExam?.patientPosition || '');
      setInspectionFindings(cached.clinicalExam?.inspectionFindings || '');
      setPalpationFindings(cached.clinicalExam?.palpationFindings || '');
      setPercussionFindings(cached.clinicalExam?.percussionFindings || '');
      setAuscultationFindings(cached.clinicalExam?.auscultationFindings || cached.clinicalExam?.examinationFindings || '');
      setClinicalNotes(cached.clinicalExam?.clinicalNotes || '');
      setPreliminaryDiag(
        cached.clinicalExam?.preliminaryDiag ||
        extractPrimaryInitialDiagnosisText(cached.caseOverview?.initialDiagnoses) ||
        ''
      );
      setIsLoadingOverview(false);
      setIsLoadingAllergies(false);
    } else {
      // Ca mới chưa lưu cache hoặc người dùng chủ động bấm Làm mới
      setCaseOverview(null);
      setSelectedEncounterDetail(null);
      setCurrentAppointment(null);
      setPatientAllergiesState(null);
      setExistingTestOrders([]);
      setPatientPosition('');
      setInspectionFindings('');
      setPalpationFindings('');
      setPercussionFindings('');
      setAuscultationFindings('');
      setClinicalNotes('');
      setPreliminaryDiag('');
      setIsLoadingOverview(true);
    }

    setReloadCounter((prev) => prev + 1);
  };

  // Đồng bộ tức thì khi prop selectedEncounterId thay đổi (chọn bệnh nhân mới từ Danh sách bệnh nhân)
  useEffect(() => {
    if (selectedEncounterId && selectedEncounterId !== selectedPatientId) {
      handleSelectPatientId(selectedEncounterId);
    }
  }, [selectedEncounterId]);

  useEffect(() => {
    const handleStorage = () => {
      const val = localStorage.getItem('doctor_selected_patient_id');
      if (val && val !== selectedPatientId) {
        handleSelectPatientId(val);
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

  // Lắng nghe sự kiện Làm mới từ thanh công cụ Workspace để re-fetch ca khám hiện tại
  useEffect(() => {
    const handleWorkspaceRefresh = () => {
      fetchEncounters();
      if (selectedPatientId) {
        handleSelectPatientId(selectedPatientId, true);
      }
    };
    window.addEventListener('workspace-refresh', handleWorkspaceRefresh);
    return () => {
      window.removeEventListener('workspace-refresh', handleWorkspaceRefresh);
    };
  }, [selectedPatientId, fetchEncounters]);

  // Patient process states simulation: 'initial' | 'ordered' | 'completed'
  const [patientWorkflowStates, setPatientWorkflowStates] = useState<Record<string, PatientWorkflowState>>(() => globalPatientWorkflowStates);

  // Map API Encounters to PatientEMR format
  const combinedPatientsMap = useMemo(() => {
    const map: Record<string, PatientEMR> = {};

    apiEncounters.forEach((enc) => {
      const key = enc.encounterId;
      const latestVitalSession = enc.vitalSignSessions && enc.vitalSignSessions.length > 0 ? enc.vitalSignSessions[0] : undefined;

      const getObs = (...codes: string[]) => {
        if (!latestVitalSession) return undefined;
        const obs = latestVitalSession.observations?.find((o) =>
          o.item?.itemCode && codes.some((c) => c.toLowerCase() === o.item?.itemCode?.toLowerCase())
        );
        return obs?.observationValue;
      };

      const pulse = getObs('HR', 'PULSE');
      const bpSys = getObs('SBP', 'BP_SYS', 'BP_SYSTOLIC');
      const bpDia = getObs('BP_DIASTOLIC', 'DBP', 'BP_DIA');
      const temp = getObs('TEMP', 'TEMPERATURE');
      const spo2 = getObs('SPO2');

      const hasVitals = Boolean(
        latestVitalSession &&
        (pulse !== undefined || bpSys !== undefined || bpDia !== undefined || temp !== undefined || spo2 !== undefined)
      );

      const birthYear = enc.patient?.dateOfBirth ? new Date(enc.patient.dateOfBirth).getFullYear() : 2000;
      const age = new Date().getFullYear() - birthYear;

      map[key] = {
        id: key,
        encounterId: enc.encounterId,
        encounterCode: enc.encounterCode,
        patientCode: enc.patient?.patientCode,
        arrivedAt: enc.arrivedAt,
        appointmentId: enc.appointmentId,
        patientId: enc.patient?.patientId || enc.patientId,
        status: enc.status,
        name: enc.patient?.fullName || 'Bệnh nhân',
        age: age || 25,
        gender: enc.patient?.gender === 'female' ? 'Nữ' : 'Nam',
        dob: enc.patient?.dateOfBirth?.slice(0, 10) || '---',
        phone: enc.patient?.phoneNumber || '---',
        cccd: enc.patient?.identityNumber || '---',
        bhyt: '---',
        bloodType: enc.patient?.bloodType || 'O+',
        allergies: 'Chưa ghi nhận dị ứng',
        history: 'Chưa ghi nhận tiền sử bệnh',
        symptoms: enc.chiefComplaint?.symptoms || enc.chiefComplaint?.reasonForVisit || 'Khai báo lâm sàng ban đầu',
        hasVitals,
        vitals: hasVitals
          ? {
            bp: bpSys && bpDia ? `${bpSys}/${bpDia} mmHg` : bpSys ? `${bpSys} mmHg` : '---',
            hr: Number(pulse) || 0,
            spo2: Number(spo2) || 0,
            temp: Number(temp) || 0,
          }
          : undefined,
        aiSummary: `Bệnh nhân ${enc.patient?.fullName || 'khám'}, tuổi ${age}. Lý do khám: ${enc.chiefComplaint?.reasonForVisit || 'Khám tổng quát'}. Triệu chứng: ${enc.chiefComplaint?.symptoms || 'Bình thường'}. Ca khám ${enc.encounterCode} đã tiếp nhận vào ${enc.arrivedAt?.slice(0, 10)}.`,
        aiSourceRef: 'Sinh hiệu Điều dưỡng + Khai báo tiếp đón Lễ tân',
        aiProposedDiag: enc.chiefComplaint?.reasonForVisit || 'Viêm phế quản cấp / Theo dõi lâm sàng',
        aiConfidence: '93.5%',
        initialClinicalNote: '',
        initialDoctorDiag: '',
      };
    });

    return map;
  }, [apiEncounters]);

  // Active Patient EMR Data
  const currentPatient = useMemo(() => {
    if (selectedPatientId && combinedPatientsMap[selectedPatientId]) {
      return combinedPatientsMap[selectedPatientId];
    }
    return Object.values(combinedPatientsMap)[0] || null;
  }, [selectedPatientId, combinedPatientsMap]);

  const currentPatientAsNurseRow = useMemo<NursePatientRow | null>(() => {
    if (!currentPatient) return null;
    return {
      encounterId: currentPatient.encounterId || '',
      encounterCode: currentPatient.encounterCode || '',
      patientId: currentPatient.patientId || '',
      name: currentPatient.name,
      age: currentPatient.age,
      gender: currentPatient.gender,
      phone: currentPatient.phone,
      departmentName: 'Khoa Tim mạch',
      doctorName: user?.name || 'Bác sĩ',
      arrivedAt: currentPatient.arrivedAt || '',
      status: 'Measured',
    };
  }, [currentPatient, user]);

  useEffect(() => {
    const keys = Object.keys(combinedPatientsMap);
    if (keys.length > 0) {
      if (!selectedPatientId) {
        const firstKey = keys[0];
        setSelectedPatientId(firstKey);
        localStorage.setItem('doctor_selected_patient_id', firstKey);
      } else if (!combinedPatientsMap[selectedPatientId]) {
        const matchedKey = keys.find(
          (k) =>
            combinedPatientsMap[k]?.patientCode === selectedPatientId ||
            combinedPatientsMap[k]?.encounterCode === selectedPatientId ||
            combinedPatientsMap[k]?.encounterId === selectedPatientId
        );
        // Chỉ chuẩn hóa key khi tìm thấy đúng bệnh nhân đang chọn; không bao giờ ghi đè sang bệnh nhân khác (keys[0])
        if (matchedKey) {
          setSelectedPatientId(matchedKey);
          localStorage.setItem('doctor_selected_patient_id', matchedKey);
        }
      }
    }
  }, [combinedPatientsMap, selectedPatientId]);

  // Kiểm tra cache hiện có cho bệnh nhân đang chọn
  const initPatientId = localStorage.getItem('doctor_selected_patient_id') || globalLastSelectedPatientId || '';
  const initCached = initPatientId
    ? (globalEncounterCache[initPatientId] ||
      Object.values(globalEncounterCache).find(
        (c) =>
          c.encounterDetail?.encounterId === initPatientId ||
          c.encounterDetail?.encounterCode === initPatientId ||
          c.encounterDetail?.patient?.patientCode === initPatientId
      ))
    : undefined;

  // 2. Fetch full Encounter Detail payload via GET /api/v1/encounters/{id}
  const [selectedEncounterDetail, setSelectedEncounterDetail] = useState<EncounterItem | null>(() => initCached?.encounterDetail || null);

  // 3. Fetch full Case Overview payload via GET /api/v1/doctor-examination/encounters/{id}/overview
  const [caseOverview, setCaseOverview] = useState<CaseOverviewData | null>(() => initCached?.caseOverview || null);
  const [isLoadingOverview, setIsLoadingOverview] = useState<boolean>(() => !initCached?.caseOverview);

  // 3.1 Appointment State & Start Consultation Handler
  const [currentAppointment, setCurrentAppointment] = useState<AppointmentItem | null>(null);
  const [isStartingAppointment, setIsStartingAppointment] = useState<boolean>(false);

  // Khóa an toàn dữ liệu: Chỉ coi caseOverview và selectedEncounterDetail là hợp lệ nếu trùng khớp với bệnh nhân đang chọn
  const verifiedCaseOverview = useMemo(() => {
    if (!caseOverview || !currentPatient) return null;
    const isEncounterMatch = Boolean(caseOverview.encounter?.encounterId && caseOverview.encounter.encounterId === currentPatient.encounterId);
    const isPatientMatch = Boolean(caseOverview.patient?.patientId && caseOverview.patient.patientId === currentPatient.patientId);
    return (isEncounterMatch || isPatientMatch) ? caseOverview : null;
  }, [caseOverview, currentPatient]);

  const verifiedEncounterDetail = useMemo(() => {
    if (!selectedEncounterDetail || !currentPatient) return null;
    const isEncounterMatch = Boolean(selectedEncounterDetail.encounterId && selectedEncounterDetail.encounterId === currentPatient.encounterId);
    const isPatientMatch = Boolean(selectedEncounterDetail.patientId && selectedEncounterDetail.patientId === currentPatient.patientId);
    return (isEncounterMatch || isPatientMatch) ? selectedEncounterDetail : null;
  }, [selectedEncounterDetail, currentPatient]);

  const fetchCaseOverview = async (encounterId: string) => {
    setIsLoadingOverview(true);
    try {
      const data = await clinicalExamService.getCaseOverview(encounterId);
      setCaseOverview(data);
    } catch (err) {
      console.warn('Lỗi khi gọi GET /doctor-examination/encounters/:id/overview:', err);
      setCaseOverview(null);
    } finally {
      setIsLoadingOverview(false);
    }
  };

  useEffect(() => {
    let isCancelled = false;
    const targetId =
      currentPatient?.encounterId ||
      (apiEncounters.find(
        (e) =>
          e.encounterId === selectedPatientId ||
          e.encounterCode === selectedPatientId ||
          e.patient?.patientCode === selectedPatientId
      )?.encounterId) ||
      (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selectedPatientId)
        ? selectedPatientId
        : undefined);

    if (targetId) {
      const cached = encounterCacheRef.current[targetId] || globalEncounterCache[targetId];
      if (!cached) {
        // Chưa có trong cache: hiển thị trạng thái tải sạch sẽ (xóa dữ liệu bệnh nhân cũ)
        setIsLoadingOverview(true);
        setCaseOverview(null);
        setSelectedEncounterDetail(null);
        setCurrentAppointment(null);
        setPatientAllergiesState(null);
        setPatientPosition('');
        setInspectionFindings('');
        setPalpationFindings('');
        setPercussionFindings('');
        setAuscultationFindings('');
        setClinicalNotes('');
        setPreliminaryDiag('');
      } else {
        // Đã có trong cache: nạp ngay dữ liệu của targetId (ghi đè nếu state đang giữ dữ liệu của bệnh nhân trước đó)
        setIsLoadingOverview(false);
        if (cached.caseOverview && caseOverview?.encounter?.encounterId !== targetId) {
          setCaseOverview(cached.caseOverview);
        }
        if (cached.encounterDetail && selectedEncounterDetail?.encounterId !== targetId) {
          setSelectedEncounterDetail(cached.encounterDetail);
        }
        if (cached.allergies !== undefined) {
          const patId = cached.encounterDetail?.patientId || cached.caseOverview?.patient?.patientId || targetId;
          if (patientAllergiesState?.patientId !== patId) {
            setPatientAllergiesState({ patientId: patId, list: cached.allergies });
          }
        }
        if (cached.clinicalExam) {
          setPatientPosition(cached.clinicalExam.patientPosition || '');
          setInspectionFindings(cached.clinicalExam.inspectionFindings || '');
          setPalpationFindings(cached.clinicalExam.palpationFindings || '');
          setPercussionFindings(cached.clinicalExam.percussionFindings || '');
          setAuscultationFindings(cached.clinicalExam.auscultationFindings || '');
          setClinicalNotes(cached.clinicalExam.clinicalNotes || '');
          setPreliminaryDiag(
            cached.clinicalExam.preliminaryDiag ||
              extractPrimaryInitialDiagnosisText(cached.caseOverview?.initialDiagnoses) ||
              ''
          );
        }
      }

      // Revalidation ngầm (SWR): Tải dữ liệu mới nhất từ backend mà không làm giật màn hình
      Promise.allSettled([
        encounterService.getEncounterById(targetId),
        clinicalExamService.getCaseOverview(targetId),
        clinicalExamService.getClinicalExamination(targetId),
        initialDiagnosisService.getByEncounterId(targetId, { diagnosisType: 'initial' }),
      ]).then(([encRes, overviewRes, examRes, diagRes]) => {
        if (isCancelled) return;

        const newDetail = encRes.status === 'fulfilled' ? encRes.value : null;
        const newOverview = overviewRes.status === 'fulfilled' ? overviewRes.value : null;
        const newExam = examRes.status === 'fulfilled' ? examRes.value : null;
        const newDiags = diagRes.status === 'fulfilled' ? diagRes.value : null;

        const loadedPreliminaryDiag = extractPrimaryInitialDiagnosisText(
          newDiags && newDiags.length > 0 ? newDiags : newOverview?.initialDiagnoses
        );

        // Cập nhật Cache trong RAM theo đúng targetId
        const prevExamCache = encounterCacheRef.current[targetId]?.clinicalExam;
        const updatedCache: PatientEncounterCache = {
          ...encounterCacheRef.current[targetId],
          encounterDetail: newDetail || encounterCacheRef.current[targetId]?.encounterDetail || null,
          caseOverview: newOverview || encounterCacheRef.current[targetId]?.caseOverview || null,
          clinicalExam: newExam || loadedPreliminaryDiag || prevExamCache
            ? {
              patientPosition: newExam?.patientPosition ?? prevExamCache?.patientPosition ?? '',
              inspectionFindings: newExam?.inspectionFindings ?? prevExamCache?.inspectionFindings ?? '',
              palpationFindings: newExam?.palpationFindings ?? prevExamCache?.palpationFindings ?? '',
              percussionFindings: newExam?.percussionFindings ?? prevExamCache?.percussionFindings ?? '',
              auscultationFindings:
                newExam?.auscultationFindings ||
                newExam?.examinationFindings ||
                prevExamCache?.auscultationFindings ||
                '',
              examinationFindings:
                newExam?.auscultationFindings ||
                newExam?.examinationFindings ||
                prevExamCache?.examinationFindings ||
                '',
              clinicalNotes: newExam?.clinicalNotes ?? prevExamCache?.clinicalNotes ?? '',
              status: newExam?.status ?? prevExamCache?.status,
              preliminaryDiag: loadedPreliminaryDiag || prevExamCache?.preliminaryDiag || '',
            }
            : null,
        };
        encounterCacheRef.current[targetId] = updatedCache;
        globalEncounterCache[targetId] = updatedCache;

        // Cập nhật state nếu Bác sĩ vẫn đang mở ca này (chỉ điền vào nếu ô còn trống, không ghi đè dữ liệu đang nhập)
        if (newDetail) setSelectedEncounterDetail(newDetail);
        if (newOverview) setCaseOverview(newOverview);
        if (newExam) {
          if (newExam.patientPosition) {
            setPatientPosition((prev) => prev || newExam.patientPosition || '');
          }
          if (newExam.inspectionFindings) {
            setInspectionFindings((prev) => prev || newExam.inspectionFindings || '');
          }
          if (newExam.palpationFindings) {
            setPalpationFindings((prev) => prev || newExam.palpationFindings || '');
          }
          if (newExam.percussionFindings) {
            setPercussionFindings((prev) => prev || newExam.percussionFindings || '');
          }
          const aus = newExam.auscultationFindings || newExam.examinationFindings || '';
          if (aus) {
            setAuscultationFindings((prev) => prev || aus);
          }
          if (newExam.clinicalNotes) {
            setClinicalNotes((prev) => prev || newExam.clinicalNotes || '');
          }
        }
        // Ô Chẩn đoán sơ bộ (Mục 5) luôn nạp đúng từ bản ghi diagnoses (diagnosisType === 'initial')
        if (loadedPreliminaryDiag) {
          setPreliminaryDiag(loadedPreliminaryDiag);
        }
        setIsLoadingOverview(false);
      });
    } else {
      setIsLoadingOverview(false);
      setSelectedEncounterDetail(null);
      setCaseOverview(null);
    }

    return () => {
      isCancelled = true;
    };
  }, [currentPatient?.encounterId, selectedPatientId, reloadCounter]);

  // Đồng bộ thông tin Appointment tương ứng với ca khám đang chọn
  useEffect(() => {
    const apptId = verifiedEncounterDetail?.appointmentId || currentPatient?.appointmentId;
    if (apptId) {
      appointmentService
        .getAppointmentById(apptId)
        .then((appt) => {
          setCurrentAppointment(appt);
          if (appt.status === 'in_progress') {
            setApiEncounters((prev) =>
              prev.map((e) =>
                e.appointmentId === apptId || (currentPatient && e.encounterId === currentPatient.encounterId)
                  ? { ...e, status: 'in_progress' }
                  : e
              )
            );
          }
        })
        .catch((err) => {
          console.warn('Lỗi khi tải thông tin lịch hẹn:', err);
          setCurrentAppointment(null);
        });
    } else {
      setCurrentAppointment(null);
    }
  }, [verifiedEncounterDetail?.appointmentId, currentPatient?.appointmentId, currentPatient?.encounterId]);

  const [emrToast, setEmrToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showEmrToast = (message: string, type: 'success' | 'error' = 'error') => {
    setEmrToast({ message, type });
    setTimeout(() => setEmrToast(null), 4500);
  };

  // Cập nhật trạng thái tạm dừng / đang khám ở cả chi tiết, danh sách và cache
  const applyQueueStatus = (encounterId: string, queueStatus: 'in_progress' | 'paused') => {
    const patch = (e: EncounterItem): EncounterItem =>
      e.encounterId === encounterId
        ? { ...e, status: 'in_progress', doctorQueueEntry: { ...e.doctorQueueEntry, status: queueStatus } }
        : e;
    setSelectedEncounterDetail((prev) => (prev ? patch(prev) : null));
    setApiEncounters((prev) => {
      globalApiEncounters = prev.map(patch);
      return globalApiEncounters;
    });
    const cached = encounterCacheRef.current[encounterId];
    if (cached?.encounterDetail) cached.encounterDetail = patch(cached.encounterDetail);
  };

  const [isPausingConsultation, setIsPausingConsultation] = useState<boolean>(false);

  const handlePauseConsultation = async () => {
    const encId = currentPatient?.encounterId;
    if (!encId) return;
    setIsPausingConsultation(true);
    try {
      await clinicalExamService.pauseExamination(encId);
      // Giữ lại nội dung đang nhập dở khi bác sĩ chuyển sang bệnh nhân khác
      encounterCacheRef.current[encId] = {
        ...encounterCacheRef.current[encId],
        clinicalExam: {
          ...encounterCacheRef.current[encId]?.clinicalExam,
          patientPosition,
          inspectionFindings,
          palpationFindings,
          percussionFindings,
          auscultationFindings,
          examinationFindings: auscultationFindings,
          clinicalNotes,
          preliminaryDiag,
        },
      };
      applyQueueStatus(encId, 'paused');
      showEmrToast('Đã tạm dừng khám. Bạn có thể bắt đầu khám bệnh nhân khác.', 'success');
    } catch (err: any) {
      showEmrToast(err?.message || 'Không thể tạm dừng ca khám.', 'error');
    } finally {
      setIsPausingConsultation(false);
    }
  };

  // Bác sĩ bấm nút bắt đầu phiên khám (gọi POST /doctor-examination/encounters/:encounterId/start — Backend tự đồng bộ Appointment sang in_progress)
  const handleStartConsultation = async () => {
    const encId = currentPatient?.encounterId || selectedEncounterDetail?.encounterId;
    const apptId = currentAppointment?.appointmentId || selectedEncounterDetail?.appointmentId || currentPatient?.appointmentId;
    if (!encId && !apptId) {
      showEmrToast('Không tìm thấy thông tin ca khám để bắt đầu phiên khám.', 'error');
      return;
    }

    const currentEncStatus = selectedEncounterDetail?.status || currentPatient?.status;
    if (currentEncStatus === 'arrived' || currentEncStatus === 'registered') {
      showEmrToast(
        currentEncStatus === 'arrived'
          ? 'Bệnh nhân chưa hoàn tất thủ tục tiếp nhận tại quầy lễ tân, chưa thể bắt đầu khám.'
          : 'Bệnh nhân chưa hoàn tất đo chỉ số sinh hiệu tại phòng Điều dưỡng, chưa thể bắt đầu khám.',
        'error'
      );
      return;
    }

    setIsStartingAppointment(true);
    try {
      let nextStatus: string = 'in_progress';
      if (encId) {
        const res = await clinicalExamService.startExamination(encId);
        if (res?.status) nextStatus = res.status;
        appointmentService.invalidateCache();
        if (nextStatus === 'in_progress') {
          setCurrentAppointment((prev) => (prev ? { ...prev, status: 'in_progress' } : null));
        }
      } else if (apptId) {
        const updatedAppt = await appointmentService.startAppointment(apptId).catch(() => null);
        if (updatedAppt) {
          setCurrentAppointment(updatedAppt);
        }
      }

      if (encId && nextStatus === 'in_progress') {
        applyQueueStatus(encId, 'in_progress');
      } else {
        // Đồng bộ đúng trạng thái thực tế backend trả về (tránh ép sang in_progress nếu ca đang awaiting_diagnostics...)
        setSelectedEncounterDetail((prev) => (prev ? { ...prev, status: nextStatus } : null));
        setApiEncounters((prev) =>
          prev.map((e) =>
            (encId && e.encounterId === encId) || (apptId && e.appointmentId === apptId)
              ? { ...e, status: nextStatus }
              : e
          )
        );
      }

      // Tải lại tổng quan ca khám nếu có encounterId
      if (encId) {
        await fetchCaseOverview(encId);
      }

      // Chuyển trực tiếp sang phần Khám lâm sàng sau khi bấm Bắt đầu khám
      setActiveSubTab('clinical_exam');
    } catch (err: any) {
      const msg = err?.message || 'Không thể bắt đầu ca khám.';
      showEmrToast(`Lỗi khi bắt đầu phiên khám: ${msg}`, 'error');
    } finally {
      setIsStartingAppointment(false);
    }
  };


  // 4. Fetch patient allergies via GET /api/v1/patients/{patientId}/allergies (Dùng bổ trợ)
  const [patientAllergiesState, setPatientAllergiesState] = useState<{ patientId: string; list: PatientAllergyItem[] } | null>(() => {
    if (initCached && initCached.allergies !== undefined) {
      const patId = initCached.encounterDetail?.patientId || initCached.caseOverview?.patient?.patientId || initPatientId;
      return { patientId: patId, list: initCached.allergies };
    }
    return null;
  });
  const [isLoadingAllergies, setIsLoadingAllergies] = useState<boolean>(() => !initCached || initCached.allergies === undefined);

  const activePatientId = useMemo(() => {
    return (
      currentPatient?.patientId ||
      verifiedEncounterDetail?.patientId ||
      verifiedEncounterDetail?.patient?.patientId ||
      verifiedCaseOverview?.patient?.patientId ||
      apiEncounters.find(
        (e) =>
          e.encounterId === selectedPatientId ||
          e.encounterCode === selectedPatientId ||
          e.patient?.patientCode === selectedPatientId
      )?.patientId
    );
  }, [currentPatient, verifiedEncounterDetail, verifiedCaseOverview, selectedPatientId, apiEncounters]);

  useEffect(() => {
    if (activePatientId) {
      const targetEncId = currentPatient?.encounterId;
      const cached = (targetEncId && encounterCacheRef.current[targetEncId]) || encounterCacheRef.current[selectedPatientId] || (targetEncId && globalEncounterCache[targetEncId]) || globalEncounterCache[selectedPatientId];
      if (cached && cached.allergies !== undefined) {
        setIsLoadingAllergies(false);
        setPatientAllergiesState({ patientId: activePatientId, list: cached.allergies });
      } else {
        setIsLoadingAllergies(true);
      }

      patientAllergyService
        .getAllergies(activePatientId)
        .then((data) => {
          const list = Array.isArray(data) ? data : [];
          setPatientAllergiesState({ patientId: activePatientId, list });
          if (targetEncId) {
            encounterCacheRef.current[targetEncId] = {
              ...encounterCacheRef.current[targetEncId],
              allergies: list,
            };
            globalEncounterCache[targetEncId] = encounterCacheRef.current[targetEncId];
          }
        })
        .catch((err) => {
          console.warn('Lỗi khi tải danh sách dị ứng bệnh nhân EMR:', err);
          setPatientAllergiesState({ patientId: activePatientId, list: [] });
        })
        .finally(() => setIsLoadingAllergies(false));
    } else {
      setPatientAllergiesState(null);
      setIsLoadingAllergies(false);
    }
  }, [activePatientId, currentPatient?.encounterId, selectedPatientId]);

  const activeAllergies = useMemo(() => {
    if (verifiedCaseOverview?.allergies && verifiedCaseOverview.allergies.length > 0) {
      return verifiedCaseOverview.allergies;
    }
    if (patientAllergiesState && currentPatient && patientAllergiesState.patientId === currentPatient.patientId) {
      return patientAllergiesState.list;
    }
    return [];
  }, [verifiedCaseOverview?.allergies, patientAllergiesState, currentPatient]);

  // Observations from CaseOverview or Encounter
  const activeEncounterSession = verifiedCaseOverview?.latestVitalSession || (verifiedEncounterDetail?.vitalSignSessions && verifiedEncounterDetail.vitalSignSessions.length > 0
    ? verifiedEncounterDetail.vitalSignSessions[0]
    : undefined);

  const getActiveEncounterObs = (...codes: string[]): string | number | undefined => {
    if (!activeEncounterSession) return undefined;
    const obs = activeEncounterSession.observations?.find((o) =>
      o.item?.itemCode && codes.some((c) => c.toLowerCase() === o.item?.itemCode?.toLowerCase())
    );
    return obs?.observationValue;
  };

  const activePulse = getActiveEncounterObs('HR', 'PULSE');
  const activeBpSys = getActiveEncounterObs('SBP', 'BP_SYS', 'BP_SYSTOLIC');
  const activeBpDia = getActiveEncounterObs('DBP', 'BP_DIA', 'BP_DIASTOLIC');
  const activeTemp = getActiveEncounterObs('TEMP', 'TEMPERATURE');
  const activeSpo2 = getActiveEncounterObs('SPO2');

  const hasMeasuredVitals = Boolean(
    (activeEncounterSession && activeEncounterSession.observations && activeEncounterSession.observations.length > 0) ||
    (currentPatient?.hasVitals && currentPatient?.vitals)
  );

  const displayBp = activeBpSys && activeBpDia
    ? `${activeBpSys}/${activeBpDia} mmHg`
    : activeBpSys
      ? `${activeBpSys} mmHg`
      : currentPatient?.vitals?.bp;

  const displayHr = activePulse !== undefined
    ? activePulse
    : currentPatient?.vitals?.hr !== undefined
      ? currentPatient.vitals.hr
      : undefined;

  const displaySpo2 = activeSpo2 !== undefined
    ? `${activeSpo2}%`
    : currentPatient?.vitals?.spo2 !== undefined
      ? `${currentPatient.vitals.spo2}%`
      : undefined;

  const displayTemp = activeTemp !== undefined
    ? `${activeTemp}°C`
    : currentPatient?.vitals?.temp !== undefined
      ? `${currentPatient.vitals.temp}°C`
      : undefined;

  // Form & Test Order States - Đầy đủ các trường SE02 Tim Mạch
  const [patientPosition, setPatientPosition] = useState<string>(() => initCached?.clinicalExam?.patientPosition || '');
  const [inspectionFindings, setInspectionFindings] = useState<string>(() => initCached?.clinicalExam?.inspectionFindings || '');
  const [palpationFindings, setPalpationFindings] = useState<string>(() => initCached?.clinicalExam?.palpationFindings || '');
  const [percussionFindings, setPercussionFindings] = useState<string>(() => initCached?.clinicalExam?.percussionFindings || '');
  const [auscultationFindings, setAuscultationFindings] = useState<string>(() => initCached?.clinicalExam?.auscultationFindings || initCached?.clinicalExam?.examinationFindings || '');
  const [clinicalNotes, setClinicalNotes] = useState<string>(() => initCached?.clinicalExam?.clinicalNotes || '');
  const [preliminaryDiag, setPreliminaryDiag] = useState<string>(
    () =>
      initCached?.clinicalExam?.preliminaryDiag ||
      extractPrimaryInitialDiagnosisText(initCached?.caseOverview?.initialDiagnoses) ||
      ''
  );
  const clinicalExamNote = auscultationFindings;
  const setClinicalExamNote = setAuscultationFindings;
  const [servicesCatalog, setServicesCatalog] = useState<TestCatalogItem[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState<boolean>(true);
  const [selectedTestTypeIds, setSelectedTestTypeIds] = useState<string[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [existingTestOrders, setExistingTestOrders] = useState<TestOrderDetail[]>([]);
  const [isLoadingTestOrders, setIsLoadingTestOrders] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [cancellingItemId, setCancellingItemId] = useState<string | null>(null);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState<string | null>(null);
  const [submitErrorMsg, setSubmitErrorMsg] = useState<string | null>(null);
  const [examWarningMsg, setExamWarningMsg] = useState<string | null>(null);

  // Tải danh mục dịch vụ xét nghiệm cận lâm sàng thực tế từ Database qua API Backend
  useEffect(() => {
    let isMounted = true;
    setIsLoadingServices(true);
    testOrderService
      .getAvailableServices()
      .then((list) => {
        if (isMounted && list && list.length > 0) {
          setServicesCatalog(list);
        }
      })
      .catch((err) => {
        console.warn('Không thể nạp danh mục dịch vụ từ database:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoadingServices(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const activeEncounterId = currentPatient?.encounterId;

  // Giám sát các chỉ định cận lâm sàng đang tạm dừng (on_hold) do sự cố
  const { onHoldTasks: currentEncounterOnHoldTasks, refetch: refetchCurrentOnHoldTasks } = useOnHoldLabTasks(activeEncounterId);
  const { allTasks: allOnHoldTasks, refetch: refetchAllOnHoldTasks } = useOnHoldLabTasks(undefined, { intervalMs: 25000 });
  const [doctorResolvingTask, setDoctorResolvingTask] = useState<LabTaskItem | null>(null);

  const onHoldEncounterIds = useMemo(() => {
    return allOnHoldTasks
      .map((t) => t.orderItem?.order?.encounter?.encounterId || t.orderItem?.order?.encounter?.encounterCode || (t.orderItem?.order as unknown as { encounterId?: string })?.encounterId || '')
      .filter(Boolean);
  }, [allOnHoldTasks]);

  const displayedOnHoldTasks = useMemo(() => {
    if (currentEncounterOnHoldTasks.length > 0) {
      return currentEncounterOnHoldTasks;
    }
    return allOnHoldTasks;
  }, [currentEncounterOnHoldTasks, allOnHoldTasks]);

  const isForCurrentPatient = currentEncounterOnHoldTasks.length > 0;



  const testOrderReqIdRef = useRef<number>(0);

  // Tải danh sách các phiếu chỉ định đã lập của ca khám từ API và kiểm tra trạng thái đóng phí
  const fetchEncounterTestOrders = async (encounterId: string) => {
    const reqId = ++testOrderReqIdRef.current;
    try {
      setIsLoadingTestOrders(true);
      const [orders, invoices] = await Promise.all([
        testOrderService.getTestOrdersByEncounter(encounterId),
        invoiceService.findMany({ encounterId }).catch(() => []),
      ]);

      if (Array.isArray(orders)) {
        const nextState = resolveEncounterLabPaymentState(orders, invoices);

        if (nextState) {
          setPatientWorkflowStates((prev) => {
            const next: Record<string, PatientWorkflowState> = {
              ...prev,
              [encounterId]: nextState,
            };
            globalPatientWorkflowStates = next;
            return next;
          });
        } else {
          setPatientWorkflowStates((prev) => {
            const next: Record<string, PatientWorkflowState> = {
              ...prev,
              [encounterId]: 'initial',
            };
            globalPatientWorkflowStates = next;
            return next;
          });
        }

        // Chỉ cập nhật existingTestOrders trên UI nếu đây vẫn là request mới nhất của ca đang mở
        if (reqId === testOrderReqIdRef.current) {
          setExistingTestOrders(orders);
        }
      }
    } catch (err) {
      console.warn('Lỗi khi tải phiếu chỉ định của ca khám:', err);
    } finally {
      if (reqId === testOrderReqIdRef.current) {
        setIsLoadingTestOrders(false);
      }
    }
  };

  // Đồng bộ phiếu chỉ định CLS khi activeEncounterId hoặc reloadCounter thay đổi
  useEffect(() => {
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);
    setExamWarningMsg(null);
    setExistingTestOrders([]);

    if (activeEncounterId) {
      void fetchEncounterTestOrders(activeEncounterId);
    } else {
      testOrderReqIdRef.current++;
    }
  }, [activeEncounterId, reloadCounter]);

  // Tự động đồng bộ lại danh sách phiếu chỉ định mỗi khi bác sĩ mở tab "Chỉ định xét nghiệm"
  useEffect(() => {
    if (activeSubTab === 'test_orders' && activeEncounterId) {
      void fetchEncounterTestOrders(activeEncounterId);
    }
  }, [activeSubTab, activeEncounterId]);

  // Tự động tải hình ảnh xét nghiệm thực tế từ Timeline nếu có
  const [latestLabImage, setLatestLabImage] = useState<{ url: string; description?: string } | null>(null);

  useEffect(() => {
    if (!activeEncounterId) {
      setLatestLabImage(null);
      return;
    }
    let isCancelled = false;
    caseTimelineService
      .getTimeline(activeEncounterId)
      .then((timeline) => {
        if (isCancelled) return;
        const labEvents = timeline?.timeline?.filter((e) => e.type === 'lab_result') || [];
        for (const ev of labEvents) {
          const atts = ev.data?.labResult?.attachments || [];
          const imgAtt = atts.find((a: any) =>
            a.fileType?.includes('image') ||
            a.fileType?.includes('xray') ||
            a.fileUrl?.match(/\.(jpg|jpeg|png|webp|gif)/i)
          );
          if (imgAtt) {
            setLatestLabImage({ url: imgAtt.fileUrl, description: imgAtt.description || ev.data?.testName });
            return;
          }
        }
        setLatestLabImage(null);
      })
      .catch(() => {
        if (!isCancelled) setLatestLabImage(null);
      });
    return () => {
      isCancelled = true;
    };
  }, [activeEncounterId, activeEncounterId ? patientWorkflowStates[activeEncounterId] : undefined]);

  // Trạng thái quy trình ca khám hiện tại
  const currentWorkflowState = (activeEncounterId ? patientWorkflowStates[activeEncounterId] : undefined) || 'initial';

  // Đã xác nhận chỉ định CLS hoặc đã có kết quả -> ẩn form tạo phiếu chỉ định
  const hasConfirmedOrderOrResult =
    currentWorkflowState !== 'initial' ||
    existingTestOrders.some((order) =>
      (order.items || []).some((item) => item.status !== 'cancelled')
    );
  const [showClinicalExamAfterOrder, setShowClinicalExamAfterOrder] = useState(false);
  const [showClinicalExamWhileWaiting, setShowClinicalExamWhileWaiting] = useState(false);
  const [showTestOrderWhileWaiting, setShowTestOrderWhileWaiting] = useState(false);
  const [showAdditionalOrderForm, setShowAdditionalOrderForm] = useState(false);
  const activeEncounterStatus =
    verifiedEncounterDetail?.status ||
    apiEncounters.find((e) => e.encounterId === activeEncounterId)?.status;
  const isEncounterClosed =
    activeEncounterStatus === 'finished' ||
    activeEncounterStatus === 'completed' ||
    activeEncounterStatus === 'cancelled';
  const isWaitingForVitals =
    activeEncounterStatus === 'arrived' ||
    activeEncounterStatus === 'registered';
  const isWaitingForDoctorStart = activeEncounterStatus === 'waiting_for_doctor';
  const isCurrentExamPaused = isExamPaused(
    verifiedEncounterDetail || apiEncounters.find((e) => e.encounterId === activeEncounterId)
  );
  const isLockedBeforeExamStart = isWaitingForVitals || isWaitingForDoctorStart || isCurrentExamPaused;
  const cachedExamForActive = activeEncounterId
    ? encounterCacheRef.current[activeEncounterId]?.clinicalExam
    : undefined;
  const isClinicalExamCompleted =
    cachedExamForActive?.status === 'completed' ||
    verifiedCaseOverview?.clinicalExamination?.status === 'completed';
  const hasUnpaidOrder = useMemo(() => {
    return existingTestOrders.some((order) => {
      if (order.status === 'cancelled' || order.status === 'completed') return false;
      const activeItems = (order.items || []).filter((i) => i.status === 'ordered');
      if (activeItems.length === 0) return false;
      return activeItems.every((i) => {
        const task = i.task || i.labTask;
        return (
          i.invoiceItem?.invoice?.status !== 'paid' &&
          !task?.paymentVerified &&
          !['ready', 'sample_collected', 'in_progress', 'completed'].includes(task?.status || '')
        );
      });
    });
  }, [existingTestOrders]);

  const existingActiveServiceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const order of existingTestOrders) {
      if (order.status === 'cancelled') continue;
      for (const item of order.items || []) {
        if (item.status !== 'cancelled') {
          const sid = item.service?.serviceId || item.serviceId || item.testTypeId;
          if (sid) ids.add(sid);
        }
      }
    }
    return ids;
  }, [existingTestOrders]);

  const allCatalogServicesOrdered = useMemo(() => {
    if (servicesCatalog.length === 0) return false;
    return servicesCatalog.every(
      (item) =>
        existingActiveServiceIds.has(item.serviceId || item.testTypeId) ||
        existingActiveServiceIds.has(item.testTypeId),
    );
  }, [servicesCatalog, existingActiveServiceIds]);

  const canOrderAdditionalTests =
    !isEncounterClosed &&
    hasUnpaidOrder &&
    (activeEncounterStatus === 'in_progress' ||
      activeEncounterStatus === 'awaiting_diagnostics' ||
      activeEncounterStatus === 'diagnostics_in_progress' ||
      activeEncounterStatus === 'awaiting_review');

  useEffect(() => {
    setShowAdditionalOrderForm(false);
  }, [activeEncounterId]);

  useEffect(() => {
    if (allCatalogServicesOrdered) {
      setShowAdditionalOrderForm(false);
    }
  }, [allCatalogServicesOrdered]);

  const handleToggleCatalogItem = (testTypeId: string) => {
    setSelectedTestTypeIds((prev) =>
      prev.includes(testTypeId) ? prev.filter((id) => id !== testTypeId) : [...prev, testTypeId]
    );
  };

  const handleQuickDiagnosisSelect = (diagText: string, icd10Code?: string) => {
    if (icd10Code) {
      setPreliminaryDiag(`[${icd10Code}] ${diagText}`);
    } else {
      setPreliminaryDiag(diagText);
    }
  };

  // Tính tổng chi phí cận lâm sàng dự tính
  const totalEstimatedCost = useMemo(() => {
    return servicesCatalog
      .filter((item) => selectedTestTypeIds.includes(item.testTypeId))
      .reduce((sum, item) => sum + item.price, 0);
  }, [selectedTestTypeIds, servicesCatalog]);

  // Gửi chỉ định cận lâm sàng lên API POST /api/v1/doctor-examination/encounters/:encounterId/test-orders
  const handleConfirmDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEncounterId) {
      setSubmitErrorMsg('Không tìm thấy mã ca khám (Encounter ID) để tạo chỉ định.');
      return;
    }
    if (selectedTestTypeIds.length === 0) {
      setSubmitErrorMsg('Vui lòng chọn ít nhất một chỉ định cận lâm sàng trong danh mục.');
      return;
    }
    const existingInitialDiagnosisId: string | undefined =
      verifiedCaseOverview?.initialDiagnoses?.[0]?.diagnosisId ||
      (verifiedEncounterDetail as any)?.diagnoses?.find(
        (d: any) => d.diagnosisType === 'initial'
      )?.diagnosisId ||
      (existingTestOrders?.[0] as any)?.diagnosisId;

    if (!isClinicalExamCompleted && !preliminaryDiag.trim()) {
      setSubmitErrorMsg('Vui lòng nhập Chẩn đoán sơ bộ của Bác sĩ trước khi lập phiếu chỉ định.');
      return;
    }
    if (isClinicalExamCompleted && !existingInitialDiagnosisId && !preliminaryDiag.trim()) {
      setSubmitErrorMsg('Không tìm thấy chẩn đoán sơ bộ của ca khám để lập phiếu chỉ định.');
      return;
    }

    setIsSubmittingOrder(true);
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);
    setExamWarningMsg(null);

    try {
      // 1. Lưu khám lâm sàng (Mục 1–3) & chẩn đoán sơ bộ (Mục 5) vào đúng bảng tương ứng
      // Nếu phiếu khám đã hoàn tất và đã có chẩn đoán sơ bộ trước đó -> dùng lại diagnosisId, không upsert lại (tránh 409)
      let initialDiagnosisId: string | undefined = isClinicalExamCompleted
        ? existingInitialDiagnosisId
        : undefined;

      if (!isClinicalExamCompleted) {
        const hasExamFields = Boolean(
          patientPosition.trim() ||
          inspectionFindings.trim() ||
          palpationFindings.trim() ||
          percussionFindings.trim() ||
          auscultationFindings.trim() ||
          clinicalNotes.trim()
        );
        if (hasExamFields) {
          try {
            await clinicalExamService.upsertClinicalExamination(activeEncounterId, {
              patientPosition: patientPosition.trim() || undefined,
              inspectionFindings: inspectionFindings.trim() || undefined,
              palpationFindings: palpationFindings.trim() || undefined,
              percussionFindings: percussionFindings.trim() || undefined,
              auscultationFindings: auscultationFindings.trim() || undefined,
              clinicalNotes: clinicalNotes.trim() || undefined,
            });
          } catch (examErr: any) {
            const errMsg = examErr?.data?.message || examErr?.message || '';
            if (errMsg.includes('arrived') || errMsg.includes('chưa tới lượt')) {
              setExamWarningMsg('Lưu ý: Khám lâm sàng chưa lưu vào DB do ca khám đang ở trạng thái tiếp đón (arrived).');
            } else {
              console.warn('Cảnh báo lưu khám lâm sàng:', examErr);
            }
          }
        }
      }

      if (!initialDiagnosisId) {
        // Tạo hoặc cập nhật bản ghi Chẩn đoán sơ bộ (Mục 5 - SE02 Initial Diagnosis)
        try {
          const diagResult = await initialDiagnosisService.upsertInitialDiagnosis(
            activeEncounterId,
            preliminaryDiag
          );
          if (diagResult?.diagnosisId) {
            initialDiagnosisId = diagResult.diagnosisId;
          }
        } catch (diagErr: any) {
          const diagErrMsg = diagErr?.data?.message || diagErr?.message || 'Không thể lưu chẩn đoán sơ bộ.';
          throw new Error(`Chẩn đoán sơ bộ: ${diagErrMsg}`);
        }
      }

      if (!initialDiagnosisId) {
        throw new Error('Không lấy được mã chẩn đoán sơ bộ hợp lệ để lập phiếu chỉ định.');
      }


      // 2. Tạo phiếu chỉ định cận lâm sàng
      const itemsPayload = selectedTestTypeIds.map((typeId) => {
        const catalogItem = servicesCatalog.find((c) => c.testTypeId === typeId);
        return {
          serviceId: catalogItem?.serviceId || typeId,
          testTypeId: typeId,
          wasAiSuggested: false,
        };
      });

      const orderResult = await testOrderService.createTestOrder(activeEncounterId, {
        diagnosisId: initialDiagnosisId,
        notes: orderNotes.trim() || undefined,
        items: itemsPayload,
      });

      setSubmitSuccessMsg(
        `Đã lập phiếu chỉ định ${orderResult.orderCode} thành công! Ca khám đã được chuyển sang Quầy Thu phí.`
      );
      setOrderNotes('');
      setSelectedTestTypeIds([]);
      setShowAdditionalOrderForm(false);

      // Cập nhật trạng thái quy trình & refresh danh sách phiếu
      setPatientWorkflowStates((prev) => {
        const next: Record<string, PatientWorkflowState> = {
          ...prev,
          [activeEncounterId]: 'ordered',
        };
        globalPatientWorkflowStates = next;
        return next;
      });

      await fetchEncounterTestOrders(activeEncounterId);
      await fetchCaseOverview(activeEncounterId);
    } catch (err: any) {
      console.error('Lỗi khi lập phiếu chỉ định cận lâm sàng:', err);
      const errMsg = err?.data?.message || err?.message || 'Không thể tạo phiếu chỉ định. Vui lòng kiểm tra lại.';
      setSubmitErrorMsg(`Tạo phiếu thất bại: ${errMsg}`);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const [cancelModalItem, setCancelModalItem] = useState<{ orderItemId: string; testName: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('Thay đổi hướng chẩn đoán.');
  const [cancelErrorMsg, setCancelErrorMsg] = useState<string | null>(null);

  // Mở modal xác nhận hủy chỉ định xét nghiệm
  const handleCancelTestOrderItem = (orderItemId: string, testName: string) => {
    setCancelErrorMsg(null);
    setCancelReason('Thay đổi hướng chẩn đoán.');
    setCancelModalItem({ orderItemId, testName });
  };

  // Xác nhận gọi API hủy chỉ định xét nghiệm
  const handleConfirmCancelOrderItem = async () => {
    if (!cancelModalItem) return;
    const { orderItemId } = cancelModalItem;

    setCancellingItemId(orderItemId);
    setCancelErrorMsg(null);
    try {
      await testOrderService.cancelTestOrderItem(orderItemId, {
        reason: cancelReason.trim() || 'Bác sĩ hủy chỉ định cận lâm sàng do thay đổi hướng chẩn đoán.',
      });
      setCancelModalItem(null);
      if (activeEncounterId) {
        await fetchEncounterTestOrders(activeEncounterId);
        await fetchCaseOverview(activeEncounterId);
      }
    } catch (err: any) {
      const errMsg = err?.data?.message || err?.message || 'Không thể hủy chỉ định.';
      setCancelErrorMsg(errMsg);
    } finally {
      setCancellingItemId(null);
    }
  };

  // Mô phỏng đóng viện phí & có kết quả Lab
  const handleSimulateLabCompletion = () => {
    const key = activeEncounterId || selectedPatientId;
    if (!key) return;
    setPatientWorkflowStates((prev) => {
      const next: Record<string, PatientWorkflowState> = {
        ...prev,
        [key]: 'completed',
      };
      globalPatientWorkflowStates = next;
      return next;
    });
  };

  return (
    <div className="space-y-5 w-full text-slate-800 animate-in fade-in duration-200">
      {!currentPatient ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/90 shadow-xs text-center space-y-4">
          <User className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-700">Chưa chọn bệnh nhân để khám</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Vui lòng chọn một bệnh nhân từ tab Danh sách bệnh nhân để bắt đầu xem hồ sơ, khám lâm sàng và chỉ định xét nghiệm.
          </p>
          <button
            type="button"
            onClick={() => navigateTab('patient-queue')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer border-none"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về Danh sách bệnh nhân</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (5 cols on lg, 4 cols on 2xl): Module Banner + Always-Visible Patient Profile */}
          <div className="lg:col-span-5 2xl:col-span-4 space-y-4">
            {/* Module Title Banner (ngang với thông tin bệnh nhân) */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
              <div className="flex items-center gap-3">
                <Mascot
                  directions="/mascots/mydoctor-directions.png"
                  reactions="/mascots/mydoctor-reactions.png"
                  size={76}
                  className="shrink-0"
                />
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                    Hồ Sơ Bệnh Án Điện Tử
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Xem hồ sơ bệnh án EMR, ghi nhận khám lâm sàng và chỉ định cận lâm sàng.
                  </p>
                </div>
              </div>
            </div>

            <PatientAdministrativeCard
              currentPatient={currentPatient}
              caseOverview={verifiedCaseOverview}
              selectedEncounterDetail={verifiedEncounterDetail}
              currentAppointment={currentAppointment}
              isStartingAppointment={isStartingAppointment}
              onStartConsultation={handleStartConsultation}
              isExamPaused={isCurrentExamPaused}
              isPausingConsultation={isPausingConsultation}
              onPauseConsultation={handlePauseConsultation}
              onRefreshEncounter={() => handleSelectPatientId(selectedPatientId, true)}
              onNavigateToDiagnosis={() => navigateTab('icd10-diagnosis')}
              onNavigateToPrescription={() => navigateTab('prescription')}
              hasInitialDiagnosis={Boolean(
                (verifiedCaseOverview?.initialDiagnoses && verifiedCaseOverview.initialDiagnoses.length > 0) ||
                (verifiedEncounterDetail as any)?.diagnoses?.some((d: any) => d.diagnosisType === 'initial')
              )}
              activeAllergies={activeAllergies}
              isLoadingAllergies={isLoadingAllergies}
              isLoadingOverview={isLoadingOverview}
              onOpenAllergy={!isEncounterClosed && !isLockedBeforeExamStart ? () => setIsAllergyModalOpen(true) : undefined}
              onOpenMedicalHistory={!isEncounterClosed && !isLockedBeforeExamStart ? () => setIsMedicalHistoryModalOpen(true) : undefined}
              displayBp={displayBp}
              displayHr={displayHr}
              displaySpo2={displaySpo2}
              displayTemp={displayTemp}
              hasMeasuredVitals={hasMeasuredVitals}
            />
          </div>

          {/* Right Column (7 cols on lg, 8 cols on 2xl): Clinical Exam & Test Orders */}
          <div className="lg:col-span-7 2xl:col-span-8 space-y-5">
            <>
              {/* On-hold Exception Banner for Doctor */}
              {displayedOnHoldTasks.length > 0 && (
                <OnHoldBanner
                  count={displayedOnHoldTasks.length}
                  tasks={displayedOnHoldTasks}
                  targetPatientName={
                    isForCurrentPatient
                      ? currentPatient?.name
                      : displayedOnHoldTasks[0]?.orderItem?.order?.encounter?.patient?.fullName ||
                      'Bệnh nhân'
                  }
                  isCurrentPatient={isForCurrentPatient}
                  onResolveTask={(task) => setDoctorResolvingTask(task)}
                  onActionClick={() => {
                    if (!isForCurrentPatient) {
                      const targetEncId =
                        displayedOnHoldTasks[0]?.orderItem?.order?.encounter?.encounterId ||
                        displayedOnHoldTasks[0]?.orderItem?.order?.encounter?.encounterCode;
                      if (targetEncId) {
                        handleSelectPatientId(targetEncId);
                      }
                    }
                    setActiveSubTab('test_orders');
                    setTimeout(() => {
                      const el = document.getElementById('test-order-history-section');
                      if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    }, 120);
                  }}
                  className="mb-4"
                />
              )}

              {/* Sub-tab Navigation Bar */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1.5 bg-slate-100/90 rounded-2xl border border-slate-200/80">
                {/* Tab 1: Ghi nhận Khám lâm sàng & Chẩn đoán sơ bộ (Bác sĩ Tim Mạch) */}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('clinical_exam')}
                  className={`flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeSubTab === 'clinical_exam'
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                    }`}
                >
                  <Stethoscope className="w-4 h-4 text-blue-600" />
                  <span>Khám lâm sàng</span>
                </button>

                {/* Tab 2: Chỉ định Cận lâm sàng & Tạo phiếu xét nghiệm */}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('test_orders')}
                  className={`flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeSubTab === 'test_orders'
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                    }`}
                >
                  <FlaskConical className="w-4 h-4 text-blue-600" />
                  <span>Chỉ định xét nghiệm</span>
                  {existingTestOrders.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-700 font-extrabold">
                      {existingTestOrders.length}
                    </span>
                  )}
                </button>
              </div>

              {/* Tab 2: Ghi nhận Khám lâm sàng & Chẩn đoán sơ bộ (Bác sĩ Tim Mạch) */}
              {activeSubTab === 'clinical_exam' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  {isEncounterClosed || isClinicalExamCompleted ? (
                    <>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900">
                              {isEncounterClosed
                                ? activeEncounterStatus === 'cancelled'
                                  ? 'Ca khám đã hủy'
                                  : 'Ca khám đã hoàn tất'
                                : 'Đã hoàn tất khám lâm sàng'}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {isEncounterClosed
                                ? 'Phiếu khám lâm sàng và chẩn đoán sơ bộ đã được khóa ở chế độ chỉ xem.'
                                : 'Phiếu khám và chẩn đoán sơ bộ đã khóa. Ca khám có thể chuyển sang chỉ định cận lâm sàng.'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <ClinicalExamForm
                        encounterId={activeEncounterId}
                        patientPosition={patientPosition}
                        setPatientPosition={setPatientPosition}
                        inspectionFindings={inspectionFindings}
                        setInspectionFindings={setInspectionFindings}
                        palpationFindings={palpationFindings}
                        setPalpationFindings={setPalpationFindings}
                        percussionFindings={percussionFindings}
                        setPercussionFindings={setPercussionFindings}
                        auscultationFindings={auscultationFindings}
                        setAuscultationFindings={setAuscultationFindings}
                        clinicalNotes={clinicalNotes}
                        setClinicalNotes={setClinicalNotes}
                        clinicalExamNote={auscultationFindings}
                        setClinicalExamNote={setAuscultationFindings}
                        preliminaryDiag={preliminaryDiag}
                        setPreliminaryDiag={setPreliminaryDiag}
                        onQuickDiagnosisSelect={handleQuickDiagnosisSelect}
                        examWarningMsg={examWarningMsg}
                        readOnly
                      />
                    </>
                  ) : isLockedBeforeExamStart ? (
                    <ClinicalExamForm
                      encounterId={activeEncounterId}
                      patientPosition={patientPosition}
                      setPatientPosition={setPatientPosition}
                      inspectionFindings={inspectionFindings}
                      setInspectionFindings={setInspectionFindings}
                      palpationFindings={palpationFindings}
                      setPalpationFindings={setPalpationFindings}
                      percussionFindings={percussionFindings}
                      setPercussionFindings={setPercussionFindings}
                      auscultationFindings={auscultationFindings}
                      setAuscultationFindings={setAuscultationFindings}
                      clinicalNotes={clinicalNotes}
                      setClinicalNotes={setClinicalNotes}
                      clinicalExamNote={auscultationFindings}
                      setClinicalExamNote={setAuscultationFindings}
                      preliminaryDiag={preliminaryDiag}
                      setPreliminaryDiag={setPreliminaryDiag}
                      onQuickDiagnosisSelect={handleQuickDiagnosisSelect}
                      examWarningMsg={examWarningMsg}
                      readOnly
                      readOnlyLabel={
                        activeEncounterStatus === 'arrived'
                          ? 'Chờ hoàn tất tiếp nhận'
                          : isCurrentExamPaused
                            ? 'Đang tạm dừng'
                            : isWaitingForDoctorStart
                              ? 'Chờ bắt đầu khám'
                              : 'Chờ đo sinh hiệu'
                      }
                      collapsible
                      isCollapsed={!showClinicalExamWhileWaiting}
                      onToggleCollapse={() => setShowClinicalExamWhileWaiting((prev) => !prev)}
                      subtitleOverride={
                        activeEncounterStatus === 'arrived'
                          ? 'Bệnh nhân chưa hoàn tất thủ tục tiếp nhận tại quầy lễ tân.'
                          : isCurrentExamPaused
                            ? 'Ca khám đang tạm dừng. Bấm "Tiếp tục khám" ở phần Hồ sơ bệnh nhân để ghi nhận tiếp.'
                            : isWaitingForDoctorStart
                              ? 'Vui lòng bấm "Bắt đầu khám" ở phần Hồ sơ bệnh nhân bên trái trước khi ghi nhận khám lâm sàng.'
                            : 'Đang chờ Điều dưỡng đo chỉ số sinh hiệu trước khi mở phiếu khám.'
                      }
                    />
                  ) : (
                    <ClinicalExamForm
                      encounterId={activeEncounterId}
                      patientPosition={patientPosition}
                      setPatientPosition={setPatientPosition}
                      inspectionFindings={inspectionFindings}
                      setInspectionFindings={setInspectionFindings}
                      palpationFindings={palpationFindings}
                      setPalpationFindings={setPalpationFindings}
                      percussionFindings={percussionFindings}
                      setPercussionFindings={setPercussionFindings}
                      auscultationFindings={auscultationFindings}
                      setAuscultationFindings={setAuscultationFindings}
                      clinicalNotes={clinicalNotes}
                      setClinicalNotes={setClinicalNotes}
                      clinicalExamNote={auscultationFindings}
                      setClinicalExamNote={setAuscultationFindings}
                      preliminaryDiag={preliminaryDiag}
                      setPreliminaryDiag={setPreliminaryDiag}
                      onQuickDiagnosisSelect={handleQuickDiagnosisSelect}
                      examWarningMsg={examWarningMsg}
                      onExamSaved={() => {
                        if (selectedPatientId) {
                          handleSelectPatientId(selectedPatientId, true);
                        }
                      }}
                    />
                  )}
                </div>
              )}

              {/* Tab 3: Chỉ định Cận lâm sàng & Tạo phiếu xét nghiệm + Phiếu Chỉ Định Đã Lập Của Ca Khám */}
              {activeSubTab === 'test_orders' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  {isEncounterClosed ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {activeEncounterStatus === 'cancelled'
                            ? 'Ca khám đã hủy'
                            : 'Ca khám đã hoàn tất'}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Chỉ định cận lâm sàng đã được khóa ở chế độ chỉ xem.
                        </p>
                      </div>
                    </div>
                  ) : (isLockedBeforeExamStart || !isClinicalExamCompleted) ? (
                    <TestOrderCreationCard
                      services={servicesCatalog}
                      isLoadingServices={isLoadingServices}
                      selectedTestTypeIds={selectedTestTypeIds}
                      onToggleCatalogItem={handleToggleCatalogItem}
                      totalEstimatedCost={totalEstimatedCost}
                      orderNotes={orderNotes}
                      setOrderNotes={setOrderNotes}
                      isSubmittingOrder={isSubmittingOrder}
                      submitSuccessMsg={submitSuccessMsg}
                      submitErrorMsg={submitErrorMsg}
                      onSubmitOrder={handleConfirmDiagnosis}
                      readOnly
                      readOnlyLabel={
                        activeEncounterStatus === 'arrived'
                          ? 'Chờ hoàn tất tiếp nhận'
                          : isCurrentExamPaused
                            ? 'Đang tạm dừng'
                            : isWaitingForDoctorStart
                            ? 'Chờ bắt đầu khám'
                            : isWaitingForVitals
                              ? 'Chờ đo sinh hiệu'
                              : 'Chưa hoàn tất khám lâm sàng'
                      }
                      collapsible
                      isCollapsed={!showTestOrderWhileWaiting}
                      onToggleCollapse={() => setShowTestOrderWhileWaiting((prev) => !prev)}
                      subtitleOverride={
                        activeEncounterStatus === 'arrived'
                          ? 'Bệnh nhân chưa hoàn tất thủ tục tiếp nhận tại quầy lễ tân.'
                          : isCurrentExamPaused
                            ? 'Ca khám đang tạm dừng. Bấm "Tiếp tục khám" trước khi chỉ định cận lâm sàng.'
                            : isWaitingForDoctorStart
                            ? 'Vui lòng bấm "Bắt đầu khám" ở phần Hồ sơ bệnh nhân bên trái trước khi chỉ định cận lâm sàng.'
                            : isWaitingForVitals
                              ? 'Đang chờ Điều dưỡng đo chỉ số sinh hiệu trước khi chỉ định cận lâm sàng.'
                              : 'Hãy lưu nháp nếu cần, sau đó bấm "Hoàn tất khám" ở tab Khám lâm sàng để mở bước chỉ định.'
                      }
                    />
                  ) : !hasConfirmedOrderOrResult ? (
                    <TestOrderCreationCard
                      services={servicesCatalog}
                      isLoadingServices={isLoadingServices}
                      selectedTestTypeIds={selectedTestTypeIds}
                      onToggleCatalogItem={handleToggleCatalogItem}
                      totalEstimatedCost={totalEstimatedCost}
                      orderNotes={orderNotes}
                      setOrderNotes={setOrderNotes}
                      isSubmittingOrder={isSubmittingOrder}
                      submitSuccessMsg={submitSuccessMsg}
                      submitErrorMsg={submitErrorMsg}
                      onSubmitOrder={handleConfirmDiagnosis}
                      onSkipToPrescription={() => navigateTab('prescription')}
                    />
                  ) : (
                    <>
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-emerald-900">
                              {currentWorkflowState === 'completed'
                                ? 'Bệnh nhân đã có kết quả Cận lâm sàng'
                                : 'Đã xác nhận Chỉ định Cận lâm sàng'}
                            </p>
                            <p className="text-xs text-emerald-700 mt-0.5">
                              {hasUnpaidOrder
                                ? 'Phiếu chỉ định chưa thanh toán — bác sĩ có thể thêm hoặc xóa bớt xét nghiệm trực tiếp trên phiếu hiện tại.'
                                : 'Phiếu chỉ định đã thanh toán. Nếu cần chỉ định thêm CLS sau khi có kết quả, vui lòng thực hiện ở tab Chẩn đoán bệnh.'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {canOrderAdditionalTests && (
                            <button
                              type="button"
                              disabled={allCatalogServicesOrdered}
                              title={
                                allCatalogServicesOrdered
                                  ? 'Đã chỉ định đủ tất cả dịch vụ xét nghiệm trong danh mục'
                                  : undefined
                              }
                              onClick={() => setShowAdditionalOrderForm((prev) => !prev)}
                              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200 disabled:cursor-not-allowed"
                            >
                              {showAdditionalOrderForm && !allCatalogServicesOrdered
                                ? 'Ẩn form chỉ định'
                                : '+ Thêm xét nghiệm vào phiếu'}
                            </button>
                          )}
                          {currentWorkflowState === 'completed' && (
                            <button
                              type="button"
                              onClick={() => navigateTab('icd10-diagnosis')}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              Xem kết quả
                            </button>
                          )}
                        </div>
                      </div>

                      {canOrderAdditionalTests && showAdditionalOrderForm && !allCatalogServicesOrdered && (
                        <TestOrderCreationCard
                          services={servicesCatalog}
                          isLoadingServices={isLoadingServices}
                          selectedTestTypeIds={selectedTestTypeIds}
                          onToggleCatalogItem={handleToggleCatalogItem}
                          totalEstimatedCost={totalEstimatedCost}
                          orderNotes={orderNotes}
                          setOrderNotes={setOrderNotes}
                          isSubmittingOrder={isSubmittingOrder}
                          submitSuccessMsg={submitSuccessMsg}
                          submitErrorMsg={submitErrorMsg}
                          onSubmitOrder={handleConfirmDiagnosis}
                          disabledServiceIds={existingActiveServiceIds}
                          titleOverride="Thêm xét nghiệm vào phiếu hiện tại"
                          submitButtonLabel="Thêm vào phiếu hiện tại"
                        />
                      )}
                    </>
                  )}

                  {/* Component 6: Test Order History List */}
                  <div id="test-order-history-section">
                    <TestOrderHistoryList
                      existingTestOrders={existingTestOrders}
                      isLoadingTestOrders={isLoadingTestOrders}
                      onHoldTasks={currentEncounterOnHoldTasks}
                      onRefreshOrders={() => {
                        if (activeEncounterId) {
                          void fetchEncounterTestOrders(activeEncounterId);
                        }
                        void refetchCurrentOnHoldTasks();
                        void refetchAllOnHoldTasks();
                      }}
                      cancellingItemId={cancellingItemId}
                      onCancelItem={handleCancelTestOrderItem}
                      onViewResult={() => navigateTab('icd10-diagnosis')}
                    />
                  </div>
                </div>
              )}
            </>
          </div>
        </div>
      )}

      {/* Modal Tiền sử bệnh nhân (Chronic Diseases, Cardiac History, Surgeries) */}
      <NurseMedicalHistoryModal
        isOpen={isMedicalHistoryModalOpen}
        onClose={() => setIsMedicalHistoryModalOpen(false)}
        patientRow={currentPatientAsNurseRow}
      />

      {/* Modal Dị ứng bệnh nhân (Bác sĩ có thể xem/bổ sung trong lúc khám) */}
      <Modal
        isOpen={isAllergyModalOpen}
        onClose={() => setIsAllergyModalOpen(false)}
        maxWidth="2xl"
        title={`Quản Lý Dị Ứng: ${currentPatient?.name || ''}`}
        subtitle={activeEncounterId ? `Mã ca: ${currentPatient?.encounterCode || activeEncounterId}` : undefined}
        footer={
          <button
            type="button"
            onClick={() => setIsAllergyModalOpen(false)}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer border-none transition-colors"
          >
            Đóng
          </button>
        }
      >
        {currentPatient?.patientId && (
          <EncounterDetailAllergiesTab
            patientId={currentPatient.patientId}
            patientName={currentPatient.name}
            encounterId={activeEncounterId || undefined}
            readOnly={isEncounterClosed}
            onSuccess={() => {
              const patId = currentPatient?.patientId;
              if (patId) {
                patientAllergyService.getAllergies(patId).then((list) => {
                  const arr = Array.isArray(list) ? list : [];
                  setPatientAllergiesState({ patientId: patId, list: arr });
                  if (activeEncounterId && encounterCacheRef.current[activeEncounterId]) {
                    encounterCacheRef.current[activeEncounterId].allergies = arr;
                  }
                }).catch(() => {});
              }
            }}
          />
        )}
      </Modal>

      {/* Doctor Resolve Exception Modal */}
      <ResolveExceptionModal
        isOpen={!!doctorResolvingTask}
        onClose={() => setDoctorResolvingTask(null)}
        task={doctorResolvingTask}
        onRefetchRequired={() => {
          if (activeEncounterId) {
            void fetchEncounterTestOrders(activeEncounterId);
          }
          void refetchCurrentOnHoldTasks();
          void refetchAllOnHoldTasks();
        }}
        onSuccess={() => {
          if (activeEncounterId) {
            void fetchEncounterTestOrders(activeEncounterId);
          }
          void refetchCurrentOnHoldTasks();
          void refetchAllOnHoldTasks();
        }}
      />

      {/* Modal xác nhận hủy chỉ định xét nghiệm */}
      <Modal
        isOpen={Boolean(cancelModalItem)}
        onClose={() => !cancellingItemId && setCancelModalItem(null)}
        title="Xác nhận Hủy Chỉ Định Cận Lâm Sàng"
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs text-slate-700 p-1">
          <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-rose-900">
                Xác nhận xóa chỉ định dịch vụ này khỏi phiếu?
              </p>
              <p className="text-rose-800 font-medium">
                Dịch vụ: <strong>{cancelModalItem?.testName}</strong>
              </p>
              <p className="text-[11px] text-rose-700">
                Nếu đã lập hóa đơn chờ thanh toán, hệ thống sẽ tự động hủy hóa đơn cũ và tạo lại hóa đơn mới theo danh sách dịch vụ còn lại.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">
              Lý do hủy chỉ định:
            </label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={Boolean(cancellingItemId)}
              placeholder="Nhập lý do hủy chỉ định..."
              className="w-full p-2.5 rounded-xl border border-slate-200 font-medium outline-none focus:border-rose-500 text-xs text-slate-800 transition-colors"
            />
          </div>

          {cancelErrorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              Lỗi khi hủy chỉ định: {cancelErrorMsg}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={Boolean(cancellingItemId)}
              onClick={() => setCancelModalItem(null)}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={Boolean(cancellingItemId)}
              onClick={handleConfirmCancelOrderItem}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-xl shadow-sm transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {cancellingItemId ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang xóa...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xác nhận xóa</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {emrToast && (
        <div
          className={`fixed bottom-6 right-6 z-50 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold animate-in slide-in-from-bottom-5 ${
            emrToast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{emrToast.message}</span>
        </div>
      )}
    </div>
  );
};
