export type RiskLevelKey = 'normal' | 'low' | 'medium' | 'high' | 'critical';

export interface ApplicableThresholdBand {
  labThresholdId?: string;
  riskLevel: RiskLevelKey;
  rangeMin?: number;
  rangeMax?: number;
  gender?: string | null;
  ageMin?: number | null;
  ageMax?: number | null;
  effectiveFrom?: string | null;
}

export const RISK_LEVEL_META: Record<
  RiskLevelKey,
  { label: string; shortLabel: string; badgeCls: string; pillCls: string }
> = {
  normal: {
    label: 'Bình thường (Normal)',
    shortLabel: 'Bình thường',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pillCls: 'bg-emerald-50/90 text-emerald-800 border-emerald-200',
  },
  low: {
    label: 'Thấp / Dưới ngưỡng (Low)',
    shortLabel: 'Thấp',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-300',
    pillCls: 'bg-amber-50/80 text-amber-800 border-amber-200',
  },
  medium: {
    label: 'Trung bình / Cận cao (Medium)',
    shortLabel: 'Trung bình',
    badgeCls: 'bg-orange-50 text-orange-800 border-orange-300',
    pillCls: 'bg-orange-50/80 text-orange-800 border-orange-200',
  },
  high: {
    label: 'Vượt ngưỡng cao (High)',
    shortLabel: 'Cao',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-300',
    pillCls: 'bg-rose-50 text-rose-700 border-rose-300',
  },
  critical: {
    label: 'Báo động đỏ / Nguy kịch (Critical)',
    shortLabel: 'Nguy kịch',
    badgeCls: 'bg-rose-500/85 text-white border-rose-600/80 font-extrabold shadow-xs',
    pillCls: 'bg-rose-500/85 text-white border-rose-600/80 font-bold shadow-xs',
  },
};

export function calculatePatientAge(dateOfBirth?: string | null, atDate?: Date): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  const at = atDate ?? new Date();
  let age = at.getFullYear() - dob.getFullYear();
  const m = at.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < dob.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function normalizePatientGender(gender?: string | null): 'male' | 'female' | null {
  if (!gender) return null;
  const g = gender.toLowerCase().trim();
  if (g === 'male' || g === 'nam' || g === 'm') return 'male';
  if (g === 'female' || g === 'nữ' || g === 'nu' || g === 'f') return 'female';
  return null;
}

export function parseEffectiveFromMs(raw?: string | Date | null): number | null {
  if (!raw) return null;
  const ms = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
  return Number.isNaN(ms) ? null : ms;
}

export function isMissingAgeForThreshold(
  rawThresholds: any[] | undefined | null,
  patient?: { dateOfBirth?: string | null } | null,
): boolean {
  if (!Array.isArray(rawThresholds) || rawThresholds.length === 0) return false;
  if (calculatePatientAge(patient?.dateOfBirth) !== null) return false;
  return rawThresholds.some(
    (t) =>
      t &&
      t.isActive !== false &&
      ((t.ageMin !== null && t.ageMin !== undefined) || (t.ageMax !== null && t.ageMax !== undefined)),
  );
}

/**
 * Lọc các ngưỡng tham chiếu áp dụng đúng theo Tuổi + Giới tính + phiên bản effectiveFrom mới nhất
 * (đồng bộ với ResultThresholdResolver ở Backend — loại ngưỡng chưa tới ngày hiệu lực, chỉ giữ effectiveFrom mới nhất,
 * và khi thiếu ngày sinh chỉ lấy ngưỡng không ràng buộc tuổi thay vì trộn lẫn các nhóm tuổi).
 */
