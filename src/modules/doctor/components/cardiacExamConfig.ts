export type ExamStep = 'inspection' | 'palpation' | 'percussion' | 'auscultation';

export interface ExamFinding {
  step: ExamStep;
  siteId: string;
  valueId: string;
  isAbnormal: boolean;
  grade?: number;
  numericValue?: number;
  detail?: string;
}

export interface ExamOptionConfig {
  id: string;
  label: string;
  sentence: string;
  isAbnormal: boolean;
  allowDetail?: boolean;
  gradeScale?: 4 | 6;
  supportsNumeric?: boolean;
  numericLabel?: string;
  numericUnit?: string;
  numericMin?: number;
  numericMax?: number;
  legacyAliases?: string[];
}

export interface ExamSiteConfig {
  id: string;
  step: ExamStep;
  label: string;
  anatomicalHint: string;
  /** Tọa độ trên SVG viewBox 0 0 320 300 */
  x: number;
  y: number;
  /** Có ghép tên điểm làm tiền tố câu không (dùng cho 5 ổ van tim) */
  prefixSiteLabel?: boolean;
  /** Có bỏ qua khi bấm "Đánh dấu bình thường" không */
  skipAutoNormal?: boolean;
  options: ExamOptionConfig[];
}

export interface ExamStepMeta {
  id: ExamStep;
  label: string;
  shortDesc: string;
}

export const EXAM_STEPS: ExamStepMeta[] = [
  { id: 'inspection', label: '1. Nhìn', shortDesc: 'Tĩnh mạch cổ, niêm mạc, thành ngực, sẹo mổ' },
  { id: 'palpation', label: '2. Sờ', shortDesc: 'Mỏm tim, rung miêu, dấu Harzer, mạch ngoại vi' },
  { id: 'percussion', label: '3. Gõ', shortDesc: 'Diện đục tim, phổi hai bên' },
  { id: 'auscultation', label: '4. Nghe', shortDesc: '5 ổ van tim, nhịp tim, phổi' },
];

const createValveOptions = (): ExamOptionConfig[] => [
  {
    id: 'normal',
    label: 'T1 T2 rõ, không âm thổi',
    sentence: 'T1 T2 rõ, không âm thổi',
    isAbnormal: false,
  },
  {
    id: 'systolic_murmur',
    label: 'Âm thổi tâm thu',
    sentence: 'âm thổi tâm thu',
    isAbnormal: true,
    gradeScale: 6,
    allowDetail: true,
  },
  {
    id: 'diastolic_murmur',
    label: 'Âm thổi tâm trương',
    sentence: 'âm thổi tâm trương',
    isAbnormal: true,
    gradeScale: 4,
    allowDetail: true,
  },
];

