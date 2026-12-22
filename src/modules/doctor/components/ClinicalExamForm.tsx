import React, { useState, useEffect } from 'react';
import {
  Stethoscope,
  Sparkles,
  Check,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
  UserCheck,
  Search,
  ArrowRight,
  Lock,
  ChevronDown,
  ChevronUp,
  Star,
  Trash2,
} from 'lucide-react';
import { CardiacExamBodyMap } from './CardiacExamBodyMap';
import {
  EXAM_STEPS,
  getSitesByStep,
  parseStepFindings,
} from './cardiacExamConfig';
import {
  clinicalExamService,
  initialDiagnosisService,
  extractPrimaryInitialDiagnosisText,
} from '../../../services/doctor';
import { icd10Service } from '../../../services/icd10/icd10.service';
import { Modal } from '../../../components/common/Modal';

export interface DynamicAiDiagnosis {
  id: string;
  icd10Code: string;
  diseaseName: string;
  confidenceScore: number;
  rationale: string;
}

interface DraftInitialDiagnosis {
  diagnosisId?: string;
  icd10Code: string;
  diagnosisName: string;
  isPrimary: boolean;
}

interface ClinicalExamFormProps {
  encounterId?: string;
  // Các trường khám thực thể đầy đủ theo chuẩn Backend SE02
  patientPosition?: string;
  setPatientPosition?: (val: string) => void;
  inspectionFindings?: string;
  setInspectionFindings?: (val: string) => void;
  palpationFindings?: string;
  setPalpationFindings?: (val: string) => void;
  percussionFindings?: string;
  setPercussionFindings?: (val: string) => void;
  auscultationFindings?: string;
  setAuscultationFindings?: (val: string) => void;
  clinicalNotes?: string;
  setClinicalNotes?: (val: string) => void;

  // Tương thích ngược
  clinicalExamNote?: string;
  setClinicalExamNote?: (val: string) => void;

  // Chẩn đoán sơ bộ
  preliminaryDiag: string;
  setPreliminaryDiag: (val: string) => void;
  onQuickDiagnosisSelect: (diagText: string, icd10Code?: string) => void;
  examWarningMsg?: string | null;
  readOnly?: boolean;
  readOnlyLabel?: string;
  collapsible?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  subtitleOverride?: string;
  onExamSaved?: () => void;
}

