import { apiFetch } from '../api';
import type { TimelineEvent } from './case-timeline.service';

export interface ParaclinicalProgress {
  totalOrders: number;
  completedOrders: number;
  inProgressOrders: number;
  pendingOrders: number;
  percentCompleted: number;
}

export interface UnresolvedAlerts {
  labAlerts: number;
  ecgAlerts: number;
  total: number;
}

export interface PostTestTimelineResponse {
  encounter: {
    encounterId: string;
    encounterCode: string;
    status: string;
    arrivedAt?: string;
    department?: {
      departmentId: string;
      departmentName: string;
      roomLocation?: string;
    };
    doctor?: {
      doctorId: string;
      fullName: string;
      title?: string;
    };
  };
  patient?: {
    patientId: string;
    patientCode?: string;
    fullName: string;
    dateOfBirth?: string;
    gender?: string;
    phoneNumber?: string;
    identityNumber?: string;
    bloodType?: string;
  };
  allergies?: Array<{
    allergyId: string;
    allergenName: string;
    reaction?: string;
    severity?: string;
    status: string;
  }>;
  medicalHistories?: Array<{
    historyId: string;
    conditionName: string;
    diagnosedYear?: number;
    treatmentSummary?: string;
    status: string;
  }>;
  readyForConclusion: boolean;
  paraclinicalProgress?: ParaclinicalProgress;
  unresolvedAlerts?: UnresolvedAlerts;
  timeline: TimelineEvent[];
}

export interface CreateDiagnosisConclusionDto {
  icd10Code: string;
  diagnosisName?: string;
  isPrimary?: boolean;
  notes?: string;
  diagnosedAt?: string;
}

export interface DiagnosisConclusionItem {
  diagnosisId: string;
  encounterId: string;
  icd10Code: string;
  diagnosisName: string;
  diagnosisType: 'final' | string;
  isPrimary: boolean;
  notes?: string | null;
  diagnosedAt: string;
  createdAt: string;
  doctor?: {
    doctorId: string;
    fullName: string;
    title?: string;
  };
}

export interface UpsertTreatmentConsultationDto {
  conditionExplanation: string;
  treatmentPlan: string;
  lifestyleAdvice?: string;
  nutritionAdvice?: string;
  followUpRequired?: boolean;
  followUpIntervalDays?: number;
  followUpSlotId?: string;
  consultedAt?: string;
}

export interface TreatmentConsultationItem {
  consultationId: string;
  encounterId: string;
  conditionExplanation: string;
  treatmentPlan: string;
  lifestyleAdvice?: string | null;
  nutritionAdvice?: string | null;
  followUpRequired: boolean;
  followUpIntervalDays?: number | null;
  consultedAt: string;
  createdAt: string;
  updatedAt: string;
  doctor?: {
    doctorId: string;
    fullName: string;
    title?: string;
  };
  encounter?: {
    followUpAppointment?: {
      appointmentId: string;
      appointmentCode: string;
      appointmentDate: string;
      appointmentTime: string;
      status: string;
      doctorId: string;
      slotId: string;
      slot?: {
        slotId: string;
        slotStartTime: string;
        slotEndTime: string;
        status: string;
      } | null;
    } | null;
  };
}

export type FollowUpAppointmentInfo = NonNullable<
  NonNullable<TreatmentConsultationItem['encounter']>['followUpAppointment']
>;

/**
 * Định dạng thông tin lịch hẹn tái khám (ngày dd/mm/yyyy, thứ, khung giờ) theo giờ bệnh viện.
 * Dùng chuỗi ISO trả về từ BE (wall-clock) để tránh lệch ngày do múi giờ trình duyệt.
 */
