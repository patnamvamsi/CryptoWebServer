const ACCESS_KEY = 'vritti_access';
const REFRESH_KEY = 'vritti_refresh';
const USER_KEY = 'vritti_username';

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getUsername() {
  return localStorage.getItem(USER_KEY) || '';
}

export function isLoggedIn() {
  return Boolean(getAccessToken());
}

export function setTokens({ access, refresh, username }) {
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  if (username) localStorage.setItem(USER_KEY, username);
}

export function logout() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

async function tryRefresh() {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return false;
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh }),
    });
    const data = await res.json();
    if (data.success && data.data && data.data.access) {
      localStorage.setItem(ACCESS_KEY, data.data.access);
      return true;
    }
  } catch (e) {
    return false;
  }
  return false;
}

export async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  let res = await fetch(url, { ...options, headers });
  if (res.status === 401 && url.indexOf('/api/auth/') === -1) {
    const ok = await tryRefresh();
    if (ok) {
      headers.Authorization = `Bearer ${getAccessToken()}`;
      res = await fetch(url, { ...options, headers });
    }
    if (res.status === 401) {
      logout();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
      throw new Error('unauthorized');
    }
  }
  return res;
}
