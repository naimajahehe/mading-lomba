import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const AUTH_SKIP_REFRESH = ['/auth/login', '/auth/register', '/auth/google', '/auth/refresh-token', '/auth/logout'];

// Attach access token via X-API-TOKEN header on every request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers['X-API-TOKEN'] = token;
  }
  return config;
});

// Single-flight promise untuk mencegah banyak request 401 memanggil /auth/refresh-token bersamaan.
let refreshPromise = null;

async function performTokenRefresh() {
  if (refreshPromise) return refreshPromise;
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    throw new Error('No refresh token available');
  }
  refreshPromise = axios
    .post(`${API_BASE_URL}/auth/refresh-token`, { refreshToken }, { headers: { 'Content-Type': 'application/json' } })
    .then((res) => {
      const payload = res.data?.data;
      if (!payload?.token) throw new Error('Invalid refresh response');
      localStorage.setItem('accessToken', payload.token);
      if (payload.refreshToken) {
        localStorage.setItem('refreshToken', payload.refreshToken);
      }
      return payload.token;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

function normalizeAxiosError(error) {
  if (error && error.response && error.response.data) {
    const resp = error.response.data;
    error.errors = resp.errors ?? (resp.message ? [resp.message] : [error.message]);
    if (resp && resp.errors) {
      error.message = Array.isArray(resp.errors) ? String(resp.errors[0]) : String(resp.errors);
    } else if (resp && resp.message) {
      error.message = String(resp.message);
    }
  } else {
    error.errors = [error.message];
  }
  return error;
}

// Response interceptor: auto-refresh access token pada 401 + normalisasi error ApiResponse
api.interceptors.response.use(
  (response) => {
    if (response && response.data && response.data.success === false) {
      const err = new Error(response.data.message || 'Request failed');
      err.errors = response.data.errors ?? (response.data.message ? [response.data.message] : null);
      if (err.errors) {
        err.message = Array.isArray(err.errors) ? String(err.errors[0]) : String(err.errors);
      }
      return Promise.reject(err);
    }
    return response;
  },
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const reqUrl = String(originalRequest?.url || '');
    const skipRefresh = AUTH_SKIP_REFRESH.some((path) => reqUrl.includes(path));

    if (status === 401 && originalRequest && !originalRequest._retry && !skipRefresh && localStorage.getItem('refreshToken')) {
      originalRequest._retry = true;
      try {
        const newToken = await performTokenRefresh();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers['X-API-TOKEN'] = newToken;
        return api(originalRequest);
      } catch {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        window.dispatchEvent(new Event('auth:expired'));
        return Promise.reject(normalizeAxiosError(error));
      }
    }

    return Promise.reject(normalizeAxiosError(error));
  }
);

export default api;
