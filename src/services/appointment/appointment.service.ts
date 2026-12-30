import { apiFetch } from '../api';

export interface AppointmentSlotResponse {
  slotId: string;
  scheduleId: string;
  slotStartTime: string;
  slotEndTime: string;
  capacity: number;
  bookedCount: number;
  status: 'free' | 'booked' | 'blocked';
  schedule?: {
    scheduleId: string;
    doctorId: string;
    departmentId: string;
    workDate: string;
    shiftType: string;
    roomNumber?: string;
    department?: {
      departmentId: string;
      departmentName: string;
      code: string;
    };
  };
}

export interface CreateOnlineAppointmentPayload {
  patientId: string;
  relationship?: string;
  departmentId?: string;
  doctorId?: string;
  slotId: string;
  reasonForVisit?: string;
  priority?: 'normal' | 'urgent' | 'emergency';
}

export interface OnlinePrepayInvoice {
  invoiceId: string;
  invoiceCode: string;
  totalAmount: number;
}

export type PrepayQr =
  | {
      type: 'payos';
      paymentId: string;
      amount: number;
      expiresAt: string;
      checkoutUrl: string;
      qrCode?: string;
      accountNumber?: string;
      accountName?: string;
      bin?: string;
      description: string;
    }
  | {
      type: 'static';
      amount: number;
      bin: string;
      accountNumber: string;
      accountName: string;
      description: string;
      qrData: string;
      qrImage?: string;
    };

export type OnlineBookingResponse = AppointmentItem & {
  invoice?: OnlinePrepayInvoice;
  payment?: PrepayQr | null;
  accessToken?: string;
};

export interface GuestBookingPayload {
  phoneNumber: string;
  email: string;
  identityNumber: string;
  fullName: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other';
  doctorId?: string;
  slotId: string;
  reasonForVisit: string;
  priority?: 'normal' | 'urgent' | 'emergency';
}

export interface GuestRequestOtpResponse {
  message: string;
  email: string;
}

export interface GuestVerifyOtpPayload {
  phoneNumber: string;
  otp: string;
  email?: string;
}

export interface GuestPaymentStatusResponse {
  appointmentId: string;
  appointmentCode: string;
  appointmentStatus: string;
  seatCounted: boolean;
  invoiceId: string | null;
  invoiceCode: string | null;
  invoiceStatus: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
  paidAt: string | null;
  paid: boolean;
  confirmed: boolean;
}

export interface CheckInAppointmentPayload {
  identityNumber: string;
  phoneNumber: string;
  counterNumber?: string;
  reasonForVisit?: string;
  symptoms?: string;
  consents?: Array<{
    policyId?: string;
    policyType?: 'ai_assisted_analysis' | 'ai_model_training';
    accepted?: boolean;
    signatureType?: 'checkbox_click' | 'e_signature_draw' | 'otp_confirmed';
    signatureDataUrl?: string;
  }>;
}

export interface StuckPaymentItem {
  appointmentId: string;
  appointmentCode: string;
  status: string;
  appointmentDate?: string;
  appointmentTime?: string;
  reasonForVisit?: string;
  paymentProofUrl?: string | null;
  paymentProofNote?: string | null;
  paymentProofUploadedAt?: string | null;
  patient?: {
    patientId?: string;
    fullName?: string;
    phoneNumber?: string;
    identityNumber?: string;
  } | null;
  doctor?: {
    doctorId?: string;
    fullName?: string;
    title?: string;
  } | null;
  slot?: {
    slotId: string;
    slotStartTime: string;
    slotEndTime: string;
    bookedCount?: number;
    capacity?: number;
    status?: string;
  } | null;
  invoices?: Array<{
    invoiceId: string;
    invoiceCode?: string;
    totalAmount?: number;
    status?: string;
    payments?: Array<{
      paymentId: string;
      status: string;
      amount?: number;
      paidAt?: string;
    }>;
  }>;
  pendingIntakeData?: Record<string, any> | null;
}

export interface SyncPatientPayload {
  appointmentId: string;
  fullName: string;
  phoneNumber: string;
  identityNumber: string;
}

