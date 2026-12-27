import { apiFetch } from '../api';

export interface LabResultValuePayload {
  parameterId: string;
  valueNumeric?: number | null;
  valueText?: string | null;
  valueBoolean?: boolean | null;
}

export interface SubmitLabResultDto {
  values: LabResultValuePayload[];
  findings?: string;
  overallConclusion?: string;
  resultStatus?: 'preliminary' | 'final' | 'corrected' | 'cancelled';
  resultedAt?: string;
  ocrScanId?: string;
}

export interface UpdateLabResultDto {
  values?: LabResultValuePayload[];
  findings?: string;
  overallConclusion?: string;
  resultStatus?: 'preliminary' | 'final' | 'corrected' | 'cancelled';
  ocrScanId?: string;
}

export interface LabOcrScanIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  parameterCode?: string;
}

export interface LabOcrFieldResult {
  parameterId: string;
  parameterCode: string;
  parameterName: string;
  status: 'ok' | 'needs_review' | 'rejected' | string;
  valueNumeric: number | null;
  unit: string;
  suggestedValue?: number | null;
  confidence: number;
  sheetFlag?: 'H' | 'L' | null;
  alert?: {
    isAbnormal: boolean;
    riskLevel: 'low' | 'medium' | 'high' | 'critical' | null;
    expectedMin: number | null;
    expectedMax: number | null;
    reason: string;
  } | null;
  issues: LabOcrScanIssue[];
}

export interface LabOcrScanResult {
  scanId: string;
  status: 'accepted';
  image: { width: number; height: number; sha256: string; sharpness: number };
  document: { isLabSheet: boolean; keywordsFound: string[]; recognizedCount: number; avgConfidence: number };
  patientCheck: {
    status: 'match' | 'mismatch' | 'unverified';
    sheetName: string | null;
    sheetDobYear: number | null;
    sheetGender: string | null;
  };
  sheetDate: string | null;
  fields: LabOcrFieldResult[];
  missingParameters: Array<{ parameterId: string; parameterCode: string; parameterName: string; unit?: string | null }>;
  issues: LabOcrScanIssue[];
}

export interface LabXrayFormField {
  parameterId: string;
  parameterCode: string;
  parameterName: string;
  dataType: 'numeric' | 'boolean' | 'enum' | 'positive_negative' | 'text' | string;
  unit?: string | null;
  displayOrder: number;
}

export interface LabImageClassificationResult {
  category: 'CHEST_XRAY' | 'ECHOCARDIOGRAM' | 'INVALID';
  confidence: number;
}

export interface LabXrayScanResult {
  scanId: string;
  status: 'accepted';
  image: {
    url: string;
    expiresInSeconds: number;
    width: number;
    height: number;
    sha256: string;
  };
  validation: {
    score: number;
    confidence: 'high' | 'medium' | 'low';
    view: 'PA' | 'AP' | 'unknown';
    evidence: {
      structure: boolean;
      ocrChestKeywords: string[];
      ocrViewMarkers: string[];
      textLines: number;
    };
    studyDate: string | null;
    modelChecked: boolean;
    modelImageType?: string | null;
    modelConfidence?: number | null;
    note: string;
  };
  patientCheck: {
    status: 'match' | 'mismatch' | 'unverified';
    sheetName: string | null;
    sheetDobYear: number | null;
    sheetGender: string | null;
  };
  issues: LabOcrScanIssue[];
  form: {
    serviceCode: string;
    serviceName: string;
    fields: LabXrayFormField[];
    narrative: string[];
  };
}

export interface LabParameterThresholdItem {
  labThresholdId: string;
  parameterId: string;
  ageMin?: number | null;
  ageMax?: number | null;
  gender?: string | null;
  riskLevel: 'normal' | 'low' | 'medium' | 'high' | 'critical';
  rangeMin?: number | string | null;
  rangeMax?: number | string | null;
  effectiveFrom?: string | null;
  isActive?: boolean;
}

export interface LabResultAlertItem {
  alertId?: string;
  resultValueId?: string;
  encounterId?: string;
  thresholdId?: string | null;
  measuredValue?: string;
  riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  expectedMin?: number | string | null;
  expectedMax?: number | string | null;
  status?: string;
  reason?: string;
}

