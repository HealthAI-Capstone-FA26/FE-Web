import {
  normalizePatientNameInRequestBody,
  normalizePatientNamesInResponse,
} from '../utils/name.utils';

const rawApiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1').replace(/\/+$/, '');
const API_BASE_URL = rawApiUrl.endsWith('/api/v1') ? rawApiUrl : `${rawApiUrl}/api/v1`;

export const getAvatarUrl = (avatar?: string) => {
  if (!avatar) return '';
  if (avatar.startsWith('http://') || avatar.startsWith('https://')) {
    return avatar;
  }
  const baseUrl = import.meta.env.VITE_UPLOAD_BASE_URL || 'https://storage.googleapis.com/healthcare-ai-uploads';
  const cleanPath = avatar.startsWith('/') ? avatar.slice(1) : avatar;
  return `${baseUrl}/${cleanPath}`;
};

export const getFileUrl = getAvatarUrl;

export class ApiError extends Error {
  status: number;
  data: any;
  rawMessage: string;

  constructor(message: string, status: number, data?: any, rawMessage?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.rawMessage = rawMessage ?? message;
  }
}

const HTTP_ERROR_FALLBACKS: Record<number, string> = {
  400: 'Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại thông tin.',
  401: 'Phiên đăng nhập đã hết hạn hoặc thông tin xác thực không đúng. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu hoặc chức năng này chưa được hỗ trợ trên máy chủ.',
  408: 'Yêu cầu mất quá nhiều thời gian phản hồi. Vui lòng thử lại.',
  409: 'Dữ liệu vừa bị thay đổi hoặc bị trùng lặp. Vui lòng tải lại trang và thử lại.',
  413: 'Tệp tải lên vượt quá dung lượng cho phép. Vui lòng chọn tệp nhỏ hơn.',
  422: 'Dữ liệu không đạt yêu cầu kiểm tra. Vui lòng kiểm tra lại và thử lại.',
  429: 'Bạn thao tác quá nhiều lần trong thời gian ngắn. Vui lòng thử lại sau ít phút.',
  503: 'Hệ thống đang bận hoặc tạm thời gián đoạn. Vui lòng thử lại sau ít giây.',
};

const TECHNICAL_ERROR_PATTERN =
  /^Cannot\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\/|\b(must be|should not be|must not be|property .+ should not exist|unexpected token|validation failed|internal server error|prisma|econnrefused|etimedout|enotfound|foreign key constraint|unique constraint|syntax error|socket hang up|bad gateway|gateway timeout)\b/i;

export function toUserFriendlyErrorMessage(status: number, rawMessage?: string): string {
  const trimmed = String(rawMessage || '').trim();
  const fallback =
    HTTP_ERROR_FALLBACKS[status] ||
    (status >= 500
      ? 'Hệ thống gặp sự cố tạm thời. Vui lòng thử lại sau.'
      : 'Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại.');

  if (!trimmed || /^Lỗi yêu cầu \(\d+\)$/.test(trimmed)) return fallback;
  // Chặn chuỗi lỗi kỹ thuật (NestJS route, class-validator, DB/Prisma, HTTP chuẩn tiếng Anh)
  const hasVietnameseDiacritics = /[^\x00-\x7F]/.test(trimmed);
  if (!hasVietnameseDiacritics || TECHNICAL_ERROR_PATTERN.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

async function safeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.',
      0,
      undefined,
      String(err?.message || err || 'Network error'),
    );
  }
}

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: any) => void;
  reject: (reason?: any) => void;
}> = [];

const processQueue = (error: any = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve();
    }
  });
  failedQueue = [];
};

const AUTH_STORAGE_KEYS = [
  'access_token',
  'refresh_token',
  '4am_is_logged_in',
  '4am_active_role',
  '4am_user_data',
  '4am_user_name',
  '4am_cached_doctor',
];

export function clearAuthStorage(): void {
  for (const key of AUTH_STORAGE_KEYS) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  }
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  let token = sessionStorage.getItem('access_token');

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  } else if (!options.body) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const normalizedBody = normalizePatientNameInRequestBody(endpoint, options.body);
  const requestInit: RequestInit = {
    ...options,
    ...(normalizedBody !== undefined ? { body: normalizedBody } : {}),
    headers,
  };

  let response = await safeFetch(`${API_BASE_URL}${endpoint}`, requestInit);



  // Tự động làm mới Token (Silent Refresh) khi gặp lỗi 401 Unauthorized
  if (
    response.status === 401 &&
    !endpoint.includes('/auth/login') &&
    !endpoint.includes('/auth/refresh-token')
  ) {
    const refreshToken = sessionStorage.getItem('refresh_token');

    if (refreshToken) {
      if (isRefreshing) {
        // Nếu đang trong quá trình refresh token, cho request chờ trong queue
        await new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        });
        token = sessionStorage.getItem('access_token');
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        response = await safeFetch(`${API_BASE_URL}${endpoint}`, {
          ...requestInit,
          headers,
        });
      } else {
        isRefreshing = true;
        try {
          const res = await safeFetch(`${API_BASE_URL}/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          });

          if (res.ok) {
            const data = await res.json();
            if (data.accessToken) {
              sessionStorage.setItem('access_token', data.accessToken);
            }
            if (data.refreshToken) {
              sessionStorage.setItem('refresh_token', data.refreshToken);
            }

            processQueue(null);

            // Thử lại request gốc với token mới vừa nhận
            token = data.accessToken;
            headers['Authorization'] = `Bearer ${token}`;
            response = await safeFetch(`${API_BASE_URL}${endpoint}`, {
              ...requestInit,
              headers,
            });
          } else {
            // Refresh token cũng đã hết hạn/không hợp lệ -> Đăng xuất người dùng
            processQueue(
              new ApiError(
                'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
                401,
                undefined,
                'Session expired',
              ),
            );
            clearAuthStorage();
            window.location.href = '/login';
          }
        } catch (refreshErr) {
          processQueue(refreshErr);
        } finally {
          isRefreshing = false;
        }
      }
    }
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const rawMessage =
      Array.isArray(data.message)
        ? data.message.join(', ')
        : typeof data.message === 'string'
          ? data.message
          : '';
    const friendlyMessage = toUserFriendlyErrorMessage(response.status, rawMessage);
    throw new ApiError(friendlyMessage, response.status, data, rawMessage || `HTTP ${response.status}`);
  }

  return normalizePatientNamesInResponse(data) as T;
}
