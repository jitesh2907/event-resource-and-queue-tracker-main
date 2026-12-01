import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  WifiOff,
  Wifi,
  RefreshCw,
  QrCode,
  Send,
  MessageSquare,
  Bell,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { api } from '../api.js';

const WALLET_CACHE_KEY = 'labpulse_offline_passes_v1';
const OFFLINE_QUEUE_KEY = 'labpulse_offline_checkin_queue_v1';

export default function OfflineWalletView({
  currentUser,
  bookings,
  alertDeliveries,
  simulateOffline,
  setSimulateOffline,
  onSynced,
}) {
  const [cachedPasses, setCachedPasses] = useState([]);
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [passQrs, setPassQrs] = useState({});
  const [telegramHandle, setTelegramHandle] = useState(currentUser.telegram_handle || '');
  const [whatsappNumber, setWhatsappNumber] = useState(currentUser.whatsapp_number || '');
  const [alertsWebPush, setAlertsWebPush] = useState(Boolean(currentUser.alerts_web_push));
  const [alertsTelegram, setAlertsTelegram] = useState(Boolean(currentUser.alerts_telegram));
  const [alertsWhatsapp, setAlertsWhatsapp] = useState(Boolean(currentUser.alerts_whatsapp));
  const [busy, setBusy] = useState(false);

  const isOffline = simulateOffline || !navigator.onLine;

  useEffect(() => {
    setTelegramHandle(currentUser.telegram_handle || '');
    setWhatsappNumber(currentUser.whatsapp_number || '');
    setAlertsWebPush(Boolean(currentUser.alerts_web_push));
    setAlertsTelegram(Boolean(currentUser.alerts_telegram));
    setAlertsWhatsapp(Boolean(currentUser.alerts_whatsapp));
  }, [currentUser]);

  // Cache active/confirmed passes locally whenever online
  useEffect(() => {
    if (!isOffline && bookings?.length) {
      const userPasses = bookings.filter(
        (b) =>
          (b.user_id === currentUser.id ||
            b.members?.some((m) => m.user_id === currentUser.id)) &&
          ['confirmed', 'group_pending', 'checked_in'].includes(b.status)
      );
      localStorage.setItem(
        `${WALLET_CACHE_KEY}_${currentUser.id}`,
        JSON.stringify(userPasses)
      );
      setCachedPasses(userPasses);
    } else {
      try {
        const stored = JSON.parse(
          localStorage.getItem(`${WALLET_CACHE_KEY}_${currentUser.id}`) || '[]'
        );
        setCachedPasses(stored);
      } catch {
        setCachedPasses([]);
      }
    }
  }, [bookings, currentUser.id, isOffline]);

  // Load offline queue
  useEffect(() => {
    try {
      const q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
      setOfflineQueue(q);
    } catch {
      setOfflineQueue([]);
    }
  }, []);

  // Generate QR codes for cached passes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = {};
      for (const p of cachedPasses) {
        const payload = JSON.stringify({
          type: 'OFFLINE_PASS',
          bookingId: p.id,
          userId: currentUser.id,
          resourceId: p.resource_id,
          sig: p.offlinePassSignature,
        });
        map[p.id] = await QRCode.toDataURL(payload, { width: 140, margin: 1 });
      }
      if (!cancelled) setPassQrs(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [cachedPasses, currentUser.id]);

  const handleOfflineScan = (pass) => {
    const entry = {
      id: `off-${Date.now()}`,
      bookingId: pass.id,
      resourceId: pass.resource_id,
      resourceName: pass.resource_name,
      userId: currentUser.id,
      offlinePassSignature: pass.offlinePassSignature,
      method: 'offline_wallet_qr',
      capturedAt: Date.now(),
    };
    const next = [...offlineQueue, entry];
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    setOfflineQueue(next);
  };

  const handleSyncQueue = async () => {
    if (isOffline || offlineQueue.length === 0) return;
    setBusy(true);
    try {
      const res = await api.syncOfflineCheckins(offlineQueue);
      localStorage.setItem(OFFLINE_QUEUE_KEY, '[]');
      setOfflineQueue([]);
      onSynced(`Synced ${res.syncedCount} offline basement check-in(s) to server!`);
    } catch (err) {
      onSynced(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // Auto-sync when switching back online
  useEffect(() => {
    if (!isOffline && offlineQueue.length > 0) {
      handleSyncQueue();
    }
  }, [isOffline]);

  const handleSaveAlerts = async (sendTest = false) => {
    setBusy(true);
    try {
      await api.updateAlertPreferences(currentUser.id, {
        telegramHandle,
        whatsappNumber,
        alertsWebPush,
        alertsTelegram,
        alertsWhatsapp,
        sendTest,
      });
      onSynced(
        sendTest
          ? 'Alert preferences saved & test ping sent to Web Push, Telegram & WhatsApp!'
          : 'Alert channel preferences saved!'
      );
    } catch (err) {
      onSynced(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Offline-First PWA QR Pass Wallet */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
              {isOffline ? <WifiOff className="w-4 h-4 text-rose-600" /> : <Wifi className="w-4 h-4 text-emerald-600" />}
              Offline-First PWA QR Pass Wallet (Service Worker Cached)
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Basement Lab Passes & Offline Sync Queue
            </h2>
            <p className="text-xs text-slate-500">
              Active passes are cached locally with HMAC signatures so you can check into zero-signal basement labs and auto-sync when online.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSimulateOffline((v) => !v)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
                isOffline
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
              }`}
            >
              {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {isOffline ? 'Basement Offline Mode ON (Click to Reconnect)' : 'Simulate Basement Offline'}
            </button>
            {offlineQueue.length > 0 && !isOffline && (
              <button
                disabled={busy}
                onClick={handleSyncQueue}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync ({offlineQueue.length})
              </button>
            )}
          </div>
        </div>

        {/* Cached Passes */}
        {cachedPasses.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            No active or upcoming passes cached for {currentUser.name}. Book a room or equipment slot to cache its pass.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cachedPasses.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex items-center gap-4"
              >
                <div className="bg-white p-2 rounded-xl border border-slate-200 shrink-0">
                  {passQrs[p.id] ? (
                    <img src={passQrs[p.id]} alt="Offline Pass QR" className="w-24 h-24" />
                  ) : (
                    <div className="w-24 h-24 flex items-center justify-center text-[11px] text-slate-400">
                      QR...
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{p.resource_name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase">
                      {p.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">{p.location_name}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    Offline Sig: {p.offlinePassSignature}
                  </div>
                  {p.status !== 'checked_in' && (
                    <button
                      onClick={() => handleOfflineScan(p)}
                      className="mt-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <QrCode className="w-3 h-3" />
                      {isOffline ? 'Scan & Queue Offline Check-In' : 'Queue Offline Check-In'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pending Offline Sync Queue */}
        {offlineQueue.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2">
            <div className="font-bold text-amber-900 flex items-center justify-between">
              <span>Queued Offline Check-Ins Waiting for Signal ({offlineQueue.length})</span>
              <span className="text-[11px] font-normal">Will auto-sync on reconnect</span>
            </div>
            {offlineQueue.map((q) => (
              <div key={q.id} className="flex items-center justify-between bg-white p-2 rounded-lg border border-amber-200">
                <span>
                  <strong>{q.resourceName}</strong> • Captured offline at{' '}
                  {new Date(q.capturedAt).toLocaleTimeString()}
                </span>
                <span className="font-mono text-[10px] text-amber-700">PENDING SYNC</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Web Push & WhatsApp/Telegram Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600" />
            Web Push, WhatsApp & Telegram Settings
          </h3>
          <p className="text-xs text-slate-500">
            Automated alerts fire <strong>15 min before start</strong>, at the <strong>8-min forfeit warning</strong>, and when a <strong>waitlisted spot opens</strong>.
          </p>

          <div className="space-y-3 text-xs">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="font-semibold text-slate-800">Browser Web Push</span>
              <input
                type="checkbox"
                checked={alertsWebPush}
                onChange={(e) => setAlertsWebPush(e.target.checked)}
              />
            </label>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="flex items-center justify-between font-semibold text-slate-800">
                <span className="flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-sky-600" /> Telegram Bot Alerts
                </span>
                <input
                  type="checkbox"
                  checked={alertsTelegram}
                  onChange={(e) => setAlertsTelegram(e.target.checked)}
                />
              </label>
              <input
                type="text"
                value={telegramHandle}
                onChange={(e) => setTelegramHandle(e.target.value)}
                placeholder="@username"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white font-mono text-xs"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="flex items-center justify-between font-semibold text-slate-800">
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp Instant Alerts
                </span>
                <input
                  type="checkbox"
                  checked={alertsWhatsapp}
                  onChange={(e) => setAlertsWhatsapp(e.target.checked)}
                />
              </label>
              <input
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+14155550101"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white font-mono text-xs"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                disabled={busy}
                onClick={() => handleSaveAlerts(false)}
                className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                Save Preferences
              </button>
              <button
                disabled={busy}
                onClick={() => handleSaveAlerts(true)}
                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                Send Test Ping
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-600" />
            WhatsApp & Telegram Dispatch Log ({alertDeliveries.length})
          </h3>
          {alertDeliveries.length === 0 ? (
            <p className="text-xs text-slate-500">
              No WhatsApp/Telegram alerts dispatched yet for {currentUser.name}. Click "+5m" time-warp or "Send Test Ping" to trigger 15m / 8m / standby alerts!
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {alertDeliveries.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        a.channel === 'whatsapp'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {a.channel} → {a.recipient}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {a.status}
                    </span>
                  </div>
                  <p className="text-slate-700">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
