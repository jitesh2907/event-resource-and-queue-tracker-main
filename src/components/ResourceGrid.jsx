import React from 'react';
import {
  QrCode,
  LogOut,
  CalendarPlus,
  Users,
  AlertOctagon,
  MapPin,
  Smartphone,
  Clock,
  Wrench,
  Gauge,
  Sparkles,
} from 'lucide-react';

export default function ResourceGrid({
  resources,
  bookings,
  standbyQueue,
  currentUser,
  now,
  onOpenCheckIn,
  onOpenCheckOut,
  onOpenBooking,
  onJoinStandby,
  onReportBroken,
  onExtend30m,
  onOpenKiosk,
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      {resources.map((r) => {
        const isMaintenance = r.status === 'maintenance' || r.status === 'frozen';
        const activeBkg = r.activeBooking;

        // Solo or Group booking awaiting this user's scan-in
        const userConfirmedOrPendingBkg = bookings.find(
          (b) =>
            b.resource_id === r.id &&
            (b.status === 'confirmed' || b.status === 'group_pending') &&
            (b.user_id === currentUser.id ||
              b.members?.some((m) => m.user_id === currentUser.id && m.checked_in === 0))
        );

        const userActiveBkg =
          activeBkg &&
          activeBkg.status === 'checked_in' &&
          (activeBkg.user_id === currentUser.id ||
            activeBkg.members?.some((m) => m.user_id === currentUser.id))
            ? activeBkg
            : null;

        const userInQueue = standbyQueue.find(
          (q) => q.resource_id === r.id && q.user_id === currentUser.id
        );

        const minsLeft = userActiveBkg
          ? Math.max(0, Math.ceil((userActiveBkg.end_time - now) / 60000))
          : null;

        const isGroupPending = activeBkg && activeBkg.status === 'group_pending';

        return (
          <div
            key={r.id}
            className={`bg-white rounded-2xl border shadow-sm flex flex-col justify-between overflow-hidden transition ${
              isMaintenance ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 hover:border-indigo-300'
            }`}
          >
            <div className="p-5 space-y-3.5">
              {/* Top badge row */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                      {r.category}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        r.historicalLoadNowPct <= 30
                          ? 'bg-emerald-50 text-emerald-700'
                          : r.historicalLoadNowPct >= 75
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.historicalLoadNowPct}% typical load
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 leading-snug mt-0.5">{r.name}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {r.location_name} ({r.geofence_radius_m}m fence)
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase shrink-0 ${
                    isMaintenance
                      ? 'bg-rose-600 text-white'
                      : isGroupPending
                      ? 'bg-cyan-100 text-cyan-900'
                      : r.status === 'in_use'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {isMaintenance
                    ? 'Maintenance'
                    : isGroupPending
                    ? 'Quorum Pending'
                    : r.status.replace('_', ' ')}
                </span>
              </div>

              {/* Maintenance notice */}
              {isMaintenance && (
                <div className="p-3 rounded-xl bg-rose-100/80 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                  <Wrench className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Bookings Frozen</div>
                    <div className="text-[11px]">{r.maintenance_reason}</div>
                  </div>
                </div>
              )}

              {/* Group Quorum Pending status */}
              {isGroupPending && (
                <div className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-cyan-950">
                    <span>
                      Group Split-Booking ({activeBkg.checkedInMembersCount}/{activeBkg.required_quorum} quorum)
                    </span>
                    <span className="text-[10px] uppercase bg-cyan-200/70 px-2 py-0.5 rounded">
                      50% Needed
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {activeBkg.members?.map((m) => (
                      <span
                        key={m.id}
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          m.checked_in
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-white border border-cyan-200 text-slate-600'
                        }`}
                      >
                        {m.user_name} {m.checked_in ? '✓' : '⏳'}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Active session status */}
              {activeBkg && activeBkg.status === 'checked_in' && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-indigo-950">
                    <span>
                      In Use: {activeBkg.user_name}
                      {activeBkg.is_group_booking ? ` (+${(activeBkg.members?.length || 1) - 1} team)` : ''}
                    </span>
                    <span className="font-mono">
                      {Math.max(0, Math.ceil((activeBkg.end_time - now) / 60000))}m left
                    </span>
                  </div>
                  <div className="text-[11px] text-indigo-700 flex items-center justify-between">
                    <span>
                      Verified via{' '}
                      {activeBkg.check_in_method === 'nfc_tap'
                        ? 'NFC Tap'
                        : activeBkg.synced_from_offline
                        ? 'Offline PWA Wallet'
                        : '30s Rotating QR'}
                    </span>
                    <span>{activeBkg.geofence_distance_m}m GPS</span>
                  </div>
                </div>
              )}

              {/* User's confirmed or group-pending booking ready to check in */}
              {!isMaintenance && userConfirmedOrPendingBkg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-900">
                      {userConfirmedOrPendingBkg.is_group_booking
                        ? 'Team Split-Booking Scan Needed'
                        : 'Your Reservation Ready'}
                    </div>
                    <div className="text-[11px] text-emerald-700">
                      Starts{' '}
                      {Math.round((userConfirmedOrPendingBkg.start_time - now) / 60000) <= 0
                        ? 'now'
                        : `in ${Math.round((userConfirmedOrPendingBkg.start_time - now) / 60000)}m`}
                    </div>
                  </div>
                  <button
                    onClick={() => onOpenCheckIn(r, userConfirmedOrPendingBkg)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Check In
                  </button>
                </div>
              )}

              {/* Telemetry & NFC row */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Gauge className="w-3 h-3" /> Meter Health
                  </div>
                  <div className={`font-bold mt-0.5 ${r.needsMaintenanceAlert ? 'text-rose-600' : 'text-slate-800'}`}>
                    {r.consumablePct}% ({r.runtime_hours}h)
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Smartphone className="w-3 h-3" /> Standby Queue
                  </div>
                  <div className="font-bold text-slate-800 mt-0.5">
                    {r.queueCount} waiting {userInQueue ? `(#${userInQueue.position})` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {userActiveBkg && (
                  <>
                    <button
                      onClick={() => onOpenCheckOut(r, userActiveBkg)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Check Out
                    </button>
                    {minsLeft !== null && minsLeft <= 12 && (
                      <button
                        onClick={() => onExtend30m(userActiveBkg.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Clock className="w-3.5 h-3.5" /> +30m
                      </button>
                    )}
                  </>
                )}

                {!isMaintenance && !userActiveBkg && !userConfirmedOrPendingBkg && (
                  <button
                    onClick={() => onOpenBooking(r)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    {r.is_group_resource ? 'Split-Book' : 'Book'}
                  </button>
                )}

                {!isMaintenance && !userInQueue && (
                  <button
                    onClick={() => onJoinStandby(r.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <Users className="w-3.5 h-3.5" /> Standby
                  </button>
                )}

                <button
                  onClick={() => onOpenBooking(r)}
                  className="px-2 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-indigo-700 text-xs font-semibold flex items-center gap-1"
                  title="Best Time to Visit & Quiet Alternatives"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Best Times
                </button>

                <button
                  onClick={() => onOpenKiosk(r.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1"
                  title="Open Desk Kiosk QR"
                >
                  <QrCode className="w-3.5 h-3.5" /> Kiosk
                </button>
              </div>

              {!isMaintenance && (
                <button
                  onClick={() => onReportBroken(r, userActiveBkg)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1"
                  title="One-Tap Report Broken / Maintenance Mode"
                >
                  <AlertOctagon className="w-3.5 h-3.5" /> Broken
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
