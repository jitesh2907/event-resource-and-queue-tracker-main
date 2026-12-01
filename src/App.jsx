import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ShieldCheck,
  QrCode,
  Users,
  Wrench,
  Bell,
  FastForward,
  RotateCcw,
  Award,
  Clock,
  Zap,
  LayoutGrid,
  CheckCircle2,
  AlertCircle,
  Flag,
  WifiOff,
} from 'lucide-react';
import { api } from './api.js';
import ResourceGrid from './components/ResourceGrid.jsx';
import KioskView from './components/KioskView.jsx';
import FairnessQueueView from './components/FairnessQueueView.jsx';
import EquipmentHealthView from './components/EquipmentHealthView.jsx';
import EventPassportView from './components/EventPassportView.jsx';
import OfflineWalletView from './components/OfflineWalletView.jsx';
import NotificationCenter from './components/NotificationCenter.jsx';
import CheckInOutModal from './components/CheckInOutModal.jsx';
import BookingModal from './components/BookingModal.jsx';
import ReportBrokenModal from './components/ReportBrokenModal.jsx';

export default function App() {
  const [state, setState] = useState(null);
  const [currentUserId, setCurrentUserId] = useState('usr-maya');
  const [activeTab, setActiveTab] = useState('operations');
  const [showNotifications, setShowNotifications] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [toast, setToast] = useState(null);
  const [browserPushEnabled, setBrowserPushEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  // Modals
  const [checkModal, setCheckModal] = useState(null);
  const [bookingModalResource, setBookingModalResource] = useState(null);
  const [brokenModal, setBrokenModal] = useState(null);

  const seenNotifIds = useRef(new Set());

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const refreshState = useCallback(async () => {
    if (simulateOffline) return;
    try {
      const data = await api.getState(currentUserId);
      setState(data);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        for (const n of data.notifications) {
          if (!n.read && !n.resolved && !seenNotifIds.current.has(n.id)) {
            seenNotifIds.current.add(n.id);
            try {
              new Notification(n.title, { body: n.body });
            } catch {
              // Ignore restricted browser Notification constructor
            }
          }
        }
      } else {
        for (const n of data.notifications) {
          seenNotifIds.current.add(n.id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch state:', err);
    }
  }, [currentUserId, simulateOffline]);

  useEffect(() => {
    refreshState();
    const interval = setInterval(refreshState, 3000);
    return () => clearInterval(interval);
  }, [refreshState]);

  const handleEnableBrowserPush = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser Notification API is not available; in-app alerts remain active.', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserPushEnabled(perm === 'granted');
    showToast(
      perm === 'granted' ? 'Browser Push Notifications enabled!' : 'Using in-app live push notifications.',
      perm === 'granted' ? 'success' : 'error'
    );
  };

  const handleAdvanceTime = async (minutes) => {
    try {
      const res = await api.advanceTime(minutes);
      await refreshState();
      const summary = res.events?.length
        ? ` (${res.events.map((e) => e.type.replace(/_/g, ' ')).join(', ')})`
        : '';
      showToast(`Simulated +${minutes} min${summary}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleResetDemo = async () => {
    try {
      await api.resetDemo();
      seenNotifIds.current.clear();
      await refreshState();
      showToast('Demo state reset to initial lab schedule.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleJoinStandby = async (resourceId) => {
    try {
      const res = await api.joinStandby({ resourceId, userId: currentUserId });
      await refreshState();
      showToast(`Joined standby queue at position #${res.position}.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleClaimStandby = async (queueId, notificationId) => {
    try {
      const res = await api.claimStandby({ queueId, notificationId });
      await refreshState();
      showToast(res.message);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExtend30m = async (bookingId, notificationId) => {
    try {
      await api.extendBooking(bookingId, notificationId);
      await refreshState();
      showToast('Session extended by +30 minutes!');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddMeterUsage = async (resourceId, addRuntimeHours, addConsumableUnits) => {
    try {
      await api.addMeterUsage(resourceId, { addRuntimeHours, addConsumableUnits });
      await refreshState();
      showToast(`Logged +${addConsumableUnits} meter units.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleResolveMaintenance = async (resourceId, resetConsumable) => {
    try {
      await api.resolveMaintenance(resourceId, resetConsumable);
      await refreshState();
      showToast(
        resetConsumable
          ? 'Unit serviced, consumable meter reset, and returned to Available.'
          : 'Maintenance cleared; unit returned to Available.'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleQuickCheckInWithToken = (resource, token) => {
    const confirmed = state.bookings.find(
      (b) =>
        b.resource_id === resource.id &&
        (b.status === 'confirmed' || b.status === 'group_pending') &&
        (b.user_id === currentUserId || b.members?.some((m) => m.user_id === currentUserId))
    );
    setCheckModal({
      mode: 'checkin',
      resource,
      booking: confirmed || null,
      initialToken: token || '',
    });
  };

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm font-medium">
        Loading LabPulse Tracker...
      </div>
    );
  }

  const currentUser = state.users.find((u) => u.id === currentUserId) || state.users[0];
  const unreadCount = state.notifications.filter((n) => !n.read && !n.resolved).length;
  const actionableBanner = state.notifications.find(
    (n) => !n.resolved && (n.type === 'standby_offer' || n.type === 'extension_offer')
  );

  let bannerPayload = {};
  if (actionableBanner?.action_payload) {
    try {
      bannerPayload = JSON.parse(actionableBanner.action_payload);
    } catch {
      bannerPayload = {};
    }
  }

  const offsetMinutes = Math.round((state.clockOffsetMs || 0) / 60000);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-900/50">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight flex items-center gap-2">
                LabPulse
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Resource & Event Tracker
                </span>
                {simulateOffline && (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white">
                    Offline Mode
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                Sim Clock: {new Date(state.now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {offsetMinutes > 0 ? ` (+${offsetMinutes}m)` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 gap-1">
              <button
                onClick={() => handleAdvanceTime(5)}
                className="px-2.5 py-1 rounded-lg hover:bg-slate-800 text-[11px] font-semibold text-amber-300 flex items-center gap-1"
              >
                <FastForward className="w-3 h-3" /> +5m
              </button>
              <button
                onClick={() => handleAdvanceTime(10)}
                className="px-2.5 py-1 rounded-lg hover:bg-slate-800 text-[11px] font-semibold text-amber-300"
              >
                +10m
              </button>
              <button
                onClick={handleResetDemo}
                className="px-2 py-1 rounded-lg hover:bg-slate-800 text-[11px] text-slate-400 hover:text-white"
                title="Reset demo database"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {!browserPushEnabled && (
              <button
                onClick={handleEnableBrowserPush}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-[11px] font-semibold text-slate-300"
              >
                Enable Push
              </button>
            )}

            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1">
              <Award className="w-3.5 h-3.5 text-indigo-400" />
              <select
                value={currentUserId}
                onChange={(e) => setCurrentUserId(e.target.value)}
                className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
              >
                {state.users.map((u) => (
                  <option key={u.id} value={u.id} className="bg-slate-900 text-white">
                    {u.name} ({u.role === 'admin' ? 'Admin' : `${u.credits}cr • ${u.reliability_score}%`})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <button
                onClick={() => setShowNotifications((v) => !v)}
                className="relative p-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 z-50">
                  <NotificationCenter
                    notifications={state.notifications}
                    now={state.now}
                    onExtend30m={handleExtend30m}
                    onClaimStandby={handleClaimStandby}
                    onMarkRead={async (id) => {
                      await api.markNotificationRead(id);
                      refreshState();
                    }}
                    onJumpToResource={() => {
                      setActiveTab('health');
                      setShowNotifications(false);
                    }}
                    onClose={() => setShowNotifications(false)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-800/80">
          {[
            { id: 'operations', label: 'Resources & Split-Book', icon: LayoutGrid },
            { id: 'kiosk', label: 'Desk Kiosk (30s QR)', icon: QrCode },
            { id: 'passport', label: 'Event Passport & Flow', icon: Flag },
            { id: 'fairness', label: 'Fairness & Credits', icon: Users },
            { id: 'health', label: 'Equipment Health', icon: Wrench },
            { id: 'wallet', label: 'Offline Wallet & Alerts', icon: WifiOff },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 border-b-2 whitespace-nowrap transition ${
                  active
                    ? 'border-indigo-400 text-white bg-slate-900/70'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Actionable Push Banner */}
      {actionableBanner && (
        <div
          className={`border-b ${
            actionableBanner.type === 'standby_offer'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-indigo-50 border-indigo-200 text-indigo-950'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              {actionableBanner.type === 'standby_offer' ? (
                <Zap className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
              )}
              <div>
                <span className="font-bold">{actionableBanner.title}:</span>{' '}
                <span>{actionableBanner.body}</span>
              </div>
            </div>
            {actionableBanner.type === 'standby_offer' ? (
              <button
                onClick={() => handleClaimStandby(bannerPayload.queueId, actionableBanner.id)}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm shrink-0"
              >
                One-Tap Claim Standby Slot
              </button>
            ) : (
              <button
                onClick={() => handleExtend30m(bannerPayload.bookingId, actionableBanner.id)}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm shrink-0"
              >
                +30 min Extension
              </button>
            )}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm">
          <div
            className={`px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2.5 ${
              toast.type === 'error'
                ? 'bg-rose-950 text-rose-100 border-rose-800'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        <div className="mb-6 bg-white rounded-2xl border border-slate-200 px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-slate-500">Signed in as:</span>{' '}
              <strong className="text-slate-900">{currentUser.name}</strong>{' '}
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                {currentUser.role}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Weekly Credits:</span>{' '}
              <strong className="font-mono text-indigo-700">
                {currentUser.credits}/{currentUser.weekly_credits_cap}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Reliability:</span>{' '}
              <strong
                className={
                  currentUser.reliability_score >= 80
                    ? 'text-emerald-700'
                    : currentUser.reliability_score >= 65
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }
              >
                {currentUser.reliability_score}%
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Booking Window:</span>{' '}
              <strong className={currentUser.max_advance_hours <= 2 ? 'text-rose-700' : 'text-slate-900'}>
                {currentUser.max_advance_hours === 168 ? '7 days ahead' : `${currentUser.max_advance_hours} hours ahead (Capped)`}
              </strong>
            </div>
          </div>

          <div className="text-[11px] text-slate-500">
            Switch to <strong>Alex Rivera</strong> to scan into Maya's Group Room 204 quorum or claim Laser #01 standby after <strong>+5m</strong>!
          </div>
        </div>

        {activeTab === 'operations' && (
          <ResourceGrid
            resources={state.resources}
            bookings={state.bookings}
            standbyQueue={state.standbyQueue}
            currentUser={currentUser}
            now={state.now}
            onOpenCheckIn={(resource, booking) =>
              setCheckModal({ mode: 'checkin', resource, booking, initialToken: '' })
            }
            onOpenCheckOut={(resource, booking) =>
              setCheckModal({ mode: 'checkout', resource, booking, initialToken: '' })
            }
            onOpenBooking={(resource) => setBookingModalResource(resource)}
            onJoinStandby={handleJoinStandby}
            onReportBroken={(resource, activeBooking) => setBrokenModal({ resource, activeBooking })}
            onExtend30m={handleExtend30m}
            onOpenKiosk={() => setActiveTab('kiosk')}
          />
        )}

        {activeTab === 'kiosk' && (
          <KioskView
            resources={state.resources}
            standbyQueue={state.standbyQueue}
            onQuickCheckInWithToken={handleQuickCheckInWithToken}
          />
        )}

        {activeTab === 'passport' && (
          <EventPassportView
            events={state.events}
            currentUser={currentUser}
            onScanned={(msg) => {
              refreshState();
              showToast(msg);
            }}
          />
        )}

        {activeTab === 'fairness' && (
          <FairnessQueueView
            users={state.users}
            bookings={state.bookings}
            standbyQueue={state.standbyQueue}
            now={state.now}
            currentUser={currentUser}
            onExtend30m={handleExtend30m}
            onClaimStandby={handleClaimStandby}
          />
        )}

        {activeTab === 'health' && (
          <EquipmentHealthView
            resources={state.resources}
            bookings={state.bookings}
            maintenanceLogs={state.maintenanceLogs}
            currentUser={currentUser}
            onAddMeterUsage={handleAddMeterUsage}
            onResolveMaintenance={handleResolveMaintenance}
            onReportBroken={(resource) => setBrokenModal({ resource, activeBooking: null })}
          />
        )}

        {activeTab === 'wallet' && (
          <OfflineWalletView
            currentUser={currentUser}
            bookings={state.bookings}
            alertDeliveries={state.alertDeliveries}
            simulateOffline={simulateOffline}
            setSimulateOffline={setSimulateOffline}
            onSynced={(msg, type = 'success') => {
              refreshState();
              showToast(msg, type);
            }}
          />
        )}
      </main>

      {/* Modals */}
      {checkModal && (
        <CheckInOutModal
          mode={checkModal.mode}
          resource={checkModal.resource}
          booking={checkModal.booking}
          user={currentUser}
          initialToken={checkModal.initialToken}
          onClose={() => setCheckModal(null)}
          onSuccess={() => {
            const wasCheckin = checkModal.mode === 'checkin';
            setCheckModal(null);
            refreshState();
            showToast(
              wasCheckin
                ? 'Verified & checked in! Pre-session condition logged.'
                : 'Checked out! Post-session photo & runtime meter updated.'
            );
          }}
        />
      )}

      {bookingModalResource && (
        <BookingModal
          resource={bookingModalResource}
          allResources={state.resources}
          users={state.users}
          user={currentUser}
          onSwitchResource={(nextRes) => setBookingModalResource(nextRes)}
          onClose={() => setBookingModalResource(null)}
          onSuccess={() => {
            setBookingModalResource(null);
            refreshState();
            showToast('Reservation confirmed (1 weekly credit used).');
          }}
        />
      )}

      {brokenModal && (
        <ReportBrokenModal
          resource={brokenModal.resource}
          user={currentUser}
          activeBooking={brokenModal.activeBooking}
          onClose={() => setBrokenModal(null)}
          onSuccess={(res) => {
            setBrokenModal(null);
            refreshState();
            showToast(
              `Unit frozen! Shifted ${res.migratedBookingsCount} booking(s) & ${res.migratedQueueCount} standby user(s) to ${
                res.backup?.name || 'backup queue'
              }.`
            );
          }}
        />
      )}
    </div>
  );
}