export function resolveApplicableThresholdBands(
  rawThresholds: any[] | undefined | null,
  patient?: { dateOfBirth?: string | null; gender?: string | null } | null,
  atDate?: Date | string | null,
): ApplicableThresholdBand[] {
  if (!Array.isArray(rawThresholds) || rawThresholds.length === 0) return [];
  const at =
    atDate instanceof Date
      ? atDate
      : atDate && !Number.isNaN(Date.parse(atDate))
        ? new Date(atDate)
        : new Date();
  const atMs = at.getTime();
  const age = calculatePatientAge(patient?.dateOfBirth, at);
  const gender = normalizePatientGender(patient?.gender);

  const active = rawThresholds.filter((t) => {
    if (!t || t.isActive === false) return false;
    const effMs = parseEffectiveFromMs(t.effectiveFrom);
    return effMs === null || effMs <= atMs;
  });
  const poolByAge = active.filter((t) => {
    if (age === null) {
      return (t.ageMin === null || t.ageMin === undefined) && (t.ageMax === null || t.ageMax === undefined);
    }
    const minOk = t.ageMin === null || t.ageMin === undefined || Number(t.ageMin) <= age;
    const maxOk = t.ageMax === null || t.ageMax === undefined || Number(t.ageMax) >= age;
    return minOk && maxOk;
  });

  if (poolByAge.length === 0) return [];

  const exactGenderRows = gender
    ? poolByAge.filter((t) => normalizePatientGender(t.gender) === gender)
    : [];
  const neutralGenderRows = poolByAge.filter((t) => !t.gender);
  const genderPool = exactGenderRows.length > 0 ? exactGenderRows : neutralGenderRows;

  if (genderPool.length === 0) return [];

  let specificPool = genderPool;
  if (age !== null && genderPool.length > 1) {
    const spans = genderPool.map((t) => {
      const min = t.ageMin !== null && t.ageMin !== undefined ? Number(t.ageMin) : 0;
      const max = t.ageMax !== null && t.ageMax !== undefined ? Number(t.ageMax) : 200;
      return max - min;
    });
    const minSpan = Math.min(...spans);
    specificPool = genderPool.filter((t) => {
      const min = t.ageMin !== null && t.ageMin !== undefined ? Number(t.ageMin) : 0;
      const max = t.ageMax !== null && t.ageMax !== undefined ? Number(t.ageMax) : 200;
      return max - min === minSpan;
    });
  }

  const datedEntries = specificPool
    .map((t) => ({ row: t, effMs: parseEffectiveFromMs(t.effectiveFrom) }))
    .filter((x): x is { row: any; effMs: number } => x.effMs !== null);
  if (datedEntries.length > 0) {
    const latestEffectiveMs = Math.max(...datedEntries.map((x) => x.effMs));
    specificPool = datedEntries
      .filter((x) => x.effMs === latestEffectiveMs)
      .map((x) => x.row);
  }

  const seen = new Set<string>();
  const bands: ApplicableThresholdBand[] = [];
  for (const t of specificPool) {
    const riskLevel = (t.riskLevel || 'normal') as RiskLevelKey;
    const rangeMin =
      t.rangeMin !== null && t.rangeMin !== undefined && t.rangeMin !== '' ? Number(t.rangeMin) : undefined;
    const rangeMax =
      t.rangeMax !== null && t.rangeMax !== undefined && t.rangeMax !== '' ? Number(t.rangeMax) : undefined;
    const key = `${riskLevel}:${rangeMin ?? 'null'}:${rangeMax ?? 'null'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bands.push({
      labThresholdId: t.labThresholdId || t.thresholdId,
      riskLevel,
      rangeMin,
      rangeMax,
      gender: t.gender,
      ageMin: t.ageMin,
      ageMax: t.ageMax,
      effectiveFrom: t.effectiveFrom ?? null,
    });
  }

  bands.sort((a, b) => {
    const aMin = a.rangeMin ?? -Infinity;
    const bMin = b.rangeMin ?? -Infinity;
    if (aMin !== bMin) return aMin - bMin;
    const aMax = a.rangeMax ?? Infinity;
    const bMax = b.rangeMax ?? Infinity;
    return aMax - bMax;
  });

  return bands;
}

export function formatBandRange(band?: { rangeMin?: number; rangeMax?: number } | null): string {
  if (!band) return 'Chưa có thông tin';
  const { rangeMin: min, rangeMax: max } = band;
  if (min !== undefined && max !== undefined) return `${min} – ${max}`;
  if (min !== undefined) return `≥ ${min}`;
  if (max !== undefined) return `≤ ${max}`;
  return 'Chưa có thông tin';
}

export function evaluateNumericAgainstBands(
  value: number | undefined,
  bands: ApplicableThresholdBand[],
): {
  matchedBand: ApplicableThresholdBand | null;
  normalBand: ApplicableThresholdBand | null;
  isAbnormal: boolean;
  riskLevel: RiskLevelKey;
  noMatchingBand: boolean;
} {
  const normalBand = bands.find((b) => b.riskLevel === 'normal') ?? null;
  if (value === undefined || !Number.isFinite(value)) {
    return { matchedBand: null, normalBand, isAbnormal: false, riskLevel: 'normal', noMatchingBand: false };
  }
  if (bands.length === 0) {
    return { matchedBand: null, normalBand, isAbnormal: false, riskLevel: 'normal', noMatchingBand: true };
  }

  const matchedBand =
    bands.find((b) => {
      const min = b.rangeMin ?? -Infinity;
      const max = b.rangeMax ?? Infinity;
      return value >= min && value <= max;
    }) ?? null;

  if (matchedBand) {
    const isAbnormal = matchedBand.riskLevel !== 'normal';
    return {
      matchedBand,
      normalBand,
      isAbnormal,
      riskLevel: matchedBand.riskLevel,
      noMatchingBand: false,
    };
  }

  return { matchedBand: null, normalBand, isAbnormal: false, riskLevel: 'normal', noMatchingBand: true };
}