export const CARDIAC_EXAM_SITES: ExamSiteConfig[] = [
  // ── 1. NHÌN (Inspection) ──
  {
    id: 'lips_extremities',
    step: 'inspection',
    label: 'Môi, niêm mạc, đầu chi',
    anatomicalHint: 'Vùng mặt / môi & đầu chi',
    x: 160,
    y: 38,
    options: [
      {
        id: 'normal',
        label: 'Hồng hào',
        sentence: 'Môi, niêm mạc, đầu chi hồng hào',
        isAbnormal: false,
        legacyAliases: ['Da niêm mạc hồng hào', 'Môi & đầu chi không tím tái'],
      },
      {
        id: 'cyanosis',
        label: 'Tím tái',
        sentence: 'Môi, niêm mạc, đầu chi tím tái',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'jugular_vein',
    step: 'inspection',
    label: 'Tĩnh mạch cổ',
    anatomicalHint: 'Vùng cổ phải bệnh nhân (tư thế 45°)',
    x: 142,
    y: 78,
    options: [
      {
        id: 'normal',
        label: 'Không nổi',
        sentence: 'Tĩnh mạch cổ không nổi',
        isAbnormal: false,
      },
      {
        id: 'distended',
        label: 'Nổi ở tư thế 45°',
        sentence: 'Tĩnh mạch cổ nổi ở tư thế 45°',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'chest_wall',
    step: 'inspection',
    label: 'Thành ngực',
    anatomicalHint: 'Hình dáng lồng ngực phía trước',
    x: 160,
    y: 138,
    options: [
      {
        id: 'symmetric',
        label: 'Cân đối',
        sentence: 'Thành ngực cân đối',
        isAbnormal: false,
        legacyAliases: ['Lồng ngực cân đối'],
      },
      {
        id: 'deformed',
        label: 'Biến dạng',
        sentence: 'Thành ngực biến dạng',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'surgical_scar',
    step: 'inspection',
    label: 'Sẹo mổ',
    anatomicalHint: 'Dọc xương ức / thành ngực',
    x: 160,
    y: 196,
    options: [
      {
        id: 'none',
        label: 'Không có',
        sentence: 'Không có sẹo mổ cũ',
        isAbnormal: false,
      },
      {
        id: 'present',
        label: 'Có',
        sentence: 'Có sẹo mổ cũ',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },

  // ── 2. SỜ (Palpation) ──
  {
    id: 'thrill',
    step: 'palpation',
    label: 'Rung miêu',
    anatomicalHint: 'Vùng trước tim',
    x: 186,
    y: 178,
    options: [
      {
        id: 'none',
        label: 'Không có',
        sentence: 'Không có rung miêu',
        isAbnormal: false,
      },
      {
        id: 'present',
        label: 'Có',
        sentence: 'Có rung miêu',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'apex_beat',
    step: 'palpation',
    label: 'Mỏm tim',
    anatomicalHint: 'KLS 5 đường trung đòn trái BN',
    x: 218,
    y: 218,
    options: [
      {
        id: 'normal',
        label: 'KLS 5 đường trung đòn trái',
        sentence: 'Mỏm tim KLS 5 đường trung đòn trái',
        isAbnormal: false,
      },
      {
        id: 'displaced',
        label: 'Lệch vị trí',
        sentence: 'Mỏm tim lệch vị trí',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'hartzer_sign',
    step: 'palpation',
    label: 'Dấu Harzer',
    anatomicalHint: 'Vùng mũi ức / thượng vị',
    x: 160,
    y: 236,
    options: [
      {
        id: 'negative',
        label: '(-)',
        sentence: 'Dấu Harzer (-)',
        isAbnormal: false,
        legacyAliases: ['Dấu hiệu Hartzer (-)', 'Dấu Hartzer (-)', 'Dấu hiệu Harzer (-)'],
      },
      {
        id: 'positive',
        label: '(+)',
        sentence: 'Dấu Harzer (+)',
        isAbnormal: true,
        allowDetail: true,
        legacyAliases: ['Dấu hiệu Hartzer (+)', 'Dấu Hartzer (+)', 'Dấu hiệu Harzer (+)'],
      },
    ],
  },
  {
    id: 'peripheral_pulse',
    step: 'palpation',
    label: 'Mạch ngoại vi',
    anatomicalHint: 'Động mạch cánh tay / quay',
    x: 54,
    y: 218,
    options: [
      {
        id: 'normal',
        label: 'Bắt rõ, đều',
        sentence: 'Mạch ngoại vi bắt rõ, đều',
        isAbnormal: false,
        legacyAliases: ['Mạch ngoại vi bắt rõ đều'],
      },
      {
        id: 'weak_irregular',
        label: 'Yếu hoặc không đều',
        sentence: 'Mạch ngoại vi yếu hoặc không đều',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },

  // ── 3. GÕ (Percussion) ──
  {
    id: 'bilateral_lungs',
    step: 'percussion',
    label: 'Phổi hai bên',
    anatomicalHint: 'Phổi phải & trái phía trước',
    x: 108,
    y: 146,
    options: [
      {
        id: 'clear',
        label: 'Gõ trong',
        sentence: 'Phổi hai bên gõ trong',
        isAbnormal: false,
        legacyAliases: ['Phổi gõ trong 2 bên'],
      },
      {
        id: 'abnormal',
        label: 'Bất thường',
        sentence: 'Phổi hai bên gõ bất thường',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'cardiac_dullness',
    step: 'percussion',
    label: 'Diện đục tim',
    anatomicalHint: 'Vùng tim phía trước',
    x: 194,
    y: 188,
    options: [
      {
        id: 'normal',
        label: 'Trong giới hạn bình thường',
        sentence: 'Diện đục tim trong giới hạn bình thường',
        isAbnormal: false,
      },
      {
        id: 'enlarged',
        label: 'Giãn rộng',
        sentence: 'Diện đục tim giãn rộng',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },

  // ── 4. NGHE (Auscultation) ──
  {
    id: 'aortic_valve',
    step: 'auscultation',
    label: 'Ổ van ĐM chủ',
    anatomicalHint: 'KLS 2 bờ phải xương ức (Phải BN)',
    x: 132,
    y: 124,
    prefixSiteLabel: true,
    options: createValveOptions(),
  },
  {
    id: 'pulmonary_valve',
    step: 'auscultation',
    label: 'Ổ van ĐM phổi',
    anatomicalHint: 'KLS 2 bờ trái xương ức (Trái BN)',
    x: 188,
    y: 124,
    prefixSiteLabel: true,
    options: createValveOptions(),
  },
  {
    id: 'erb_point',
    step: 'auscultation',
    label: 'Ổ Erb',
    anatomicalHint: 'KLS 3 bờ trái xương ức',
    x: 188,
    y: 152,
    prefixSiteLabel: true,
    options: createValveOptions(),
  },
  {
    id: 'tricuspid_valve',
    step: 'auscultation',
    label: 'Ổ van ba lá',
    anatomicalHint: 'KLS 4-5 bờ trái xương ức',
    x: 180,
    y: 188,
    prefixSiteLabel: true,
    options: createValveOptions(),
  },
  {
    id: 'mitral_valve',
    step: 'auscultation',
    label: 'Ổ van hai lá',
    anatomicalHint: 'KLS 5 đường trung đòn trái BN',
    x: 222,
    y: 224,
    prefixSiteLabel: true,
    options: createValveOptions(),
  },
  {
    id: 'heart_rhythm',
    step: 'auscultation',
    label: 'Nhịp tim',
    anatomicalHint: 'Tần số & tính chất nhịp tim',
    x: 158,
    y: 168,
    options: [
      {
        id: 'regular',
        label: 'Nhịp đều',
        sentence: 'Nhịp tim đều',
        isAbnormal: false,
        supportsNumeric: true,
        numericLabel: 'Tần số tim (lần/phút)',
        numericUnit: 'lần/phút',
        numericMin: 20,
        numericMax: 300,
      },
      {
        id: 'irregular',
        label: 'Không đều',
        sentence: 'Nhịp tim không đều',
        isAbnormal: true,
        supportsNumeric: true,
        numericLabel: 'Tần số tim (lần/phút)',
        numericUnit: 'lần/phút',
        numericMin: 20,
        numericMax: 300,
        allowDetail: true,
      },
    ],
  },
  {
    id: 'lungs_auscultation',
    step: 'auscultation',
    label: 'Phổi',
    anatomicalHint: 'Nghe phổi hai bên',
    x: 106,
    y: 168,
    options: [
      {
        id: 'no_rales',
        label: 'Không rale',
        sentence: 'Phổi không rale',
        isAbnormal: false,
        legacyAliases: ['Phổi thông khí đều 2 bên, không rale'],
      },
      {
        id: 'rales',
        label: 'Có rale',
        sentence: 'Phổi có rale',
        isAbnormal: true,
        allowDetail: true,
      },
    ],
  },
];

export const getSitesByStep = (step: ExamStep): ExamSiteConfig[] =>
  CARDIAC_EXAM_SITES.filter((site) => site.step === step);

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sanitizeDetail = (detail?: string): string =>
  (detail || '').replace(/;/g, ',').replace(/\s+/g, ' ').trim();

export const formatFindingSentence = (finding: ExamFinding): string => {
  const site = CARDIAC_EXAM_SITES.find(
    (s) => s.step === finding.step && s.id === finding.siteId
  );
  const option = site?.options.find((o) => o.id === finding.valueId);
  if (!site || !option) return '';

  const detailText = sanitizeDetail(finding.detail);
  const base = site.prefixSiteLabel
    ? `${site.label}: ${option.sentence}`
    : option.sentence;

  const parts: string[] = [base];
  if (option.gradeScale && finding.grade !== undefined) {
    parts[0] = `${base} ${finding.grade}/${option.gradeScale}`;
  }
  if (
    option.supportsNumeric &&
    finding.numericValue !== undefined &&
    Number.isFinite(finding.numericValue)
  ) {
    parts[0] = `${parts[0]}, ${finding.numericValue} ${option.numericUnit || 'lần/phút'}`;
  }
  if (detailText) {
    parts.push(`(${detailText})`);
  }
  return parts.join(' ');
};

export const serializeStepFindings = (
  step: ExamStep,
  findings: ExamFinding[],
  extraNote: string
): string => {
  const siteOrder = getSitesByStep(step).map((s) => s.id);
  const ordered = [...findings]
    .filter((f) => f.step === step)
    .sort((a, b) => siteOrder.indexOf(a.siteId) - siteOrder.indexOf(b.siteId));

  const generated = ordered
    .map((f) => formatFindingSentence(f))
    .filter(Boolean);

  const trimmedExtra = extraNote.trim();
  return [...generated, ...(trimmedExtra ? [trimmedExtra] : [])].join('; ');
};

const tryParseSegmentForSite = (
  segment: string,
  site: ExamSiteConfig
): ExamFinding | null => {
  const clean = segment.trim();
  if (!clean) return null;

  for (const opt of site.options) {
    const candidates = [opt.sentence, ...(opt.legacyAliases || [])];
    for (const candidate of candidates) {
      const baseText = site.prefixSiteLabel
        ? `${site.label}: ${candidate}`
        : candidate;

      if (opt.gradeScale) {
        const regex = new RegExp(
          `^${escapeRegExp(baseText)}(?:\\s+(\\d+)\\/${opt.gradeScale})?(?:\\s+\\((.+)\\))?$`
        );
        const match = clean.match(regex);
        if (match) {
          const parsedGrade = match[1] ? Number(match[1]) : undefined;
          return {
            step: site.step,
            siteId: site.id,
            valueId: opt.id,
            isAbnormal: opt.isAbnormal,
            grade:
              parsedGrade && parsedGrade >= 1 && parsedGrade <= opt.gradeScale
                ? parsedGrade
                : undefined,
            detail: match[2]?.trim() || undefined,
          };
        }
      } else if (opt.supportsNumeric) {
        const unit = opt.numericUnit || 'lần/phút';
        const regex = new RegExp(
          `^${escapeRegExp(baseText)}(?:,\\s*(\\d+)\\s*${escapeRegExp(unit)})?(?:\\s+\\((.+)\\))?$`
        );
        const match = clean.match(regex);
        if (match) {
          const parsedNumeric = match[1] ? Number(match[1]) : undefined;
          return {
            step: site.step,
            siteId: site.id,
            valueId: opt.id,
            isAbnormal: opt.isAbnormal,
            numericValue:
              parsedNumeric && Number.isFinite(parsedNumeric)
                ? parsedNumeric
                : undefined,
            detail: match[2]?.trim() || undefined,
          };
        }
      } else {
        const regex = new RegExp(
          `^${escapeRegExp(baseText)}(?:\\s+\\((.+)\\))?$`
        );
        const match = clean.match(regex);
        if (match) {
          return {
            step: site.step,
            siteId: site.id,
            valueId: opt.id,
            isAbnormal: opt.isAbnormal,
            detail: match[1]?.trim() || undefined,
          };
        }
      }
    }
  }

  return null;
};

export const parseStepFindings = (
  step: ExamStep,
  rawText: string
): { findings: ExamFinding[]; extraNote: string } => {
  if (!rawText || !rawText.trim()) {
    return { findings: [], extraNote: '' };
  }

  const sites = getSitesByStep(step);
  const segments = rawText
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const findingsBySite = new Map<string, ExamFinding>();
  const extraParts: string[] = [];

  for (const segment of segments) {
    // Backend lưu dạng "[Loại] nội dung" — bỏ nhãn trước khi khớp; ý không khớp loại nào giữ nguyên.
    const tagged = segment.match(/^\[([^\]]+)\]\s*:?\s*(.*)$/);
    const category = tagged?.[1].trim();
    const body = tagged ? tagged[2].trim() : segment;
    const candidates = category ? [body, `${category}: ${body}`] : [body];

    let matched: ExamFinding | null = null;
    for (const site of sites) {
      if (findingsBySite.has(site.id)) continue;
      for (const text of candidates) {
        const parsed = tryParseSegmentForSite(text, site);
        if (parsed) {
          matched = parsed;
          findingsBySite.set(site.id, parsed);
          break;
        }
      }
      if (matched) break;
    }
    if (!matched) {
      extraParts.push(category === 'Khác' ? body : segment);
    }
  }

  return {
    findings: Array.from(findingsBySite.values()),
    extraNote: extraParts.join('; '),
  };
};
