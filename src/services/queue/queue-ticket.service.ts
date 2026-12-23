import { apiFetch } from '../api';
import type { AppointmentItem } from '../appointment/appointment.service';

export type QueueTicketStatus = 'waiting' | 'called' | 'done' | 'skipped' | 'cancelled';

export interface QueueTicketItem {
  ticketId: string;
  appointmentId?: string | null;
  departmentId?: string | null;
  ticketPrefix: 'A' | 'B';
  ticketNumber: number;
  ticketDate: string;
  slotStartTime?: string | null;
  slotEndTime?: string | null;
  isExtraSlot?: boolean;
  status: QueueTicketStatus;
  counterNumber?: string;
  calledAt?: string;
  issuedAt: string;
  department?: {
    departmentId: string;
    departmentName: string;
    code?: string;
    roomLocation?: string;
  };
  appointment?: AppointmentItem;
}

export interface FindQueueTicketsQuery {
  departmentId?: string;
  date?: string; // YYYY-MM-DD
  status?: string;
}

export interface CallTicketPayload {
  counterNumber: string;
}

export interface ServeTicketPayload {
  counterNumber?: string;
  doctorId?: string;
  patientId?: string;
  patient?: any;
  reasonForVisit?: string;
  symptoms?: string;
  priority?: 'normal' | 'urgent' | 'emergency';
}

export interface AvailableDoctorSlotItem {
  doctorId: string;
  slotId: string;
  remainingSeats: number;
  doctor: {
    doctorCode: string;
    fullName: string;
    title?: string | null;
  };
}

export interface SlotWindowSummary {
  session: string;
  startTime: string;
  endTime: string;
  slotStartTime: string;
  slotEndTime: string;
  activeDoctorCount: number;
  totalCapacity: number;
  totalBooked: number;
  onlineCount: number;
  followUpCount: number;
  walkInCount: number;
  walkInHoldingCount: number;
  extraAllocated: number;
  extraLocked: boolean;
  extraCount: number;
  extraRemaining: number;
  remainingSeats: number;
}

export interface DailySlotSummary {
  date: string;
  extra: {
    capacity: number;
    blocked: boolean;
    allocated: number;
    unallocated: number;
    used: number;
    remaining: number;
  };
  totals: {
    totalCapacity: number;
    onlineCount: number;
    followUpCount: number;
    walkInCount: number;
    extraCount: number;
    remainingSeats: number;
  };
  slots: SlotWindowSummary[];
}

export interface AllocateExtraSlotPayload {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (07:30 | 09:30 | 11:30 | 13:30 | 15:30 | 17:30)
  allocatedCount: number;
}

