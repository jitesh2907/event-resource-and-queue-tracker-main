import React from 'react';
import {
  Bell,
  Clock,
  Zap,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Wrench,
  X,
} from 'lucide-react';

function formatCountdown(targetMs, nowMs) {
  if (!targetMs) return '';
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function NotificationCenter({
  notifications,
  now,
  onExtend30m,
  onClaimStandby,
  onMarkRead,
  onJumpToResource,
  onClose,
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Bell className="w-4 h-4 text-amber-400" />
          Live Push Notifications ({notifications.filter((n) => !n.resolved && !n.read).length} active)
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No push notifications for this user yet.
          </div>
        ) : (
          notifications.map((n) => {
            let payload = {};
            try {
              payload = n.action_payload ? JSON.parse(n.action_payload) : {};
            } catch {
              payload = {};
            }

            const isStandby = n.type === 'standby_offer' && !n.resolved;
            const isExtension = n.type === 'extension_offer' && !n.resolved;
            const isUrgent = n.type === 'maintenance_alert' || n.type === 'predictive_maintenance';

            return (
              <div
                key={n.id}
                className={`p-3.5 transition ${
                  n.resolved
                    ? 'bg-slate-50/70 opacity-70'
                    : isStandby
                    ? 'bg-amber-50/70'
                    : isExtension
                    ? 'bg-indigo-50/70'
                    : isUrgent
                    ? 'bg-rose-50/60'
                    : 'bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      {isStandby ? (
                        <Zap className="w-4 h-4 text-amber-600" />
                      ) : isExtension ? (
                        <Clock className="w-4 h-4 text-indigo-600" />
                      ) : isUrgent ? (
                        <Wrench className="w-4 h-4 text-rose-600" />
                      ) : n.type === 'booking_migrated' ? (
                        <ArrowRightLeft className="w-4 h-4 text-cyan-600" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">{n.title}</div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{n.body}</p>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {isStandby && (
                          <button
                            onClick={() => onClaimStandby(payload.queueId, n.id)}
                            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shadow-sm flex items-center gap-1.5"
                          >
                            <Zap className="w-3 h-3" />
                            One-Tap Claim ({formatCountdown(n.expires_at, now)} left)
                          </button>
                        )}
                        {isExtension && (
                          <button
                            onClick={() => onExtend30m(payload.bookingId, n.id)}
                            className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-sm flex items-center gap-1.5"
                          >
                            <Clock className="w-3 h-3" />
                            +30 min Extension
                          </button>
                        )}
                        {n.action_type === 'view_resource' && payload.resourceId && onJumpToResource && (
                          <button
                            onClick={() => onJumpToResource(payload.resourceId)}
                            className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-semibold"
                          >
                            Inspect Unit
                          </button>
                        )}
                        {n.resolved === 1 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Actioned
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {!n.read && (
                    <button
                      onClick={() => onMarkRead(n.id)}
                      className="text-[10px] text-slate-400 hover:text-slate-700 shrink-0"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
