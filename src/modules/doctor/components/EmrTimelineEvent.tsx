import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  HeartPulse,
  Image as ImageIcon,
  Pill,
  Sparkles,
  Star,
  Stethoscope,
  TestTube,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { TimelineEvent, TimelineEventType } from '../../../services/doctor/case-timeline.service';
import { resolveAttachmentUrl } from '../../../services/lab/lab-result.service';
import { formatServiceName } from '../../../utils/serviceName';
import {
  sortVitalObservations,
  TIMELINE_TYPE_META,
  type IndexedTimelineEvent,
} from '../emrTimeline.utils';
import { formatFindingSentence, parseStepFindings } from './cardiacExamConfig';
import type { ExamStep } from './cardiacExamConfig';

interface EmrTimelineEventProps {
  item: IndexedTimelineEvent;
  index: number;
  forceExpanded: boolean | null;
  defaultExpanded?: boolean;
  compactMode?: boolean;
  highlighted?: boolean;
  onCardClick?: () => void;
  onViewLabDetail: (event: TimelineEvent) => void;
  onOpenImageLightbox: (url: string, caption?: string) => void;
}

const EVENT_ICON_MAP: Record<TimelineEventType, React.ComponentType<{ className?: string }>> = {
  chief_complaint: ClipboardList,
  vital_sign_session: HeartPulse,
  clinical_examination: Stethoscope,
  test_order: FlaskConical,
  diagnostic_order: FlaskConical,
  lab_result: TestTube,
  diagnostic_result: TestTube,
  ecg_recording: Activity,
  ecg_ai_analysis: Sparkles,
  diagnosis: FileText,
  treatment_consultation: Pill,
};

function isImageAttachment(fileType: string, fileUrl: string): boolean {
  const ft = fileType.toLowerCase();
  if (ft === 'image' || ft === 'xray' || ft === 'ct' || ft === 'mri' || ft === 'ultrasound' || ft === 'ecg') {
    return true;
  }
  return /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(fileUrl);
}

