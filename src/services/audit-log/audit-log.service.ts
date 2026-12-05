import { apiFetch } from '../api';

export type AuditActorType = 'user' | 'system' | 'ai_service';

export type AuditActionCode =
  | 'read'
  | 'create'
  | 'update'
  | 'delete'
  | 'export'
  | 'print'
  | 'sign'
  | 'login'
  | 'login_failed';

export type AuditOutcomeCode = 'success' | 'denied' | 'error';

export interface AuditLogChanges {
  method?: string;
  route?: string;
  statusCode?: number;
  fields?: string[];
  queryKeys?: string[];
  [key: string]: unknown;
}

export interface AuditLogItem {
  auditId: string | number;
  occurredAt: string;
  actorType: AuditActorType | string;
  actorUserId: string | null;
  actorRole: string | null;
  action: AuditActionCode | string;
  resourceType: string;
  resourceId: string | null;
  patientId: string | null;
  encounterId: string | null;
  outcome: AuditOutcomeCode | string;
  changes: AuditLogChanges | null;
  accessReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export interface QueryAuditLogsParams {
  from?: string;
  to?: string;
  actorUserId?: string;
  patientId?: string;
  encounterId?: string;
  resourceType?: string;
  resourceId?: string;
  action?: AuditActionCode | '';
  outcome?: AuditOutcomeCode | '';
  page?: number;
  limit?: number;
}

export interface AuditLogsResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
}

export interface PatientAccessActorSummary {
  actorUserId: string | null;
  actorRole: string | null;
  action: AuditActionCode | string;
  outcome: AuditOutcomeCode | string;
  count: number;
  lastAccessAt: string | null;
}

export interface PatientAccessHistoryResponse {
  patientId: string;
  actors: PatientAccessActorSummary[];
}

function buildAuditQueryString(params: QueryAuditLogsParams): string {
  const sp = new URLSearchParams();
  if (params.from) sp.append('from', params.from);
  if (params.to) sp.append('to', params.to);
  if (params.actorUserId?.trim()) sp.append('actorUserId', params.actorUserId.trim());
  if (params.patientId?.trim()) sp.append('patientId', params.patientId.trim());
  if (params.encounterId?.trim()) sp.append('encounterId', params.encounterId.trim());
  if (params.resourceType?.trim()) sp.append('resourceType', params.resourceType.trim());
  if (params.resourceId?.trim()) sp.append('resourceId', params.resourceId.trim());
  if (params.action) sp.append('action', params.action);
  if (params.outcome) sp.append('outcome', params.outcome);
  if (params.page !== undefined) sp.append('page', String(params.page));
  if (params.limit !== undefined) sp.append('limit', String(params.limit));
  return sp.toString();
}

export const auditLogService = {
  async query(params: QueryAuditLogsParams = {}): Promise<AuditLogsResponse> {
    const qs = buildAuditQueryString(params);
    return apiFetch<AuditLogsResponse>(`/audit-logs${qs ? `?${qs}` : ''}`, {
      method: 'GET',
    });
  },

  async getPatientAccessHistory(
    patientId: string,
    params: QueryAuditLogsParams = {},
  ): Promise<PatientAccessHistoryResponse> {
    const qs = buildAuditQueryString(params);
    return apiFetch<PatientAccessHistoryResponse>(
      `/audit-logs/patients/${encodeURIComponent(patientId)}/access-history${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
    );
  },
};
