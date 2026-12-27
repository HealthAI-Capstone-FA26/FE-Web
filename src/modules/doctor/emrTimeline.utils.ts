import type {
  LabResultAttachmentItem,
  LabResultValueItem,
  TimelineEvent,
  TimelineEventType,
} from '../../services/doctor/case-timeline.service';
import { formatServiceName } from '../../utils/serviceName';

export type EmrFilterGroup =
  | 'all'
  | 'intake_vitals'
  | 'clinical'
  | 'paraclinical'
  | 'diagnosis_treatment';

export type EmrSortOrder = 'desc' | 'asc';

export interface VitalObservationItem {
  observationValue?: string | number | null;
  isAbnormal?: boolean;
  abnormalFlag?: string | null;
  item?: {
    itemName?: string | null;
    itemCode?: string | null;
    unit?: string | null;
  } | null;
}

export interface OrderItemSummary {
  orderItemId?: string;
  status?: string;
  service?: {
    serviceName?: string | null;
    serviceCode?: string | null;
  } | null;
  testType?: {
    testName?: string | null;
    testCode?: string | null;
  } | null;
}

export interface LabResultPayload {
  labResultId?: string;
  overallConclusion?: string | null;
  resultStatus?: string | null;
  technicianNotes?: string | null;
  pathologistFindings?: string | null;
  values?: LabResultValueItem[];
  attachments?: LabResultAttachmentItem[];
}

export interface TypedTimelineEventData {
  reasonForVisit?: string;
  symptoms?: string;
  observations?: VitalObservationItem[];
  auscultationFindings?: string;
  inspectionFindings?: string;
  palpationFindings?: string;
  percussionFindings?: string;
  patientPosition?: string;
  examinationFindings?: string;
  clinicalNotes?: string;
  items?: OrderItemSummary[];
  result?: LabResultPayload;
  labResult?: LabResultPayload;
  serviceName?: string;
  testName?: string;
  category?: string;
  modality?: string;
  panelGroup?: string;
  diagnosisType?: string;
  diagnosisName?: string;
  icd10Code?: string;
  isPrimary?: boolean;
  notes?: string;
  conditionExplanation?: string;
  treatmentPlan?: string;
  lifestyleAdvice?: string;
  nutritionAdvice?: string;
}

export interface IndexedTimelineEvent {
  key: string;
  event: TimelineEvent;
  data: TypedTimelineEventData;
  group: Exclude<EmrFilterGroup, 'all'>;
}

export interface TimelineEventVisualMeta {
  label: string;
  group: Exclude<EmrFilterGroup, 'all'>;
  borderLeftClass: string;
  nodeBgClass: string;
  nodeRingClass: string;
  badgeClass: string;
  iconColorClass: string;
}

export const EMR_FILTER_TABS: ReadonlyArray<{ id: EmrFilterGroup; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'intake_vitals', label: 'Tiếp nhận & Sinh hiệu' },
  { id: 'clinical', label: 'Khám lâm sàng' },
  { id: 'paraclinical', label: 'Cận lâm sàng (Lab/ECG)' },
  { id: 'diagnosis_treatment', label: 'Chẩn đoán & Điều trị' },
];

