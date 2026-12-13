import React, { useState, useEffect } from 'react';
import {
  Stethoscope,
  Sparkles,
  Check,
  Tag,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Eye,
  Hand,
  Volume2,
  Activity,
  FileText,
  UserCheck,
  Search,
  ArrowRight,
  Lock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  clinicalExamService,
  initialDiagnosisService,
  extractPrimaryInitialDiagnosisText,
} from '../../../services/doctor';
import { icd10Service } from '../../../services/icd10/icd10.service';

export interface DynamicAiDiagnosis {
  id: string;
  icd10Code: string;
  diseaseName: string;
  confidenceScore: number;
  rationale: string;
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
}) => {
  const [isSavingExam, setIsSavingExam] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [icd10Search, setIcd10Search] = useState('');
  const [icd10Results, setIcd10Results] = useState<Array<{ code: string; name: string }>>([]);
  const [isSearchingIcd, setIsSearchingIcd] = useState(false);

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

  const handleSelectInitialIcd = (item: { code: string; name: string }) => {
    onQuickDiagnosisSelect(item.name, item.code);
    setIcd10Search('');
    setIcd10Results([]);
  };

  // Đồng bộ giá trị khám nghe (auscultationFindings ưu tiên, fallback clinicalExamNote)
  const currentAuscultation = auscultationFindings || clinicalExamNote || '';
  const updateAuscultation = (val: string) => {
    if (setAuscultationFindings) setAuscultationFindings(val);
    if (setClinicalExamNote) setClinicalExamNote(val);
  };

  const appendToField = (
    currentVal: string,
    setter?: (val: string) => void,
    snippet?: string
  ) => {
    if (!setter || !snippet) return;
    if (!currentVal.trim()) {
      setter(snippet);
    } else if (!currentVal.includes(snippet)) {
      setter(`${currentVal.trim()}; ${snippet}`);
    }
  };

  const handleSaveOnlyClinicalExam = async () => {
    if (!encounterId) return;

    const hasExamFields = Boolean(
      patientPosition.trim() ||
      inspectionFindings.trim() ||
      palpationFindings.trim() ||
      percussionFindings.trim() ||
      currentAuscultation.trim() ||
      clinicalNotes.trim()
    );
    const hasInitialDiagnosis = Boolean(preliminaryDiag.trim());

    if (!hasExamFields && !hasInitialDiagnosis) {
      setSaveErrorMsg('Vui lòng nhập ít nhất một nội dung khám (tư thế, nhìn, sờ, gõ, nghe, nhận định hoặc chẩn đoán sơ bộ).');
      return;
    }

    setIsSavingExam(true);
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);
    try {
      // 1. Lưu Mục 1–3 vào bảng clinical_examinations (tách biệt hoàn toàn clinical_notes của Mục 3 với Mục 5)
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

      // 2. Lưu Mục 5 (Chẩn đoán sơ bộ) vào bảng diagnoses (diagnosisType === 'initial')
      if (hasInitialDiagnosis) {
        await initialDiagnosisService.upsertInitialDiagnosis(encounterId, preliminaryDiag);
      }

      setSaveSuccessMsg('Đã lưu đầy đủ kết quả khám thực thể lâm sàng và chẩn đoán sơ bộ thành công!');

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
      const savedDiagText = extractPrimaryInitialDiagnosisText(reloadedDiags);
      if (setPreliminaryDiag && savedDiagText) {
        setPreliminaryDiag(savedDiagText);
      }
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Không thể lưu khám lâm sàng';
      setSaveErrorMsg(`Lỗi lưu khám: ${msg}`);
    } finally {
      setIsSavingExam(false);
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
            <button
              type="button"
              onClick={handleSaveOnlyClinicalExam}
              disabled={isSavingExam || !encounterId}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
              title="Lưu trọn vẹn kết quả khám lâm sàng vào Database"
            >
              {isSavingExam ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSavingExam ? 'Đang lưu...' : 'Lưu khám'}</span>
            </button>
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

      <fieldset disabled={readOnly} className="space-y-6 disabled:opacity-90 border-0 p-0 m-0 min-w-0">
        {/* ── MỤC 1: TƯ THẾ NGƯỜI BỆNH ── */}
        <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Tư thế người bệnh khi khám:</span>
            </label>
          </div>
          <input
            type="text"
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
              <span>Bốn bước thăm khám thực thể tim mạch:</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Bước 1: NHÌN (Inspection) */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  <span>1. Khám Nhìn:</span>
                </label>
                <span className="text-[10px] text-slate-400">Lồng ngực, da, mỏm tim</span>
              </div>
              <textarea
                rows={2}
                value={inspectionFindings}
                onChange={(e) => setInspectionFindings?.(e.target.value)}
                placeholder="Ghi nhận da niêm mạc, lồng ngực cân đối, tĩnh mạch cổ nổi, sẹo mổ..."
                className="w-full p-2.5 rounded-xl border border-slate-200 font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
              />
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {[
                  'Lồng ngực cân đối',
                  'Da niêm mạc hồng hào',
                  'Môi & đầu chi không tím tái',
                  'Tĩnh mạch cổ không nổi',
                  'Không có sẹo mổ cũ',
                ].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => appendToField(inspectionFindings, setInspectionFindings, item)}
                    className="px-1.5 py-0.5 text-[9px] font-semibold rounded-md border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 text-slate-600 transition-colors cursor-pointer"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Bước 2: SỜ (Palpation) */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Hand className="w-3.5 h-3.5 text-amber-600" />
                  <span>2. Khám Sờ:</span>
                </label>
                <span className="text-[10px] text-slate-400">Mỏm tim, rung miêu, Hartzer</span>
              </div>
              <textarea
                rows={2}
                value={palpationFindings}
                onChange={(e) => setPalpationFindings?.(e.target.value)}
                placeholder="Vị trí mỏm tim, diện đập, rung miêu, dấu Hartzer, mạch ngoại biên..."
                className="w-full p-2.5 rounded-xl border border-slate-200 font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
              />
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {[
                  'Mỏm tim KLS 5 đường trung đòn trái',
                  'Không có rung miêu',
                  'Dấu hiệu Hartzer (-)',
                  'Mạch ngoại vi bắt rõ đều',
                ].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => appendToField(palpationFindings, setPalpationFindings, item)}
                    className="px-1.5 py-0.5 text-[9px] font-semibold rounded-md border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-300 text-slate-600 transition-colors cursor-pointer"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Bước 3: GÕ (Percussion) */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-indigo-600" />
                  <span>3. Khám Gõ:</span>
                </label>
                <span className="text-[10px] text-slate-400">Diện đục của tim</span>
              </div>
              <textarea
                rows={2}
                value={percussionFindings}
                onChange={(e) => setPercussionFindings?.(e.target.value)}
                placeholder="Diện đục tim trong giới hạn bình thường hay giãn rộng..."
                className="w-full p-2.5 rounded-xl border border-slate-200 font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
              />
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {[
                  'Diện đục tim trong giới hạn bình thường',
                  'Phổi gõ trong 2 bên',
                  'Không phát hiện bóng tim to',
                ].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => appendToField(percussionFindings, setPercussionFindings, item)}
                    className="px-1.5 py-0.5 text-[9px] font-semibold rounded-md border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-300 text-slate-600 transition-colors cursor-pointer"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Bước 4: NGHE (Auscultation) */}
            <div className="p-3.5 rounded-2xl bg-blue-50/40 border border-blue-200/80 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                  <span>4. Khám Nghe (*):</span>
                </label>
                <span className="text-[10px] text-blue-700 font-semibold">Trọng yếu</span>
              </div>
              <textarea
                rows={2}
                value={currentAuscultation}
                onChange={(e) => updateAuscultation(e.target.value)}
                placeholder="Tần số tim, nhịp tim đều/không đều, T1 T2 rõ, âm thổi tâm thu/tâm trương, rale phổi..."
                className="w-full p-2.5 rounded-xl border border-blue-200 bg-white font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
              />
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {[
                  'Tim đều, T1 T2 rõ, không âm thổi',
                  'Nhịp xoang đều ~75 ck/phút',
                  'Phổi thông khí đều 2 bên, không rale',
                  'Tiếng thổi tâm thu 2/6 mỏm tim',
                ].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => appendToField(currentAuscultation, updateAuscultation, item)}
                    className="px-1.5 py-0.5 text-[9px] font-semibold rounded-md border border-blue-200 bg-white hover:bg-blue-100 hover:text-blue-800 text-blue-700 transition-colors cursor-pointer"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── MỤC 3: TÓM TẮT DIỄN TIẾN & NHẬN ĐỊNH LÂM SÀNG ── */}
        <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-600" />
              <span>Tóm tắt diễn tiến & Nhận định lâm sàng:</span>
            </label>
          </div>
          <textarea
            rows={2}
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes?.(e.target.value)}
            placeholder="Tóm tắt hội chứng nghi ngờ (hội chứng suy tim, hẹp/hở van, đau ngực do thiếu máu cơ tim...)"
            className="w-full p-2.5 rounded-xl border border-slate-200 bg-white font-medium outline-none focus:border-blue-600 text-xs text-slate-800 transition-colors leading-relaxed"
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] text-slate-400 font-bold">Gợi ý hội chứng:</span>
            {[
              'Chưa phát hiện hội chứng suy tim',
              'Theo dõi hội chứng vành cấp',
              'Nghi ngờ hẹp/hở van tim',
              'Tình trạng huyết động ổn định',
            ].map((syn) => (
              <button
                key={syn}
                type="button"
                onClick={() => appendToField(clinicalNotes, setClinicalNotes, syn)}
                className="px-2 py-0.5 text-[10px] font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
              >
                + {syn}
              </button>
            ))}
          </div>
        </div>

        {/* ── MỤC 4: CHẨN ĐOÁN SƠ BỘ CỦA BÁC SĨ ── */}
        <div className="space-y-2.5 text-xs">
          <label className="block font-bold text-slate-700">
            Chẩn đoán sơ bộ của Bác sĩ (*):
          </label>

          {/* Tra cứu mã bệnh ICD-10 */}
          {!readOnly && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tra cứu mã hoặc tên bệnh ICD-10 (Ví dụ: I10, I50.9, Đau ngực, Viêm phế quản)..."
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
                    icd10Results.map((item) => (
                      <div
                        key={item.code}
                        onClick={() => handleSelectInitialIcd(item)}
                        className="p-3 hover:bg-blue-50 cursor-pointer flex justify-between items-center text-slate-700"
                      >
                        <div>
                          <span className="font-mono bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded mr-2">
                            {item.code}
                          </span>
                          <span>{item.name}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                    ))
                  ) : (
                    <div className="p-3.5 text-center text-slate-400 font-medium">
                      Không tìm thấy mã bệnh khớp từ khóa "{icd10Search}".
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <input
            type="text"
            value={preliminaryDiag}
            onChange={(e) => setPreliminaryDiag(e.target.value)}
            placeholder={readOnly ? 'Chưa ghi nhận chẩn đoán sơ bộ' : 'Nhập hoặc chọn từ danh mục ICD-10 (Ví dụ: [I10] Tăng huyết áp vô căn)'}
            required
            className="w-full p-3 rounded-xl border border-slate-200 font-extrabold outline-none focus:border-blue-600 text-xs md:text-sm text-slate-800 transition-colors disabled:bg-slate-50"
          />

          {/* Quick Diagnosis Tags */}
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 font-bold flex items-center gap-1 mr-1">
                <Tag className="w-3 h-3 text-slate-400" /> Gợi ý nhanh:
              </span>
              {[
                'Viêm phế quản cấp',
                'Theo dõi cơn đau thắt ngực ổn định',
                'Tăng huyết áp vô căn (nguyên phát)',
                'Suy tim mạn',
                'Rối loạn nhịp tim',
                'Viêm dạ dày - tá tràng',
                'Khám sức khỏe tổng quát',
              ].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onQuickDiagnosisSelect(tag)}
                  className="px-2 py-0.5 text-[10px] font-bold rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 text-slate-600 transition-colors cursor-pointer"
                >
                  + {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      </fieldset>
        </>
      )}
    </div>
  );
};
