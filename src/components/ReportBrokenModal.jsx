import React, { useState } from 'react';
import { X, AlertOctagon, Camera, ArrowRightLeft } from 'lucide-react';
import { api } from '../api.js';

export default function ReportBrokenModal({ resource, user, activeBooking, onClose, onSuccess }) {
  const [reason, setReason] = useState('Extruder jam / thermal sensor error');
  const [photoBase64, setPhotoBase64] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
      const res = await api.reportBroken(resource.id, {
        userId: user.id,
        bookingId: activeBooking?.id || null,
        reason,
        photoBase64: photoBase64 || null,
      });
      onSuccess(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 overflow-hidden">
        <div className="px-6 py-4 bg-rose-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="w-5 h-5" />
            <div>
              <div className="text-[11px] uppercase tracking-wider font-semibold text-rose-100">
                One-Tap Maintenance Mode
              </div>
              <h3 className="text-base font-bold">Report Broken: {resource.name}</h3>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-rose-700 text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              {error}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4 text-amber-700" />
              Automated Failover Actions:
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              <li>Immediately freezes future bookings on {resource.name}.</li>
              <li>Shifts queued & upcoming users to identical backup ({resource.model_group}).</li>
              <li>Dispatches urgent alert to Lab Admins with diagnostic note & photo.</li>
            </ul>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Fault Description</label>
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700">
              <Camera className="w-3.5 h-3.5" />
              Attach Damage Photo (Optional)
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
            {photoBase64 && (
              <img src={photoBase64} alt="Fault" className="mt-2 h-24 w-full object-cover rounded-lg border" />
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {loading ? 'Freezing & Shifting...' : 'Freeze Unit & Alert Admins'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
