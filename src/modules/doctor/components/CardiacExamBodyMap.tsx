import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Eye,
  FileText,
  Hand,
  HelpCircle,
  Activity,
  Volume2,
} from 'lucide-react';
import {
  EXAM_STEPS,
  formatFindingSentence,
  getSitesByStep,
  parseStepFindings,
  serializeStepFindings,
} from './cardiacExamConfig';
import type {
  ExamFinding,
  ExamOptionConfig,
  ExamSiteConfig,
  ExamStep,
} from './cardiacExamConfig';

export interface CardiacExamBodyMapProps {
  inspectionFindings: string;
  onChangeInspection: (val: string) => void;
  palpationFindings: string;
  onChangePalpation: (val: string) => void;
  percussionFindings: string;
  onChangePercussion: (val: string) => void;
  auscultationFindings: string;
  onChangeAuscultation: (val: string) => void;
  readOnly?: boolean;
}

type StepTexts = Record<ExamStep, string>;
type StepFindingsMap = Record<ExamStep, ExamFinding[]>;

const STEP_ICONS: Record<ExamStep, React.ReactNode> = {
  inspection: <Eye className="w-3.5 h-3.5" />,
  palpation: <Hand className="w-3.5 h-3.5" />,
  percussion: <Activity className="w-3.5 h-3.5" />,
  auscultation: <Volume2 className="w-3.5 h-3.5" />,
};

