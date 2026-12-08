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

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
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

  let response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });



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
        response = await fetch(`${API_BASE_URL}${endpoint}`, {
          ...options,
          headers,
        });
      } else {
        isRefreshing = true;
        try {
          const res = await fetch(`${API_BASE_URL}/auth/refresh-token`, {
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
            response = await fetch(`${API_BASE_URL}${endpoint}`, {
              ...options,
              headers,
            });
          } else {
            // Refresh token cũng đã hết hạn/không hợp lệ -> Đăng xuất người dùng
            processQueue(new Error('Session expired'));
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
    const message =
      Array.isArray(data.message)
        ? data.message.join(', ')
        : data.message || `Lỗi yêu cầu (${response.status})`;
    throw new ApiError(message, response.status, data);
  }

  return data as T;
}
