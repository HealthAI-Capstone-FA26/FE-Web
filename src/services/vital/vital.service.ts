import { apiFetch } from '../api';

export interface RecordVitalSignsPayload {
  encounterId: string;
  patientId: string;
  recordedByUserId: string;
  measuredAt?: string;
  notes?: string;
  pulse?: number;
  systolicBp?: number;
  diastolicBp?: number;
  temperature?: number;
  respiratoryRate?: number;
  spo2?: number;
  height?: number;
  weight?: number;
  queueEntryId?: string;
}

export interface UpdateVitalSignsPayload {
  pulse?: number;
  systolicBp?: number;
  diastolicBp?: number;
  temperature?: number;
  respiratoryRate?: number;
  spo2?: number;
  height?: number;
  weight?: number;
  measuredAt?: string;
  notes?: string;
}

export interface VitalSignObservationItem {
  observationId: string;
  itemId: string;
  observationValue: number;
  isAbnormal: boolean;
  item: {
    itemCode: string;
    itemName: string;
    unit: string;
  };
}

export interface VitalSignSessionResponse {
  vitalSessionId: string;
  encounterId: string;
  patientId: string;
  recordedByUserId: string;
  measuredAt: string;
  notes?: string;
  isLocked?: boolean;
  confirmedAt?: string | null;
  confirmedByUserId?: string | null;
  createdAt: string;
  observations: VitalSignObservationItem[];
}

export interface DetectAlertsResponse {
  vitalSessionId: string;
  totalObservations: number;
  abnormalCount: number;
  results: Array<{
    observationId: string;
    itemCode: string;
    isAbnormal: boolean;
    severity?: 'normal' | 'warning' | 'critical';
    source?: string;
    message?: string;
  }>;
}

export interface VitalItemResponse {
  itemId: string;
  itemCode: string;
  itemName: string;
  loincCode: string;
  unit: string;
  isCalculated: boolean;
  isActive: boolean;
}

export interface VitalReferenceRangeResponse {
  itemCode: string;
  itemName: string;
  unit: string;
  minNormal: number;
  maxNormal: number;
  minCritical?: number | null;
  maxCritical?: number | null;
  sourceReference: string | null;
}

export interface VitalSignThresholdItem {
  vitalThresholdId: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  loincCode: string | null;
  unit: string;
  isCalculated: boolean;
  ageMin: number | null;
  ageMax: number | null;
  gender: string | null;
  minNormal: number;
  maxNormal: number;
  effectiveFrom: string;
  sourceReference: string | null;
}

export const vitalService = {
  /**
   * GET /api/v1/patients/:patientId/vital-reference-ranges?measuredAt=...
   * Khoảng bình thường / nguy kịch của các chỉ số sinh hiệu cho 1 bệnh nhân cụ thể
   */
  async getVitalReferenceRanges(
    patientId: string,
    measuredAt?: string,
  ): Promise<VitalReferenceRangeResponse[]> {
    const query = measuredAt ? `?measuredAt=${encodeURIComponent(measuredAt)}` : '';
    return apiFetch<VitalReferenceRangeResponse[]>(`/patients/${patientId}/vital-reference-ranges${query}`, {
      method: 'GET',
    });
  },

  /**
   * GET /api/v1/vital-items
   * Danh mục các chỉ số sinh hiệu / thể trạng đang active
   */
  async getVitalItems(): Promise<VitalItemResponse[]> {
    return apiFetch<VitalItemResponse[]>('/vital-items', {
      method: 'GET',
    });
  },

  /**
   * GET /api/v1/vital-items/thresholds
   * Toàn bộ ngưỡng tham chiếu sinh hiệu đang active (lọc theo tuổi & giới tính ở frontend)
   */
  async getVitalThresholds(): Promise<VitalSignThresholdItem[]> {
    return apiFetch<VitalSignThresholdItem[]>('/vital-items/thresholds', {
      method: 'GET',
    });
  },

  /**
   * POST /api/v1/vital-sessions
   * Ghi nhận phiên đo sinh hiệu / thể trạng mới
   */
  async recordVitalSigns(payload: RecordVitalSignsPayload): Promise<VitalSignSessionResponse> {
    return apiFetch<VitalSignSessionResponse>('/vital-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * GET /api/v1/vital-sessions/latest?encounterId=...
   * Lần đo gần nhất của 1 lượt khám
   */
  async getLatestVitalSession(encounterId: string): Promise<VitalSignSessionResponse | null> {
    try {
      return await apiFetch<VitalSignSessionResponse>(`/vital-sessions/latest?encounterId=${encounterId}`, {
        method: 'GET',
      });
    } catch {
      return null;
    }
  },

  /**
   * GET /api/v1/vital-sessions?encounterId=...&limit=...
   * Lịch sử ghi nhận sinh hiệu của 1 lượt khám
   */
  async getVitalSessions(encounterId: string, limit = 20): Promise<VitalSignSessionResponse[]> {
    return apiFetch<VitalSignSessionResponse[]>(`/vital-sessions?encounterId=${encounterId}&limit=${limit}`, {
      method: 'GET',
    });
  },

  /**
   * GET /api/v1/vital-sessions/:id
   * Chi tiết 1 phiên ghi nhận sinh hiệu
   */
  async getVitalSessionById(vitalSessionId: string): Promise<VitalSignSessionResponse> {
    return apiFetch<VitalSignSessionResponse>(`/vital-sessions/${vitalSessionId}`, {
      method: 'GET',
    });
  },

  /**
   * PATCH /api/v1/vital-sessions/:id
   * Sửa / bổ sung chỉ số cho 1 phiên đã ghi nhận
   */
  async updateVitalSession(
    vitalSessionId: string,
    payload: UpdateVitalSignsPayload,
  ): Promise<VitalSignSessionResponse> {
    return apiFetch<VitalSignSessionResponse>(`/vital-sessions/${vitalSessionId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * POST /api/v1/vital-sessions/:id/confirm
   * Xác nhận hoàn tất & khóa phiên sinh hiệu, hoàn tất triage và chuyển encounter sang waiting_for_doctor
   */
  async confirmVitalSession(
    vitalSessionId: string,
    queueEntryId?: string,
  ): Promise<VitalSignSessionResponse> {
    return apiFetch<VitalSignSessionResponse>(`/vital-sessions/${vitalSessionId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(queueEntryId ? { queueEntryId } : {}),
    });
  },

  /**
   * POST /api/v1/vital-sessions/:id/detect-alerts
   * Chạy lại phát hiện bất thường cho 1 phiên đo
   */
  async detectAlerts(vitalSessionId: string): Promise<DetectAlertsResponse> {
    return apiFetch<DetectAlertsResponse>(`/vital-sessions/${vitalSessionId}/detect-alerts`, {
      method: 'POST',
    });
  },
};
