import React from 'react';
import { Award, Clock, Users, Zap, ShieldAlert, CheckCircle2, Timer } from 'lucide-react';

function fmtRelTime(ms, now) {
  const diffMin = Math.round((ms - now) / 60000);
  if (diffMin === 0) return 'now';
  if (diffMin > 0) return `in ${diffMin}m`;
  return `${Math.abs(diffMin)}m ago`;
}

export default function FairnessQueueView({
  users,
  bookings,
  standbyQueue,
  now,
  currentUser,
  onExtend30m,
  onClaimStandby,
}) {
  const activeSessions = bookings.filter((b) => b.status === 'checked_in');
  const pendingGrace = bookings.filter((b) => b.status === 'confirmed' && b.start_time <= now + 15 * 60000);

  return (
    <div className="space-y-6">
      {/* Top summary row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600">
            <Timer className="w-4 h-4" />
            10-Min Grace Window Watch
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{pendingGrace.length} Pending</div>
          <p className="text-xs text-slate-500 mt-1">
            Bookings past +10m without QR/NFC check-in auto-forfeit to Standby #1 with a 5-min push claim.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
            <Clock className="w-4 h-4" />
            Smart +30m Extensions
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{activeSessions.length} Active</div>
          <p className="text-xs text-slate-500 mt-1">
            Sessions ending within 10 mins automatically receive a one-tap +30m push if the next slot is open.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
            <Award className="w-4 h-4" />
            Fair-Use Credit Policy
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {currentUser.max_advance_hours === 168 ? '7 Days' : `${currentUser.max_advance_hours} Hours`}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Your advance booking window ({currentUser.name}: {currentUser.reliability_score}% score, {currentUser.credits} credits).
          </p>
        </div>
      </div>

      {/* Grace Windows & Active Extensions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
            <Timer className="w-4 h-4 text-amber-600" />
            Grace Window & Active Session Timers
          </h3>
          <div className="space-y-3">
            {pendingGrace.length === 0 && activeSessions.length === 0 && (
              <p className="text-xs text-slate-500">No imminent grace windows or active sessions.</p>
            )}
            {pendingGrace.map((b) => {
              const graceEnd = b.start_time + 10 * 60000;
              const secsLeft = Math.max(0, Math.floor((graceEnd - now) / 1000));
              const mins = Math.floor(secsLeft / 60);
              const secs = secsLeft % 60;
              return (
                <div key={b.id} className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <div className="flex items-center justify-between font-bold text-amber-900">
                    <span>{b.resource_name}</span>
                    <span className="font-mono bg-amber-200/70 px-2 py-0.5 rounded">
                      Grace left: {mins}:{String(secs).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="text-amber-800 mt-1">
                    Booked by <strong>{b.user_name}</strong> (started {fmtRelTime(b.start_time, now)}) • Waiting for QR/NFC check-in
                  </div>
                </div>
              );
            })}

            {activeSessions.map((b) => {
              const minsLeft = Math.max(0, Math.ceil((b.end_time - now) / 60000));
              const canExtendBanner = b.extension_offered === 1 && b.user_id === currentUser.id;
              return (
                <div key={b.id} className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs">
                  <div className="flex items-center justify-between font-bold text-indigo-950">
                    <span>{b.resource_name} (In Use)</span>
                    <span className="font-mono bg-indigo-200/70 px-2 py-0.5 rounded">
                      Ends in {minsLeft}m
                    </span>
                  </div>
                  <div className="text-indigo-800 mt-1 flex items-center justify-between gap-2">
                    <span>
                      Operator: <strong>{b.user_name}</strong> • Extended {b.extended_count}x
                    </span>
                    {canExtendBanner && (
                      <button
                        onClick={() => onExtend30m(b.id)}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                      >
                        +30 min Extension
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Standby Queue */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-indigo-600" />
            Live Standby / Walk-In Queues ({standbyQueue.length})
          </h3>
          {standbyQueue.length === 0 ? (
            <p className="text-xs text-slate-500">All standby queues are currently empty.</p>
          ) : (
            <div className="space-y-2.5">
              {standbyQueue.map((q) => {
                const isOffered = q.status === 'offered';
                const secsLeft = q.offer_expires_at
                  ? Math.max(0, Math.floor((q.offer_expires_at - now) / 1000))
                  : 0;
                return (
                  <div
                    key={q.id}
                    className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                      isOffered ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0">
                        #{q.position}
                      </span>
                      <div>
                        <div className="font-bold text-slate-900">
                          {q.user_name} <span className="font-normal text-slate-500">→ {q.resource_name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Reliability: {q.reliability_score}% •{' '}
                          {isOffered
                            ? `Auto-Claim Offered (${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, '0')} left)`
                            : 'Waiting in standby'}
                        </div>
                      </div>
                    </div>
                    {isOffered && q.user_id === currentUser.id && (
                      <button
                        onClick={() => onClaimStandby(q.id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1 shrink-0"
                      >
                        <Zap className="w-3.5 h-3.5" /> Claim Now
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Reputation & Fair-Use Credit System Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-indigo-600" />
              Reputation & Fair-Use Credit Ledger
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              No-shows deduct 2 weekly credits & 15% reliability; users under 65% or ≤2 credits are capped to 2-hour advance bookings.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-5 py-3">User</th>
                <th className="px-5 py-3">Weekly Credits</th>
                <th className="px-5 py-3">Reliability Score</th>
                <th className="px-5 py-3">Completed / No-Shows</th>
                <th className="px-5 py-3">Advance Booking Cap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isCapped = u.max_advance_hours <= 2;
                return (
                  <tr key={u.id} className={u.id === currentUser.id ? 'bg-indigo-50/40' : ''}>
                    <td className="px-5 py-3 font-semibold text-slate-900">
                      {u.name}{' '}
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 ml-1">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono font-bold text-slate-800">
                      {u.credits} / {u.weekly_credits_cap}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              u.reliability_score >= 80
                                ? 'bg-emerald-500'
                                : u.reliability_score >= 65
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                            }`}
                            style={{ width: `${u.reliability_score}%` }}
                          />
                        </div>
                        <span className="font-bold">{u.reliability_score}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {u.completed_count} done / <span className={u.no_show_count > 0 ? 'text-rose-600 font-bold' : ''}>{u.no_show_count} no-shows</span>
                    </td>
                    <td className="px-5 py-3">
                      {isCapped ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                          <ShieldAlert className="w-3 h-3" /> Restricted: {u.max_advance_hours}h ahead
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          <CheckCircle2 className="w-3 h-3" /> {u.max_advance_hours === 168 ? '7 Days Ahead' : `${u.max_advance_hours}h Ahead`}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