export function formatFollowUpAppointment(appt: FollowUpAppointmentInfo) {
  const rawDate = appt.slot?.slotStartTime || appt.appointmentDate || '';
  const [y, m, d] = rawDate.slice(0, 10).split('-').map(Number);
  const weekdays = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  const hasDate = Boolean(y && m && d);
  const weekday = hasDate ? weekdays[new Date(y, m - 1, d).getDay()] : '';
  const dateText = hasDate ? `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}` : '—';
  const start = (appt.slot?.slotStartTime || appt.appointmentTime || '').slice(11, 16);
  const end = (appt.slot?.slotEndTime || '').slice(11, 16);
  const timeText = start ? (end ? `${start} - ${end}` : start) : '';
  return { isoDate: rawDate.slice(0, 10), dateText, weekday, timeText };
}

export const postTestConsultationService = {
  /**
   * Lấy dòng thời gian tiến trình bệnh án tổng hợp (Case Timeline)
   * Trả về cờ `readyForConclusion` = true khi toàn bộ xét nghiệm đã có kết quả
   */
  async getTimeline(encounterId: string): Promise<PostTestTimelineResponse> {
    return apiFetch<PostTestTimelineResponse>(
      `/post-test-consultation/encounters/${encounterId}/timeline`,
      { method: 'GET' }
    );
  },

  /**
   * Bác sĩ ghi nhận 1 chẩn đoán chính thức (diagnosisType = 'final')
   * Chỉ khi lượt khám đang ở trạng thái 'awaiting_review' (đã xong toàn bộ CLS)
   */
  async createDiagnosisConclusion(
    encounterId: string,
    dto: CreateDiagnosisConclusionDto
  ): Promise<DiagnosisConclusionItem> {
    return apiFetch<DiagnosisConclusionItem>(
      `/post-test-consultation/encounters/${encounterId}/diagnosis-conclusion`,
      {
        method: 'POST',
        body: JSON.stringify(dto),
      }
    );
  },

  /**
   * Bác sĩ cập nhật kết luận chẩn đoán chính thức (diagnosisType = 'final') đã ghi nhận
   * Chỉ khi lượt khám đang ở trạng thái 'awaiting_review'
   */
  async updateDiagnosisConclusion(
    encounterId: string,
    diagnosisId: string,
    dto: Partial<CreateDiagnosisConclusionDto>
  ): Promise<DiagnosisConclusionItem> {
    return apiFetch<DiagnosisConclusionItem>(
      `/post-test-consultation/encounters/${encounterId}/diagnosis-conclusion/${diagnosisId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(dto),
      }
    );
  },

  /**
   * Lấy danh sách chẩn đoán chính thức của 1 lượt khám (mặc định chỉ lọc 'final')
   */
  async getDiagnosisConclusions(
    encounterId: string,
    query?: { includeAll?: boolean }
  ): Promise<DiagnosisConclusionItem[]> {
    const qs = query?.includeAll ? '?includeAll=true' : '';
    return apiFetch<DiagnosisConclusionItem[]>(
      `/post-test-consultation/encounters/${encounterId}/diagnosis-conclusion${qs}`,
      { method: 'GET' }
    );
  },

  /**
   * Bác sĩ ghi nhận hoặc cập nhật tư vấn điều trị (Idempotent PUT 1-1 với lượt khám)
   * Yêu cầu lượt khám ở trạng thái 'awaiting_review' và đã có ít nhất 1 chẩn đoán final
   */
  async upsertTreatmentConsultation(
    encounterId: string,
    dto: UpsertTreatmentConsultationDto
  ): Promise<TreatmentConsultationItem> {
    return apiFetch<TreatmentConsultationItem>(
      `/post-test-consultation/encounters/${encounterId}/treatment-consultation`,
      {
        method: 'PUT',
        body: JSON.stringify(dto),
      }
    );
  },

  /**
   * Lấy thông tin tư vấn điều trị của ca khám
   */
  async getTreatmentConsultation(
    encounterId: string
  ): Promise<TreatmentConsultationItem | null> {
    try {
      return await apiFetch<TreatmentConsultationItem>(
        `/post-test-consultation/encounters/${encounterId}/treatment-consultation`,
        { method: 'GET' }
      );
    } catch {
      return null;
    }
  },
};