export interface LabResultValueItem {
  resultValueId: string;
  labResultId: string;
  parameterId: string;
  valueNumeric?: string | number | null;
  valueText?: string | null;
  valueBoolean?: boolean | null;
  isAbnormal: boolean;
  parameter?: {
    parameterId: string;
    parameterCode: string;
    parameterName: string;
    unit?: string;
    dataType?: string;
    allowedValues?: Array<string | { value: string; label: string }> | null;
    labParameterThresholds?: LabParameterThresholdItem[];
  };
  labResultAlerts?: LabResultAlertItem[];
}

export interface LabResultAttachmentItem {
  attachmentId: string;
  labResultId: string;
  fileType: 'image' | 'pdf' | 'raw_export' | 'other';
  fileUrl: string;
  description?: string;
  uploadedByUserId: string;
  uploadedAt: string;
}

export interface LabResultDetail {
  labResultId: string;
  labTaskId: string;
  enteredByUserId: string;
  overallConclusion?: string;
  resultStatus: 'preliminary' | 'final' | 'corrected' | 'cancelled';
  resultedAt: string;
  completedAt?: string | null;
  signedAt?: string | null;
  signatureHash?: string | null;
  createdAt: string;
  updatedAt?: string;
  values: LabResultValueItem[];
  attachments?: LabResultAttachmentItem[];
  aiLabAnalyses?: any[];
}