export const EmrTimelineEvent: React.FC<EmrTimelineEventProps> = ({
  item,
  index,
  forceExpanded,
  defaultExpanded = true,
  compactMode = false,
  highlighted = false,
  onCardClick,
  onViewLabDetail,
  onOpenImageLightbox,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(defaultExpanded);

  useEffect(() => {
    if (forceExpanded !== null) {
      setExpanded(forceExpanded);
    }
  }, [forceExpanded]);

  const { event, data, key } = item;
  const meta = TIMELINE_TYPE_META[event.type] ?? TIMELINE_TYPE_META.clinical_examination;
  const Icon = EVENT_ICON_MAP[event.type] ?? FileText;

  const eventDate = event.occurredAt ? new Date(event.occurredAt) : null;
  const timeStr =
    eventDate && !Number.isNaN(eventDate.getTime())
      ? eventDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      : '';

  const lab = data.result ?? data.labResult;
  const labValues = lab?.values ?? [];
  const labAttachments = lab?.attachments ?? [];
  const abnormalLabCount = labValues.filter((v) => v.isAbnormal).length;
  const isEcgAbnormal =
    event.type === 'ecg_ai_analysis' && /abnormal|high|critical/i.test(event.summary || '');

  const orderNames =
    event.type === 'test_order' || event.type === 'diagnostic_order'
      ? (data.items ?? [])
          .map((i) => formatServiceName(i.service?.serviceName || i.testType?.testName))
          .filter(Boolean)
      : [];

  const titleText = (() => {
    if (event.type === 'chief_complaint') {
      return data.reasonForVisit ? `Lý do khám: ${data.reasonForVisit}` : event.summary;
    }
    if (event.type === 'test_order' || event.type === 'diagnostic_order') {
      return orderNames.length > 0 ? orderNames.join(', ') : formatServiceName(event.summary);
    }
    if (event.type === 'lab_result' || event.type === 'diagnostic_result') {
      return formatServiceName(data.serviceName || data.testName || event.summary) || 'Kết quả xét nghiệm';
    }
    if (event.type === 'diagnosis') {
      return data.diagnosisName
        ? `${data.diagnosisName}${data.icd10Code ? ` (${data.icd10Code})` : ''}`
        : event.summary;
    }
    if (event.type === 'clinical_examination') {
      return 'Phiếu thăm khám lâm sàng tim mạch';
    }
    if (event.type === 'ecg_recording') {
      return 'Bản ghi ECG';
    }
    if (event.type === 'ecg_ai_analysis') {
      return 'Bản ghi ECG (AI hỗ trợ)';
    }
    return event.summary || meta.label;
  })();

  const clinicalSteps = (() => {
    if (event.type !== 'clinical_examination') return [];
    const defs: Array<{ step: ExamStep; label: string; raw?: string }> = [
      { step: 'inspection', label: '1. Nhìn', raw: data.inspectionFindings },
      { step: 'palpation', label: '2. Sờ', raw: data.palpationFindings },
      { step: 'percussion', label: '3. Gõ', raw: data.percussionFindings },
      {
        step: 'auscultation',
        label: '4. Nghe',
        raw: data.auscultationFindings || data.examinationFindings,
      },
    ];
    return defs
      .filter((d) => Boolean(d.raw && d.raw.trim()))
      .map((d) => ({
        ...d,
        parsed: parseStepFindings(d.step, d.raw || ''),
      }));
  })();

  const clinicalAbnormalCount = clinicalSteps.reduce(
    (sum, s) => sum + s.parsed.findings.filter((f) => f.isAbnormal).length,
    0,
  );
  const clinicalParsedCount = clinicalSteps.reduce(
    (sum, s) => sum + s.parsed.findings.length,
    0,
  );

  const hasDetails = (() => {
    switch (event.type) {
      case 'chief_complaint':
        return Boolean(data.symptoms);
      case 'vital_sign_session':
        return (data.observations?.length ?? 0) > 0;
      case 'clinical_examination':
        return Boolean(
          data.inspectionFindings ||
            data.palpationFindings ||
            data.percussionFindings ||
            data.auscultationFindings ||
            data.examinationFindings ||
            data.patientPosition ||
            data.clinicalNotes,
        );
      case 'lab_result':
      case 'diagnostic_result':
        return (
          labValues.length > 0 ||
          labAttachments.length > 0 ||
          Boolean(lab?.overallConclusion || lab?.technicianNotes || lab?.pathologistFindings)
        );
      case 'diagnosis':
        return Boolean(data.notes);
      case 'treatment_consultation':
        return Boolean(
          data.conditionExplanation || data.treatmentPlan || data.lifestyleAdvice || data.nutritionAdvice,
        );
      default:
        return false;
    }
  })();

  const statusBadge = (() => {
    if (event.type === 'lab_result' || event.type === 'diagnostic_result') {
      return abnormalLabCount > 0 ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          {abnormalLabCount} chỉ số bất thường
        </span>
      ) : (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Bình thường
        </span>
      );
    }
    if (event.type === 'ecg_ai_analysis') {
      return (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
            isEcgAbnormal
              ? 'bg-rose-50 text-rose-700 border-rose-200'
              : 'bg-teal-50 text-teal-700 border-teal-200'
          }`}
        >
          {isEcgAbnormal ? 'Có bất thường' : 'Bình thường'}
        </span>
      );
    }
    if (event.type === 'clinical_examination' && clinicalParsedCount > 0) {
      return clinicalAbnormalCount > 0 ? (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
          {clinicalAbnormalCount} dấu hiệu bất thường
        </span>
      ) : (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Bình thường
        </span>
      );
    }
    if (event.type === 'diagnosis') {
      const isFinal = data.diagnosisType === 'final';
      return (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            {isFinal ? 'Chẩn đoán chính thức' : 'Chẩn đoán sơ bộ'}
          </span>
          {data.isPrimary && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">
              <Star className="w-2.5 h-2.5 fill-current" />
              <span>{isFinal ? 'Chính thức chính' : 'Sơ bộ chính'}</span>
            </span>
          )}
        </span>
      );
    }
    return null;
  })();

  return (
    <motion.div
      id={`emr-event-${key}`}
      initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: shouldReduceMotion ? 0 : Math.min(index * 0.04, 0.36) }}
      className="relative pl-8"
    >
      {/* Node tròn trên trục dọc */}
      <span
        className={`absolute -left-[15px] top-3.5 w-7 h-7 rounded-full ${meta.nodeBgClass} ring-4 ${meta.nodeRingClass} shadow-sm flex items-center justify-center text-white`}
      >
        <Icon className="w-3.5 h-3.5" />
      </span>

      {/* Card sự kiện */}
      <div
        className={`rounded-2xl bg-white border border-slate-200/80 border-l-4 ${meta.borderLeftClass} shadow-xs transition-all ${
          highlighted ? 'ring-2 ring-blue-500/60 bg-blue-50/30' : 'hover:border-slate-300/90'
        }`}
      >
        {/* Card header */}
        <div
          onClick={() => {
            if (onCardClick) {
              onCardClick();
            } else if (hasDetails) {
              setExpanded((v) => !v);
            }
          }}
          className={`${compactMode ? 'px-3.5 py-2.5' : 'px-4 py-3'} flex items-start justify-between gap-2 ${
            onCardClick || hasDetails ? 'cursor-pointer select-none' : ''
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {timeStr && (
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">{timeStr}</span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${meta.badgeClass}`}
              >
                {meta.label}
              </span>
              {statusBadge}
            </div>

            <p
              className={`${compactMode ? 'text-xs' : 'text-sm'} font-extrabold tracking-tight leading-snug break-words ${
                isEcgAbnormal ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {titleText}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(event.type === 'lab_result' || event.type === 'diagnostic_result') && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewLabDetail(event);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold transition cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                <span>Xem chi tiết</span>
              </button>
            )}
            {onCardClick ? (
              <span
                className="p-1.5 rounded-lg text-slate-400 group-hover:text-blue-600 transition"
                aria-hidden="true"
              >
                <ChevronRight className="w-4 h-4" />
              </span>
            ) : (
              hasDetails && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((v) => !v);
                  }}
                  aria-expanded={expanded}
                  aria-label={expanded ? 'Thu gọn chi tiết' : 'Mở rộng chi tiết'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
                  />
                </button>
              )
            )}
          </div>
        </div>

        {/* Collapsible body */}
        <AnimatePresence initial={false}>
          {hasDetails && expanded && (
            <motion.div
              initial={shouldReduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-3.5 pt-1 border-t border-slate-100 space-y-2.5 text-xs text-slate-700">
                {event.type === 'chief_complaint' && data.symptoms && (
                  <p className="text-slate-600 italic">Triệu chứng: {data.symptoms}</p>
                )}

                {event.type === 'vital_sign_session' && data.observations && (
                  <div className="flex flex-wrap gap-1.5">
                    {sortVitalObservations(data.observations).map((obs, idx) => {
                      const abn = Boolean(obs.isAbnormal);
                      const flag = (obs.abnormalFlag || '').toLowerCase();
                      const showDown = flag === 'low' || flag === 'l';
                      return (
                        <span
                          key={idx}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            abn
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {abn &&
                            (showDown ? (
                              <ArrowDown className="w-3 h-3 text-rose-600 shrink-0" />
                            ) : (
                              <ArrowUp className="w-3 h-3 text-rose-600 shrink-0" />
                            ))}
                          <span>
                            {obs.item?.itemName || obs.item?.itemCode || 'Chỉ số'}:{' '}
                            <strong className="tabular-nums">{obs.observationValue}</strong>{' '}
                            {obs.item?.unit || ''}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {event.type === 'clinical_examination' && (
                  <div className="space-y-2.5 text-xs">
                    {data.patientPosition && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200/80 text-[11px] font-medium text-slate-700">
                        <span className="font-bold text-slate-500">Tư thế:</span>
                        <span>{data.patientPosition}</span>
                      </div>
                    )}

                    {clinicalSteps.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {clinicalSteps.map(({ step, label, parsed }) => (
                          <div
                            key={step}
                            className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5"
                          >
                            <div className="text-[11px] font-extrabold text-slate-700">
                              {label}
                            </div>
                            {parsed.findings.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {parsed.findings.map((finding) => (
                                  <span
                                    key={finding.siteId}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                      finding.isAbnormal
                                        ? 'bg-orange-50 text-orange-800 border-orange-200'
                                        : 'bg-emerald-50/80 text-emerald-800 border-emerald-200/80'
                                    }`}
                                  >
                                    <span className="font-bold">
                                      {finding.isAbnormal ? '!' : '✓'}
                                    </span>
                                    <span>{formatFindingSentence(finding)}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                            {parsed.extraNote && (
                              <p className="text-[11px] text-slate-600 leading-relaxed">
                                {parsed.findings.length > 0 && (
                                  <span className="font-semibold text-slate-500">Ghi chú thêm: </span>
                                )}
                                {parsed.extraNote}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {data.clinicalNotes && (
                      <div className="p-2.5 rounded-xl bg-purple-50/50 border border-purple-200/70 text-[11px] text-slate-700 leading-relaxed">
                        <span className="font-bold text-purple-800">Nhận định lâm sàng: </span>
                        <span>{data.clinicalNotes}</span>
                      </div>
                    )}
                  </div>
                )}

                {(event.type === 'lab_result' || event.type === 'diagnostic_result') && (
                  <div className="space-y-2.5">
                    {labValues.length > 0 && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                              <th className="py-1.5 px-2.5">Tham số</th>
                              <th className="py-1.5 px-2.5">Kết quả</th>
                              <th className="py-1.5 px-2.5">Đơn vị</th>
                              <th className="py-1.5 px-2.5 text-right">Cờ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {labValues.map((val, vIdx) => {
                              const rawVal = val as typeof val & {
                                valueBoolean?: boolean | null;
                                parameter?: (typeof val.parameter) & {
                                  allowedValues?: Array<string | { value: string; label: string }> | null;
                                };
                              };
                              const enumOpt = Array.isArray(rawVal.parameter?.allowedValues)
                                ? rawVal.parameter.allowedValues.find((opt) =>
                                    typeof opt === 'string' ? opt === rawVal.valueText : opt?.value === rawVal.valueText
                                  )
                                : undefined;
                              const enumLabel = enumOpt
                                ? typeof enumOpt === 'string'
                                  ? enumOpt
                                  : enumOpt.label ?? enumOpt.value
                                : rawVal.valueText;
                              const valDisplay =
                                rawVal.valueNumeric !== null && rawVal.valueNumeric !== undefined
                                  ? rawVal.valueNumeric
                                  : typeof rawVal.valueBoolean === 'boolean'
                                  ? rawVal.valueBoolean
                                    ? 'Có'
                                    : 'Không'
                                  : enumLabel ?? '—';

                              return (
                                <tr
                                  key={val.resultValueId || vIdx}
                                  className={val.isAbnormal ? 'bg-rose-50/60' : 'bg-white'}
                                >
                                  <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                    {val.parameter?.parameterName || val.parameter?.parameterCode || 'Chỉ số'}
                                  </td>
                                  <td
                                    className={`py-1.5 px-2.5 font-bold tabular-nums ${
                                      val.isAbnormal ? 'text-rose-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {valDisplay}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-500">
                                    {val.parameter?.unit || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right">
                                    {val.isAbnormal ? (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">
                                        <ArrowUp className="w-2.5 h-2.5" />
                                        Bất thường
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 font-medium">Bình thường</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {(lab?.overallConclusion || lab?.pathologistFindings || lab?.technicianNotes) && (
                      <div className="p-2.5 rounded-xl bg-teal-50/60 border border-teal-200/70 text-[11px] space-y-1">
                        {lab?.overallConclusion && (
                          <p>
                            <strong className="text-teal-900">Kết luận:</strong> {lab.overallConclusion}
                          </p>
                        )}
                        {lab?.pathologistFindings && (
                          <p>
                            <strong className="text-teal-900">Nhận định:</strong> {lab.pathologistFindings}
                          </p>
                        )}
                        {lab?.technicianNotes && (
                          <p className="text-slate-600 italic">Ghi chú KTV: {lab.technicianNotes}</p>
                        )}
                      </div>
                    )}

                    {labAttachments.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                          Tệp đính kèm ({labAttachments.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {labAttachments.map((att, aIdx) => {
                            const url = resolveAttachmentUrl(att.fileUrl);
                            if (isImageAttachment(att.fileType, att.fileUrl)) {
                              return (
                                <button
                                  key={att.attachmentId || aIdx}
                                  type="button"
                                  onClick={() =>
                                    onOpenImageLightbox(url, att.description || `Tệp đính kèm #${aIdx + 1}`)
                                  }
                                  className="group relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-blue-500 transition cursor-pointer"
                                  title={att.description || 'Xem ảnh phóng to'}
                                >
                                  <img
                                    src={url}
                                    alt={att.description || 'Ảnh cận lâm sàng'}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/25 flex items-center justify-center transition">
                                    <ImageIcon className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition" />
                                  </span>
                                </button>
                              );
                            }
                            return (
                              <a
                                key={att.attachmentId || aIdx}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-blue-700"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>{att.description || `Tệp ${att.fileType}`}</span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {event.type === 'diagnosis' && data.notes && (
                  <p className="text-slate-600 italic">Ghi chú: {data.notes}</p>
                )}

                {event.type === 'treatment_consultation' && (
                  <div className="space-y-1 text-xs">
                    {data.conditionExplanation && (
                      <p>
                        <strong className="text-slate-600">Giải thích tình trạng:</strong>{' '}
                        {data.conditionExplanation}
                      </p>
                    )}
                    {data.treatmentPlan && (
                      <p>
                        <strong className="text-slate-600">Kế hoạch điều trị:</strong> {data.treatmentPlan}
                      </p>
                    )}
                    {data.lifestyleAdvice && (
                      <p>
                        <strong className="text-slate-600">Sinh hoạt:</strong> {data.lifestyleAdvice}
                      </p>
                    )}
                    {data.nutritionAdvice && (
                      <p>
                        <strong className="text-slate-600">Dinh dưỡng:</strong> {data.nutritionAdvice}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