export interface AllocateExtraSlotResponse {
  date: string;
  startTime: string;
  allocation: {
    allocationId: string;
    workDate: string;
    slotStartTime: string;
    allocatedCount: number;
    isLocked: boolean;
    updatedBy?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  dailyCapacity: number;
  totalAllocated: number;
  unallocated: number;
}

export interface LockExtraSlotPayload {
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm — bỏ trống để khoá/mở toàn bộ khung đã cấp trong ngày
  isLocked: boolean;
}

export const queueTicketService = {
  // Lấy danh sách hàng đợi theo ngày, khoa, trạng thái (đã sort theo thứ tự ưu tiên)
  async getQueueTickets(query?: FindQueueTicketsQuery): Promise<QueueTicketItem[]> {
    const params = new URLSearchParams();
    if (query?.departmentId) params.append('departmentId', query.departmentId);
    if (query?.date) params.append('date', query.date);
    if (query?.status) params.append('status', query.status);

    const qs = params.toString();
    const url = `/queue-tickets${qs ? `?${qs}` : ''}`;
    return apiFetch<QueueTicketItem[]>(url, { method: 'GET' });
  },

  // [MỚI] Bước 1 luồng at-hospital: bốc số trước, chưa cần thông tin bệnh nhân / appointment
  async issueAtHospitalTicket(): Promise<QueueTicketItem> {
    return apiFetch<QueueTicketItem>('/queue-tickets/at-hospital', {
      method: 'POST',
    });
  },

  // Tiếp tân bấm "Gọi số tiếp theo": server tự chọn vé đầu hàng (FIFO thuần theo giờ cấp số)
  async callNext(counterNumber: string): Promise<QueueTicketItem> {
    return apiFetch<QueueTicketItem>('/queue-tickets/call-next', {
      method: 'PATCH',
      body: JSON.stringify({ counterNumber }),
    });
  },

  // Tiếp tân bấm gọi số đích danh đến quầy (chuyển sang 'called', chỉ gọi được vé đầu hàng)
  async callTicket(ticketId: string, counterNumber: string): Promise<QueueTicketItem> {
    return apiFetch<QueueTicketItem>(`/queue-tickets/${ticketId}/call`, {
      method: 'PATCH',
      body: JSON.stringify({ counterNumber }),
    });
  },

  // Tiếp tân hoàn tất tiếp nhận (chuyển 'called' -> 'done', gắn Appointment & lập invoice phí khám)
  async serveDoneTicket(
    ticketId: string,
    payload: ServeTicketPayload = {}
  ): Promise<{ queueTicket: QueueTicketItem; appointment: AppointmentItem; invoice?: any; encounter?: any }> {
    return apiFetch<{ queueTicket: QueueTicketItem; appointment: AppointmentItem; invoice?: any; encounter?: any }>(
      `/queue-tickets/${ticketId}/done`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  // GET /queue-tickets/:id/available-doctors — danh sách bác sĩ còn chỗ đúng khung giờ trên vé
  async getAvailableDoctors(ticketId: string): Promise<AvailableDoctorSlotItem[]> {
    return apiFetch<AvailableDoctorSlotItem[]>(`/queue-tickets/${ticketId}/available-doctors`, {
      method: 'GET',
    });
  },

  // PATCH /queue-tickets/:id/cancel — huỷ vé đang chờ/đã gọi (bắt buộc lý do, tự trả chỗ)
  async cancelTicket(ticketId: string, reason: string): Promise<QueueTicketItem> {
    return apiFetch<QueueTicketItem>(`/queue-tickets/${ticketId}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    });
  },

  // PATCH /queue-tickets/:id/skip — bỏ số khi người được gọi không đến (tự trả chỗ)
  async skipTicket(ticketId: string): Promise<QueueTicketItem> {
    return apiFetch<QueueTicketItem>(`/queue-tickets/${ticketId}/skip`, {
      method: 'PATCH',
    });
  },

  // GET /queue-tickets/slot-summary?date=YYYY-MM-DD — tổng hợp online/walk-in/extra theo từng khung giờ trong ngày
  async getSlotSummary(date?: string): Promise<DailySlotSummary> {
    const qs = date?.trim() ? `?date=${encodeURIComponent(date.trim())}` : '';
    return apiFetch<DailySlotSummary>(`/queue-tickets/slot-summary${qs}`, {
      method: 'GET',
    });
  },

  // POST /queue-tickets/extra-slots/allocate — Admin phân bổ số chỗ extra cho 1 khung giờ cụ thể trong ngày
  async allocateExtraSlot(payload: AllocateExtraSlotPayload): Promise<AllocateExtraSlotResponse> {
    return apiFetch<AllocateExtraSlotResponse>('/queue-tickets/extra-slots/allocate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // PATCH /queue-tickets/extra-slots/lock — Admin khoá/mở khoá extra slot của 1 khung giờ hoặc toàn bộ khung trong ngày
  async lockExtraSlot(payload: LockExtraSlotPayload): Promise<any> {
    return apiFetch('/queue-tickets/extra-slots/lock', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // GET /queue-tickets/:id/assigned-nurse — tra cứu y tá triage được phân công
  async getAssignedNurse(ticketId: string): Promise<{
    ticketId: string;
    triageAssignment: {
      queueEntryId: string;
      queueOrder: number;
      status: string;
      priority: string;
      triageQueueDate: string;
      nurse: {
        userId: string;
        email: string;
        fullName?: string | null;
      } | null;
    } | null;
  }> {
    return apiFetch(`/queue-tickets/${ticketId}/assigned-nurse`, {
      method: 'GET',
    });
  },
};

