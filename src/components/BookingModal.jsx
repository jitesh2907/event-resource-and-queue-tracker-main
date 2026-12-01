import React, { useEffect, useState } from 'react';
import { X, Calendar, ShieldAlert, Award, Clock, Users, Sparkles, ArrowRight } from 'lucide-react';
import { api } from '../api.js';

export default function BookingModal({
  resource,
  allResources,
  users,
  user,
  onSwitchResource,
  onClose,
  onSuccess,
}) {
  const [startOffsetMinutes, setStartOffsetMinutes] = useState(0);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [teammateIds, setTeammateIds] = useState([]);
  const [recommendations, setRecommendations] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setTeammateIds([]);
    setError('');
    api
      .getRecommendations(resource.id)
      .then(setRecommendations)
      .catch(() => setRecommendations(null));
  }, [resource.id]);

  const toggleTeammate = (id) => {
    setTeammateIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.createBooking({
        resourceId: resource.id,
        userId: user.id,
        startOffsetMinutes: Number(startOffsetMinutes),
        durationMinutes: Number(durationMinutes),
        teammateIds,
      });
      onSuccess();
    } catch (err) {
      setError(err.message);
      if (err.data?.recommendations) {
        setRecommendations(err.data.recommendations);
      }
    } finally {
      setLoading(false);
    }
  };

  const isGroup = resource.is_group_resource === 1;
  const candidateTeammates = (users || []).filter((u) => u.id !== user.id && u.role !== 'admin');
  const totalGroup = 1 + teammateIds.length;
  const quorumNeeded = Math.ceil(totalGroup * 0.5);

  const advanceOptions = [
    { label: 'Now (Immediate)', mins: 0 },
    { label: 'In 30 mins', mins: 30 },
    { label: 'In 90 mins', mins: 90 },
    { label: 'In 6 hours', mins: 360 },
    { label: 'In 48 hours (2 days)', mins: 2880 },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-6">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <div className="text-xs text-indigo-300 font-semibold uppercase">
              {isGroup ? 'Group / Team Split-Booking' : 'Reserve Lab Unit'}
            </div>
            <h3 className="text-lg font-bold">{resource.name}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-indigo-600" />
              <div>
                <div className="font-bold text-slate-800">{user.name}</div>
                <div className="text-slate-500">
                  Reliability: <strong>{user.reliability_score}%</strong> • Window Cap:{' '}
                  <strong>{user.max_advance_hours}h</strong>
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-bold text-indigo-700">{user.credits}/{user.weekly_credits_cap}</div>
              <div className="text-[11px] text-slate-500">Credits</div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Smart "Best Time to Visit" Recommender */}
          {recommendations && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5 text-xs">
              <div className="font-bold text-indigo-950 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  Smart "Best Time to Visit" Recommender
                </span>
                <span className="text-[11px] font-semibold text-indigo-700">
                  Now: {recommendations.currentHourLoadPct}% typical load
                </span>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1">
                  Lowest-Wait Windows Today (click to select):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recommendations.bestTimeWindows.map((w) => (
                    <button
                      key={w.hour}
                      type="button"
                      onClick={() => setStartOffsetMinutes(w.hoursAhead * 60)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-900"
                    >
                      {w.label} ({w.avgOccupancyPct}% busy)
                    </button>
                  ))}
                </div>
              </div>

              {recommendations.quietAlternatives?.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Quiet Alternative Rooms / Units Available Now:
                  </div>
                  <div className="space-y-1">
                    {recommendations.quietAlternatives.slice(0, 2).map((alt) => {
                      const fullRes = allResources?.find((r) => r.id === alt.id);
                      return (
                        <div
                          key={alt.id}
                          className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-indigo-100"
                        >
                          <span>
                            <strong>{alt.name}</strong> ({alt.currentHourLoadPct}% load)
                          </span>
                          {fullRes && onSwitchResource && (
                            <button
                              type="button"
                              onClick={() => onSwitchResource(fullRes)}
                              className="text-indigo-700 font-bold flex items-center gap-0.5 hover:underline"
                            >
                              Switch <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Group Split-Booking Teammate Selector */}
          {isGroup && (
            <div className="p-3.5 rounded-xl bg-cyan-50/70 border border-cyan-200 space-y-2 text-xs">
              <div className="font-bold text-cyan-950 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-cyan-700" />
                  Tag 2–4 Teammates (50% Scan-In Quorum)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-900 text-[10px] font-bold">
                  {quorumNeeded}/{totalGroup} must scan in
                </span>
              </div>
              <p className="text-[11px] text-cyan-800">
                Anti-hoarding rule: at least 50% of tagged group members must scan in via QR/NFC within 10 mins.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                {candidateTeammates.map((tm) => {
                  const selected = teammateIds.includes(tm.id);
                  return (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => toggleTeammate(tm.id)}
                      className={`p-2 rounded-xl border text-left transition ${
                        selected
                          ? 'bg-cyan-700 text-white border-cyan-700 font-bold'
                          : 'bg-white text-slate-700 border-cyan-200 hover:bg-cyan-100/50'
                      }`}
                    >
                      <div className="text-xs">{tm.name}</div>
                      <div className={`text-[10px] ${selected ? 'text-cyan-100' : 'text-slate-500'}`}>
                        {tm.reliability_score}% score
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
              Start Time ({Math.round(startOffsetMinutes / 60 * 10) / 10}h from now)
            </label>
            <select
              value={
                advanceOptions.some((o) => o.mins === startOffsetMinutes)
                  ? startOffsetMinutes
                  : 'custom'
              }
              onChange={(e) => {
                if (e.target.value !== 'custom') setStartOffsetMinutes(Number(e.target.value));
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {advanceOptions.map((opt) => (
                <option key={opt.mins} value={opt.mins}>
                  {opt.label}
                </option>
              ))}
              {!advanceOptions.some((o) => o.mins === startOffsetMinutes) && (
                <option value="custom">
                  Recommended Window (+{Math.round(startOffsetMinutes / 60)}h ahead)
                </option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              Session Duration
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[30, 60, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMinutes(m)}
                  className={`py-2 rounded-xl border text-xs font-bold ${
                    durationMinutes === m
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m} mins
                </button>
              ))}
            </div>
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
              disabled={loading || (isGroup && teammateIds.length < 2)}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {loading
                ? 'Booking...'
                : isGroup
                ? `Split-Book (${totalGroup} Members)`
                : 'Confirm Booking (1 Credit)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