export interface CreatePatientForAppointmentPayload {
  fullName: string;
  phoneNumber: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other';
  identityNumber: string;
  insuranceNumber?: string;
  email?: string;
  address?: string;
  ethnicity?: string;
}

export interface ConfirmMainPatientPayload {
  fullName?: string;
  dateOfBirth?: string;
  gender?: string;
  phoneNumber?: string;
}

export interface PatientDetail {
  patientId: string;
  patientCode: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  identityNumber: string;
  insuranceNumber?: string;
  phoneNumber: string;
  email?: string;
  address?: string;
  status: 'draft' | 'main';
}

export interface AppointmentItem {
  appointmentId: string;
  appointmentCode: string;
  bookingChannel: 'online' | 'at_hospital' | 'doctor_follow_up' | string;
  appointmentType?: 'standard' | 'follow_up' | string;
  sourceEncounterId?: string | null;
  status: 'pending' | 'confirmed' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  seatCounted?: boolean;
  patientId: string | null;
  suggestedPatientId?: string | null;
  doctorId?: string | null;
  departmentId: string;
  slotId?: string;
  bookedByUserId?: string;
  appointmentDate: string;
  appointmentTime: string;
  reasonForVisit?: string;
  priority: string;
  cancelReason?: string;
  cancelledAt?: string;
  paymentProofUrl?: string | null;
  paymentProofUploadedAt?: string | null;
  paymentProofNote?: string | null;
  pendingIntakeData?: Record<string, any> | null;
  createdAt: string;
  patient?: {
    patientId: string;
    patientCode: string;
    fullName: string;
    phoneNumber?: string;
    dateOfBirth?: string;
    gender?: string;
    identityNumber?: string;
    insuranceNumber?: string;
    email?: string;
    address?: string;
    ethnicity?: string;
    identityVerified?: boolean;
    identityVerifiedAt?: string;
    status?: 'draft' | 'main';
  };
  suggestedPatient?: {
    patientId: string;
    patientCode: string;
    fullName: string;
    phoneNumber?: string;
    dateOfBirth?: string;
    gender?: string;
    identityNumber?: string;
    insuranceNumber?: string;
    email?: string;
    address?: string;
    ethnicity?: string;
    identityVerified?: boolean;
    identityVerifiedAt?: string;
    status?: 'draft' | 'main';
  };
  doctor?: {
    doctorId: string;
    doctorCode?: string;
    fullName: string;
    title?: string;
    specialization?: string;
    position?: string;
    academicRank?: string;
    degree?: string;
    user?: {
      fullName: string;
      email?: string;
      phoneNumber?: string;
      avatarUrl?: string;
    };
  };
  department?: {
    departmentId: string;
    departmentCode?: string;
    departmentName: string;
    roomLocation?: string;
    description?: string;
    code?: string;
    location?: string;
  };
  slot?: {
    slotId: string;
    slotStartTime: string;
    slotEndTime: string;
  };
  queueTicket?: {
    ticketId: string;
    ticketNumber: number | string;
    ticketPrefix: string;
    status?: string;
    queueStatus?: string;
    issuedAt?: string;
    calledAt?: string;
  };
  encounter?: {
    encounterId: string;
    encounterCode: string;
  };
  encounters?: Array<{
    encounterId: string;
    encounterCode: string;
  }>;
}

export interface FindAppointmentsQuery {
  patientId?: string;
  status?: string;
  from?: string;
  to?: string;
  search?: string;
}

interface CacheEntry {
  data: AppointmentItem[];
  timestamp: number;
}

let cachedAppointmentsMap: Map<string, CacheEntry> = new Map();
const CACHE_TTL_MS = 5000; // 5s

function getAppointmentQueryKey(query?: FindAppointmentsQuery): string {
  const params = new URLSearchParams();
  if (query?.patientId) params.append('patientId', query.patientId);
  if (query?.status) params.append('status', query.status);
  if (query?.from) params.append('from', query.from);
  if (query?.to) params.append('to', query.to);
  if (query?.search) params.append('search', query.search);
  return params.toString();
}

