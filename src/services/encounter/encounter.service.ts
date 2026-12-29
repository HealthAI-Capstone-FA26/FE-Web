import { apiFetch } from '../api';

export interface EncounterPatient {
  patientId: string;
  patientCode?: string;
  fullName: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  gender?: string;
  identityNumber?: string;
  insuranceNumber?: string;
  bloodType?: string;
  email?: string;
  address?: string;
  ethnicity?: string;
  identityVerified?: boolean;
  identityVerifiedAt?: string;
  status?: string;
}

export interface EncounterDepartment {
  departmentId: string;
  departmentName: string;
  roomLocation?: string;
}

export interface EncounterDoctor {
  doctorId: string;
  fullName: string;
  title?: string;
  specialization?: string;
}

export interface EncounterVitalObservation {
  observationId: string;
  itemId: string;
  observationValue: number | string;
  isAbnormal: boolean;
  item?: {
    itemCode: string;
    itemName: string;
    unit: string;
  };
}

export interface EncounterVitalSession {
  vitalSessionId: string;
  measuredAt: string;
  notes?: string;
  createdAt: string;
  observations: EncounterVitalObservation[];
}

export interface EncounterChiefComplaint {
  complaintId: string;
  encounterId: string;
  reasonForVisit?: string;
  symptoms?: string;
  symptomOnsetDate?: string;
  painLevel?: number;
  inputChannel?: string;
  recordedByUserId?: string;
}

export interface EncounterItem {
  encounterId: string;
  appointmentId: string;
  patientId: string;
  departmentId: string;
  doctorId?: string;
  encounterCode: string;
  patientType: string; // 'new' | 'returning'
  status: 'arrived' | 'registered' | 'waiting_for_doctor' | 'in_progress' | 'finished' | 'cancelled' | 'awaiting_review' | string;
  arrivedAt: string;
  chiefComplaint?: EncounterChiefComplaint;
  patient?: EncounterPatient;
  department?: EncounterDepartment;
  doctor?: EncounterDoctor;
  vitalSignSessions?: EncounterVitalSession[];
  identityVerifications?: Array<{
    verificationId: string;
    verificationMethod: string;
    verificationStatus: string;
    mismatchNotes?: string;
    verifiedAt: string;
  }>;
  consents?: Array<{
    consentId: string;
    policyId: string;
    status: string;
    signedAt: string;
    expiresAt: string;
  }>;
  doctorQueueEntry?: { status: string } | null;
}

/** Ca đã bắt đầu khám nhưng bác sĩ đang tạm dừng (Encounter vẫn 'in_progress'). */
export const isExamPaused = (e?: Pick<EncounterItem, 'status' | 'doctorQueueEntry'> | null): boolean =>
  e?.status === 'in_progress' && e.doctorQueueEntry?.status === 'paused';

export interface ParsedVitals {
  pulse?: number;
  bpSystolic?: number;
  bpDiastolic?: number;
  temp?: number;
  respiratoryRate?: number;
  spo2?: number;
  height?: number;
  weight?: number;
  bmi?: number;
  isAbnormal?: boolean;
}

export interface NursePatientRow {
  encounterId: string;
  encounterCode: string;
  patientId: string;
  name: string;
  age: number | string;
  gender: string;
  phone: string;
  departmentName: string;
  doctorName: string;
  arrivedAt: string;
  status: 'Pending' | 'Measured';
  vitalSessionId?: string;
  vitals?: ParsedVitals;
  chiefComplaint?: Partial<EncounterChiefComplaint>;
  queueEntryId?: string;
  priority?: string;
  queueOrder?: number;
  triageStatus?: string;
  assignedNurseUserId?: string;
  encounterStatus?: string;
  isVitalLocked?: boolean;
}

export type VerificationMethod = 'national_id_card' | 'birth_certificate';

export type VerificationStatus = 'verified' | 'failed' | 'pending';

export interface IdentityVerificationLog {
  verificationId: string;
  encounterId: string;
  verifiedByUserId: string;
  verificationMethod: VerificationMethod | string;
  verificationStatus: VerificationStatus | string;
  mismatchNotes?: string;
  verifiedAt: string;
  verifiedByUser?: {
    userId?: string;
    fullName?: string;
    username?: string;
  };
}

export interface CreateIdentityVerificationDto {
  verificationMethod: VerificationMethod;
  verificationStatus: VerificationStatus;
  mismatchNotes?: string;
  identityNumber?: string;
  insuranceNumber?: string;
}

export interface PdfDeliveryResult {
  sent: boolean;
  reason?: string;
}

export interface CompleteRegistrationResponse {
  encounter: EncounterItem;
  triageQueueEntry: any;
  assignedNurse?: {
    userId: string;
    email?: string | null;
    fullName?: string | null;
  };
  message?: string;
}

