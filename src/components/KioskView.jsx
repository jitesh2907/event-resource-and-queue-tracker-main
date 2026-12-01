import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  RefreshCw,
  MapPin,
  Smartphone,
  Copy,
  Check,
  AlertTriangle,
  Wifi,
  Clock,
  Lock,
} from 'lucide-react';
import { api } from '../api.js';

export default function KioskView({ resources, standbyQueue, onQuickCheckInWithToken }) {
  const [selectedId, setSelectedId] = useState(resources[0]?.id || '');
  const [totp, setTotp] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [previousToken, setPreviousToken] = useState(null);

  useEffect(() => {
    if (!selectedId && resources.length > 0) {
      setSelectedId(resources[0].id);
    }
  }, [resources, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;

    const fetchTotp = async () => {
      try {
        const data = await api.getKioskTotp(selectedId);
        if (cancelled) return;
        setTotp((prev) => {
          if (prev && prev.token !== data.token) {
            setPreviousToken(prev.token);
          }
          return data;
        });
        const url = await QRCode.toDataURL(data.payload, {
          width: 260,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch (e) {
        console.error(e);
      }
    };

    fetchTotp();
    const timer = setInterval(fetchTotp, 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedId]);

  const activeResource = resources.find((r) => r.id === selectedId) || resources[0];
  const queueForUnit = standbyQueue.filter((q) => q.resource_id === activeResource?.id);

  const handleCopy = () => {
    if (!totp?.token) return;
    navigator.clipboard?.writeText(totp.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!activeResource) return null;

  const pct = totp ? (totp.secondsRemaining / totp.period) * 100 : 100;
  const isMaintenance = activeResource.status === 'maintenance' || activeResource.status === 'frozen';

  return (
    <div className="space-y-6">
      {/* Header selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            <ShieldCheck className="w-4 h-4" />
            Desk / Room Kiosk Display
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            Anti-Spoofing Rotating TOTP & NFC Check-In Station
          </h2>
          <p className="text-sm text-slate-500">
            Displays a live 30-second HMAC-SHA256 QR token at the desk—photographed codes from dorms expire immediately.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500">Kiosk Unit:</label>
          <select
            value={selectedId}
            onChange={(e) => {
              setPreviousToken(null);
              setSelectedId(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.location_name})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Kiosk Tablet Frame */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Tablet Display */}
        <div className="lg:col-span-7 bg-slate-950 text-white rounded-3xl p-6 md:p-8 shadow-xl border border-slate-800 relative overflow-hidden">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                <Wifi className="w-3.5 h-3.5" /> KIOSK ONLINE • {activeResource.location_name}
              </span>
              <h3 className="text-2xl font-bold mt-2">{activeResource.name}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{activeResource.category} • {activeResource.model_group}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${
                isMaintenance
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : activeResource.status === 'in_use'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              {isMaintenance ? 'Maintenance Frozen' : activeResource.status.replace('_', ' ')}
            </span>
          </div>

          {isMaintenance ? (
            <div className="bg-rose-950/60 border border-rose-500/40 rounded-2xl p-8 text-center my-4">
              <AlertTriangle className="w-12 h-12 text-rose-400 mx-auto mb-3" />
              <h4 className="text-lg font-bold text-rose-200">Unit Frozen — Maintenance Mode</h4>
              <p className="text-sm text-rose-300/90 mt-1">
                {activeResource.maintenance_reason || 'Reported out of service. Queued users shifted to backup unit.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              {/* QR Code Card */}
              <div className="bg-white rounded-2xl p-4 flex flex-col items-center justify-center shadow-inner">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Rotating TOTP QR" className="w-52 h-52 object-contain" />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-slate-400 text-sm">
                    Generating QR...
                  </div>
                )}
                <div className="w-full mt-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-1">
                    <span className="flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" style={{ animationDuration: '4s' }} />
                      Rotates in
                    </span>
                    <span className={totp?.secondsRemaining <= 6 ? 'text-rose-600 font-bold' : 'text-indigo-600 font-bold'}>
                      {totp?.secondsRemaining ?? 30}s
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-700 ${
                        totp?.secondsRemaining <= 6 ? 'bg-rose-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Token + NFC Info */}
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Current 30s TOTP Code
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono text-2xl font-bold tracking-widest text-emerald-400">
                      {totp?.token || '--------'}
                    </span>
                    <button
                      onClick={handleCopy}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                      title="Copy active code"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2">
                    Step #{totp?.step} • Static photos from earlier steps are rejected
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                    <Smartphone className="w-4 h-4" />
                    Web NFC Tap-to-Claim Fallback
                  </div>
                  <div className="font-mono text-xs bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-300">
                    Tag UID: {activeResource.nfc_tag_uid}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <MapPin className="w-3.5 h-3.5 text-rose-400" />
                    Geofence: {activeResource.geofence_radius_m}m radius ({activeResource.lat.toFixed(4)}, {activeResource.lng.toFixed(4)})
                  </div>
                </div>

                {onQuickCheckInWithToken && (
                  <button
                    onClick={() => onQuickCheckInWithToken(activeResource, totp?.token)}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition shadow-lg shadow-indigo-900/40"
                  >
                    Test Check-In Using This Live Token →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Security & Live Desk Queue */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-indigo-600" />
              Anti-Spoofing Security Verification
            </h4>
            <ul className="text-xs text-slate-600 space-y-2.5">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center shrink-0">1</span>
                <span>
                  <strong>Rotating TOTP QR:</strong> Server signs <code className="bg-slate-100 px-1 rounded">resourceId:step</code> every 30s. If a student snaps a photo and leaves, the token becomes invalid within seconds.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center shrink-0">2</span>
                <span>
                  <strong>GPS Geofence ({activeResource.geofence_radius_m}m):</strong> Browser coordinates are verified via Haversine distance before accepting any QR or NFC check-in.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center shrink-0">3</span>
                <span>
                  <strong>NFC Tap Fallback:</strong> Users on mobile Chrome can tap the physical desk NTAG directly without opening a camera.
                </span>
              </li>
            </ul>

            {previousToken && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between">
                <span>
                  Expired token <code className="font-mono font-bold line-through">{previousToken}</code> is now rejected.
                </span>
                {onQuickCheckInWithToken && (
                  <button
                    onClick={() => onQuickCheckInWithToken(activeResource, previousToken)}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 shrink-0 ml-2"
                  >
                    Test Replay Block
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-amber-600" />
              Desk Standby Queue ({queueForUnit.length})
            </h4>
            {queueForUnit.length === 0 ? (
              <p className="text-xs text-slate-500">No walk-in / standby users waiting at this desk.</p>
            ) : (
              <div className="space-y-2">
                {queueForUnit.map((q) => (
                  <div
                    key={q.id}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${
                      q.status === 'offered'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center">
                        #{q.position}
                      </span>
                      <div>
                        <div className="font-semibold">{q.user_name}</div>
                        <div className="text-[11px] text-slate-500">Reliability: {q.reliability_score}%</div>
                      </div>
                    </div>
                    <span className="font-semibold uppercase text-[10px] px-2 py-0.5 rounded-full bg-white border border-slate-200">
                      {q.status === 'offered' ? '5m Claim Active' : 'Waiting'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