export const CardiacExamBodyMap: React.FC<CardiacExamBodyMapProps> = ({
  inspectionFindings,
  onChangeInspection,
  palpationFindings,
  onChangePalpation,
  percussionFindings,
  onChangePercussion,
  auscultationFindings,
  onChangeAuscultation,
  readOnly = false,
}) => {
  const [activeStep, setActiveStep] = useState<ExamStep>('inspection');
  const [selectedSiteByStep, setSelectedSiteByStep] = useState<Record<ExamStep, string>>({
    inspection: getSitesByStep('inspection')[0]?.id ?? '',
    palpation: getSitesByStep('palpation')[0]?.id ?? '',
    percussion: getSitesByStep('percussion')[0]?.id ?? '',
    auscultation: getSitesByStep('auscultation')[0]?.id ?? '',
  });

  const [findingsByStep, setFindingsByStep] = useState<StepFindingsMap>(() => ({
    inspection: parseStepFindings('inspection', inspectionFindings).findings,
    palpation: parseStepFindings('palpation', palpationFindings).findings,
    percussion: parseStepFindings('percussion', percussionFindings).findings,
    auscultation: parseStepFindings('auscultation', auscultationFindings).findings,
  }));

  const [extraNoteByStep, setExtraNoteByStep] = useState<StepTexts>(() => ({
    inspection: parseStepFindings('inspection', inspectionFindings).extraNote,
    palpation: parseStepFindings('palpation', palpationFindings).extraNote,
    percussion: parseStepFindings('percussion', percussionFindings).extraNote,
    auscultation: parseStepFindings('auscultation', auscultationFindings).extraNote,
  }));

  const lastEmittedRef = useRef<StepTexts>({
    inspection: inspectionFindings,
    palpation: palpationFindings,
    percussion: percussionFindings,
    auscultation: auscultationFindings,
  });

  const syncExternalStep = (step: ExamStep, incomingValue: string) => {
    if (incomingValue === lastEmittedRef.current[step]) {
      return;
    }
    lastEmittedRef.current[step] = incomingValue;
    const parsed = parseStepFindings(step, incomingValue);
    setFindingsByStep((prev) => ({ ...prev, [step]: parsed.findings }));
    setExtraNoteByStep((prev) => ({ ...prev, [step]: parsed.extraNote }));
  };

  useEffect(() => {
    syncExternalStep('inspection', inspectionFindings);
  }, [inspectionFindings]);

  useEffect(() => {
    syncExternalStep('palpation', palpationFindings);
  }, [palpationFindings]);

  useEffect(() => {
    syncExternalStep('percussion', percussionFindings);
  }, [percussionFindings]);

  useEffect(() => {
    syncExternalStep('auscultation', auscultationFindings);
  }, [auscultationFindings]);

  const emitStepChange = (
    step: ExamStep,
    nextFindings: ExamFinding[],
    nextExtraNote: string
  ) => {
    const serialized = serializeStepFindings(step, nextFindings, nextExtraNote);
    lastEmittedRef.current[step] = serialized;
    switch (step) {
      case 'inspection':
        onChangeInspection(serialized);
        break;
      case 'palpation':
        onChangePalpation(serialized);
        break;
      case 'percussion':
        onChangePercussion(serialized);
        break;
      case 'auscultation':
        onChangeAuscultation(serialized);
        break;
    }
  };

  const currentSites = useMemo(() => getSitesByStep(activeStep), [activeStep]);
  const currentFindings = findingsByStep[activeStep];
  const selectedSiteId = selectedSiteByStep[activeStep] || currentSites[0]?.id || '';
  const selectedSite: ExamSiteConfig | undefined =
    currentSites.find((s) => s.id === selectedSiteId) || currentSites[0];

  const selectedFinding = currentFindings.find((f) => f.siteId === selectedSite?.id);
  const selectedOption = selectedSite?.options.find(
    (o) => o.id === selectedFinding?.valueId
  );

  const generatedFindings = useMemo(() => {
    const order = currentSites.map((s) => s.id);
    return [...currentFindings]
      .sort((a, b) => order.indexOf(a.siteId) - order.indexOf(b.siteId))
      .map((finding) => {
        const site = currentSites.find((item) => item.id === finding.siteId);
        const sentence = formatFindingSentence(finding);
        if (!site || !sentence) return null;
        const prefixedLabel = `${site.label}:`;
        return {
          siteLabel: site.label,
          sentence: sentence.startsWith(prefixedLabel)
            ? sentence.slice(prefixedLabel.length).trim()
            : sentence,
        };
      })
      .filter((finding): finding is { siteLabel: string; sentence: string } => finding !== null);
  }, [currentFindings, currentSites]);

  const handleSelectSite = (siteId: string) => {
    setSelectedSiteByStep((prev) => ({ ...prev, [activeStep]: siteId }));
  };

  const handleSiteKeyDown = (
    e: React.KeyboardEvent<SVGGElement>,
    siteId: string
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelectSite(siteId);
    }
  };

  const updateSiteFinding = (
    site: ExamSiteConfig,
    updater: (prev: ExamFinding | undefined) => ExamFinding | null
  ) => {
    if (readOnly) return;
    const existing = currentFindings.find((f) => f.siteId === site.id);
    const updated = updater(existing);
    const nextFindings = updated
      ? [...currentFindings.filter((f) => f.siteId !== site.id), updated]
      : currentFindings.filter((f) => f.siteId !== site.id);

    setFindingsByStep((prev) => ({ ...prev, [activeStep]: nextFindings }));
    emitStepChange(activeStep, nextFindings, extraNoteByStep[activeStep]);
  };

  const handleToggleOption = (site: ExamSiteConfig, option: ExamOptionConfig) => {
    if (readOnly) return;
    updateSiteFinding(site, (existing) => {
      if (existing && existing.valueId === option.id) {
        return null;
      }
      return {
        step: site.step,
        siteId: site.id,
        valueId: option.id,
        isAbnormal: option.isAbnormal,
        grade: option.gradeScale ? existing?.grade ?? 2 : undefined,
        numericValue: option.supportsNumeric ? existing?.numericValue : undefined,
        detail: option.allowDetail ? existing?.detail : undefined,
      };
    });
  };

  const handleMarkStepNormal = () => {
    if (readOnly) return;
    const existingSiteIds = new Set(currentFindings.map((f) => f.siteId));
    const added: ExamFinding[] = [];

    for (const site of currentSites) {
      if (site.skipAutoNormal || existingSiteIds.has(site.id)) continue;
      const normalOpt = site.options.find((o) => !o.isAbnormal);
      if (!normalOpt) continue;
      added.push({
        step: site.step,
        siteId: site.id,
        valueId: normalOpt.id,
        isAbnormal: false,
      });
    }

    if (!added.length) return;
    const nextFindings = [...currentFindings, ...added];
    setFindingsByStep((prev) => ({ ...prev, [activeStep]: nextFindings }));
    emitStepChange(activeStep, nextFindings, extraNoteByStep[activeStep]);
  };

  const handleExtraNoteChange = (val: string) => {
    if (readOnly) return;
    setExtraNoteByStep((prev) => ({ ...prev, [activeStep]: val }));
    emitStepChange(activeStep, currentFindings, val);
  };

  const stepMeta = EXAM_STEPS.find((s) => s.id === activeStep);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5 sm:p-4 space-y-4">
      {/* Thanh chuyển 4 bước + nút Đánh dấu bình thường */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
          {EXAM_STEPS.map((step) => {
            const count = findingsByStep[step.id].length;
            const total = getSitesByStep(step.id).length;
            const hasAbnormal = findingsByStep[step.id].some((f) => f.isAbnormal);
            const isActive = activeStep === step.id;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setActiveStep(step.id)}
                className={`px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold truncate">
                  {STEP_ICONS[step.id]}
                  <span>{step.label}</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : hasAbnormal
                        ? 'bg-orange-100 text-orange-700'
                        : count > 0
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {count}/{total}
                </span>
              </button>
            );
          })}
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={handleMarkStepNormal}
            className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Chỉ áp dụng cho các điểm chưa ghi nhận ở bước hiện tại, không tự điền tần số tim"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Đánh dấu bình thường</span>
          </button>
        )}
      </div>

      {/* Sơ đồ SVG (Trái) + Bảng chọn kết quả (Phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Cột trái: SVG Lồng ngực */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-700">
              Sơ đồ lồng ngực — {stepMeta?.label}
            </span>
            <span className="text-slate-400 font-medium hidden sm:inline">
              {stepMeta?.shortDesc}
            </span>
          </div>

          <div className="relative flex justify-center bg-slate-50/70 rounded-xl border border-slate-100 p-2">
            <svg
              viewBox="0 0 320 300"
              className="w-full max-w-[340px] h-auto select-none"
              role="img"
              aria-label={`Sơ đồ lồng ngực tim mạch bước ${stepMeta?.label || ''}`}
            >
              {/* Nhãn định hướng giải phẫu */}
              <text
                x="14"
                y="22"
                fontSize="11"
                fontWeight="700"
                fill="#475569"
              >
                Phải BN
              </text>
              <text
                x="306"
                y="22"
                textAnchor="end"
                fontSize="11"
                fontWeight="700"
                fill="#475569"
              >
                Trái BN
              </text>

              {/* Đường viền đầu / cổ / vai / thân trên */}
              <path
                d="M138 22 C138 8, 182 8, 182 22 L182 46 C182 58, 175 64, 174 78 L236 96 C256 102, 268 122, 272 152 L282 246 L252 250 L244 176 L240 278 L80 278 L76 176 L68 250 L38 246 L48 152 C52 122, 64 102, 84 96 L146 78 C145 64, 138 58, 138 46 Z"
                fill="#f8fafc"
                stroke="#cbd5e1"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />

              {/* Xương đòn (Clavicles) */}
              <path
                d="M94 100 Q126 90 154 98"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M226 100 Q194 90 166 98"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2.4"
                strokeLinecap="round"
              />

              {/* Xương ức (Sternum) */}
              <path
                d="M153 98 L167 98 L165 206 L160 222 L155 206 Z"
                fill="#e2e8f0"
                stroke="#94a3b8"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />

              {/* Các cặp xương sườn (Ribs) */}
              {[0, 1, 2, 3, 4, 5].map((idx) => {
                const yStart = 114 + idx * 19;
                const yCurve = yStart + 12;
                const yEnd = yStart + 6;
                const width = 62 + idx * 4;
                return (
                  <g key={idx} stroke="#cbd5e1" strokeWidth="1.6" fill="none">
                    <path
                      d={`M153 ${yStart} Q${153 - width * 0.6} ${yCurve} ${153 - width} ${yEnd}`}
                    />
                    <path
                      d={`M167 ${yStart} Q${167 + width * 0.6} ${yCurve} ${167 + width} ${yEnd}`}
                    />
                  </g>
                );
              })}

              {/* Bóng tim mờ tham chiếu giải phẫu */}
              <path
                d="M158 142 C142 142, 136 164, 144 188 C154 216, 198 232, 218 220 C228 212, 224 182, 204 160 C190 146, 172 142, 158 142 Z"
                fill="#fee2e2"
                fillOpacity="0.45"
                stroke="#fca5a5"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />

              {/* Các điểm khám theo bước hiện tại */}
              {currentSites.map((site) => {
                const finding = currentFindings.find((f) => f.siteId === site.id);
                const isSelected = selectedSite?.id === site.id;

                let fill = '#eff6ff';
                let stroke = '#2563eb';
                let badgeText = '?';
                let textColor = '#1d4ed8';

                if (finding) {
                  if (finding.isAbnormal) {
                    fill = '#ffedd5';
                    stroke = '#ea580c';
                    badgeText = '!';
                    textColor = '#c2410c';
                  } else {
                    fill = '#dcfce7';
                    stroke = '#16a34a';
                    badgeText = '✓';
                    textColor = '#15803d';
                  }
                }

                const statusLabel = finding
                  ? finding.isAbnormal
                    ? 'Bất thường'
                    : 'Bình thường'
                  : 'Chưa khám';

                return (
                  <g
                    key={site.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${site.label} - ${statusLabel}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectSite(site.id)}
                    onKeyDown={(e) => handleSiteKeyDown(e, site.id)}
                    className="cursor-pointer focus:outline-none"
                  >
                    {/* Vùng bấm tối thiểu >= 32px (đường kính 36px) */}
                    <circle
                      cx={site.x}
                      cy={site.y}
                      r={18}
                      fill="transparent"
                    />
                    {isSelected && (
                      <circle
                        cx={site.x}
                        cy={site.y}
                        r={15}
                        fill="none"
                        stroke="#1e40af"
                        strokeWidth="2"
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={site.x}
                      cy={site.y}
                      r={11}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2.5 : 1.8}
                    />
                    <text
                      x={site.x}
                      y={site.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="800"
                      fill={textColor}
                    >
                      {badgeText}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Chú thích trạng thái (không chỉ dựa vào màu) */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-blue-700">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Chưa khám (?)</span>
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Bình thường (✓)</span>
            </span>
            <span className="inline-flex items-center gap-1 text-orange-700">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Bất thường (!)</span>
            </span>
          </div>
        </div>

        {/* Cột phải: Danh sách điểm nhanh & lựa chọn kết quả */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-3.5 space-y-3.5">
          {/* Chọn nhanh điểm trong bước */}
          <div className="flex flex-wrap gap-1.5">
            {currentSites.map((site) => {
              const f = currentFindings.find((item) => item.siteId === site.id);
              const isSelected = selectedSite?.id === site.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => handleSelectSite(site.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors flex items-center gap-1 cursor-pointer disabled:cursor-default ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : f?.isAbnormal
                        ? 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100'
                        : f
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  <span>{f ? (f.isAbnormal ? '!' : '✓') : '?'}</span>
                  <span>{site.label}</span>
                </button>
              );
            })}
          </div>

          {selectedSite && (
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3">
              <div>
                <div className="text-xs font-extrabold text-slate-800">
                  {selectedSite.label}
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {selectedSite.anatomicalHint}
                </div>
              </div>

              {/* Các lựa chọn kết quả */}
              <div className="flex flex-wrap gap-2">
                {selectedSite.options.map((opt) => {
                  const isChosen = selectedFinding?.valueId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() => handleToggleOption(selectedSite, opt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
                        isChosen
                          ? opt.isAbnormal
                            ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                            : 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                      }`}
                    >
                      {isChosen && <Check className="w-3.5 h-3.5" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Cường độ âm thổi (1/6..6/6 hoặc 1/4..4/4) */}
              {selectedFinding && selectedOption?.gradeScale && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-slate-700">
                    Cường độ âm thổi (thang /{selectedOption.gradeScale}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      { length: selectedOption.gradeScale },
                      (_, i) => i + 1
                    ).map((grade) => {
                      const activeGrade = selectedFinding.grade === grade;
                      return (
                        <button
                          key={grade}
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            updateSiteFinding(selectedSite, (prev) =>
                              prev ? { ...prev, grade } : null
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer disabled:cursor-not-allowed ${
                            activeGrade
                              ? 'bg-orange-600 text-white border-orange-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                          }`}
                        >
                          {grade}/{selectedOption.gradeScale}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Nhập số đo (tần số tim) */}
              {selectedFinding && selectedOption?.supportsNumeric && (
                <div className="space-y-1 pt-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    {selectedOption.numericLabel || 'Giá trị đo'}:
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={selectedOption.numericMin ?? 20}
                      max={selectedOption.numericMax ?? 300}
                      disabled={readOnly}
                      value={selectedFinding.numericValue ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const num = raw === '' ? undefined : Number(raw);
                        updateSiteFinding(selectedSite, (prev) =>
                          prev
                            ? {
                                ...prev,
                                numericValue:
                                  num !== undefined && Number.isFinite(num)
                                    ? num
                                    : undefined,
                              }
                            : null
                        );
                      }}
                      placeholder="VD: 76"
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-blue-600"
                    />
                    <span className="text-xs font-medium text-slate-500">
                      {selectedOption.numericUnit || 'lần/phút'}
                    </span>
                  </div>
                </div>
              )}

              {/* Mô tả ngắn khi bất thường */}
              {selectedFinding && selectedOption?.allowDetail && (
                <div className="space-y-1 pt-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Mô tả ngắn (tùy chọn):
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={selectedFinding.detail ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSiteFinding(selectedSite, (prev) =>
                        prev ? { ...prev, detail: val || undefined } : null
                      );
                    }}
                    placeholder="Ví dụ: lan lên cổ, bên phải, rale ẩm đáy phổi..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Dưới mỗi bước: Kết quả từ hình (chỉ đọc) + Ghi chú thêm (tự do) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>Kết quả từ hình ({stepMeta?.label}):</span>
          </div>
          <div className="min-h-[54px] p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs font-medium text-slate-700 leading-relaxed">
            {generatedFindings.length > 0 ? generatedFindings.map((finding, index) => (
              <React.Fragment key={`${finding.siteLabel}-${index}`}>
                {index > 0 && '; '}
                <strong className="font-bold text-slate-900">{finding.siteLabel}:</strong>{' '}
                {finding.sentence}
              </React.Fragment>
            )) : (
              <span className="text-slate-400 italic">
                Chưa chọn điểm khám nào trên sơ đồ ở bước này.
              </span>
            )}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1.5">
          <label className="text-[11px] font-bold text-slate-700 block">
            Ghi chú thêm ({stepMeta?.label}) <span className="font-normal text-slate-500">(không có ghi chú có thể để trống)</span>:
          </label>
          <textarea
            rows={2}
            disabled={readOnly}
            value={extraNoteByStep[activeStep]}
            onChange={(e) => handleExtraNoteChange(e.target.value)}
            placeholder="Nhập ghi chú bổ sung cho bước này (không bị ghi đè khi chọn điểm trên hình)..."
            className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none focus:border-blue-600 leading-relaxed disabled:bg-slate-50"
          />
        </div>
      </div>
    </div>
  );
};
