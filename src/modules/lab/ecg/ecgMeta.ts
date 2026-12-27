import type {
  ConfusionKind,
  ConfusionSegment,
  EcgAnomalyEvent,
  EcgAnomalyType,
  EcgOverallResult,
  EcgReviewVerdict,
  EcgSeverity,
} from '../../../types/ecg';

export const ANOMALY_LABEL_VI: Record<EcgAnomalyType | 'null', string> = {
  afib: 'Rung nhĩ (AFib)',
  pvc: 'Ngoại tâm thu thất (PVC)',
  pac: 'Ngoại tâm thu nhĩ (PAC)',
  vt: 'Nhịp nhanh thất (VT)',
  bradycardia: 'Nhịp chậm',
  tachycardia: 'Nhịp nhanh',
  st_elevation: 'ST chênh lên',
  st_depression: 'ST chênh xuống',
  av_block: 'Block nhĩ thất',
  unclassified: 'Bất thường chưa phân loại',
  null: 'Bất thường chưa phân loại',
};

export function getAnomalyLabel(type: EcgAnomalyType | null): string {
  return ANOMALY_LABEL_VI[type ?? 'null'] ?? 'Bất thường chưa phân loại';
}

export const SEVERITY_LABEL_VI: Record<EcgSeverity, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  critical: 'Nguy cấp',
};

export const VERDICT_LABEL_VI: Record<EcgReviewVerdict, string> = {
  pending: 'Chờ đánh giá',
  true_positive: 'AI đúng (1-1)',
  false_positive: 'Báo nhầm (0-1)',
  uncertain: 'Bỏ sót / Chưa chắc (1-0)',
};

export const CONFUSION_META: Record<
  Exclude<ConfusionKind, '0-0'>,
  { label: string; labelVi: string; fill: string; stroke: string }
> = {
  '1-1': {
    label: 'Detected (1-1)',
    labelVi: 'Phát hiện đúng (1-1)',
    fill: '#86EFAC',
    stroke: '#16A34A',
  },
  '1-0': {
    label: 'Missed (1-0)',
    labelVi: 'Bỏ sót (1-0)',
    fill: '#FCD34D',
    stroke: '#D97706',
  },
  '0-1': {
    label: 'False alarm (0-1)',
    labelVi: 'Báo nhầm (0-1)',
    fill: '#FCA5A5',
    stroke: '#DC2626',
  },
};

export const OVERALL_RESULT_META: Record<
  EcgOverallResult,
  { label: string; bg: string; text: string; border: string }