export function resolveAttachmentUrl(fileUrl: string | undefined | null): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('blob:')) {
    return fileUrl;
  }
  // Chuẩn hóa Supabase S3 presigned URL (/storage/v1/s3/<bucket>/<key>?X-Amz-...) sang public object URL khi bucket là public
  const supabaseS3Match = fileUrl.match(
    /^https?:\/\/([^./]+)\.storage\.supabase\.co\/storage\/v1\/s3\/([^/?#]+)\/([^?#]+)/i,
  );
  if (supabaseS3Match) {
    const [, projectRef, bucket, objectPath] = supabaseS3Match;
    return `https://${projectRef}.supabase.co/storage/v1/object/public/${bucket}/${objectPath}`;
  }
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const baseUrl = (import.meta.env.VITE_UPLOAD_BASE_URL || 'http://localhost:9000/app-uploads').replace(/\/+$/, '');
  const cleanPath = fileUrl.replace(/^\/+/, '');
  return `${baseUrl}/${cleanPath}`;
}

export function normalizeLabResult(r: any): LabResultDetail {
  if (!r) return r;
  const resultId = r.resultId || r.labResultId;
  const taskId = r.taskId || r.labTaskId;
  return {
    ...r,
    labResultId: resultId,
    resultId: resultId,
    labTaskId: taskId,
    taskId: taskId,
    attachments: (r.attachments || []).map((att: any) => ({
      ...att,
      labResultId: att.resultId || att.labResultId || resultId,
      fileUrl: att.accessUrl || resolveAttachmentUrl(att.fileUrl),
    })),
    values: (r.values || []).map((v: any) => ({
      ...v,
      resultValueId: v.resultValueId || v.valueId,
      labResultId: resultId,
      labResultAlerts: v.alerts || v.labResultAlerts || [],
      parameter: v.parameter
        ? {
            ...v.parameter,
            labParameterThresholds: (v.parameter.thresholds || v.parameter.labParameterThresholds || []).map((th: any) => ({
              ...th,
              labThresholdId: th.thresholdId || th.labThresholdId,
            })),
          }
        : undefined,
    })),
  };
}

export const labResultService = {
  /**
   * POST /api/v1/lab-tasks/:id/ocr-scan
   * Quét ảnh phiếu xét nghiệm máu -> trả về các chỉ số đã qua backend validate
   */
  async scanBloodSheetOcr(labTaskId: string, file: File, signal?: AbortSignal): Promise<LabOcrScanResult> {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<LabOcrScanResult>(`/lab-tasks/${labTaskId}/ocr-scan`, {
      method: 'POST',
      body: formData,
      signal,
    });
  },

  /**
   * POST /api/v1/lab-images/classify
   * Phân loại ảnh y tế: CHEST_XRAY | ECHOCARDIOGRAM | INVALID (không lưu ảnh)
   */
  async classifyLabImage(file: File, signal?: AbortSignal): Promise<LabImageClassificationResult> {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<LabImageClassificationResult>('/lab-images/classify', {
      method: 'POST',
      body: formData,
      signal,
    });
  },

  /**
   * POST /api/v1/lab-tasks/:id/xray-scan
   * Upload + xác thực ảnh X-quang ngực thẳng -> lưu S3/MinIO + trả khung nhập tham số
   */
  async scanXrayImage(labTaskId: string, file: File, signal?: AbortSignal): Promise<LabXrayScanResult> {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<LabXrayScanResult>(`/lab-tasks/${labTaskId}/xray-scan`, {
      method: 'POST',
      body: formData,
      signal,
    });
  },

  /**
   * POST /api/v1/lab-tasks/:id/results
   * Nhập kết quả xét nghiệm cho nhiệm vụ
   */
  async submitLabResult(labTaskId: string, data: SubmitLabResultDto): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-tasks/${labTaskId}/results`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return normalizeLabResult(raw);
  },

  /**
   * GET /api/v1/lab-tasks/:id/result
   * Lấy kết quả xét nghiệm theo nhiệm vụ
   */
  async getLabResultByTaskId(labTaskId: string): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-tasks/${labTaskId}/result`, {
      method: 'GET',
    });
    return normalizeLabResult(raw);
  },

  /**
   * GET /api/v1/lab-results/:id
   * Chi tiết kết quả xét nghiệm
   */
  async getLabResultById(labResultId: string): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-results/${labResultId}`, {
      method: 'GET',
    });
    return normalizeLabResult(raw);
  },

  /**
   * PATCH /api/v1/lab-results/:id
   * Cập nhật / Duyệt (final) kết quả xét nghiệm
   */
  async updateLabResult(labResultId: string, data: UpdateLabResultDto): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-results/${labResultId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    return normalizeLabResult(raw);
  },

  /**
   * POST /api/v1/lab-results/:id/complete
   * Hoàn tất kết quả (đóng dấu completedAt — chờ ký số)
   */
  async completeLabResult(labResultId: string, data?: { noImageReason?: string }): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-results/${labResultId}/complete`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    });
    return normalizeLabResult(raw);
  },

  /**
   * POST /api/v1/lab-results/:id/sign
   * Ký số kết quả bằng mật khẩu KTV (chốt resultStatus = 'final', task = 'completed')
   */
  async signLabResult(labResultId: string, password: string): Promise<LabResultDetail> {
    const raw = await apiFetch<any>(`/lab-results/${labResultId}/sign`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    return normalizeLabResult(raw);
  },

  /**
   * POST /api/v1/lab-results/:id/attachments
   * Tải ảnh/tệp đính kèm kết quả
   */
  async uploadAttachment(
    labResultId: string,
    file: File,
    fileType: 'image' | 'pdf' | 'raw_export' | 'other' = 'image',
    description?: string
  ): Promise<LabResultAttachmentItem> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('fileType', fileType);
    if (description) {
      formData.append('description', description);
    }

    return apiFetch<LabResultAttachmentItem>(`/lab-results/${labResultId}/attachments`, {
      method: 'POST',
      body: formData,
    });
  },

  /**
   * DELETE /api/v1/lab-attachments/:attachmentId
   * Xoá 1 tệp đính kèm của kết quả xét nghiệm
   */
  async deleteAttachment(attachmentId: string): Promise<void> {
    await apiFetch(`/lab-attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  /**
   * GET /api/v1/lab-results/:id/attachments
   * Danh sách tệp đính kèm của kết quả
   */
  async getAttachments(labResultId: string): Promise<LabResultAttachmentItem[]> {
    const attachments = await apiFetch<Array<LabResultAttachmentItem & { accessUrl?: string }>>(
      `/lab-results/${labResultId}/attachments`,
      {
        method: 'GET',
      },
    );
    return attachments.map(({ accessUrl, ...attachment }) => ({
      ...attachment,
      fileUrl: accessUrl || attachment.fileUrl,
    }));
  },

  /**
   * POST /api/v1/lab-results/:id/detect-alerts
   * Kích hoạt và lấy kết quả đối soát ngưỡng bất thường
   */
  async detectAlerts(labResultId: string): Promise<{
    labResultId: string;
    totalValues: number;
    abnormalCount: number;
    results: Array<{
      resultValueId: string;
      isAbnormal: boolean;
      riskLevel: 'low' | 'medium' | 'high' | 'critical' | null;
      expectedMin?: number | null;
      expectedMax?: number | null;
      thresholdId?: string | null;
    }>;
  }> {
    return apiFetch(`/lab-results/${labResultId}/detect-alerts`, {
      method: 'POST',
    });
  },
};