export const ClinicalExamForm: React.FC<ClinicalExamFormProps> = ({
  encounterId,
  patientPosition = '',
  setPatientPosition,
  inspectionFindings = '',
  setInspectionFindings,
  palpationFindings = '',
  setPalpationFindings,
  percussionFindings = '',
  setPercussionFindings,
  auscultationFindings = '',
  setAuscultationFindings,
  clinicalNotes = '',
  setClinicalNotes,
  clinicalExamNote = '',
  setClinicalExamNote,
  preliminaryDiag,
  setPreliminaryDiag,
  onQuickDiagnosisSelect,
  examWarningMsg,
  readOnly = false,
  readOnlyLabel = 'Chỉ xem (Ca đã hoàn tất)',
  collapsible = false,
  isCollapsed = false,
  onToggleCollapse,
  subtitleOverride,
  onExamSaved,
}) => {
  const [isSavingExam, setIsSavingExam] = useState(false);
  const [isCompletingExam, setIsCompletingExam] = useState(false);
  const [showCompleteConfirmModal, setShowCompleteConfirmModal] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [icd10Search, setIcd10Search] = useState('');
  const [icd10Results, setIcd10Results] = useState<Array<{ code: string; name: string }>>([]);
  const [isSearchingIcd, setIsSearchingIcd] = useState(false);
  const [initialDiagnoses, setInitialDiagnoses] = useState<DraftInitialDiagnosis[]>([]);
  const [deletedDiagnosisIds, setDeletedDiagnosisIds] = useState<string[]>([]);
  const [savedPrimaryId, setSavedPrimaryId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!encounterId) {
      setInitialDiagnoses([]);
      setDeletedDiagnosisIds([]);
      setSavedPrimaryId(null);
      return;
    }

    initialDiagnosisService
      .getByEncounterId(encounterId, { diagnosisType: 'initial' })
      .then((list) => {
        if (!active) return;
        const initialOnly = (Array.isArray(list) ? list : []).filter(
          (d) => d.diagnosisType === 'initial'
        );
        const mapped: DraftInitialDiagnosis[] = initialOnly.map((d) => ({
          diagnosisId: d.diagnosisId,
          icd10Code: d.icd10Code,
          diagnosisName:
            d.diagnosisName?.trim() ||
            d.icd10?.descriptionVi?.trim() ||
            d.icd10?.icd10Name?.trim() ||
            d.icd10Code,
          isPrimary: Boolean(d.isPrimary),
        }));
        if (mapped.length > 0 && !mapped.some((d) => d.isPrimary)) {
          mapped[0].isPrimary = true;
        }
        setInitialDiagnoses(mapped);
        setDeletedDiagnosisIds([]);
        setSavedPrimaryId(mapped.find((d) => d.isPrimary)?.diagnosisId || null);
      })
      .catch(() => {
        if (!active) return;
        setInitialDiagnoses([]);
        setDeletedDiagnosisIds([]);
        setSavedPrimaryId(null);
      });

    return () => {
      active = false;
    };
  }, [encounterId]);

  useEffect(() => {
    const keyword = icd10Search.trim();
    if (!keyword) {
      setIcd10Results([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearchingIcd(true);
        const apiResults = await icd10Service.searchIcd10({ search: keyword, limit: 20 });
        setIcd10Results(
          (apiResults || []).map((r) => ({
            code: r.icd10Code,
            name: r.icd10NameVi || r.icd10Name,
          }))
        );
      } catch (err) {
        console.warn('Lỗi tra cứu ICD-10 (Chẩn đoán sơ bộ):', err);
        setIcd10Results([]);
      } finally {
        setIsSearchingIcd(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [icd10Search]);

  const syncPrimaryText = (list: DraftInitialDiagnosis[]) => {
    const primary = list.find((d) => d.isPrimary) || list[0];
    if (primary) {
      onQuickDiagnosisSelect(primary.diagnosisName, primary.icd10Code);
    } else {
      setPreliminaryDiag('');
    }
  };

  const handleSelectInitialIcd = (item: { code: string; name: string }) => {
    const exists = initialDiagnoses.some(
      (d) => d.icd10Code.toUpperCase() === item.code.toUpperCase()
    );
    if (!exists) {
      const next: DraftInitialDiagnosis[] = [
        ...initialDiagnoses,
        {
          icd10Code: item.code,
          diagnosisName: item.name,
          isPrimary: initialDiagnoses.length === 0,
        },
      ];
      setInitialDiagnoses(next);
      syncPrimaryText(next);
    }
    setIcd10Search('');
    setIcd10Results([]);
  };

  const handleSetPrimaryDiagnosis = (icd10Code: string) => {
    if (readOnly) return;
    const next = initialDiagnoses.map((d) => ({
      ...d,
      isPrimary: d.icd10Code.toUpperCase() === icd10Code.toUpperCase(),
    }));
    setInitialDiagnoses(next);
    syncPrimaryText(next);
  };

  const handleRemoveDiagnosis = (target: DraftInitialDiagnosis) => {
    if (readOnly) return;
    const remaining = initialDiagnoses.filter(
      (d) => d.icd10Code.toUpperCase() !== target.icd10Code.toUpperCase()
    );
    if (target.diagnosisId) {
      setDeletedDiagnosisIds((prev) =>
        prev.includes(target.diagnosisId!) ? prev : [...prev, target.diagnosisId!]
      );
    }
    if (remaining.length > 0 && !remaining.some((d) => d.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    setInitialDiagnoses(remaining);
    syncPrimaryText(remaining);
  };

  // Đồng bộ giá trị khám nghe (auscultationFindings ưu tiên, fallback clinicalExamNote)
  const currentAuscultation = auscultationFindings || clinicalExamNote || '';
  const updateAuscultation = (val: string) => {
    if (setAuscultationFindings) setAuscultationFindings(val);
    if (setClinicalExamNote) setClinicalExamNote(val);
  };

  const getMissingExamFields = () => {
    const missingErrors: string[] = [];
    if (!patientPosition.trim()) {
      missingErrors.push('Tư thế người bệnh khi khám');
    }

    const stepInputs = {
      inspection: inspectionFindings,
      palpation: palpationFindings,
      percussion: percussionFindings,
      auscultation: currentAuscultation,
    } as const;

    for (const stepMeta of EXAM_STEPS) {
      const sites = getSitesByStep(stepMeta.id);
      const { findings } = parseStepFindings(stepMeta.id, stepInputs[stepMeta.id]);
      const recordedIds = new Set(findings.map((f) => f.siteId));
      const missingSites = sites.filter((s) => !recordedIds.has(s.id)).map((s) => s.label);

      if (missingSites.length > 0) {
        missingErrors.push(`${stepMeta.label} (thiếu: ${missingSites.join(', ')})`);
      }

    }

    if (!clinicalNotes.trim()) {
      missingErrors.push('Tóm tắt diễn tiến & Nhận định lâm sàng');
    }

    if (initialDiagnoses.length === 0 && !preliminaryDiag.trim()) {
      missingErrors.push('Chẩn đoán sơ bộ của Bác sĩ');
    }
    return missingErrors;
  };

  const handleSaveOnlyClinicalExam = async () => {
    if (!encounterId) return false;
    const hasExamFields = Boolean(
      patientPosition.trim() ||
      inspectionFindings.trim() ||
      palpationFindings.trim() ||
      percussionFindings.trim() ||
      currentAuscultation.trim() ||
      clinicalNotes.trim()
    );
    const hasInitialDiagnosis = initialDiagnoses.length > 0 || Boolean(preliminaryDiag.trim());

    if (!hasExamFields && !hasInitialDiagnosis) {
      setSaveErrorMsg('Vui lòng nhập ít nhất một nội dung khám (tư thế, nhìn, sờ, gõ, nghe, nhận định hoặc chẩn đoán sơ bộ).');
      return false;
    }

    setIsSavingExam(true);
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);
    try {
      // 1. Lưu Mục 1–3 vào bảng clinical_examinations
      if (hasExamFields) {
        await clinicalExamService.upsertClinicalExamination(encounterId, {
          patientPosition: patientPosition.trim() || undefined,
          inspectionFindings: inspectionFindings.trim() || undefined,
          palpationFindings: palpationFindings.trim() || undefined,
          percussionFindings: percussionFindings.trim() || undefined,
          auscultationFindings: currentAuscultation.trim() || undefined,
          clinicalNotes: clinicalNotes.trim() || undefined,
        });
      }

      // 2. Đồng bộ nhiều Chẩn đoán sơ bộ (diagnosisType === 'initial') & chọn Sơ bộ chính (isPrimary)
      if (initialDiagnoses.length > 0) {
        for (const delId of deletedDiagnosisIds) {
          await initialDiagnosisService.remove(encounterId, delId);
        }

        const normalizedList = initialDiagnoses.some((d) => d.isPrimary)
          ? initialDiagnoses
          : initialDiagnoses.map((d, idx) => ({ ...d, isPrimary: idx === 0 }));

        const newItems = normalizedList.filter((d) => !d.diagnosisId);
        const orderedNewItems = [
          ...newItems.filter((d) => !d.isPrimary),
          ...newItems.filter((d) => d.isPrimary),
        ];
        for (const item of orderedNewItems) {
          await initialDiagnosisService.create(encounterId, {
            icd10Code: item.icd10Code,
            diagnosisName: item.diagnosisName,
            diagnosisType: 'initial',
            isPrimary: item.isPrimary,
          });
        }

        const existingPrimary = normalizedList.find((d) => d.isPrimary && d.diagnosisId);
        if (existingPrimary?.diagnosisId && existingPrimary.diagnosisId !== savedPrimaryId) {
          await initialDiagnosisService.update(encounterId, existingPrimary.diagnosisId, {
            isPrimary: true,
          });
        }
      } else if (preliminaryDiag.trim()) {
        await initialDiagnosisService.upsertInitialDiagnosis(encounterId, preliminaryDiag);
      }

      setSaveSuccessMsg('Đã lưu nháp khám lâm sàng và chẩn đoán sơ bộ. Bạn vẫn có thể tiếp tục chỉnh sửa.');
      setDeletedDiagnosisIds([]);

      // 3. Gọi lại GET để đồng bộ dữ liệu mới nhất từ DB cho đúng từng mục
      const [reloaded, reloadedDiags] = await Promise.all([
        clinicalExamService.getClinicalExamination(encounterId),
        initialDiagnosisService.getByEncounterId(encounterId, { diagnosisType: 'initial' }).catch(() => []),
      ]);
      if (reloaded) {
        if (setPatientPosition && reloaded.patientPosition !== undefined) {
          setPatientPosition(reloaded.patientPosition || '');
        }
        if (setInspectionFindings && reloaded.inspectionFindings !== undefined) {
          setInspectionFindings(reloaded.inspectionFindings || '');
        }
        if (setPalpationFindings && reloaded.palpationFindings !== undefined) {
          setPalpationFindings(reloaded.palpationFindings || '');
        }
        if (setPercussionFindings && reloaded.percussionFindings !== undefined) {
          setPercussionFindings(reloaded.percussionFindings || '');
        }
        const savedAuscultation = reloaded.auscultationFindings || reloaded.examinationFindings || '';
        updateAuscultation(savedAuscultation);
        if (setClinicalNotes && reloaded.clinicalNotes !== undefined) {
          setClinicalNotes(reloaded.clinicalNotes || '');
        }
      }
      const reloadedInitial = (Array.isArray(reloadedDiags) ? reloadedDiags : []).filter(
        (d) => d.diagnosisType === 'initial'
      );
      if (reloadedInitial.length > 0) {
        const mappedReloaded: DraftInitialDiagnosis[] = reloadedInitial.map((d) => ({
          diagnosisId: d.diagnosisId,
          icd10Code: d.icd10Code,
          diagnosisName:
            d.diagnosisName?.trim() ||
            d.icd10?.descriptionVi?.trim() ||
            d.icd10?.icd10Name?.trim() ||
            d.icd10Code,
          isPrimary: Boolean(d.isPrimary),
        }));
        setInitialDiagnoses(mappedReloaded);
        setSavedPrimaryId(mappedReloaded.find((d) => d.isPrimary)?.diagnosisId || null);
      }
      const savedDiagText = extractPrimaryInitialDiagnosisText(reloadedDiags);
      if (setPreliminaryDiag && savedDiagText) {
        setPreliminaryDiag(savedDiagText);
      }
      onExamSaved?.();
      return true;
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Không thể lưu khám lâm sàng';
      setSaveErrorMsg(`Lỗi lưu khám: ${msg}`);
      return false;
    } finally {
      setIsSavingExam(false);
    }
  };

  const handleRequestCompleteClinicalExam = () => {
    if (!encounterId) return;
    const missingErrors = getMissingExamFields();
    if (missingErrors.length > 0) {
      setSaveErrorMsg(`Chưa thể hoàn tất khám. Vui lòng bổ sung: ${missingErrors.join('; ')}.`);
      return;
    }
    setSaveErrorMsg(null);
    setShowCompleteConfirmModal(true);
  };

  const handleCompleteClinicalExam = async () => {
    if (!encounterId) return;
    const missingErrors = getMissingExamFields();
    if (missingErrors.length > 0) {
      setShowCompleteConfirmModal(false);
      setSaveErrorMsg(`Chưa thể hoàn tất khám. Vui lòng bổ sung: ${missingErrors.join('; ')}.`);
      return;
    }

    const saved = await handleSaveOnlyClinicalExam();
    if (!saved) {
      setShowCompleteConfirmModal(false);
      return;
    }

    setIsCompletingExam(true);
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);
    try {
      await clinicalExamService.completeClinicalExamination(encounterId);
      setShowCompleteConfirmModal(false);
      setSaveSuccessMsg('Đã hoàn tất khám lâm sàng. Phiếu khám và chẩn đoán sơ bộ đã được khóa; có thể chuyển sang chỉ định.');
      onExamSaved?.();
    } catch (err: any) {
      setShowCompleteConfirmModal(false);
      const msg = err?.data?.message || err?.message || 'Không thể hoàn tất khám lâm sàng';
      setSaveErrorMsg(`Lỗi hoàn tất khám: ${msg}`);
    } finally {
      setIsCompletingExam(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-6">
      {/* Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${collapsible && isCollapsed ? '' : 'border-b border-slate-100 pb-3.5'}`}>
        <div className="space-y-1">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-blue-700" />
            <span>Ghi nhận Khám lâm sàng</span>
          </h3>
          <p className="text-[11px] text-slate-500 font-medium">
            {subtitleOverride || 'Phiếu thăm khám lâm sàng: Tư thế → Nhìn → Sờ → Gõ → Nghe → Nhận định'}
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {readOnly ? (
            <span className="px-3 py-1.5 bg-slate-100 text-slate-600 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>{readOnlyLabel}</span>
            </span>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveOnlyClinicalExam}
                disabled={isSavingExam || isCompletingExam || !encounterId}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                title="Lưu nháp khám"
              >
                {isSavingExam ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingExam ? 'Đang lưu...' : 'Lưu nháp'}</span>
              </button>
              <button
                type="button"
                onClick={handleRequestCompleteClinicalExam}
                disabled={isSavingExam || isCompletingExam || !encounterId}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                title="Hoàn tất để chuyển sang chỉ định"
              >
                {isCompletingExam ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{isCompletingExam ? 'Đang hoàn tất...' : 'Hoàn tất khám'}</span>
              </button>
            </div>
          )}
          {collapsible && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>{isCollapsed ? 'Mở xem' : 'Thu gọn'}</span>
              {isCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {!(collapsible && isCollapsed) && (
        <>
          {saveSuccessMsg && (
            <div className="text-xs text-emerald-700 font-semibold flex items-center gap-2 bg-emerald-50 p-3 rounded-xl border border-emerald-200 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{saveSuccessMsg}</span>
            </div>
          )}

          {(saveErrorMsg || examWarningMsg) && (
            <div className="text-xs text-amber-800 font-medium flex items-center gap-2 bg-amber-50 p-3 rounded-xl border border-amber-200 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>{saveErrorMsg || examWarningMsg}</span>
            </div>
          )}

          <div className={`space-y-6 border-0 p-0 m-0 min-w-0 ${readOnly ? 'opacity-90' : ''}`}>
            {/* ── MỤC 1: TƯ THẾ NGƯỜI BỆNH ── */}
            <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tư thế người bệnh khi khám <span className="text-rose-500">*</span>:</span>
                </label>
              </div>
              <input
                type="text"
                disabled={readOnly}
                value={patientPosition}
                onChange={(e) => setPatientPosition?.(e.target.value)}
                placeholder="Ví dụ: Nằm ngửa, đầu cao 30 độ / Ngồi thẳng / Nằm nghiêng trái..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] text-slate-400 font-bold">Gợi ý nhanh:</span>
                {[
                  'Nằm ngửa, đầu cao 30 độ',
                  'Nằm ngửa phẳng',
                  'Ngồi thẳng',
                  'Nằm nghiêng trái',
                ].map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setPatientPosition?.(pos)}
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-lg border transition-colors cursor-pointer ${patientPosition === pos
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                      }`}
                  >
                    + {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* ── MỤC 2: 4 BƯỚC THĂM KHÁM TIM MẠCH (NHÌN · SỜ · GÕ · NGHE) ── */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span>Bốn bước thăm khám thực thể tim mạch <span className="text-rose-500">*</span>:</span>
                </h4>
              </div>

              <CardiacExamBodyMap
                inspectionFindings={inspectionFindings}
                onChangeInspection={(val) => setInspectionFindings?.(val)}
                palpationFindings={palpationFindings}
                onChangePalpation={(val) => setPalpationFindings?.(val)}
                percussionFindings={percussionFindings}
                onChangePercussion={(val) => setPercussionFindings?.(val)}
                auscultationFindings={currentAuscultation}
                onChangeAuscultation={updateAuscultation}
                readOnly={readOnly}
              />
            </div>

            {/* ── MỤC 3: TÓM TẮT DIỄN TIẾN & NHẬN ĐỊNH LÂM SÀNG ── */}
            <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-600" />
                  <span>Tóm tắt diễn tiến & Nhận định lâm sàng <span className="text-rose-500">*</span>:</span>
                </label>
              </div>
              <textarea
                rows={2}
                disabled={readOnly}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes?.(e.target.value)}
                placeholder="Tóm tắt hội chứng nghi ngờ (hội chứng suy tim, hẹp/hở van, đau ngực do thiếu máu cơ tim...)"
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-white font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
              />
            </div>

            {/* ── MỤC 4: CHẨN ĐOÁN SƠ BỘ CỦA BÁC SĨ (NHIỀU CHẨN ĐOÁN + SƠ BỘ CHÍNH) ── */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="block font-bold text-slate-700">
                  Chẩn đoán sơ bộ của Bác sĩ <span className="text-rose-500">*</span>:
                </label>
                <span className="text-[11px] text-slate-500 font-medium">
                  Có thể chọn nhiều chẩn đoán sơ bộ và đánh dấu 1 <strong>Sơ bộ chính</strong> (chỉ dùng cho bước sơ bộ).
                </span>
              </div>

              {/* Tra cứu mã bệnh ICD-10 */}
              {!readOnly && (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Tra cứu mã hoặc tên bệnh ICD-10 để thêm chẩn đoán sơ bộ (VD: I20.9, I10, Đau ngực)..."
                      value={icd10Search}
                      onChange={(e) => setIcd10Search(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 focus:bg-white bg-slate-50/60 transition-all placeholder:text-slate-400"
                    />
                  </div>

                  {icd10Search.trim() && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white max-h-48 overflow-y-auto shadow-lg text-xs font-bold divide-y divide-slate-100 animate-in fade-in duration-100">
                      {isSearchingIcd ? (
                        <div className="p-3.5 text-center text-slate-400 font-medium">
                          Đang tra cứu danh mục ICD-10...
                        </div>
                      ) : icd10Results.length > 0 ? (
                        icd10Results.map((item) => {
                          const alreadyAdded = initialDiagnoses.some(
                            (d) => d.icd10Code.toUpperCase() === item.code.toUpperCase()
                          );
                          return (
                            <div
                              key={item.code}
                              onClick={() => handleSelectInitialIcd(item)}
                              className={`p-3 flex justify-between items-center ${
                                alreadyAdded
                                  ? 'bg-slate-50 text-slate-400 cursor-default'
                                  : 'hover:bg-blue-50 cursor-pointer text-slate-700'
                              }`}
                            >
                              <div>
                                <span className="font-mono bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded mr-2">
                                  {item.code}
                                </span>
                                <span>{item.name}</span>
                              </div>
                              {alreadyAdded ? (
                                <span className="text-[10px] font-bold text-emerald-600 shrink-0">Đã thêm</span>
                              ) : (
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="p-3.5 text-center text-slate-400 font-medium">
                          Không tìm thấy mã bệnh khớp từ khóa "{icd10Search}".
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Danh sách Chẩn đoán sơ bộ đã chọn */}
              {initialDiagnoses.length > 0 ? (
                <div className="space-y-2">
                  {initialDiagnoses.map((diag) => (
                    <div
                      key={diag.icd10Code}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                        diag.isPrimary
                          ? 'bg-blue-50/70 border-blue-300 shadow-2xs'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-2 min-w-0">
                        <span className="font-mono bg-white text-blue-800 border border-blue-200 px-2 py-0.5 rounded text-[11px] font-bold shrink-0">
                          {diag.icd10Code}
                        </span>
                        <span className="font-bold text-slate-800 break-words">
                          {diag.diagnosisName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        {diag.isPrimary ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-extrabold">
                            <Star className="w-3 h-3 fill-current" />
                            <span>Sơ bộ chính</span>
                          </span>
                        ) : !readOnly ? (
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryDiagnosis(diag.icd10Code)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-800 border border-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Đặt làm sơ bộ chính
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-semibold">
                            Sơ bộ phụ
                          </span>
                        )}

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDiagnosis(diag)}
                            title="Xóa chẩn đoán sơ bộ này"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-slate-500 text-xs font-medium">
                  {readOnly
                    ? preliminaryDiag || 'Chưa ghi nhận chẩn đoán sơ bộ.'
                    : 'Chưa có chẩn đoán sơ bộ nào. Vui lòng tra cứu và chọn từ danh mục ICD-10 ở trên.'}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <Modal
        isOpen={showCompleteConfirmModal}
        onClose={() => {
          if (!isSavingExam && !isCompletingExam) {
            setShowCompleteConfirmModal(false);
          }
        }}
        title="Xác nhận hoàn tất khám lâm sàng"
        maxWidth="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSavingExam || isCompletingExam}
              onClick={() => setShowCompleteConfirmModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50 transition-colors"
            >
              Kiểm tra lại
            </button>
            <button
              type="button"
              disabled={isSavingExam || isCompletingExam}
              onClick={handleCompleteClinicalExam}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
            >
              {isSavingExam || isCompletingExam ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isSavingExam || isCompletingExam ? 'Đang hoàn tất...' : 'Xác nhận hoàn tất khám'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Lưu ý quan trọng trước khi xác nhận</p>
              <p>
                Sau khi hoàn tất khám, toàn bộ <strong>phiếu khám lâm sàng</strong> và{' '}
                <strong>chẩn đoán sơ bộ</strong> sẽ được khóa vĩnh viễn và <strong>không thể chỉnh sửa lại</strong>.
              </p>
            </div>
          </div>
          <p>
            Hệ thống sẽ tự động lưu các nội dung bạn vừa nhập và mở bước <strong>Chỉ định cận lâm sàng</strong> cho ca khám này. Bạn có chắc chắn muốn tiếp tục?
          </p>
        </div>
      </Modal>
    </div>
  );
};
