import axios from 'axios';

const DEFAULT_API_URL = import.meta.env.VITE_API_URL || '';

export function getApiBaseUrl(): string {
  const override = localStorage.getItem('connectx_api_url');
  if (override && override.trim()) {
    return override.trim().replace(/\/+$/, '');
  }
  return DEFAULT_API_URL.replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string): void {
  if (!url.trim()) {
    localStorage.removeItem('connectx_api_url');
  } else {
    localStorage.setItem('connectx_api_url', url.trim().replace(/\/+$/, ''));
  }
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${getApiBaseUrl()}${url}`;
}

export function getWsUrl(token: string): string {
  const base = getApiBaseUrl();
  if (base.startsWith('https://')) {
    return `${base.replace('https://', 'wss://')}/ws?token=${encodeURIComponent(token)}`;
  }
  if (base.startsWith('http://')) {
    return `${base.replace('http://', 'ws://')}/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

export const api = axios.create({
  timeout: 20000,
});

export function formatApiError(err: any, fallback = 'Something went wrong.'): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((d: any) => {
        const field = Array.isArray(d?.loc) ? d.loc[d.loc.length - 1] : '';
        return field ? `${field}: ${d.msg}` : d?.msg || JSON.stringify(d);
      })
      .join(' • ');
  }
  if (err?.message === 'Network Error' || !err?.response) {
    return `Cannot reach server (${getApiBaseUrl() || window.location.origin}). Check Wi-Fi or tap Server to configure.`;
  }
  return err?.message || fallback;
}

export async function testServerConnection(url?: string): Promise<{ ok: boolean; message: string }> {
  const target = (url ?? getApiBaseUrl()).replace(/\/+$/, '');
  if (!target) return { ok: false, message: 'No server URL configured.' };
  try {
    const res = await axios.get(`${target}/api/health`, { timeout: 6000 });
    if (res.data?.status === 'ok') {
      return { ok: true, message: `Connected to ${res.data.app} v${res.data.version}` };
    }
    return { ok: false, message: 'Server responded unexpectedly.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Connection failed.' };
  }
}

api.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  const token = localStorage.getItem('connectx_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let pendingQueue: Array<(token: string | null) => void> = [];

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config;
    if (err.response?.status === 401 && !original._retry && !original.url?.includes('/api/auth/')) {
      original._retry = true;
      const refresh = localStorage.getItem('connectx_refresh_token');
      if (!refresh) {
        return Promise.reject(err);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push((newToken) => {
            if (!newToken) return reject(err);
            original.headers.Authorization = `Bearer ${newToken}`;
            resolve(api(original));
          });
        });
      }

      isRefreshing = true;
      try {
        const res = await axios.post(`${getApiBaseUrl()}/api/auth/refresh`, {
          refresh_token: refresh,
        });
        const { access_token, refresh_token } = res.data;
        localStorage.setItem('connectx_access_token', access_token);
        localStorage.setItem('connectx_refresh_token', refresh_token);
        pendingQueue.forEach((cb) => cb(access_token));
        pendingQueue = [];
        original.headers.Authorization = `Bearer ${access_token}`;
        return api(original);
      } catch (refreshErr) {
        pendingQueue.forEach((cb) => cb(null));
        pendingQueue = [];
        localStorage.removeItem('connectx_access_token');
        localStorage.removeItem('connectx_refresh_token');
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(err);
  }
);
