import React from 'react';
import {
  Gauge,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Camera,
  Plus,
  RotateCcw,
  Star,
  MapPin,
} from 'lucide-react';

export default function EquipmentHealthView({
  resources,
  bookings,
  maintenanceLogs,
  currentUser,
  onAddMeterUsage,
  onResolveMaintenance,
  onReportBroken,
}) {
  const auditSessions = bookings.filter(
    (b) => b.pre_condition_rating !== null || b.post_condition_rating !== null
  );

  return (
    <div className="space-y-6">
      {/* Consumables & Usage Meter Tracking */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-indigo-600" />
              Consumables & Cumulative Runtime Meters
            </h3>
            <p className="text-xs text-slate-500">
              Tracks laser tube hours, nozzle wear, and calibration intervals to fire predictive maintenance alerts before hardware failures.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((r) => {
            const pct = Math.min(100, r.consumablePct || 0);
            const isWarning = pct >= r.alert_threshold_pct;
            const isMaintenance = r.status === 'maintenance' || r.status === 'frozen';

            return (
              <div
                key={r.id}
                className={`rounded-2xl border p-4 space-y-3 ${
                  isMaintenance
                    ? 'bg-rose-50/70 border-rose-300'
                    : isWarning
                    ? 'bg-amber-50/60 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{r.name}</div>
                    <div className="text-[11px] text-slate-500">{r.location_name}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      isMaintenance
                        ? 'bg-rose-600 text-white'
                        : isWarning
                        ? 'bg-amber-500 text-white'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {isMaintenance ? 'Maintenance' : isWarning ? 'Service Due' : 'Healthy'}
                  </span>
                </div>

                <div className="text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Cumulative Runtime:</span>
                    <span className="font-mono font-bold text-slate-900">{r.runtime_hours.toFixed(1)} hrs</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{r.consumable_name}:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {r.consumable_used.toFixed(1)} / {r.consumable_max} ({pct}%)
                    </span>
                  </div>
                  <div className="relative h-2.5 bg-white border border-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        pct >= r.alert_threshold_pct ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                    <div
                      title={`Alert threshold: ${r.alert_threshold_pct}%`}
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900"
                      style={{ left: `${r.alert_threshold_pct}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 flex justify-between">
                    <span>Predictive alert threshold: {r.alert_threshold_pct}%</span>
                    {isWarning && (
                      <span className="font-bold text-rose-700 flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> Alert Active
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    onClick={() => onAddMeterUsage(r.id, 15, 25)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> +25 Meter Units
                  </button>
                  {isMaintenance ? (
                    <button
                      onClick={() => onResolveMaintenance(r.id, true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Service & Reset Meter
                    </button>
                  ) : (
                    <button
                      onClick={() => onReportBroken(r)}
                      className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-semibold"
                    >
                      Report Fault
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Maintenance & Auto-Migration Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
          <Wrench className="w-4 h-4 text-rose-600" />
          Maintenance Mode & Backup Failover Log ({maintenanceLogs.length})
        </h3>
        {maintenanceLogs.length === 0 ? (
          <p className="text-xs text-slate-500">
            No maintenance incidents logged. Use "Report Broken" on any machine to freeze bookings and auto-migrate queued users to an identical backup unit.
          </p>
        ) : (
          <div className="space-y-3">
            {maintenanceLogs.map((log) => (
              <div
                key={log.id}
                className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  log.resolved_at ? 'bg-slate-50 border-slate-200' : 'bg-rose-50 border-rose-200'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{log.resource_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        log.resolved_at ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {log.resolved_at ? 'Resolved' : 'Frozen / Active Fault'}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    <strong>Reason:</strong> {log.reason} (reported by {log.reporter_name || 'User'})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Auto-shifted <strong>{log.migrated_bookings_count}</strong> booking(s) &{' '}
                    <strong>{log.migrated_queue_count}</strong> standby queue user(s) to backup unit.
                  </p>
                </div>
                {log.photo_url && (
                  <a href={log.photo_url} target="_blank" rel="noreferrer" className="shrink-0">
                    <img
                      src={log.photo_url}
                      alt="Fault proof"
                      className="w-24 h-16 object-cover rounded-lg border border-slate-300"
                    />
                  </a>
                )}
                {!log.resolved_at && currentUser.role === 'admin' && (
                  <button
                    onClick={() => onResolveMaintenance(log.resource_id, false)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
                  >
                    Mark Repaired
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pre/Post-Session Condition & Photo Proof Audit Trail */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
          <Camera className="w-4 h-4 text-indigo-600" />
          Session Condition Checklist & Photo Proof Audit ({auditSessions.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {auditSessions.map((b) => (
            <div key={b.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">{b.resource_name}</div>
                  <div className="text-[11px] text-slate-500">
                    User: <strong>{b.user_name}</strong> • Method:{' '}
                    <span className="font-mono uppercase">{b.check_in_method || 'N/A'}</span>
                  </div>
                </div>
                {b.geofence_distance_m !== null && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                    <MapPin className="w-3 h-3" /> {b.geofence_distance_m}m GPS
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="font-bold text-slate-700 flex items-center justify-between">
                    <span>Pre-Check</span>
                    <span className="flex items-center gap-0.5 text-amber-500">
                      <Star className="w-3 h-3 fill-current" /> {b.pre_condition_rating ?? '-'}/5
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                    {b.pre_condition_notes || 'No notes'}
                  </p>
                  {b.pre_photo_url && (
                    <a href={b.pre_photo_url} target="_blank" rel="noreferrer">
                      <img src={b.pre_photo_url} alt="Pre" className="mt-2 h-16 w-full object-cover rounded" />
                    </a>
                  )}
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <div className="font-bold text-slate-700 flex items-center justify-between">
                    <span>Post-Check</span>
                    <span className="flex items-center gap-0.5 text-indigo-600">
                      <Star className="w-3 h-3 fill-current" /> {b.post_condition_rating ?? '-'}/5
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                    {b.post_condition_notes || (b.status === 'checked_in' ? 'Session active...' : 'Pending')}
                  </p>
                  {b.post_photo_url && (
                    <a href={b.post_photo_url} target="_blank" rel="noreferrer">
                      <img src={b.post_photo_url} alt="Post" className="mt-2 h-16 w-full object-cover rounded" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