> = {
  normal: { label: 'Bình thường', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  abnormal: { label: 'Bất thường', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  inconclusive: { label: 'Chưa kết luận', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  poor_signal: { label: 'Tín hiệu kém', bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-300' },
};

export function formatTimeMs(ms: number, showMillis = true): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const millis = Math.floor(safe % 1000);
  const base = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return showMillis ? `${base}.${String(millis).padStart(3, '0')}` : base;
}

function getEventStepRange(event: EcgAnomalyEvent, sampleRateHz: number): [number, number] {
  const details = event.details ?? {};
  const startStep = details.startStep ?? details.startIndex;
  const endStep = details.endStep ?? details.endIndex;
  const start = Number.isInteger(startStep)
    ? Number(startStep)
    : Math.round((event.startOffsetMs * sampleRateHz) / 1000);
  const end = Number.isInteger(endStep)
    ? Number(endStep)
    : Math.max(start, Math.ceil((event.endOffsetMs * sampleRateHz) / 1000) - 1);
  return [start, Math.max(start, end)];
}

export function buildPointAdjustedEvents(
  events: readonly EcgAnomalyEvent[],
  groundTruth: readonly (0 | 1)[] | undefined,
  sampleRateHz: number,
): EcgAnomalyEvent[] {
  if (!groundTruth?.length || sampleRateHz <= 0 || !Number.isFinite(sampleRateHz)) {
    return [...events];
  }

  const predictedEvents = events.filter((event) => event.details?.confusion !== '1-0');
  const predicted = new Uint8Array(groundTruth.length);
  const eventRanges = predictedEvents.map((event) => {
    const [start, end] = getEventStepRange(event, sampleRateHz);
    const clampedStart = Math.max(0, start);
    const clampedEnd = Math.min(groundTruth.length - 1, end);
    if (clampedStart <= clampedEnd) predicted.fill(1, clampedStart, clampedEnd + 1);
    return { event, start: clampedStart, end: clampedEnd };
  });
  const adjusted = predicted.slice();

  for (let i = 0; i < groundTruth.length;) {
    if (groundTruth[i] !== 1) {
      i++;
      continue;
    }

    const start = i;
    while (i < groundTruth.length && groundTruth[i] === 1) i++;
    const end = i - 1;
    let hasPrediction = false;
    for (let step = start; step <= end; step++) {
      if (predicted[step] === 1) {
        hasPrediction = true;
        break;
      }
    }
    if (hasPrediction) adjusted.fill(1, start, end + 1);
  }

  const adjustedEvents: EcgAnomalyEvent[] = [];
  for (let i = 0; i < adjusted.length;) {
    if (adjusted[i] === 0) {
      i++;
      continue;
    }

    const start = i;
    while (i < adjusted.length && adjusted[i] === 1) i++;
    const end = i - 1;
    const contributors = eventRanges.filter(
      ({ start: eventStart, end: eventEnd }) => eventStart <= end && eventEnd >= start,
    );
    const representative = contributors.reduce(
      (best, current) => (current.event.score > best.event.score ? current : best),
    ).event;

    adjustedEvents.push({
      ...representative,
      startOffsetMs: Math.round((start * 1000) / sampleRateHz),
      endOffsetMs: Math.round(((end + 1) * 1000) / sampleRateHz),
      details: {
        ...representative.details,
        startStep: start,
        endStep: end,
        steps: end - start + 1,
        pointAdjusted: true,
        sourceEventIds: contributors.map(({ event }) => event.id),
      },
    });
  }

  return adjustedEvents;
}

/**
 * Thuật toán tạo 4 nhãn dải màu 1-1 / 1-0 / 0-1 / 0-0 (mục 11.3):
 * Gom các điểm liên tiếp cùng trạng thái khác '0-0' thành các segment [startIndex, endIndex].
 */
export function buildConfusionSegments(
  groundTruth: readonly (0 | 1)[],
  predicted: readonly (0 | 1)[],
  sampleRateHz = 100,
): ConfusionSegment[] {
  const len = Math.min(groundTruth.length, predicted.length);
  const segments: ConfusionSegment[] = [];
  const msPerSample = 1000 / Math.max(1, sampleRateHz);

  let currentKind: Exclude<ConfusionKind, '0-0'> | null = null;
  let startIdx = 0;

  for (let i = 0; i < len; i++) {
    const gt = groundTruth[i];
    const pred = predicted[i];
    let kind: ConfusionKind = '0-0';
    if (gt === 1 && pred === 1) kind = '1-1';
    else if (gt === 1 && pred === 0) kind = '1-0';
    else if (gt === 0 && pred === 1) kind = '0-1';

    if (kind === '0-0') {
      if (currentKind !== null) {
        segments.push({
          kind: currentKind,
          startIndex: startIdx,
          endIndex: i - 1,
          startOffsetMs: Math.round(startIdx * msPerSample),
          endOffsetMs: Math.round(i * msPerSample),
        });
        currentKind = null;
      }
    } else if (currentKind === null) {
      currentKind = kind;
      startIdx = i;
    } else if (currentKind !== kind) {
      segments.push({
        kind: currentKind,
        startIndex: startIdx,
        endIndex: i - 1,
        startOffsetMs: Math.round(startIdx * msPerSample),
        endOffsetMs: Math.round(i * msPerSample),
      });
      currentKind = kind;
      startIdx = i;
    }
  }

  if (currentKind !== null) {
    segments.push({
      kind: currentKind,
      startIndex: startIdx,
      endIndex: len - 1,
      startOffsetMs: Math.round(startIdx * msPerSample),
      endOffsetMs: Math.round(len * msPerSample),
    });
  }

  return segments;
}

export function getEventConfusionKind(event: EcgAnomalyEvent): Exclude<ConfusionKind, '0-0'> {
  const raw = event.details?.confusion;
  if (raw === '1-1' || raw === '1-0' || raw === '0-1') return raw;
  if (event.reviewVerdict === 'true_positive') return '1-1';
  if (event.reviewVerdict === 'false_positive') return '0-1';
  if (event.reviewVerdict === 'uncertain') return '1-0';
  return '1-1';
}

export interface EcgThemeTokens {
  wave: string;
  wavePaper: string;
  waveMonitor: string;
  score: string;
  grid: string;
  paperBg: string;
  paperMinor: string;
  paperMajor: string;
  tp: string;
  fp: string;
  uncertain: string;
  sevLow: string;
  sevMedium: string;
  sevHigh: string;
  sevCritical: string;
  brush: string;
  brushBg: string;
}

export function readEcgThemeTokens(): EcgThemeTokens {
  if (typeof window === 'undefined') {
    return {
      wave: '#B91C1C',
      wavePaper: '#111827',
      waveMonitor: '#22C55E',
      score: '#0F766E',
      grid: '#E5E7EB',
      paperBg: '#FFF5F5',
      paperMinor: '#FBD5D5',
      paperMajor: '#F5A3A3',
      tp: '#86EFAC',
      fp: '#FCA5A5',
      uncertain: '#FCD34D',
      sevLow: '#FEF3C7',
      sevMedium: '#FDE68A',
      sevHigh: '#FDBA74',
      sevCritical: '#F87171',
      brush: '#93C5FD',
      brushBg: '#EEF2FF',
    };
  }
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    wave: read('--color-ecg-wave', '#B91C1C'),
    wavePaper: read('--color-ecg-wave-paper', '#111827'),
    waveMonitor: read('--color-ecg-wave-monitor', '#22C55E'),
    score: read('--color-ecg-score', '#0F766E'),
    grid: read('--color-ecg-grid', '#E5E7EB'),
    paperBg: read('--color-ecg-paper-bg', '#FFF5F5'),
    paperMinor: read('--color-ecg-paper-minor', '#FBD5D5'),
    paperMajor: read('--color-ecg-paper-major', '#F5A3A3'),
    tp: read('--color-ecg-tp', '#86EFAC'),
    fp: read('--color-ecg-fp', '#FCA5A5'),
    uncertain: read('--color-ecg-uncertain', '#FCD34D'),
    sevLow: read('--color-sev-low', '#FEF3C7'),
    sevMedium: read('--color-sev-medium', '#FDE68A'),
    sevHigh: read('--color-sev-high', '#FDBA74'),
    sevCritical: read('--color-sev-critical', '#F87171'),
    brush: read('--color-brush', '#93C5FD'),
    brushBg: read('--color-brush-bg', '#EEF2FF'),
  };
}

export function getBandColor(
  event: EcgAnomalyEvent,
  colorBySeverity: boolean,
  tokens: EcgThemeTokens,
): { fill: string; stroke: string; pattern: 'solid' | 'stripe' | 'dots' } {
  if (colorBySeverity) {
    switch (event.severity) {
      case 'critical':
        return { fill: tokens.sevCritical, stroke: '#DC2626', pattern: 'solid' };
      case 'high':
        return { fill: tokens.sevHigh, stroke: '#EA580C', pattern: 'solid' };
      case 'medium':
        return { fill: tokens.sevMedium, stroke: '#D97706', pattern: 'solid' };
      default:
        return { fill: tokens.sevLow, stroke: '#CA8A04', pattern: 'solid' };
    }
  }
  return { fill: tokens.tp, stroke: '#16A34A', pattern: 'solid' };
}
