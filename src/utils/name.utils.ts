/**
 * Chuẩn hóa họ tên tiếng Việt về dạng Title Case:
 * - Bỏ khoảng trắng thừa đầu/cuối và giữa các từ
 * - Chuyển về chữ thường theo locale 'vi-VN'
 * - Viết hoa chữ cái đầu mỗi từ theo locale 'vi-VN'
 * Ví dụ: "  hoàng   văn NGHĨA " -> "Hoàng Văn Nghĩa"
 */
export function formatVietnameseName(name?: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLocaleLowerCase('vi-VN');
      return lower.charAt(0).toLocaleUpperCase('vi-VN') + lower.slice(1);
    })
    .join(' ');
}

const PATIENT_REQUEST_ENDPOINT_REGEX =
  /^\/(patients(\/|$)|appointments\/guest(\/|$)|queue-tickets(\/|$)|auth\/register(\/|$))/i;

/**
 * Chuẩn hóa tên bệnh nhân trong JSON body trước khi gửi lên BE (áp dụng cho các endpoint bệnh nhân).
 */
export function normalizePatientNameInRequestBody(
  endpoint: string,
  body: BodyInit | null | undefined,
): BodyInit | null | undefined {
  if (typeof body !== 'string' || !PATIENT_REQUEST_ENDPOINT_REGEX.test(endpoint)) {
    return body;
  }
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return body;

    let changed = false;
    if (typeof parsed.fullName === 'string' && parsed.fullName.trim()) {
      parsed.fullName = formatVietnameseName(parsed.fullName);
      changed = true;
    }
    if (
      parsed.patient &&
      typeof parsed.patient === 'object' &&
      typeof parsed.patient.fullName === 'string' &&
      parsed.patient.fullName.trim()
    ) {
      parsed.patient.fullName = formatVietnameseName(parsed.patient.fullName);
      changed = true;
    }

    return changed ? JSON.stringify(parsed) : body;
  } catch {
    return body;
  }
}

const isPatientRecordObject = (obj: Record<string, any>, parentKey?: string): boolean => {
  if (parentKey === 'patient' || parentKey === 'suggestedPatient') return true;
  if ('doctorId' in obj && ('doctorCode' in obj || 'specialization' in obj)) return false;
  if ('patientCode' in obj) return true;
  if (
    'patientId' in obj &&
    !('appointmentId' in obj) &&
    !('encounterId' in obj) &&
    !('invoiceId' in obj) &&
    !('ticketId' in obj) &&
    !('orderId' in obj)
  ) {
    return true;
  }
  return false;
};

/**
 * Chuẩn hóa đệ quy tên bệnh nhân trong JSON response trả về từ API
 * (không chạm vào tên bác sĩ / nhân viên để tránh làm hỏng học hàm như BS.CKI, ThS.BS).
 */
export function normalizePatientNamesInResponse<T>(data: T, parentKey?: string): T {
  if (data === null || data === undefined || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      normalizePatientNamesInResponse(data[i], parentKey);
    }
    return data;
  }

  const obj = data as Record<string, any>;
  if (typeof obj.patientName === 'string' && obj.patientName.trim()) {
    obj.patientName = formatVietnameseName(obj.patientName);
  }
  if (isPatientRecordObject(obj, parentKey) && typeof obj.fullName === 'string' && obj.fullName.trim()) {
    obj.fullName = formatVietnameseName(obj.fullName);
  }

  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === 'object') {
      normalizePatientNamesInResponse(val, key);
    }
  }

  return data;
}
