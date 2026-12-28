import { apiFetch } from '../api';

export type AllergyType = 'drug' | 'food' | 'environmental' | 'other';

export interface PatientAllergyItem {
  allergyId: string;
  patientId: string;
  allergyText: string;
  recordedByUserId?: string;
  recordedAt: string;
  createdAt?: string;

  // Thuộc tính tương thích ngược
  allergenName?: string;
  allergyType?: AllergyType;
  reactionDescription?: string;
  encounterId?: string;
}

export interface ParsedAllergyDetail {
  type: AllergyType;
  typeTag: string; // '[DRUG]', '[FOOD]', '[ENVIRONMENT]', '[OTHER]'
  typeLabel: string; // 'Thuốc', 'Thực phẩm', 'Môi trường', 'Khác'
  name: string; // Tên dị ứng / tác nhân
  reaction?: string; // Triệu chứng / phản ứng
  rawText: string;
}

export interface ParsedAllergies {
  drug: string[];
  food: string[];
  environment: string[];
  other: string[];
  rawText: string;
}

/**
 * Phân tích 1 mục dị ứng từ chuỗi format chuẩn:
 * Ví dụ: "[FOOD] dị ứng tôm (Phản ứng: nổi mề đay)"
 */
export function parseAllergyItem(itemText: string): ParsedAllergyDetail {
  const trimmed = itemText.trim();
  const match = trimmed.match(/^\[(DRUG|THUỐC|FOOD|THỰC PHẨM|ENVIRONMENT|MÔI TRƯỜNG|OTHER|KHÁC)\]\s*(.*?)(?:\s*\((.*?)\))?$/i);

  let type: AllergyType = 'other';
  let typeTag = '[OTHER]';
  let typeLabel = 'Khác';
  let name = trimmed;
  let reaction: string | undefined = undefined;

  if (match) {
    const rawTag = match[1].toUpperCase();
    if (rawTag === 'DRUG' || rawTag === 'THUỐC') {
      type = 'drug';
      typeTag = '[DRUG]';
      typeLabel = 'Thuốc';
    } else if (rawTag === 'FOOD' || rawTag === 'THỰC PHẨM') {
      type = 'food';
      typeTag = '[FOOD]';
      typeLabel = 'Thực phẩm';
    } else if (rawTag === 'ENVIRONMENT' || rawTag === 'MÔI TRƯỜNG') {
      type = 'environmental';
      typeTag = '[ENVIRONMENT]';
      typeLabel = 'Môi trường';
    } else {
      type = 'other';
      typeTag = '[OTHER]';
      typeLabel = 'Khác';
    }

    name = (match[2] || '').trim();
    const details = match[3];
    if (details) {
      const reactMatch = details.match(/Phản ứng:\s*([^)]+)/i);
      if (reactMatch) {
        reaction = reactMatch[1].trim();
      }
    }
  }

  return {
    type,
    typeTag,
    typeLabel,
    name: name || trimmed,
    reaction,
    rawText: trimmed,
  };
}

/**
 * Phân tích toàn bộ chuỗi dị ứng (nhiều mục cách nhau bởi dấu ';')
 */
export function parseAllergiesFromText(allergyText?: string | null): ParsedAllergyDetail[] {
  if (!allergyText || !allergyText.trim()) return [];
  const groups = allergyText.split(';').map((g) => g.trim()).filter(Boolean);
  return groups.map((g) => parseAllergyItem(g));
}

/**
 * Phân tích danh mục tương thích ngược cho các nơi cần gom nhóm mảng chuỗi
 */
export function parseAllergyText(allergyText?: string | null): ParsedAllergies {
  const result: ParsedAllergies = {
    drug: [],
    food: [],
    environment: [],
    other: [],
    rawText: allergyText || '',
  };
  if (!allergyText || !allergyText.trim()) return result;

  const items = parseAllergiesFromText(allergyText);
  for (const item of items) {
    if (item.type === 'drug') result.drug.push(item.name);
    else if (item.type === 'food') result.food.push(item.name);
    else if (item.type === 'environmental') result.environment.push(item.name);
    else result.other.push(item.name);
  }

  return result;
}

/**
 * Đóng gói thành chuỗi chuẩn theo quy ước DB:
 * "[<TYPE>] <Tên> (Phản ứng: <phản_ứng>)"
 */
export function buildFormattedAllergyText(input: {
  allergyType: AllergyType | string;
  allergenName: string;
  reactionDescription?: string;
}): string {
  let tag = '[OTHER]';
  const t = (input.allergyType || 'other').toLowerCase();
  if (t === 'drug') tag = '[DRUG]';
  else if (t === 'food') tag = '[FOOD]';
  else if (t === 'environmental' || t === 'environment') tag = '[ENVIRONMENT]';

  const name = (input.allergenName || '').trim();
  const reaction = input.reactionDescription?.trim();
  return reaction ? `${tag} ${name} (Phản ứng: ${reaction})` : `${tag} ${name}`;
}

/**
 * Hiển thị tóm tắt thân thiện cho bác sĩ và giao diện lâm sàng
 */
export function formatAllergySummary(allergyText?: string | null): string {
  if (!allergyText || !allergyText.trim()) return 'Chưa ghi nhận dị ứng';
  const items = parseAllergiesFromText(allergyText);
  if (items.length === 0) return allergyText;

  return items
    .map((item) => {
      const parts = [`${item.name}`];
      if (item.reaction) parts.push(`(Phản ứng: ${item.reaction})`);
      return `[${item.typeLabel}] ${parts.join(' ')}`;
    })
    .join('; ');
}

export interface CreatePatientAllergyPayload {
  allergyText?: string;
  allergyType?: AllergyType;
  allergenName?: string;
  reactionDescription?: string;
  encounterId?: string;
}

export const patientAllergyService = {
  // POST /api/v1/patients/:patientId/allergies
  async createAllergy(
    patientId: string,
    payload: CreatePatientAllergyPayload
  ): Promise<PatientAllergyItem> {
    let allergyText = payload.allergyText;

    if (!allergyText && payload.allergenName) {
      allergyText = buildFormattedAllergyText({
        allergyType: payload.allergyType || 'other',
        allergenName: payload.allergenName,
        reactionDescription: payload.reactionDescription,
      });
    }

    return apiFetch<PatientAllergyItem>(`/patients/${patientId}/allergies`, {
      method: 'POST',
      body: JSON.stringify({
        allergyText: (allergyText || 'Chưa ghi nhận dị ứng').trim(),
        ...(payload.encounterId ? { encounterId: payload.encounterId } : {}),
      }),
    });
  },

  // PATCH /api/v1/patients/:patientId/allergies/:allergyId
  async updateAllergy(
    patientId: string,
    allergyId: string,
    payload: CreatePatientAllergyPayload
  ): Promise<PatientAllergyItem> {
    let allergyText = payload.allergyText;

    if (!allergyText && payload.allergenName) {
      allergyText = buildFormattedAllergyText({
        allergyType: payload.allergyType || 'other',
        allergenName: payload.allergenName,
        reactionDescription: payload.reactionDescription,
      });
    }

    return apiFetch<PatientAllergyItem>(`/patients/${patientId}/allergies/${allergyId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        allergyText: (allergyText || 'Chưa ghi nhận dị ứng').trim(),
        ...(payload.encounterId ? { encounterId: payload.encounterId } : {}),
      }),
    });
  },

  // GET /api/v1/patients/:patientId/allergies
  async getAllergies(patientId: string): Promise<PatientAllergyItem[]> {
    return apiFetch<PatientAllergyItem[]>(`/patients/${patientId}/allergies`, {
      method: 'GET',
    });
  },
};
