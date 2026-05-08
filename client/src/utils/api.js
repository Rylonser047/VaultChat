const BASE = '/api';

function getToken() {
  return sessionStorage.getItem('vc_token');
}

async function request(method, path, body, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...options,
  });

  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }

  if (!res.ok) {
    const err = new Error(data?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

const get = (path) => request('GET', path);
const post = (path, body) => request('POST', path, body);
const put = (path, body) => request('PUT', path, body);
const del = (path) => request('DELETE', path);

// ── Auth ───────────────────────────────────────────────────────────────────────
export const api = {
  auth: {
    register: (data) => post('/auth/register', data),
    login: (data) => post('/auth/login', data),
    logout: () => post('/auth/logout'),
    me: () => get('/auth/me'),
    setupTotp: () => post('/auth/setup-totp'),
    verifyTotp: (code) => post('/auth/verify-totp', { code }),
    disableTotp: (password, code) => post('/auth/disable-totp', { password, code }),
    changePassword: (data) => post('/auth/change-password', data),
    panic: (password) => post('/auth/panic', { password }),
  },

  rooms: {
    list: () => get('/rooms'),
    create: (data) => post('/rooms', data),
    get: (id) => get(`/rooms/${id}`),
    delete: (id) => del(`/rooms/${id}`),
    messages: (id, params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return get(`/rooms/${id}/messages${qs ? '?' + qs : ''}`);
    },
    members: (id) => get(`/rooms/${id}/members`),
    updateMember: (roomId, userId, role) => put(`/rooms/${roomId}/members/${userId}`, { role }),
    removeMember: (roomId, userId) => del(`/rooms/${roomId}/members/${userId}`),
    createInvite: (id) => post(`/rooms/${id}/invite`),
    inviteInfo: (code) => get(`/rooms/invite-info/${code}`),
    join: (code, data) => post(`/rooms/join/${code}`, data),
    markRead: (id, messageIds) => post(`/rooms/${id}/mark-read`, { messageIds }),
  },

  vault: {
    list: (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return get(`/vault${qs ? '?' + qs : ''}`);
    },
    create: (data) => post('/vault', data),
    update: (id, data) => put(`/vault/${id}`, data),
    delete: (id) => del(`/vault/${id}`),
    export: () => get('/vault/export'),
    import: (items) => post('/vault/import', { items }),
  },

  secrets: {
    create: (data) => post('/secrets', data),
    get: (token) => get(`/secrets/${token}`),
  },
};