export const appointmentService = {
  // Lấy danh sách Slot còn trống (status=free) của 1 bác sĩ theo ngày (YYYY-MM-DD)
  async getFreeSlots(doctorId: string, date: string): Promise<AppointmentSlotResponse[]> {
    return apiFetch<AppointmentSlotResponse[]>(`/doctors/${doctorId}/slots?date=${encodeURIComponent(date)}`, {
      method: 'GET',
    });
  },

  // Lấy danh sách Slot còn trống theo ngày khi KHÔNG chọn bác sĩ cụ thể:
  // Gọi slot trống của tất cả bác sĩ đang hoạt động, gom theo khung giờ (slotStartTime - slotEndTime),
  // cộng tổng chỗ còn trống và chọn slotId đại diện có nhiều chỗ trống nhất trong khung giờ đó.
  async getAggregatedFreeSlots(doctorIds: string[], date: string): Promise<AppointmentSlotResponse[]> {
    if (!doctorIds.length || !date) return [];
    const results = await Promise.all(
      doctorIds.map((id) => this.getFreeSlots(id, date).catch(() => [] as AppointmentSlotResponse[])),
    );
    const allSlots = results
      .flat()
      .filter((s) => s && s.status === 'free' && s.capacity - s.bookedCount > 0);

    const byWindow = new Map<
      string,
      { best: AppointmentSlotResponse; bestRemaining: number; totalRemaining: number }
    >();

    for (const slot of allSlots) {
      const key = `${slot.slotStartTime}|${slot.slotEndTime}`;
      const remaining = Math.max(0, slot.capacity - slot.bookedCount);
      const existing = byWindow.get(key);
      if (!existing) {
        byWindow.set(key, { best: slot, bestRemaining: remaining, totalRemaining: remaining });
      } else {
        existing.totalRemaining += remaining;
        if (remaining > existing.bestRemaining) {
          existing.best = slot;
          existing.bestRemaining = remaining;
        }
      }
    }

    return Array.from(byWindow.values())
      .map(({ best, totalRemaining }) => ({
        ...best,
        capacity: totalRemaining,
        bookedCount: 0,
      }))
      .sort((a, b) => new Date(a.slotStartTime).getTime() - new Date(b.slotStartTime).getTime());
  },

  // Đặt lịch khám online trả trước (bệnh nhân đã đăng nhập): trả về pending + invoice + payment QR
  async createOnlineAppointment(payload: CreateOnlineAppointmentPayload): Promise<OnlineBookingResponse> {
    const { departmentId, relationship, ...rest } = payload as any;
    const res = await apiFetch<OnlineBookingResponse>('/appointments', {
      method: 'POST',
      body: JSON.stringify(rest),
    });
    this.invalidateCache();
    return res;
  },

  // Bước 1 (Guest): Gửi thông tin đặt lịch + email để nhận mã OTP xác thực qua email
  async guestRequestOtp(payload: GuestBookingPayload): Promise<GuestRequestOtpResponse> {
    const { departmentId, ...rest } = payload as any;
    return apiFetch<GuestRequestOtpResponse>('/appointments/guest/request-otp', {
      method: 'POST',
      body: JSON.stringify(rest),
    });
  },

  // Bước 2 (Guest): Xác thực OTP -> tạo lịch pending, invoice, QR PayOS + accessToken
  async guestVerifyOtp(payload: GuestVerifyOtpPayload): Promise<OnlineBookingResponse> {
    const res = await apiFetch<OnlineBookingResponse>('/appointments/guest/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    this.invalidateCache();
    return res;
  },

  // Tạo lại QR thanh toán bằng accessToken (khi QR hết hạn hoặc cần quét lại)
  async guestRegeneratePaymentQr(token: string): Promise<PrepayQr> {
    return apiFetch<PrepayQr>('/appointments/guest/payment-qr', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  // Kiểm tra & đồng bộ chủ động trạng thái thanh toán từ PayOS cho Guest bằng accessToken
  async guestGetPaymentStatus(token: string): Promise<GuestPaymentStatusResponse> {
    const res = await apiFetch<GuestPaymentStatusResponse>('/appointments/guest/payment-status', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    if (res.paid) {
      this.invalidateCache();
    }
    return res;
  },

  // Upload ảnh chứng từ chuyển khoản khi thanh toán bị kẹt
  async guestUploadPaymentProof(token: string, file: File, reason?: string): Promise<any> {
    const formData = new FormData();
    formData.append('token', token);
    if (reason && reason.trim()) {
      formData.append('reason', reason.trim());
    }
    formData.append('file', file);
    return apiFetch<any>('/appointments/guest/payment-proof', {
      method: 'POST',
      body: formData,
    });
  },

  // Lấy dữ liệu cache đồng bộ nếu đã có (và chưa hết hạn TTL)
  getCachedAppointments(query?: FindAppointmentsQuery): AppointmentItem[] | null {
    const key = getAppointmentQueryKey(query);
    const entry = cachedAppointmentsMap.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
      cachedAppointmentsMap.delete(key);
      return null;
    }
    return entry.data;
  },

  invalidateCache() {
    cachedAppointmentsMap.clear();
  },

  // Lấy danh sách lịch hẹn (hỗ trợ Memory Cache ngắn hạn + Background Refresh)
  async getAppointments(query?: FindAppointmentsQuery, forceRefresh = false): Promise<AppointmentItem[]> {
    const key = getAppointmentQueryKey(query);
    const entry = cachedAppointmentsMap.get(key);
    if (!forceRefresh && entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
      return entry.data;
    }

    const queryParams = new URLSearchParams();
    if (query?.patientId) queryParams.append('patientId', query.patientId);
    if (query?.status) queryParams.append('status', query.status);
    if (query?.from) queryParams.append('from', query.from);
    if (query?.to) queryParams.append('to', query.to);
    if (query?.search) queryParams.append('search', query.search);

    const queryString = queryParams.toString();
    const url = `/appointments${queryString ? `?${queryString}` : ''}`;
    const data = await apiFetch<AppointmentItem[]>(url, {
      method: 'GET',
    });
    cachedAppointmentsMap.set(key, { data, timestamp: Date.now() });
    return data;
  },

  // Xem chi tiết 1 lịch hẹn
  async getAppointmentById(id: string): Promise<AppointmentItem> {
    return apiFetch<AppointmentItem>(`/appointments/${id}`, {
      method: 'GET',
    });
  },

  // Tổng hợp đầy đủ kết quả khám sau khi hoàn thành (cho bệnh nhân chính chủ hoặc nhân viên)
  async getVisitSummary(id: string): Promise<any> {
    return apiFetch<any>(`/appointments/${id}/visit-summary`, {
      method: 'GET',
    });
  },

  // Bệnh nhân hoặc lễ tân hủy lịch hẹn (pending / confirmed)
  async cancelAppointment(id: string, cancelReason?: string): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ cancelReason: cancelReason || 'Bệnh nhân chủ động hủy lịch qua hệ thống' }),
    });
    this.invalidateCache();
    return res;
  },

  // Lễ tân xác nhận lịch hẹn (pending -> confirmed)
  async confirmAppointment(id: string): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/confirm`, {
      method: 'PATCH',
    });
    this.invalidateCache();
    return res;
  },

  // Lễ tân check-in tại quầy (đối chiếu CCCD + SĐT; lịch online tạo Encounter -> triage, tái khám -> confirmed + invoice)
  async checkInAppointment(
    id: string,
    payload: CheckInAppointmentPayload,
  ): Promise<{ appointment: AppointmentItem; [key: string]: any }> {
    const res = await apiFetch<{ appointment: AppointmentItem; [key: string]: any }>(`/appointments/${id}/check-in`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    this.invalidateCache();
    return res;
  },

  // Danh sách lịch online bị kẹt thanh toán chờ lễ tân duyệt
  async listStuckPayments(): Promise<StuckPaymentItem[]> {
    return apiFetch<StuckPaymentItem[]>('/appointments/stuck-payments', {
      method: 'GET',
    });
  },

  // Lễ tân xác nhận thanh toán kẹt giữ nguyên slot cũ
  async confirmStuckPayment(id: string): Promise<any> {
    const res = await apiFetch<any>(`/appointments/${id}/stuck-payment/confirm`, {
      method: 'POST',
    });
    this.invalidateCache();
    return res;
  },

  // Lễ tân đổi sang slot mới còn chỗ và xác nhận thanh toán kẹt
  async changeStuckPaymentSlot(id: string, newSlotId: string): Promise<any> {
    const res = await apiFetch<any>(`/appointments/${id}/stuck-payment/change-slot`, {
      method: 'POST',
      body: JSON.stringify({ newSlotId }),
    });
    this.invalidateCache();
    return res;
  },

  // Lễ tân từ chối chứng từ thanh toán kẹt (bắt buộc lý do)
  async rejectStuckPayment(id: string, reason: string): Promise<any> {
    const res = await apiFetch<any>(`/appointments/${id}/stuck-payment/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    this.invalidateCache();
    return res;
  },

  // Bác sĩ bắt đầu phiên khám (checked_in -> in_progress)
  async startAppointment(id: string): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/start`, {
      method: 'PATCH',
    });
    this.invalidateCache();
    return res;
  },

  // Bác sĩ hoàn tất phiên khám (in_progress -> completed)
  async completeAppointment(id: string): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/complete`, {
      method: 'PATCH',
    });
    this.invalidateCache();
    return res;
  },

  // Đánh dấu bệnh nhân vắng mặt / không đến (-> no_show)
  async markNoShowAppointment(id: string): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/no-show`, {
      method: 'PATCH',
    });
    this.invalidateCache();
    return res;
  },

  // Bệnh nhân tự đổi ngày hẹn tái khám (PATCH /appointments/:id/reschedule)
  async rescheduleAppointment(
    id: string,
    payload: { slotId?: string; appointmentDate?: string; appointmentTime?: string; reason?: string }
  ): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>(`/appointments/${id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    this.invalidateCache();
    return res;
  },


  // Lưu hoặc xóa nháp dữ liệu tiếp đón tại quầy (đồng bộ giữa máy Lễ tân và máy Thu ngân)
  async saveIntakeDraft(
    id: string,
    intakeData: Record<string, any> | null
  ): Promise<{ appointmentId: string; pendingIntakeData: Record<string, any> | null }> {
    const res = await apiFetch<{ appointmentId: string; pendingIntakeData: Record<string, any> | null }>(
      `/appointments/${id}/intake-draft`,
      {
        method: 'PATCH',
        body: JSON.stringify({ intakeData }),
      }
    );
    this.invalidateCache();
    return res;
  },

  // Lễ tân đối chiếu CCCD cho case "matched" (appointment có suggestedPatientId, patientId=null)
  async syncPatient(payload: SyncPatientPayload): Promise<AppointmentItem> {
    const res = await apiFetch<AppointmentItem>('/appointments/sync-patient', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    this.invalidateCache();
    return res;
  },

  // Tạo hồ sơ bệnh nhân mới và gắn trực tiếp vào lịch hẹn (khi đối chiếu không trùng CCCD)
  async createPatientForAppointment(
    appointmentId: string,
    payload: CreatePatientForAppointmentPayload,
  ): Promise<{ appointment: AppointmentItem; patient: PatientDetail }> {
    const res = await apiFetch<{ appointment: AppointmentItem; patient: PatientDetail }>(
      `/appointments/${appointmentId}/create-patient`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    this.invalidateCache();
    return res;
  },

  // Lễ tân xác nhận danh tính bệnh nhân (draft -> main)
  async confirmMainPatient(patientId: string, payload: ConfirmMainPatientPayload): Promise<PatientDetail> {
    const res = await apiFetch<PatientDetail>(`/patients/${patientId}/confirm-main`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    this.invalidateCache();
    return res;
  },

  // Lấy chi tiết hồ sơ bệnh nhân theo ID (dùng để xem thông tin gợi ý hoặc hồ sơ draft)
  async getPatientById(patientId: string): Promise<PatientDetail> {
    return apiFetch<PatientDetail>(`/patients/${patientId}`);
  },
};

