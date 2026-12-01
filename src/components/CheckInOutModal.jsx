import React, { useState, useEffect } from 'react';
import {
  X,
  QrCode,
  Smartphone,
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Star,
  Navigation,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api.js';

function createSampleInspectionImage(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 480, 300);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 444, 264);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('LAB EQUIPMENT PHOTO PROOF', 36, 60);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '16px monospace';
  ctx.fillText(label, 36, 105);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '14px monospace';
  ctx.fillText(`Timestamp: ${new Date().toISOString()}`, 36, 145);
  ctx.fillText('Calibration & Surface Check: VERIFIED', 36, 180);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(36, 215, 160, 36);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('SESSION AUDIT OK', 52, 238);
  return canvas.toDataURL('image/png');
}

export default function CheckInOutModal({
  mode, // 'checkin' | 'checkout'
  booking,
  resource,
  user,
  initialToken = '',
  onClose,
  onSuccess,
}) {
  const [method, setMethod] = useState('qr_totp');
  const [token, setToken] = useState(initialToken);
  const [nfcUid, setNfcUid] = useState('');
  const [nfcStatus, setNfcStatus] = useState('');
  const [lat, setLat] = useState(resource.lat + 0.00008); // ~9m away default
  const [lng, setLng] = useState(resource.lng + 0.00005);
  const [gpsLabel, setGpsLabel] = useState('At Lab Desk (~10m)');
  const [rating, setRating] = useState(5);
  const [notes, setNotes] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [consumableDelta, setConsumableDelta] = useState('');
  const [reportBroken, setReportBroken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      setMethod('qr_totp');
    }
  }, [initialToken]);

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation API not supported in this browser.');
      return;
    }
    setGpsLabel('Locating browser GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setGpsLabel(`Browser GPS (±${Math.round(pos.coords.accuracy)}m)`);
        setError('');
      },
      (err) => {
        setError(`GPS permission/lookup failed: ${err.message}. Use a GPS preset below for testing.`);
        setGpsLabel('GPS unavailable');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const setGpsPreset = (preset) => {
    setError('');
    if (preset === 'desk') {
      setLat(resource.lat + 0.00008);
      setLng(resource.lng + 0.00005);
      setGpsLabel('At Lab Desk (~10m)');
    } else if (preset === 'edge') {
      setLat(resource.lat + 0.00032);
      setLng(resource.lng);
      setGpsLabel('Building Edge (~35m)');
    } else if (preset === 'dorm') {
      setLat(resource.lat + 0.012);
      setLng(resource.lng - 0.008);
      setGpsLabel('Dorm Room Proxy (~1,500m away)');
    }
  };

  const handleFetchKioskToken = async () => {
    try {
      const data = await api.getKioskTotp(resource.id);
      setToken(data.token);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  };

  const handleWebNfcScan = async () => {
    if ('NDEFReader' in window) {
      try {
        setNfcStatus('Hold phone near lab NFC tag...');
        const ndef = new window.NDEFReader();
        await ndef.scan();
        ndef.onreading = (event) => {
          const serial = event.serialNumber || resource.nfc_tag_uid;
          setNfcUid(serial);
          setNfcStatus(`Read NFC Tag: ${serial}`);
        };
      } catch (err) {
        setNfcStatus(`Web NFC unavailable (${err.message}). Use Simulate Tap below.`);
      }
    } else {
      setNfcStatus('Web NFC requires Chrome on Android. Use "Simulate Desk NFC Tap" below.');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoBase64(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (mode === 'checkin') {
        await api.checkIn({
          bookingId: booking?.id,
          resourceId: resource.id,
          userId: user.id,
          method,
          token,
          nfcTagUid: nfcUid,
          lat,
          lng,
          preConditionRating: rating,
          preConditionNotes: notes,
          prePhotoBase64: photoBase64 || null,
        });
      } else {
        await api.checkOut({
          bookingId: booking.id,
          method: method === 'nfc_tap' ? 'nfc_tap' : 'app',
          nfcTagUid: nfcUid,
          postConditionRating: rating,
          postConditionNotes: notes,
          postPhotoBase64: photoBase64 || null,
          consumableDelta: consumableDelta ? Number(consumableDelta) : 0,
          reportBroken: reportBroken || rating <= 2,
        });
      }
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">
              {mode === 'checkin' ? 'Anti-Spoofing Verification' : 'Session Completion & Audit'}
            </div>
            <h3 className="text-lg font-bold">
              {mode === 'checkin' ? `Check In: ${resource.name}` : `Check Out: ${resource.name}`}
            </h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Method Toggle */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              {mode === 'checkin' ? '1. Hardware-Free Verification Method' : '1. Check-Out Method'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMethod(mode === 'checkin' ? 'qr_totp' : 'app')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  method !== 'nfc_tap'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <QrCode className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-xs font-bold">
                    {mode === 'checkin' ? 'Rotating QR (30s)' : 'App Check-Out'}
                  </div>
                  <div className="text-[11px] opacity-75">
                    {mode === 'checkin' ? 'TOTP token at desk' : 'Standard release'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMethod('nfc_tap')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  method === 'nfc_tap'
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Smartphone className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-xs font-bold">NFC Tap-to-Claim</div>
                  <div className="text-[11px] opacity-75">No camera needed</div>
                </div>
              </button>
            </div>
          </div>

          {/* Rotating QR Input */}
          {mode === 'checkin' && method === 'qr_totp' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Rotating Kiosk QR / TOTP Code
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleFetchKioskToken}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    Simulate QR Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => setToken('OLDPHOTO1')}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300"
                  >
                    Test Stale Photo
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Enter 8-char code from desk screen (e.g. A1B2C3D4)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
              />
            </div>
          )}

          {/* NFC Input */}
          {method === 'nfc_tap' && (
            <div className="p-4 rounded-xl bg-cyan-50/60 border border-cyan-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-cyan-900">Web NFC Desk Tag</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleWebNfcScan}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-cyan-700 text-white hover:bg-cyan-800"
                  >
                    Read Physical NFC
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNfcUid(resource.nfc_tag_uid);
                      setNfcStatus(`Tapped desk tag ${resource.nfc_tag_uid}`);
                    }}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-cyan-300 text-cyan-900 hover:bg-cyan-100"
                  >
                    Simulate Desk NFC Tap
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                value={nfcUid}
                onChange={(e) => setNfcUid(e.target.value)}
                placeholder={`Expected tag: ${resource.nfc_tag_uid}`}
                className="w-full rounded-xl border border-cyan-300 px-3 py-2 font-mono text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
              {nfcStatus && <p className="text-[11px] text-cyan-800">{nfcStatus}</p>}
            </div>
          )}

          {/* Geofencing (Check-In) */}
          {mode === 'checkin' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-rose-500" />
                  2. Geofenced Location ({resource.geofence_radius_m}m max)
                </span>
                <button
                  type="button"
                  onClick={handleUseBrowserGps}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-800 text-white hover:bg-slate-700 flex items-center gap-1"
                >
                  <Navigation className="w-3 h-3" /> Real GPS
                </button>
              </div>
              <div className="text-xs text-slate-700 font-medium">
                Active Position: <span className="font-semibold text-indigo-700">{gpsLabel}</span>{' '}
                <span className="font-mono text-[11px] text-slate-500">
                  ({lat.toFixed(5)}, {lng.toFixed(5)})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setGpsPreset('desk')}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-semibold hover:bg-emerald-200"
                >
                  Sim: At Desk (~10m)
                </button>
                <button
                  type="button"
                  onClick={() => setGpsPreset('edge')}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 font-semibold hover:bg-amber-200"
                >
                  Sim: Building Edge (~35m)
                </button>
                <button
                  type="button"
                  onClick={() => setGpsPreset('dorm')}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-semibold hover:bg-rose-200"
                >
                  Sim: Dorm Room (1,500m Proxy!)
                </button>
              </div>
            </div>
          )}

          {/* Condition Checklist & Photo Proof */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              {mode === 'checkin'
                ? '3. Pre-Session Condition Checklist & Photo'
                : '2. Post-Session Condition Rating & Photo Proof'}
            </label>

            <div>
              <div className="text-xs text-slate-600 mb-1.5">Equipment State Rating (1 = Broken, 5 = Mint):</div>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setRating(num)}
                    className={`flex-1 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                      rating === num
                        ? num <= 2
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5 fill-current" /> {num}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'checkin'
                  ? 'Note any existing wear, bed cleanliness, or calibration state...'
                  : 'Confirm clean workspace, parts returned, or describe any issue...'
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            {mode === 'checkout' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Optional Consumable Usage ({resource.consumable_name})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={consumableDelta}
                    onChange={(e) => setConsumableDelta(e.target.value)}
                    placeholder="Auto-metered from duration"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reportBroken || rating <= 2}
                    onChange={(e) => setReportBroken(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  Flag Broken / Maintenance Mode
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700">
                <Camera className="w-3.5 h-3.5" />
                Upload / Snap Photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setPhotoBase64(createSampleInspectionImage(`${resource.name} (${mode.toUpperCase()})`))
                }
                className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700"
              >
                Generate Sample Photo Proof
              </button>
              {photoBase64 && (
                <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Photo attached
                </span>
              )}
            </div>

            {photoBase64 && (
              <img
                src={photoBase64}
                alt="Condition preview"
                className="w-full h-32 object-cover rounded-xl border border-slate-200"
              />
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`px-5 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition ${
                reportBroken || rating <= 2
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              } disabled:opacity-50`}
            >
              {loading
                ? 'Verifying...'
                : mode === 'checkin'
                ? 'Verify & Check In'
                : 'Complete & Save Photo Audit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
