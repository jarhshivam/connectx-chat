import axios from 'axios';

const BASE_URL =
  import.meta.env.VITE_ADMIN_API_URL ||
  'https://dmkiyotmllrgunulcggw.supabase.co/functions/v1/admin-api';

export const adminApi = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
});

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('connectx_admin_token');
  if (token) {
    config.headers['x-admin-token'] = token;
  }
  return config;
});