export const TIMELINE_TYPE_META: Record<TimelineEventType, TimelineEventVisualMeta> = {
  chief_complaint: {
    label: 'Tiếp nhận khám',
    group: 'intake_vitals',
    borderLeftClass: 'border-l-blue-500',
    nodeBgClass: 'bg-blue-600',
    nodeRingClass: 'ring-blue-100',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    iconColorClass: 'text-blue-600',
  },
  vital_sign_session: {
    label: 'Đo sinh hiệu',
    group: 'intake_vitals',
    borderLeftClass: 'border-l-emerald-500',
    nodeBgClass: 'bg-emerald-600',
    nodeRingClass: 'ring-emerald-100',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconColorClass: 'text-emerald-600',
  },
  clinical_examination: {
    label: 'Khám lâm sàng',
    group: 'clinical',
    borderLeftClass: 'border-l-purple-500',
    nodeBgClass: 'bg-purple-600',
    nodeRingClass: 'ring-purple-100',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    iconColorClass: 'text-purple-600',
  },
  test_order: {
    label: 'Chỉ định CLS',
    group: 'paraclinical',
    borderLeftClass: 'border-l-indigo-500',
    nodeBgClass: 'bg-indigo-600',
    nodeRingClass: 'ring-indigo-100',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    iconColorClass: 'text-indigo-600',
  },
  diagnostic_order: {
    label: 'Chỉ định chẩn đoán',
    group: 'paraclinical',
    borderLeftClass: 'border-l-indigo-500',
    nodeBgClass: 'bg-indigo-600',
    nodeRingClass: 'ring-indigo-100',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    iconColorClass: 'text-indigo-600',
  },
  lab_result: {
    label: 'Kết quả xét nghiệm',
    group: 'paraclinical',
    borderLeftClass: 'border-l-teal-500',
    nodeBgClass: 'bg-teal-600',
    nodeRingClass: 'ring-teal-100',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    iconColorClass: 'text-teal-600',
  },
  diagnostic_result: {
    label: 'Kết quả CLS',
    group: 'paraclinical',
    borderLeftClass: 'border-l-teal-500',
    nodeBgClass: 'bg-teal-600',
    nodeRingClass: 'ring-teal-100',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    iconColorClass: 'text-teal-600',
  },
  ecg_recording: {
    label: 'Bản ghi ECG',
    group: 'paraclinical',
    borderLeftClass: 'border-l-rose-500',
    nodeBgClass: 'bg-rose-600',
    nodeRingClass: 'ring-rose-100',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    iconColorClass: 'text-rose-600',
  },
  ecg_ai_analysis: {
    label: 'Phân tích AI ECG',
    group: 'paraclinical',
    borderLeftClass: 'border-l-fuchsia-500',
    nodeBgClass: 'bg-fuchsia-600',
    nodeRingClass: 'ring-fuchsia-100',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
    iconColorClass: 'text-fuchsia-600',
  },
  diagnosis: {
    label: 'Chẩn đoán',
    group: 'diagnosis_treatment',
    borderLeftClass: 'border-l-amber-500',
    nodeBgClass: 'bg-amber-500',
    nodeRingClass: 'ring-amber-100',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    iconColorClass: 'text-amber-600',
  },
  treatment_consultation: {
    label: 'Tư vấn điều trị',
    group: 'diagnosis_treatment',
    borderLeftClass: 'border-l-cyan-500',
    nodeBgClass: 'bg-cyan-600',
    nodeRingClass: 'ring-cyan-100',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    iconColorClass: 'text-cyan-600',
  },
};

export function toTypedEventData(raw: unknown): TypedTimelineEventData {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return raw as TypedTimelineEventData;
  }
  return {};
}

export function buildIndexedEvents(timeline: TimelineEvent[]): IndexedTimelineEvent[] {
  const aiAnalysisEvents = timeline.filter((ev) => ev.type === 'ecg_ai_analysis');
  const aiRecordingIds = new Set(
    aiAnalysisEvents
      .map((ev) => {
        const d = ev.data as Record<string, any> | undefined;
        return d?.recordingId || d?.ecgRecordingId || null;
      })
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  );
  const hasAnyAiAnalysis = aiAnalysisEvents.length > 0;

  const filteredTimeline = timeline.filter((ev) => {
    if (ev.type !== 'ecg_recording') return true;
    if (!hasAnyAiAnalysis) return true;
    if (aiRecordingIds.size === 0) return false;
    const d = ev.data as Record<string, any> | undefined;
    const recId = d?.recordingId || d?.ecgRecordingId || d?.id;
    return typeof recId === 'string' ? !aiRecordingIds.has(recId) : false;
  });

  return filteredTimeline.map((event, idx) => {
    const meta = TIMELINE_TYPE_META[event.type];
    return {
      key: `${event.type}-${event.occurredAt}-${idx}`,
      event,
      data: toTypedEventData(event.data),
      group: meta?.group ?? 'clinical',
    };
  });
}

