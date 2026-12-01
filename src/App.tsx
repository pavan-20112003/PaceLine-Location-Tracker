/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { Compass, Info, Navigation } from 'lucide-react';
import { AboutTab } from './components/AboutTab';
import { ShareTab } from './components/ShareTab';
import { TrackingTab } from './components/TrackingTab';
import { useBroadcaster } from './hooks/useBroadcaster';
import { useLiveSessions } from './hooks/useLiveSessions';

type AppTab = 'share' | 'tracking' | 'about';

function getInitialRoute(): { tab: AppTab; trackId: string | null } {
  if (typeof window === 'undefined') {
    return { tab: 'share', trackId: null };
  }
  const params = new URLSearchParams(window.location.search);
  const trackId = params.get('track');
  if (trackId && trackId.trim().length > 0) {
    return { tab: 'tracking', trackId: trackId.trim() };
  }
  return { tab: 'share', trackId: null };
}

export default function App() {
  const initialRoute = useMemo(() => getInitialRoute(), []);
  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.tab);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialRoute.trackId);

  const {
    sessions,
    isLoading,
    endedNotice,
    clearEndedNotice,
    sendLocationViaWs,
    startSessionViaWs,
    stopSessionViaWs,
  } = useLiveSessions();

  const broadcaster = useBroadcaster({
    sendLocationViaWs,
    startSessionViaWs,
    stopSessionViaWs,
  });

  const myActiveSession = useMemo(() => {
    if (!broadcaster.activeSessionId) return null;
    return sessions.find((s) => s.id === broadcaster.activeSessionId) ?? null;
  }, [broadcaster.activeSessionId, sessions]);

  useEffect(() => {
    if (sessions.length === 0) {
      return;
    }
    if (!selectedSessionId || !sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [selectedSessionId, sessions]);

  const handleStartTracking = async () => {
    const created = await broadcaster.startTracking();
    if (created) {
      setSelectedSessionId(created.id);
    }
  };

  const handleStopTracking = async () => {
    await broadcaster.stopTracking();
  };

  const navItems: {
    id: AppTab;
    label: string;
    mobileLabel: string;
    icon: typeof Navigation;
    count?: number;
  }[] = [
    {
      id: 'share',
      label: broadcaster.isTracking ? 'Sharing' : 'Share',
      mobileLabel: broadcaster.isTracking ? 'Sharing' : 'Share',
      icon: Navigation,
    },
    {
      id: 'tracking',
      label: 'Tracking',
      mobileLabel: 'Tracking',
      icon: Compass,
      count: sessions.length,
    },
    {
      id: 'about',
      label: 'About',
      mobileLabel: 'About',
      icon: Info,
    },
  ];

  return (
    <div className="min-h-dvh h-dvh flex flex-col md:flex-row bg-[#F6F8F7] text-[#111C18] overflow-hidden">
      {/* Desktop / Tablet Material Navigation Rail */}
      <aside className="hidden md:flex md:w-56 lg:w-64 shrink-0 flex-col justify-between bg-[#EFF3F1] border-r border-black/[0.06] p-4">
        <div>
          <div className="px-3 py-3">
            <span className="font-display text-xl font-bold tracking-tight text-[#111C18] whitespace-nowrap">
              PaceLine
            </span>
          </div>

          <nav aria-label="Primary navigation" className="mt-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-2xl text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#CBECE3] text-[#06382E] font-semibold'
                      : 'text-[#4B5B55] hover:bg-black/[0.04] hover:text-[#111C18]'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap shrink-0">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-telemetry text-xs text-[#06382E] opacity-85">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="px-3 py-2 text-xs text-[#4B5B55] leading-relaxed">
          {broadcaster.isTracking
            ? 'Your location is live. Tap Untrack Me on Share to stop.'
            : sessions.length > 0
              ? `${sessions.length} active ${sessions.length === 1 ? 'traveler' : 'travelers'} in Tracking`
              : 'Speed units in km/h'}
        </div>
      </aside>

      {/* Mobile Compact Top App Bar (48px) */}
      <header className="md:hidden shrink-0 h-12 px-4 bg-[#F6F8F7]/95 backdrop-blur-md border-b border-black/[0.06] flex items-center justify-between z-30">
        <span className="font-display text-lg font-bold tracking-tight text-[#111C18] whitespace-nowrap shrink-0">
          PaceLine
        </span>
        <span className="text-xs font-medium text-[#4B5B55] whitespace-nowrap shrink-0">
          {broadcaster.isTracking
            ? 'Live sharing'
            : sessions.length > 0
              ? `${sessions.length} live`
              : 'km/h'}
        </span>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="h-full max-w-[1320px] mx-auto">
          {activeTab === 'share' && (
            <ShareTab
              name={broadcaster.name}
              onNameChange={broadcaster.setName}
              permissionState={broadcaster.permissionState}
              isStarting={broadcaster.isStarting}
              isStopping={broadcaster.isStopping}
              isTracking={broadcaster.isTracking}
              activeSession={myActiveSession}
              errorMessage={broadcaster.errorMessage}
              onStartTracking={handleStartTracking}
              onStopTracking={handleStopTracking}
            />
          )}

          {activeTab === 'tracking' && (
            <TrackingTab
              sessions={sessions}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
              isLoading={isLoading}
              endedNotice={endedNotice}
              onDismissEndedNotice={clearEndedNotice}
              onGoToShare={() => setActiveTab('share')}
            />
          )}

          {activeTab === 'about' && <AboutTab />}
        </div>
      </main>

      {/* Mobile Material You Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-[#EFF3F1]/95 backdrop-blur-md border-t border-black/[0.07] grid grid-cols-3 items-center z-40"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <span
                className={`px-4 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-[#CBECE3] text-[#06382E]' : 'text-[#4B5B55]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <span
                className={`text-[11px] leading-tight whitespace-nowrap shrink-0 ${
                  isActive ? 'font-semibold text-[#111C18]' : 'font-medium text-[#4B5B55]'
                }`}
              >
                {item.mobileLabel}
                {typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : ''}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
