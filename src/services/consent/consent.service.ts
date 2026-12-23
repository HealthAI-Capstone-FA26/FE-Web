import { apiFetch } from '../api';

export interface ConsentPolicyItem {
  policyId: string;
  policyCode: string;
  policyType: string;
  version: string;
  contentUrl?: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface CreateConsentPayload {
  patientId: string;
  encounterId?: string;
  policyId: string;
  signatureType: 'e_signature_draw' | 'otp_confirmed' | 'checkbox_click';
  signatureDataUrl?: string;
  witnessedAtCounter?: boolean;
}

export interface ConsentItem {
  consentId: string;
  patientId: string;
  encounterId?: string;
  policyId: string;
  signatureType: string;
  status: 'active' | 'revoked' | 'expired';
  signedAt: string;
  expiresAt: string;
  witnessedAtCounter?: boolean;
  signatureDataUrl?: string;
  policy?: ConsentPolicyItem;
  revocationReason?: string;
  revokedAt?: string;
}

export const consentService = {
  // Lấy danh sách policy đang hiệu lực
  async getEffectivePolicies(policyType?: string): Promise<ConsentPolicyItem[]> {
    const query = policyType ? `?policyType=${encodeURIComponent(policyType)}` : '';
    return apiFetch<ConsentPolicyItem[]>(`/consent-policies${query}`, {
      method: 'GET',
    });
  },

  // Tra cứu consent theo bệnh nhân/trạng thái/loại policy
  async getConsents(params?: { patientId?: string; status?: string; policyType?: string }): Promise<ConsentItem[]> {
    const searchParams = new URLSearchParams();
    if (params?.patientId) searchParams.append('patientId', params.patientId);
    if (params?.status) searchParams.append('status', params.status);
    if (params?.policyType) searchParams.append('policyType', params.policyType);

    const queryString = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return apiFetch<ConsentItem[]>(`/consents${queryString}`, {
      method: 'GET',
    });
  },

  // Ghi nhận sự đồng ý cam kết (chữ ký tại quầy hoặc checkbox)
  async createConsent(payload: CreateConsentPayload): Promise<ConsentItem> {
    return apiFetch<ConsentItem>('/consents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Thu hồi sự đồng ý consent
  async revokeConsent(consentId: string, revocationReason?: string): Promise<ConsentItem> {
    return apiFetch<ConsentItem>(`/consents/${consentId}/revoke`, {
      method: 'PATCH',
      body: JSON.stringify({ revocationReason }),
    });
  },

  // Chỉ ghi nhận các consent AI bệnh nhân đã chủ động chọn; consent còn hạn được giữ nguyên.
  async ensureSelectedAiConsents(
    patientId: string,
    encounterId?: string,
    options?: {
      policyIds?: string[];
      signatureType?: 'checkbox_click' | 'e_signature_draw' | 'otp_confirmed';
      signatureDataUrl?: string;
      witnessedAtCounter?: boolean;
    }
  ): Promise<void> {
    const selectedPolicyIds = new Set(options?.policyIds ?? []);
    if (selectedPolicyIds.size === 0) return;

    const [policies, activeConsents] = await Promise.all([
      this.getEffectivePolicies(),
      this.getConsents({ patientId, status: 'active' }),
    ]);
    const supportedTypes = new Set(['ai_assisted_analysis', 'ai_model_training']);
    const targetPolicies = policies.filter(
      (policy) => selectedPolicyIds.has(policy.policyId) && supportedTypes.has(policy.policyType),
    );

    for (const policy of targetPolicies) {
      if (activeConsents.some((consent) => consent.policyId === policy.policyId)) continue;
      await this.createConsent({
        patientId,
        encounterId,
        policyId: policy.policyId,
        signatureType: options?.signatureType || 'checkbox_click',
        signatureDataUrl: options?.signatureDataUrl,
        witnessedAtCounter: options?.witnessedAtCounter ?? true,
      });
    }
  },
};
