import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Heart,
  Thermometer,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Table,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Activity,
  History,
  X,
} from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { Badge } from '../../../components/common/Badge';
import {
  vitalService,
  type VitalReferenceRangeResponse,
} from '../../../services/vital/vital.service';
import { encounterService, type NursePatientRow } from '../../../services/encounter/encounter.service';
import { EncounterDetailAllergiesTab } from './tabs/EncounterDetailAllergiesTab';
import { EncounterDetailMedicalHistoryTab } from './tabs/EncounterDetailMedicalHistoryTab';
import { NurseVitalHistoryModal } from './NurseVitalHistoryModal';

interface NurseVitalWorkspaceProps {
  isOpen?: boolean;
  patientRow: NursePatientRow;
  currentUserId?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (errorMsg: string) => void;
}

export const NurseVitalWorkspace: React.FC<NurseVitalWorkspaceProps> = ({
  isOpen = true,
  patientRow,
  currentUserId,
  onClose,
  onSuccess,
  onError,
}) => {
  const draftKey = patientRow.encounterId
    ? `nurse_vital_draft_${patientRow.encounterId}`
    : null;

  const readDraft = (key: string | null) => {
    if (!key) return null;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const [pulse, setPulse] = useState<number | string>(() => readDraft(draftKey)?.pulse ?? '');
  const [bpSystolic, setBpSystolic] = useState<number | string>(() => readDraft(draftKey)?.bpSystolic ?? '');
  const [bpDiastolic, setBpDiastolic] = useState<number | string>(() => readDraft(draftKey)?.bpDiastolic ?? '');
  const [temp, setTemp] = useState<number | string>(() => readDraft(draftKey)?.temp ?? '');
  const [respiratoryRate, setRespiratoryRate] = useState<number | string>(() => readDraft(draftKey)?.respiratoryRate ?? '');
  const [spo2, setSpo2] = useState<number | string>(() => readDraft(draftKey)?.spo2 ?? '');
  const [height, setHeight] = useState<number | string>(() => readDraft(draftKey)?.height ?? '');
  const [weight, setWeight] = useState<number | string>(() => readDraft(draftKey)?.weight ?? '');
  const [notes, setNotes] = useState<string>(() => readDraft(draftKey)?.notes ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [refRangesList, setRefRangesList] = useState<VitalReferenceRangeResponse[]>([]);
  const [showRefTable, setShowRefTable] = useState<boolean>(false);
  const [isLoadingRefRanges, setIsLoadingRefRanges] = useState<boolean>(false);
  const [existingSessionId, setExistingSessionId] = useState<string | null>(null);
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(Boolean(patientRow.isVitalLocked));
  const [confirmMode, setConfirmMode] = useState<'save' | 'confirm'>('confirm');
  const [allergyCount, setAllergyCount] = useState<number>(0);
  const [medicalHistoryCount, setMedicalHistoryCount] = useState<number>(0);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);

  const prevDraftKeyRef = useRef<string | null>(draftKey);

  // Nếu component không unmount mà đổi sang bệnh nhân khác thì nạp lại nháp của bệnh nhân mới
  useEffect(() => {
    if (prevDraftKeyRef.current === draftKey) return;
    prevDraftKeyRef.current = draftKey;
    const nextDraft = readDraft(draftKey);
    setPulse(nextDraft?.pulse ?? '');
    setBpSystolic(nextDraft?.bpSystolic ?? '');
    setBpDiastolic(nextDraft?.bpDiastolic ?? '');
    setTemp(nextDraft?.temp ?? '');
    setRespiratoryRate(nextDraft?.respiratoryRate ?? '');
    setSpo2(nextDraft?.spo2 ?? '');
    setHeight(nextDraft?.height ?? '');
    setWeight(nextDraft?.weight ?? '');
    setNotes(nextDraft?.notes ?? '');
  }, [draftKey]);

  // Tự động lưu nháp sinh hiệu vào sessionStorage khi đang nhập dở
  useEffect(() => {
    if (!draftKey || prevDraftKeyRef.current !== draftKey) return;
    const hasAnyValue = [
      pulse,
      bpSystolic,
      bpDiastolic,
      temp,
      respiratoryRate,
      spo2,
      height,
      weight,
      notes,
    ].some((v) => String(v).trim() !== '');

    try {
      if (!hasAnyValue) {
        sessionStorage.removeItem(draftKey);
      } else {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            pulse,
            bpSystolic,
            bpDiastolic,
            temp,
            respiratoryRate,
            spo2,
            height,
            weight,
            notes,
          })
        );
      }
    } catch {
      // Bỏ qua nếu sessionStorage đầy hoặc bị chặn
    }
  }, [draftKey, pulse, bpSystolic, bpDiastolic, temp, respiratoryRate, spo2, height, weight, notes]);

  useEffect(() => {
    setShowRefTable(false);
    setSaveError(null);
    setExistingSessionId(null);
    setIsSessionLocked(Boolean(patientRow.isVitalLocked));

    if (patientRow.encounterId) {
      vitalService
        .getLatestVitalSession(patientRow.encounterId)
        .then((session) => {
          if (session?.vitalSessionId) {
            setExistingSessionId(session.vitalSessionId);
            setIsSessionLocked(Boolean(session.isLocked || patientRow.isVitalLocked));
            const draft = readDraft(draftKey);
            const hasSavedDraft = Boolean(draft);
            if (!draft?.notes && session.notes) {
              setNotes((prev) => prev || session.notes || '');
            }
            if (!hasSavedDraft && !patientRow.vitals && Array.isArray(session.observations)) {
              const findVal = (...codes: string[]) => {
                const obs = session.observations?.find(
                  (o) =>
                    o.item?.itemCode &&
                    codes.some((c) => c.toLowerCase() === o.item?.itemCode?.toLowerCase())
                );
                return obs?.observationValue !== undefined && obs?.observationValue !== null
                  ? Number(obs.observationValue)
                  : undefined;
              };
              const p = findVal('HR', 'PULSE');
              const sys = findVal('SBP', 'BP_SYS', 'BP_SYSTOLIC');
              const dia = findVal('DBP', 'BP_DIA', 'BP_DIASTOLIC');
              const t = findVal('TEMP', 'TEMPERATURE');
              const rr = findVal('RR', 'RESP', 'RESPIRATORY_RATE');
              const sp = findVal('SPO2');
              const h = findVal('HEIGHT');
              const w = findVal('WEIGHT');
              if (p !== undefined) setPulse((prev) => (prev === '' ? p : prev));
              if (sys !== undefined) setBpSystolic((prev) => (prev === '' ? sys : prev));
              if (dia !== undefined) setBpDiastolic((prev) => (prev === '' ? dia : prev));
              if (t !== undefined) setTemp((prev) => (prev === '' ? t : prev));
              if (rr !== undefined) setRespiratoryRate((prev) => (prev === '' ? rr : prev));
              if (sp !== undefined) setSpo2((prev) => (prev === '' ? sp : prev));
              if (h !== undefined) setHeight((prev) => (prev === '' ? h : prev));
              if (w !== undefined) setWeight((prev) => (prev === '' ? w : prev));
            }
          }
        })
        .catch(() => { });
    }

    if (patientRow.patientId) {
      setIsLoadingRefRanges(true);
      vitalService
        .getVitalReferenceRanges(patientRow.patientId)
        .then((ranges) => setRefRangesList(ranges))
        .catch((err) => console.warn('Could not fetch patient reference ranges:', err))
        .finally(() => setIsLoadingRefRanges(false));
    }
  }, [patientRow.encounterId, patientRow.patientId, patientRow.vitals]);

  useEffect(() => {
    const draft = readDraft(draftKey);
    if (draft) {
      setPulse(draft.pulse ?? '');
      setBpSystolic(draft.bpSystolic ?? '');
      setBpDiastolic(draft.bpDiastolic ?? '');
      setTemp(draft.temp ?? '');
      setRespiratoryRate(draft.respiratoryRate ?? '');
      setSpo2(draft.spo2 ?? '');
      setHeight(draft.height ?? '');
      setWeight(draft.weight ?? '');
      setNotes(draft.notes ?? '');
    } else if (patientRow.vitals) {
      setPulse(patientRow.vitals.pulse ?? '');
      setBpSystolic(patientRow.vitals.bpSystolic ?? '');
      setBpDiastolic(patientRow.vitals.bpDiastolic ?? '');
      setTemp(patientRow.vitals.temp ?? '');
      setRespiratoryRate(patientRow.vitals.respiratoryRate ?? '');
      setSpo2(patientRow.vitals.spo2 ?? '');
      setHeight(patientRow.vitals.height ?? '');
      setWeight(patientRow.vitals.weight ?? '');
    } else {
      setPulse('');
      setBpSystolic('');
      setBpDiastolic('');
      setTemp('');
      setRespiratoryRate('');
      setSpo2('');
      setHeight('');
      setWeight('');
      setNotes('');
    }
  }, [patientRow, draftKey]);

  const ageNum =
    typeof patientRow.age === 'number'
      ? patientRow.age
      : parseInt(String(patientRow.age || '30').replace(/[^0-9]/g, ''), 10) || 30;

  const isPediatric = ageNum < 16;
  const isToddler = ageNum <= 5;

  const refMap = useMemo(() => {
    const map = new Map<string, VitalReferenceRangeResponse>();
    refRangesList.forEach((r) => {
      map.set(r.itemCode.toUpperCase(), r);
    });
    return map;
  }, [refRangesList]);

  const numHeight = typeof height === 'number' ? height : parseFloat(height) || 0;
  const numWeight = typeof weight === 'number' ? weight : parseFloat(weight) || 0;
  const currentBmi =
    numHeight > 0 && numWeight > 0
      ? parseFloat((numWeight / ((numHeight / 100) * (numHeight / 100))).toFixed(1))
      : 0;

  const numBpSys = typeof bpSystolic === 'number' ? bpSystolic : parseFloat(bpSystolic) || 0;
  const numBpDia = typeof bpDiastolic === 'number' ? bpDiastolic : parseFloat(bpDiastolic) || 0;
  const numPulse = typeof pulse === 'number' ? pulse : parseFloat(pulse) || 0;
  const numTemp = typeof temp === 'number' ? temp : parseFloat(temp) || 0;
  const numSpo2 = typeof spo2 === 'number' ? spo2 : parseFloat(spo2) || 0;
  const numResp = typeof respiratoryRate === 'number' ? respiratoryRate : parseFloat(respiratoryRate) || 0;

  const sbpRef = refMap.get('SBP') || refMap.get('BP_SYS') || null;
  const dbpRef = refMap.get('DBP') || refMap.get('BP_DIA') || null;
  const hrRef = refMap.get('HR') || refMap.get('PULSE') || null;
  const tempRef = refMap.get('TEMP') || refMap.get('TEMPERATURE') || null;
  const spo2Ref = refMap.get('SPO2') || null;
  const rrRef = refMap.get('RR') || refMap.get('RESP') || null;
  const bmiRef = refMap.get('BMI') || null;

  const isBpSysAbnormal = Boolean(sbpRef) && numBpSys > 0 && (numBpSys < sbpRef!.minNormal || numBpSys > sbpRef!.maxNormal);
  const isBpDiaAbnormal = Boolean(dbpRef) && numBpDia > 0 && (numBpDia < dbpRef!.minNormal || numBpDia > dbpRef!.maxNormal);
  const isPulseAbnormal = Boolean(hrRef) && numPulse > 0 && (numPulse < hrRef!.minNormal || numPulse > hrRef!.maxNormal);
  const isTempAbnormal = Boolean(tempRef) && numTemp > 0 && (numTemp < tempRef!.minNormal || numTemp > tempRef!.maxNormal);
  const isSpo2Abnormal = Boolean(spo2Ref) && numSpo2 > 0 && (numSpo2 < spo2Ref!.minNormal || numSpo2 > spo2Ref!.maxNormal);
  const isRespAbnormal = Boolean(rrRef) && numResp > 0 && (numResp < rrRef!.minNormal || numResp > rrRef!.maxNormal);

  const isFormAbnormal =
    isBpSysAbnormal ||
    isBpDiaAbnormal ||
    isPulseAbnormal ||
    isTempAbnormal ||
    isSpo2Abnormal ||
    isRespAbnormal;

  const missingVitalFields = [
    ...(numBpSys <= 0 ? ['HA Tâm Thu'] : []),
    ...(numBpDia <= 0 ? ['HA Tâm Trương'] : []),
    ...(numPulse <= 0 ? ['Mạch'] : []),
    ...(numTemp <= 0 ? ['Nhiệt độ'] : []),
    ...(numSpo2 <= 0 ? ['SpO2'] : []),
    ...(numResp <= 0 ? ['Nhịp thở'] : []),
    ...(numHeight <= 0 ? ['Chiều cao'] : []),
    ...(numWeight <= 0 ? ['Cân nặng'] : []),
  ];

  const isLocked =
    isSessionLocked ||
    Boolean(
      patientRow.encounterStatus &&
      [
        'waiting_for_doctor',
        'in_progress',
        'awaiting_diagnostics',
        'diagnostics_in_progress',
        'awaiting_review',
        'finished',
        'cancelled',
      ].includes(patientRow.encounterStatus)
    );

  const handleRequestSaveVitals = (mode: 'save' | 'confirm') => {
    if (isLocked) return;
    if (missingVitalFields.length > 0) {
      setSaveError(
        `Vui lòng nhập đầy đủ tất cả chỉ số sinh hiệu bắt buộc trước khi ${mode === 'confirm' ? 'xác nhận hoàn thành' : 'lưu'} (còn thiếu: ${missingVitalFields.join(', ')}).`
      );
      return;
    }
    setSaveError(null);
    setConfirmMode(mode);
    setShowConfirmModal(true);
  };

  const executeSaveVitals = async () => {
    try {
      setSaveError(null);
      setIsSubmitting(true);
      const recordedByUserId = currentUserId || '00000000-0000-0000-0000-000000000000';

      const vitalsPayload = {
        pulse: numPulse > 0 ? numPulse : undefined,
        systolicBp: numBpSys > 0 ? numBpSys : undefined,
        diastolicBp: numBpDia > 0 ? numBpDia : undefined,
        temperature: numTemp > 0 ? numTemp : undefined,
        respiratoryRate: numResp > 0 ? numResp : undefined,
        spo2: numSpo2 > 0 ? numSpo2 : undefined,
        height: numHeight > 0 ? numHeight : undefined,
        weight: numWeight > 0 ? numWeight : undefined,
        notes: notes.trim() || undefined,
      };

      let savedSessionId = existingSessionId;
      if (confirmMode === 'save' || !existingSessionId) {
        const created = await vitalService.recordVitalSigns({
          encounterId: patientRow.encounterId,
          patientId: patientRow.patientId,
          recordedByUserId,
          ...vitalsPayload,
        });
        savedSessionId = created.vitalSessionId;
        setExistingSessionId(savedSessionId);
      } else {
        const updated = await vitalService.updateVitalSession(existingSessionId, {
          ...vitalsPayload,
          measuredAt: new Date().toISOString(),
        });
        savedSessionId = updated.vitalSessionId;
      }

      if (confirmMode === 'confirm' && savedSessionId) {
        const confirmed = await vitalService.confirmVitalSession(
          savedSessionId,
          patientRow.triageStatus !== 'done' ? patientRow.queueEntryId : undefined,
        );
        setIsSessionLocked(Boolean(confirmed.isLocked ?? true));

        let routeMsg = '';
        try {
          const routeResult = await encounterService.routeDoctor(patientRow.encounterId);
          if (routeResult?.doctor?.fullName) {
            routeMsg = ` & Điều phối vào phòng Bác sĩ ${routeResult.doctor.fullName}`;
          }
        } catch {
          // Bỏ qua nếu đã phân bổ bác sĩ trước đó
        }

        if (draftKey) {
          try {
            sessionStorage.removeItem(draftKey);
          } catch {
            // ignore
          }
        }

        setShowConfirmModal(false);
        onSuccess(
          `Đã xác nhận hoàn thành & khóa sinh hiệu cho bệnh nhân ${patientRow.name}${routeMsg}!`,
        );
        onClose();
        return;
      }

      if (draftKey) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }

      setShowConfirmModal(false);
      onSuccess(
        existingSessionId
          ? `Đã cập nhật chỉ số sinh hiệu cho bệnh nhân ${patientRow.name} (chưa khóa — vẫn có thể chỉnh sửa).`
          : `Đã lưu chỉ số sinh hiệu cho bệnh nhân ${patientRow.name} (chưa khóa — vẫn có thể chỉnh sửa).`,
      );
    } catch (err: any) {
      console.error('Lỗi khi lưu sinh hiệu mới:', err);
      const rawMsg = err?.data?.message || err?.message || '';
      const status = err?.status || err?.statusCode || err?.data?.statusCode;
      const errorMsg =
        status === 403 || rawMsg.includes('Yêu cầu quyền:')
          ? 'Tài khoản hiện tại chưa được cấp quyền lưu chỉ số sinh hiệu. Vui lòng liên hệ Quản trị viên để được phân quyền.'
          : rawMsg || 'Không thể lưu phiên sinh hiệu mới. Vui lòng kiểm tra lại.';
      setSaveError(errorMsg);
      setShowConfirmModal(false);
      onError(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderSourceReference = (source?: string | null) => {
    if (!source) return <span className="text-slate-400 italic">Chuẩn Bộ Y Tế</span>;
    const urlRegex = /\((https?:\/\/[^\s)]+)\)/i;
    const match = source.match(urlRegex);
    if (match) {
      const url = match[1];
      const textWithoutUrl = source.replace(urlRegex, '').trim();
      return (
        <div className="space-y-1">
          <p className="text-slate-700 font-medium text-[11px] leading-relaxed">{textWithoutUrl}</p>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] text-blue-600 hover:text-blue-800 hover:underline font-bold"
            title={url}
          >
            <span>Tài liệu tham chiếu gốc</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      );
    }
    return <p className="text-slate-600 text-[11px] leading-relaxed">{source}</p>;
  };

  const handleSafeClose = () => {
    if (isSubmitting || showConfirmModal || isHistoryModalOpen) return;
    onClose();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleSafeClose}
        maxWidth="6xl"
        title={
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-5 h-5 text-blue-600 shrink-0" />
            <span>Đo Chỉ Số Sinh Hiệu</span>
            {patientRow.queueOrder !== undefined && (
              <span className="px-2 py-0.5 rounded-lg bg-blue-600 text-white font-mono text-xs font-black">
                #{String(patientRow.queueOrder).padStart(2, '0')}
              </span>
            )}
            <span className="text-slate-900 font-extrabold">{patientRow.name}</span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-bold">
              {patientRow.encounterCode}
            </span>
          </div>
        }
        subtitle={`${patientRow.age !== '---' ? `${patientRow.age} tuổi` : 'Chưa có năm sinh'} • ${patientRow.gender} • SĐT: ${patientRow.phone} • ${patientRow.doctorName || 'Bác sĩ trực'}`}
        footer={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
            <div className="flex-1 min-w-0">
              {saveError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="font-medium leading-snug">{saveError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSaveError(null)}
                    className="text-rose-400 hover:text-rose-700 cursor-pointer border-none bg-transparent p-0.5 shrink-0"
                    aria-label="Đóng cảnh báo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 shrink-0">
              {isLocked ? (
                <span className="px-4 py-2.5 bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Đã xác nhận</span>
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleRequestSaveVitals('save')}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 text-blue-700 border border-blue-300 font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    <span>{existingSessionId ? 'Cập Nhật Sinh Hiệu' : 'Lưu Sinh Hiệu'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRequestSaveVitals('confirm')}
                    disabled={isSubmitting}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer border-none shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Xác Nhận Hoàn Thành &amp; Chuyển Bác Sĩ</span>
                  </button>
                </>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Lý do tiếp đón & nút Lịch sử đo */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {patientRow.chiefComplaint ? (
              <div className="flex-1 p-3 bg-amber-50/90 border border-amber-200/90 rounded-xl flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-0.5">
                  <span className="font-bold text-amber-900 block">Lý do tiếp đón &amp; Triệu chứng ban đầu:</span>
                  <p className="text-slate-800 font-medium">
                    <span className="font-bold text-slate-700">Lý do:</span>{' '}
                    {patientRow.chiefComplaint.reasonForVisit || 'Khám tổng quát'}
                    {patientRow.chiefComplaint.symptoms && (
                      <>
                        {' '}• <span className="font-bold text-slate-700">Triệu chứng:</span>{' '}
                        {patientRow.chiefComplaint.symptoms}
                      </>
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 font-medium">
                Nhập chỉ số sinh hiệu, dị ứng và tiền sử bệnh của bệnh nhân trước khi lưu đồng bộ cho bác sĩ.
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(true)}
              title="Xem lịch sử các lần đo sinh hiệu"
              className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <History className="w-4 h-4 text-blue-600" />
              <span>Lịch sử đo</span>
            </button>
          </div>

          {/* Khối 1: Đo Chỉ Số Sinh Hiệu */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                <span>1. Ghi Nhận Chỉ Số Sinh Hiệu</span>
              </h3>
              {isLocked && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Đã xác nhận</span>
                </span>
              )}
            </div>

            {isFormAbnormal && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-bold flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>
                  {isPediatric
                    ? 'CẢNH BÁO SỚM (NHI KHOA): Có chỉ số sinh hiệu ngoài khoảng tham chiếu an toàn theo độ tuổi của trẻ'
                    : 'CẢNH BÁO SỚM: Có chỉ số sinh hiệu vượt ngưỡng tham chiếu an toàn chuẩn'}
                </span>
              </div>
            )}

            <fieldset disabled={isLocked} className="space-y-4 border-0 p-0 m-0 disabled:opacity-80">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">HA Tâm Thu (mmHg) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={bpSystolic}
                    onChange={(e) => setBpSystolic(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isBpSysAbnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder={isToddler ? '95' : isPediatric ? '105' : '115'}
                  />
                  <span className="text-[10px] text-slate-400">
                    {sbpRef
                      ? `Chuẩn: ${sbpRef.minNormal} - ${sbpRef.maxNormal} ${sbpRef.unit || 'mmHg'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">HA Tâm Trương (mmHg) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={bpDiastolic}
                    onChange={(e) => setBpDiastolic(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isBpDiaAbnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder={isToddler ? '60' : isPediatric ? '70' : '75'}
                  />
                  <span className="text-[10px] text-slate-400">
                    {dbpRef
                      ? `Chuẩn: ${dbpRef.minNormal} - ${dbpRef.maxNormal} ${dbpRef.unit || 'mmHg'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-rose-500" />
                    Mạch (lần/phút) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    value={pulse}
                    onChange={(e) => setPulse(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isPulseAbnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder={isToddler ? '100' : isPediatric ? '90' : '80'}
                  />
                  <span className="text-[10px] text-slate-400">
                    {hrRef
                      ? `Chuẩn: ${hrRef.minNormal} - ${hrRef.maxNormal} ${hrRef.unit || 'lần/phút'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 flex items-center gap-1">
                    <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                    Nhiệt độ (°C) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={temp}
                    onChange={(e) => setTemp(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isTempAbnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder="37.0"
                  />
                  <span className="text-[10px] text-slate-400">
                    {tempRef
                      ? `Chuẩn: ${tempRef.minNormal} - ${tempRef.maxNormal} ${tempRef.unit || '°C'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">SpO2 (%) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={spo2}
                    onChange={(e) => setSpo2(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isSpo2Abnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder="98"
                  />
                  <span className="text-[10px] text-slate-400">
                    {spo2Ref
                      ? `Chuẩn: ${spo2Ref.minNormal} - ${spo2Ref.maxNormal} ${spo2Ref.unit || '%'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">Nhịp thở (lần/phút) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={respiratoryRate}
                    onChange={(e) => setRespiratoryRate(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border font-extrabold text-sm outline-none ${isRespAbnormal
                        ? 'border-rose-400 bg-rose-50 text-rose-800 focus:border-rose-600'
                        : 'border-slate-200 focus:border-blue-600'
                      }`}
                    placeholder={isToddler ? '24' : isPediatric ? '20' : '18'}
                  />
                  <span className="text-[10px] text-slate-400">
                    {rrRef
                      ? `Chuẩn: ${rrRef.minNormal} - ${rrRef.maxNormal} ${rrRef.unit || 'lần/phút'}`
                      : isLoadingRefRanges
                        ? 'Đang tải ngưỡng chuẩn...'
                        : 'Chưa có ngưỡng chuẩn'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">Chiều cao (cm) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-sm outline-none focus:border-blue-600"
                    placeholder={isToddler ? '95' : isPediatric ? '135' : '165'}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-slate-700">Cân nặng (kg) <span className="text-rose-500">*</span></label>
                  <input
                    type="number"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 font-bold text-sm outline-none focus:border-blue-600"
                    placeholder={isToddler ? '14' : isPediatric ? '32' : '60'}
                  />
                </div>

                <div className="bg-blue-50/90 p-3 rounded-xl border border-blue-200 flex flex-col justify-between col-span-2 sm:col-span-1">
                  <div>
                    <span className="text-[10px] text-blue-700 font-extrabold uppercase block">Tự động tính BMI</span>
                    <span className="text-xl font-black text-blue-900">{currentBmi > 0 ? currentBmi : '--'}</span>
                  </div>
                  {currentBmi > 0 ? (
                    <Badge
                      variant={
                        currentBmi >= (bmiRef?.maxNormal || 25)
                          ? 'warning'
                          : currentBmi < (bmiRef?.minNormal || 18.5)
                            ? 'neutral'
                            : 'normal'
                      }
                      size="sm"
                    >
                      {currentBmi >= (bmiRef?.maxNormal || 25)
                        ? 'Thừa cân'
                        : currentBmi < (bmiRef?.minNormal || 18.5)
                          ? 'Gầy'
                          : 'Bình thường'}
                    </Badge>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-medium">Nhập chiều cao & cân nặng</span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Ghi chú quan sát lâm sàng <span className="font-normal text-slate-500">(nếu không có thì để trống)</span>
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  maxLength={255}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs outline-none focus:border-blue-600 resize-none"
                  placeholder="Ví dụ: Bệnh nhân tỉnh táo, tiếp xúc tốt, có dấu hiệu mệt mỏi nhẹ..."
                />
              </div>
            </fieldset>

            {/* Bảng Dải Tham Chiếu */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50">
              <button
                type="button"
                onClick={() => setShowRefTable(!showRefTable)}
                className="w-full p-3 bg-slate-100 hover:bg-slate-200/80 flex items-center justify-between font-bold text-slate-700 text-xs transition-colors border-none cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Table className="w-4 h-4 text-blue-600" />
                  <span>Bảng Ngưỡng Sinh Hiệu Chuẩn</span>
                  {refRangesList.length > 0 && (
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 font-extrabold text-[10px] rounded-full">
                      {refRangesList.length} chỉ số
                    </span>
                  )}
                </div>
                {showRefTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showRefTable && (
                <div className="p-3 space-y-2 bg-white border-t border-slate-200">
                  {isLoadingRefRanges ? (
                    <div className="flex items-center justify-center py-4 gap-2 text-slate-500 font-medium">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Đang tải dải tham chiếu theo độ tuổi bệnh nhân...</span>
                    </div>
                  ) : refRangesList.length === 0 ? (
                    <p className="text-slate-400 text-[11px] italic py-2 text-center">
                      Chưa có khoảng tham chiếu cấu hình cho độ tuổi này.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200/90 shadow-2xs">
                      <table className="w-full text-left border-collapse text-xs min-w-[660px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/90 text-slate-700 font-bold text-xs">
                            <th className="py-2.5 px-3.5 w-[24%]">Chỉ số sinh hiệu</th>
                            <th className="py-2.5 px-3.5 w-[20%]">Khoảng chuẩn tham chiếu</th>
                            <th className="py-2.5 px-3.5 w-[28%]">Trạng thái giá trị nhập</th>
                            <th className="py-2.5 px-3.5 w-[28%]">Nguồn chuẩn y tế</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {refRangesList.map((row) => {
                            let val: number | null = null;
                            const code = row.itemCode.toUpperCase();
                            if ((code === 'SBP' || code === 'BP_SYS') && numBpSys > 0) val = numBpSys;
                            else if ((code === 'DBP' || code === 'BP_DIA') && numBpDia > 0) val = numBpDia;
                            else if ((code === 'HR' || code === 'PULSE') && numPulse > 0) val = numPulse;
                            else if (code === 'TEMP' && numTemp > 0) val = numTemp;
                            else if ((code === 'RR' || code === 'RESP') && numResp > 0) val = numResp;
                            else if (code === 'SPO2' && numSpo2 > 0) val = numSpo2;
                            else if (code === 'HEIGHT' && numHeight > 0) val = numHeight;
                            else if (code === 'WEIGHT' && numWeight > 0) val = numWeight;
                            else if (code === 'BMI' && currentBmi > 0) val = currentBmi;

                            const isAbn = val !== null && (val < row.minNormal || val > row.maxNormal);

                            return (
                              <tr key={row.itemCode} className={isAbn ? 'bg-rose-50/50' : ''}>
                                <td className="py-2.5 px-3.5 font-bold text-slate-900">
                                  <span>{row.itemName}</span>{' '}
                                  <span className="text-[10px] text-slate-400 font-mono font-normal">({row.itemCode})</span>
                                </td>
                                <td className="py-2.5 px-3.5 font-extrabold text-emerald-700 whitespace-nowrap">
                                  {row.minNormal} - {row.maxNormal}{' '}
                                  <span className="text-[11px] font-normal text-slate-500">{row.unit}</span>
                                </td>
                                <td className="py-2.5 px-3.5">
                                  {val === null ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-500">
                                      Chưa nhập
                                    </span>
                                  ) : isAbn ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                                      <span>Bất thường ({val} {row.unit})</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                      <span>Bình thường ({val} {row.unit})</span>
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3.5">{renderSourceReference(row.sourceReference)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Khối 2 & 3: Ghi nhận Dị ứng & Tiền sử bệnh */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3 h-full flex flex-col">
              <div className="border-b border-slate-100 pb-3 space-y-1">
                <h3 className="text-sm font-extrabold text-rose-900 flex items-center gap-2 flex-wrap">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>2. Ghi Nhận Dị Ứng</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    Không bắt buộc
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  Mục này không bắt buộc nhập — có thể bỏ qua nếu bệnh nhân chưa từng ghi nhận dị ứng.
                </p>
              </div>
              <div className="flex-1">
                <EncounterDetailAllergiesTab
                  patientId={patientRow.patientId}
                  patientName={patientRow.name}
                  encounterId={patientRow.encounterId}
                  onSuccess={onSuccess}
                  onError={onError}
                  requireConfirmation
                  onCountChange={setAllergyCount}
                  readOnly={isLocked}
                />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3 h-full flex flex-col">
              <div className="border-b border-slate-100 pb-3 space-y-1">
                <h3 className="text-sm font-extrabold text-indigo-900 flex items-center gap-2 flex-wrap">
                  <History className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>3. Ghi Nhận Tiền Sử Bệnh & Triệu Chứng</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    Không bắt buộc
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  Mục này không bắt buộc nhập — có thể bỏ qua nếu bệnh nhân không có tiền sử bệnh lý cần ghi nhận.
                </p>
              </div>
              <div className="flex-1">
                <EncounterDetailMedicalHistoryTab
                  patientId={patientRow.patientId}
                  patientName={patientRow.name}
                  encounterId={patientRow.encounterId}
                  onSuccess={onSuccess}
                  onError={onError}
                  requireConfirmation
                  onCountChange={setMedicalHistoryCount}
                  readOnly={isLocked}
                />
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal xác nhận lưu sinh hiệu */}
      <Modal
        isOpen={showConfirmModal}
        onClose={() => !isSubmitting && setShowConfirmModal(false)}
        maxWidth="md"
        title={
          confirmMode === 'confirm'
            ? 'Xác Nhận Hoàn Thành & Khóa Sinh Hiệu'
            : existingSessionId
              ? 'Xác Nhận Cập Nhật Sinh Hiệu'
              : 'Xác Nhận Lưu Chỉ Số Sinh Hiệu'
        }
        subtitle={`Bệnh nhân: ${patientRow.name} (${patientRow.encounterCode})`}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setShowConfirmModal(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer border-none"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={executeSaveVitals}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{confirmMode === 'confirm' ? 'Xác nhận & Khóa' : 'Xác nhận lưu'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs text-slate-700">
          <p className="font-medium text-slate-600">
            {confirmMode === 'confirm'
              ? 'Sau khi xác nhận hoàn thành, sinh hiệu cùng dị ứng và tiền sử bệnh phía điều dưỡng sẽ bị KHÓA chỉnh sửa và chuyển hồ sơ sang Bác sĩ:'
              : 'Vui lòng kiểm tra lại các chỉ số sinh hiệu trước khi lưu (bạn vẫn có thể chỉnh sửa trước khi bấm Xác nhận hoàn thành):'}
          </p>
          <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div><span className="text-slate-500">Huyết áp:</span> <strong>{numBpSys > 0 || numBpDia > 0 ? `${numBpSys || '--'}/${numBpDia || '--'} mmHg` : '---'}</strong></div>
            <div><span className="text-slate-500">Mạch:</span> <strong>{numPulse > 0 ? `${numPulse} bpm` : '---'}</strong></div>
            <div><span className="text-slate-500">Nhiệt độ:</span> <strong>{numTemp > 0 ? `${numTemp} °C` : '---'}</strong></div>
            <div><span className="text-slate-500">SpO2:</span> <strong>{numSpo2 > 0 ? `${numSpo2}%` : '---'}</strong></div>
            <div><span className="text-slate-500">Nhịp thở:</span> <strong>{numResp > 0 ? `${numResp} l/p` : '---'}</strong></div>
            <div><span className="text-slate-500">BMI:</span> <strong>{currentBmi > 0 ? currentBmi : '---'}</strong></div>
          </div>
          {isFormAbnormal && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Lưu ý: Có chỉ số nằm ngoài ngưỡng bình thường.</span>
            </div>
          )}
          {(allergyCount === 0 || medicalHistoryCount === 0) && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Chưa ghi nhận{' '}
                  {[
                    ...(allergyCount === 0 ? ['Dị ứng'] : []),
                    ...(medicalHistoryCount === 0 ? ['Tiền sử bệnh'] : []),
                  ].join(' và ')}
                </span>
              </div>
              <p className="text-[11px] font-medium text-amber-700 pl-5">
                Nếu bệnh nhân có tiền sử liên quan, vui lòng bấm <strong>Hủy</strong> để ghi nhận trước khi lưu sinh hiệu. Nếu không có, bạn có thể bấm <strong>Xác nhận lưu</strong>.
              </p>
            </div>
          )}
        </div>
      </Modal>

      <NurseVitalHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        patientRow={patientRow}
      />
    </>
  );
};