/** Tạo thông báo hiển thị tên y tá + STT triage sau khi hoàn tất tiếp đón */
export function formatAssignedNurseMessage(
  res: CompleteRegistrationResponse | null | undefined,
  fallback: string,
): string {
  if (res?.message) return res.message.replace(/\bthứ tự triage\b/gi, 'STT');
  const nurseName = res?.assignedNurse?.fullName || res?.assignedNurse?.email;
  const queueOrder = res?.triageQueueEntry?.queueOrder;
  if (nurseName) {
    return queueOrder
      ? `Đã chuyển sang Điều dưỡng ${nurseName} (STT #${queueOrder})!`
      : `Đã chuyển sang Điều dưỡng ${nurseName}!`;
  }
  return fallback;
}

const PDF_DELIVERY_REASON_LABELS: Record<string, string> = {
  NO_CONTACT: 'bệnh nhân chưa liên kết Zalo Bot',
  ZALO_OA_NOT_CONFIGURED: 'hệ thống chưa cấu hình Zalo',
  DISABLED_BY_PREFERENCE: 'bệnh nhân đã tắt nhận thông báo Zalo',
};

/** Tạo ghi chú trạng thái gửi phiếu khám PDF qua Zalo để hiển thị khi kết thúc lượt khám */
export function formatPdfDeliveryNote(pdfDelivery?: PdfDeliveryResult): string {
  if (!pdfDelivery) return '';
  if (pdfDelivery.sent) {
    return ' Đã gửi phiếu khám PDF qua Zalo cho bệnh nhân.';
  }
  const detail =
    (pdfDelivery.reason && PDF_DELIVERY_REASON_LABELS[pdfDelivery.reason]) ||
    pdfDelivery.reason ||
    'chưa rõ nguyên nhân';
  return ` (Chưa gửi phiếu khám Zalo: ${detail}).`;
}

export const encounterService = {
  // Lấy danh sách ca khám (hỗ trợ lọc theo trạng thái, bệnh nhân, bác sĩ, khoa phòng, ngày)
  async getEncounters(params?: {
    status?: string;
    patientId?: string;
    doctorId?: string;
    departmentId?: string;
    date?: string;
    from?: string;
    to?: string;
  }): Promise<EncounterItem[]> {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.patientId) query.append('patientId', params.patientId);
    if (params?.doctorId) query.append('doctorId', params.doctorId);
    if (params?.departmentId) query.append('departmentId', params.departmentId);
    if (params?.date) query.append('date', params.date);
    if (params?.from) query.append('from', params.from);
    if (params?.to) query.append('to', params.to);

    const queryString = query.toString();
    const endpoint = queryString ? `/encounters?${queryString}` : '/encounters';

    return apiFetch<EncounterItem[]>(endpoint, {
      method: 'GET',
    });
  },

  // Lấy chi tiết 1 ca khám
  async getEncounterById(id: string): Promise<EncounterItem> {
    return apiFetch<EncounterItem>(`/encounters/${id}`, {
      method: 'GET',
    });
  },

  // Điều phối ca khám vào Bác sĩ Tim mạch trực (POST /encounters/:id/route-doctor)
  async routeDoctor(encounterId: string): Promise<any> {
    return apiFetch(`/encounters/${encounterId}/route-doctor`, {
      method: 'POST',
    });
  },

  // Ghi nhận 1 log xác minh danh tính (POST /encounters/:id/identity-verifications)
  async recordIdentityVerification(
    encounterId: string,
    dto: CreateIdentityVerificationDto
  ): Promise<IdentityVerificationLog> {
    return apiFetch<IdentityVerificationLog>(`/encounters/${encounterId}/identity-verifications`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  // Lấy lịch sử xác minh danh tính của lượt khám (GET /encounters/:id/identity-verifications)
  async getIdentityVerifications(encounterId: string): Promise<IdentityVerificationLog[]> {
    return apiFetch<IdentityVerificationLog[]>(`/encounters/${encounterId}/identity-verifications`, {
      method: 'GET',
    });
  },

  // Tạo Encounter sau khi examination fee của Appointment đã thanh toán
  async createFromPaidAppointment(appointmentId: string): Promise<EncounterItem> {
    return apiFetch<EncounterItem>(`/encounters/from-paid-appointment/${appointmentId}`, {
      method: 'POST',
    });
  },

  // Hoàn tất tiếp đón: kiểm tra chief complaint + xác minh danh tính + consent, chuyển sang registered và xếp vào hàng đợi triage
  async completeRegistration(encounterId: string): Promise<CompleteRegistrationResponse> {
    return apiFetch<CompleteRegistrationResponse>(`/encounters/${encounterId}/complete-registration`, {
      method: 'POST',
    });
  },
};

// Hàm tiện ích lấy Lịch sử các ca khám cũ của bệnh nhân (GET /api/v1/encounters?patientId=UUID)
export const getPatientEncounterHistory = async (patientId: string): Promise<EncounterItem[]> => {
  return encounterService.getEncounters({ patientId });
};

