import axios from 'axios';
import { message } from 'antd';

export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem('token');
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.includes('/auth/login')) {
      localStorage.removeItem('token');
      if (!window.location.pathname.startsWith('/login')) window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong.';
export const showError = (e) => message.error(errMsg(e));

// Generic resource helpers (/api/r/:resource)
export const R = {
  list: (res, params = {}) => api.get(`/r/${res}`, { params: { ...params, f: params.f ? JSON.stringify(params.f) : undefined } }).then((r) => r.data),
  all: (res, f, sort) => api.get(`/r/${res}`, { params: { all: 1, f: f ? JSON.stringify(f) : undefined, sort } }).then((r) => r.data.items),
  get: (res, id) => api.get(`/r/${res}/${id}`).then((r) => r.data),
  create: (res, data) => api.post(`/r/${res}`, data).then((r) => r.data),
  update: (res, id, data) => api.put(`/r/${res}/${id}`, data).then((r) => r.data),
  remove: (res, id, reason) => api.delete(`/r/${res}/${id}`, { params: { reason } }).then((r) => r.data),
};

// Downloads a file from an authenticated endpoint
export async function download(url, params = {}, fallbackName = 'download') {
  try {
    const r = await api.get(url, { params, responseType: 'blob' });
    const cd = r.headers['content-disposition'] || '';
    const name = (cd.match(/filename="?([^"]+)"?/) || [])[1] || fallbackName;
    const href = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = href; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  } catch (e) {
    showError(e);
  }
}

export async function uploadFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api.post('/files', fd);
  return r.data;
}
