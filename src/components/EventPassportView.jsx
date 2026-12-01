import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Flag,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  QrCode,
  Smartphone,
  Users,
  Activity,
} from 'lucide-react';
import { api } from '../api.js';

export default function EventPassportView({ events, currentUser, onScanned }) {
  const event = events?.[0];
  const [selectedCpId, setSelectedCpId] = useState(event?.checkpoints?.[0]?.id || '');
  const [kioskTotp, setKioskTotp] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedCpId && event?.checkpoints?.length) {
      setSelectedCpId(event.checkpoints[0].id);
    }
  }, [event, selectedCpId]);

  useEffect(() => {
    if (!event || !selectedCpId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api.getEventKiosk(event.id, selectedCpId);
        if (cancelled) return;
        setKioskTotp(data);
        const url = await QRCode.toDataURL(data.payload, { width: 180, margin: 1 });
        if (!cancelled) setQrUrl(url);
      } catch (e) {
        console.error(e);
      }
    };
    load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [event?.id, selectedCpId]);

  if (!event) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        No active multi-stage events configured.
      </div>
    );
  }

  const userScans = event.scans.filter((s) => s.user_id === currentUser.id);
  const scannedCpIds = new Set(userScans.map((s) => s.checkpoint_id));
  const bottlenecks = event.checkpoints.filter((c) => c.isBottleneck);

  const handleScanCheckpoint = async (method) => {
    setBusy(true);
    setError('');
    try {
      await api.scanEventCheckpoint(event.id, {
        checkpointId: selectedCpId,
        userId: currentUser.id,
        method,
        token: method === 'qr_totp' ? kioskTotp?.token : undefined,
        nfcTagUid: method === 'nfc_tap' ? kioskTotp?.nfcTagUid : undefined,
      });
      onScanned(`Stamped "${kioskTotp?.checkpointName}" on ${currentUser.name}'s Event Passport!`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Organizer Crowd Flow Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
              <Flag className="w-4 h-4" />
              Multi-Stage Event Passport & Crowd Flow Analytics
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-0.5">{event.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{event.description}</p>
          </div>
          <div className="flex items-center gap-3">
            {bottlenecks.length > 0 ? (
              <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Bottleneck Detected: {bottlenecks.map((b) => b.name).join(', ')}
              </div>
            ) : (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Crowd Flow Healthy Across All Stages
              </div>
            )}
          </div>
        </div>

        {/* Linked Checkpoint Pipeline */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {event.checkpoints.map((cp, idx) => {
            const stamped = scannedCpIds.has(cp.id);
            const selected = selectedCpId === cp.id;
            return (
              <div
                key={cp.id}
                onClick={() => setSelectedCpId(cp.id)}
                className={`cursor-pointer rounded-2xl border p-4 transition relative ${
                  cp.isBottleneck
                    ? 'bg-rose-50/70 border-rose-300'
                    : selected
                    ? 'bg-indigo-50/60 border-indigo-400'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Stage {cp.stage_order}
                  </span>
                  {cp.isBottleneck ? (
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                      Bottleneck ({cp.waitingFromPrev} backed up)
                    </span>
                  ) : stamped ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      Stamped
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                      Pending
                    </span>
                  )}
                </div>

                <div className="font-bold text-sm text-slate-900 flex items-center justify-between">
                  <span>{cp.name}</span>
                  {idx < event.checkpoints.length - 1 && (
                    <ArrowRight className="w-4 h-4 text-slate-400 hidden lg:block" />
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{cp.location_name}</div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {cp.scanCount} cleared
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {cp.conversionFromPrevPct}% flow
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom: Station Kiosk Scanner + Attendee Passport */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">
                Live Checkpoint Station
              </div>
              <h3 className="text-lg font-bold">{kioskTotp?.checkpointName || 'Select Stage'}</h3>
            </div>
            <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-emerald-400">
              {kioskTotp?.secondsRemaining ?? 30}s TTL
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-950 border border-rose-700 text-rose-200 text-xs">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="bg-white p-3 rounded-xl shrink-0">
              {qrUrl ? (
                <img src={qrUrl} alt="Checkpoint QR" className="w-36 h-36" />
              ) : (
                <div className="w-36 h-36 flex items-center justify-center text-slate-400 text-xs">Loading...</div>
              )}
            </div>
            <div className="space-y-3 flex-1 w-full">
              <div className="text-xs text-slate-400">
                Token: <code className="font-mono text-emerald-400 font-bold">{kioskTotp?.token}</code>
                <br />
                NFC Tag: <code className="font-mono text-cyan-300">{kioskTotp?.nfcTagUid}</code>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  disabled={busy}
                  onClick={() => handleScanCheckpoint('qr_totp')}
                  className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <QrCode className="w-3.5 h-3.5" /> Scan Station QR as {currentUser.name}
                </button>
                <button
                  disabled={busy}
                  onClick={() => handleScanCheckpoint('nfc_tap')}
                  className="w-full py-2 px-3 rounded-xl bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Smartphone className="w-3.5 h-3.5" /> Tap Checkpoint NFC Tag
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Attendee Passport & Recent Feed */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              {currentUser.name}'s Event Passport ({userScans.length}/{event.checkpoints.length})
            </h3>
            <span className="text-xs font-bold text-indigo-700">
              {Math.round((userScans.length / event.checkpoints.length) * 100)}% Complete
            </span>
          </div>

          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{ width: `${(userScans.length / event.checkpoints.length) * 100}%` }}
            />
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {event.scans.slice(0, 8).map((s) => {
              const cp = event.checkpoints.find((c) => c.id === s.checkpoint_id);
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div>
                    <span className="font-bold text-slate-900">{s.user_name}</span>{' '}
                    <span className="text-slate-600">cleared {cp?.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 uppercase">{s.method}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
