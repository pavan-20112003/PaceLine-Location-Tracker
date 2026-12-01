import { useEffect, useState } from 'react';
import { Eye, MapPin, Navigation, Radio } from 'lucide-react';
import type { PublicTrackerSession } from '../types/tracking';
import { formatDistance, formatElapsed, formatSpeed, formatUpdatedAgo } from '../utils/formatters';
import { getSpeedColorInfo } from '../utils/speedColor';
import { LiveMap } from './LiveMap';

interface TrackingTabProps {
  sessions: PublicTrackerSession[];
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  isLoading: boolean;
  endedNotice: { sessionId: string; name: string; endedAt: number } | null;
  onDismissEndedNotice: () => void;
  onGoToShare: () => void;
}

export function TrackingTab({
  sessions,
  selectedSessionId,
  onSelectSession,
  isLoading,
  endedNotice,
  onDismissEndedNotice,
  onGoToShare,
}: TrackingTabProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedSession =
    sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null;

  if (!isLoading && sessions.length === 0) {
    return (
      <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-center">
          <section className="rounded-3xl bg-white p-6 sm:p-8 border border-black/[0.07] shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-[#EFF3F1] text-[#0D6E5C] flex items-center justify-center">
              <Radio className="w-6 h-6" />
            </div>

            <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-[#111C18]">
              {endedNotice ? `${endedNotice.name} ended live tracking` : 'No active travelers right now'}
            </h2>
            <p className="mt-2 text-sm text-[#4B5B55] leading-relaxed">
              {endedNotice
                ? 'The broadcaster tapped Untrack Me. Their live route and speed feed have been cleared.'
                : 'When someone enters their name and taps Track Me, they appear here automatically so you can watch their live map location and speed.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onDismissEndedNotice();
                  onGoToShare();
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#0D6E5C] text-white text-sm font-semibold flex items-center gap-2 hover:bg-[#0b5c4d] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Navigation className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap shrink-0">Share my location</span>
              </button>
              {endedNotice && (
                <button
                  type="button"
                  onClick={onDismissEndedNotice}
                  className="min-h-[44px] px-4 py-2.5 rounded-full bg-[#EFF3F1] text-[#111C18] text-sm font-medium hover:bg-[#E7ECEA] transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </section>
        </div>

        <div className="lg:col-span-7 flex flex-col">
          <LiveMap
            session={null}
            emptyTitle="Map standing by"
            emptySubtitle="Live traveler markers, street names, and speed-colored trails appear automatically without refreshing."
          />
        </div>
      </div>
    );
  }

  const currentSpeedStyle = selectedSession
    ? getSpeedColorInfo(selectedSession.currentSpeedKmh)
    : null;
  const avgSpeedStyle = selectedSession
    ? getSpeedColorInfo(selectedSession.avgSpeedKmh)
    : null;

  return (
    <div className="h-full flex flex-col gap-4">
      {sessions.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 shrink-0">
          {sessions.map((item) => {
            const isActive = selectedSession?.id === item.id;
            const itemSpeedStyle = getSpeedColorInfo(item.currentSpeedKmh);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSession(item.id)}
                className={`min-h-[44px] px-4 py-2 rounded-2xl text-sm font-medium transition-all flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#CBECE3] text-[#06382E]'
                    : 'bg-white text-[#4B5B55] border border-black/[0.07] hover:bg-[#EFF3F1] hover:text-[#111C18]'
                }`}
              >
                <span className="font-semibold">{item.name}</span>
                <span
                  className="font-telemetry text-xs font-semibold"
                  style={{ color: itemSpeedStyle.hex }}
                >
                  {formatSpeed(item.currentSpeedKmh)} km/h
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
        <div className="lg:col-span-8 flex flex-col">
          <LiveMap session={selectedSession} />
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between gap-4">
          {selectedSession && currentSpeedStyle && avgSpeedStyle ? (
            <section className="rounded-3xl bg-white p-5 sm:p-6 border border-black/[0.07] shadow-xs space-y-5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#4B5B55]">
                  <Eye className="w-3.5 h-3.5 text-[#0D6E5C]" />
                  <span>Read-only live view</span>
                </div>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#111C18] truncate">
                  {selectedSession.name}
                </h2>
                <p className="mt-1 text-xs text-[#4B5B55] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />
                  <span className="truncate">
                    {selectedSession.placeName || 'Locating street & area name...'}
                  </span>
                </p>
                <p className="mt-1 text-xs text-[#4B5B55]">
                  {formatUpdatedAgo(selectedSession.updatedAt, now)}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {formatDistance(selectedSession.totalDistanceKm)}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {formatElapsed(selectedSession.startedAt, now)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-2xl p-4 transition-colors ${currentSpeedStyle.surfaceBg}`}>
                  <p className={`text-xs font-medium ${currentSpeedStyle.textColor}`}>Current speed</p>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span
                      className="font-telemetry text-3xl font-bold"
                      style={{ color: currentSpeedStyle.hex }}
                    >
                      {formatSpeed(selectedSession.currentSpeedKmh)}
                    </span>
                    <span className={`text-xs font-medium ${currentSpeedStyle.textColor}`}>km/h</span>
                  </div>
                  <p className={`mt-1 text-[11px] font-medium ${currentSpeedStyle.textColor}`}>
                    {currentSpeedStyle.label}
                  </p>
                </div>

                <div className={`rounded-2xl p-4 transition-colors ${avgSpeedStyle.surfaceBg}`}>
                  <p className={`text-xs font-medium ${avgSpeedStyle.textColor}`}>Average speed</p>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span
                      className="font-telemetry text-3xl font-bold"
                      style={{ color: avgSpeedStyle.hex }}
                    >
                      {formatSpeed(selectedSession.avgSpeedKmh)}
                    </span>
                    <span className={`text-xs font-medium ${avgSpeedStyle.textColor}`}>km/h</span>
                  </div>
                  <p className={`mt-1 text-[11px] font-medium ${avgSpeedStyle.textColor}`}>
                    Trip average
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#4B5B55] leading-relaxed pt-1 border-t border-black/[0.06]">
                Only {selectedSession.name} can modify or stop this broadcast. Live speed, street name, and colored route trail update automatically.
              </p>
            </section>
          ) : (
            <section className="rounded-3xl bg-white p-6 border border-black/[0.07] shadow-xs">
              <p className="text-sm text-[#4B5B55]">Connecting to live feed...</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