function eventSearchableText(item: IndexedTimelineEvent): string {
  const { event, data } = item;
  const parts: string[] = [
    event.summary || '',
    TIMELINE_TYPE_META[event.type]?.label ?? event.type,
    data.reasonForVisit ?? '',
    data.symptoms ?? '',
    data.auscultationFindings ?? '',
    data.inspectionFindings ?? '',
    data.palpationFindings ?? '',
    data.percussionFindings ?? '',
    data.examinationFindings ?? '',
    data.clinicalNotes ?? '',
    data.serviceName ?? '',
    data.testName ?? '',
    data.diagnosisName ?? '',
    data.icd10Code ?? '',
    data.conditionExplanation ?? '',
    data.treatmentPlan ?? '',
  ];
  if (Array.isArray(data.items)) {
    for (const oi of data.items) {
      parts.push(oi.service?.serviceName ?? '', oi.testType?.testName ?? '');
    }
  }
  if (Array.isArray(data.observations)) {
    for (const obs of data.observations) {
      parts.push(obs.item?.itemName ?? '', obs.item?.itemCode ?? '', String(obs.observationValue ?? ''));
    }
  }
  const lab = data.result ?? data.labResult;
  if (lab?.overallConclusion) parts.push(lab.overallConclusion);
  if (Array.isArray(lab?.values)) {
    for (const v of lab.values) {
      parts.push(v.parameter?.parameterName ?? '', v.parameter?.parameterCode ?? '', String(v.valueNumeric ?? v.valueText ?? ''));
    }
  }
  return parts.join(' ').toLowerCase();
}

export function filterAndSortEvents(
  items: IndexedTimelineEvent[],
  group: EmrFilterGroup,
  query: string,
  sortOrder: EmrSortOrder,
): IndexedTimelineEvent[] {
  const q = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (group !== 'all' && item.group !== group) return false;
    if (q && !eventSearchableText(item).includes(q)) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    const ta = a.event.occurredAt ? new Date(a.event.occurredAt).getTime() : 0;
    const tb = b.event.occurredAt ? new Date(b.event.occurredAt).getTime() : 0;
    return sortOrder === 'desc' ? tb - ta : ta - tb;
  });
}

export interface DateGroupedEvents {
  dateKey: string;
  dateLabel: string;
  items: IndexedTimelineEvent[];
}

export function groupEventsByDate(items: IndexedTimelineEvent[]): DateGroupedEvents[] {
  const now = new Date();
  const todayStr = now.toLocaleDateString('vi-VN');
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = yesterday.toLocaleDateString('vi-VN');

  const map = new Map<string, DateGroupedEvents>();

  for (const item of items) {
    const d = item.event.occurredAt ? new Date(item.event.occurredAt) : null;
    const isValid = d !== null && !Number.isNaN(d.getTime());
    const dateKey = isValid
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      : 'unknown';
    const rawLocale = isValid ? d.toLocaleDateString('vi-VN') : '';
    const dateLabel = !isValid
      ? 'Không rõ ngày'
      : rawLocale === todayStr
        ? `Hôm nay · ${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
        : rawLocale === yesterdayStr
          ? `Hôm qua · ${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
          : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const existing = map.get(dateKey);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(dateKey, { dateKey, dateLabel, items: [item] });
    }
  }

  return Array.from(map.values());
}

export interface LatestVitalSnapshot {
  hr?: { value: string; unit: string; abnormal: boolean };
  bp?: { value: string; unit: string; abnormal: boolean };
  spo2?: { value: string; unit: string; abnormal: boolean };
  temp?: { value: string; unit: string; abnormal: boolean };
  eventKey?: string;
}

