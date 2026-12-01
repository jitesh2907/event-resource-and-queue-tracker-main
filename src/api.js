const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getState: (userId) => request(`/state${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`),
  getKioskTotp: (resourceId) => request(`/kiosk/${encodeURIComponent(resourceId)}/totp`),
  getRecommendations: (resourceId) =>
    request(`/recommendations?resourceId=${encodeURIComponent(resourceId)}`),
  getEventKiosk: (eventId, checkpointId) =>
    request(`/events/${encodeURIComponent(eventId)}/kiosk/${encodeURIComponent(checkpointId)}`),
  scanEventCheckpoint: (eventId, payload) =>
    request(`/events/${encodeURIComponent(eventId)}/scan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createBooking: (payload) =>
    request('/bookings', { method: 'POST', body: JSON.stringify(payload) }),
  checkIn: (payload) =>
    request('/checkin', { method: 'POST', body: JSON.stringify(payload) }),
  syncOfflineCheckins: (logs) =>
    request('/checkin/sync-offline', { method: 'POST', body: JSON.stringify({ logs }) }),
  checkOut: (payload) =>
    request('/checkout', { method: 'POST', body: JSON.stringify(payload) }),
  joinStandby: (payload) =>
    request('/standby/join', { method: 'POST', body: JSON.stringify(payload) }),
  claimStandby: (payload) =>
    request('/standby/claim', { method: 'POST', body: JSON.stringify(payload) }),
  extendBooking: (bookingId, notificationId) =>
    request(`/bookings/${encodeURIComponent(bookingId)}/extend`, {
      method: 'POST',
      body: JSON.stringify({ notificationId }),
    }),
  reportBroken: (resourceId, payload) =>
    request(`/resources/${encodeURIComponent(resourceId)}/report-broken`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resolveMaintenance: (resourceId, resetConsumable = false) =>
    request(`/resources/${encodeURIComponent(resourceId)}/resolve-maintenance`, {
      method: 'POST',
      body: JSON.stringify({ resetConsumable }),
    }),
  addMeterUsage: (resourceId, payload) =>
    request(`/resources/${encodeURIComponent(resourceId)}/meter`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAlertPreferences: (userId, payload) =>
    request(`/users/${encodeURIComponent(userId)}/alert-preferences`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  markNotificationRead: (id) =>
    request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  advanceTime: (minutes) =>
    request('/demo/advance-time', { method: 'POST', body: JSON.stringify({ minutes }) }),
  resetDemo: () => request('/demo/reset', { method: 'POST' }),
};