export function extractLatestVitals(items: IndexedTimelineEvent[]): LatestVitalSnapshot | null {
  const vitalEvents = items
    .filter((i) => i.event.type === 'vital_sign_session')
    .sort((a, b) => new Date(b.event.occurredAt).getTime() - new Date(a.event.occurredAt).getTime());

  const latest = vitalEvents[0];
  if (!latest) return null;

  const obsList = latest.data.observations ?? [];
  const snap: LatestVitalSnapshot = { eventKey: latest.key };

  let sbp: VitalObservationItem | undefined;
  let dbp: VitalObservationItem | undefined;

  for (const obs of obsList) {
    const code = (obs.item?.itemCode ?? '').toUpperCase();
    const name = (obs.item?.itemName ?? '').toLowerCase();
    const val = obs.observationValue != null ? String(obs.observationValue) : '';
    if (!val) continue;

    if (code === 'HR' || code === 'PULSE' || name.includes('mạch') || name.includes('nhịp tim')) {
      snap.hr = { value: val, unit: obs.item?.unit ?? 'bpm', abnormal: Boolean(obs.isAbnormal) };
    } else if (code === 'SBP' || code === 'SYS_BP' || name.includes('tâm thu')) {
      sbp = obs;
    } else if (code === 'DBP' || code === 'DIA_BP' || name.includes('tâm trương')) {
      dbp = obs;
    } else if (code === 'BP' || name.includes('huyết áp')) {
      snap.bp = { value: val, unit: obs.item?.unit ?? 'mmHg', abnormal: Boolean(obs.isAbnormal) };
    } else if (code === 'SPO2' || name.includes('spo2') || name.includes('oxy')) {
      snap.spo2 = { value: val, unit: obs.item?.unit ?? '%', abnormal: Boolean(obs.isAbnormal) };
    } else if (code === 'TEMP' || name.includes('nhiệt')) {
      snap.temp = { value: val, unit: obs.item?.unit ?? '°C', abnormal: Boolean(obs.isAbnormal) };
    }
  }

  if (!snap.bp && (sbp || dbp)) {
    const sVal = sbp?.observationValue ?? '—';
    const dVal = dbp?.observationValue ?? '—';
    snap.bp = {
      value: `${sVal}/${dVal}`,
      unit: sbp?.item?.unit ?? 'mmHg',
      abnormal: Boolean(sbp?.isAbnormal || dbp?.isAbnormal),
    };
  }

  return snap.hr || snap.bp || snap.spo2 || snap.temp ? snap : null;
}

export function sortVitalObservations(observations: VitalObservationItem[]): VitalObservationItem[] {
  return [...observations].sort((a, b) => {
    const codeA = (a.item?.itemCode ?? '').toUpperCase();
    const codeB = (b.item?.itemCode ?? '').toUpperCase();
    const codeDiff = codeA.localeCompare(codeB);
    if (codeDiff !== 0) return codeDiff;
    return (a.item?.itemName ?? '').localeCompare(b.item?.itemName ?? '', 'vi');
  });
}

export interface ParaclinicalSummaryItem {
  name: string;
  done: boolean;
  abnormalCount: number;
  eventKey: string;
}

export function extractParaclinicalSummary(items: IndexedTimelineEvent[]): ParaclinicalSummaryItem[] {
  const resultMap = new Map<string, ParaclinicalSummaryItem>();

  for (const item of items) {
    if (item.event.type === 'test_order' || item.event.type === 'diagnostic_order') {
      for (const oi of item.data.items ?? []) {
        const rawName = oi.service?.serviceName || oi.testType?.testName;
        const name = formatServiceName(rawName);
        if (!name) continue;
        if (!resultMap.has(name)) {
          resultMap.set(name, { name, done: false, abnormalCount: 0, eventKey: item.key });
        }
      }
    }
  }

  for (const item of items) {
    if (item.event.type === 'lab_result' || item.event.type === 'diagnostic_result') {
      const name =
        formatServiceName(item.data.serviceName || item.data.testName || item.event.summary) ||
        'Xét nghiệm';
      const lab = item.data.result ?? item.data.labResult;
      const abnormalCount = (lab?.values ?? []).filter((v) => v.isAbnormal).length;
      resultMap.set(name, { name, done: true, abnormalCount, eventKey: item.key });
    } else if (item.event.type === 'ecg_recording' || item.event.type === 'ecg_ai_analysis') {
      const name = item.event.type === 'ecg_ai_analysis' ? 'Phân tích AI ECG' : 'Bản ghi sóng (ECG)';
      const isAbn = item.event.type === 'ecg_ai_analysis' && /abnormal|high|critical/i.test(item.event.summary || '');
      resultMap.set(name, {
        name,
        done: true,
        abnormalCount: isAbn ? 1 : 0,
        eventKey: item.key,
      });
    }
  }

  return Array.from(resultMap.values());
}

export function calculateAgeLabel(dateOfBirth?: string): string | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age >= 0 ? `${age} tuổi` : null;
}

export function formatEncounterStatus(status?: string): { label: string; cls: string } {
  switch (status) {
    case 'finished':
    case 'completed':
      return { label: 'Hoàn tất khám', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'awaiting_review':
      return { label: 'Chờ kết luận', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'waiting_cls':
      return { label: 'Đang làm CLS', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'in_progress':
      return { label: 'Đang khám', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'waiting_for_doctor':
      return { label: 'Chờ khám', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    default:
      return { label: status || 'Đang xử lý', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}
