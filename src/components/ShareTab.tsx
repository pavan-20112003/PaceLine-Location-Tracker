import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, MapPin, Navigation, ShieldCheck, Square } from 'lucide-react';
import type { GeoPermissionState } from '../hooks/useBroadcaster';
import type { PublicTrackerSession } from '../types/tracking';
import { formatDistance, formatElapsed, formatSpeed } from '../utils/formatters';
import { getSpeedColorInfo } from '../utils/speedColor';
import { LiveMap } from './LiveMap';

interface ShareTabProps {
  name: string;
  onNameChange: (value: string) => void;
  permissionState: GeoPermissionState;
  isStarting: boolean;
  isStopping: boolean;
  isTracking: boolean;
  activeSession: PublicTrackerSession | null;
  errorMessage: string | null;
  onStartTracking: () => Promise<void>;
  onStopTracking: () => Promise<void>;
}

export function ShareTab({
  name,
  onNameChange,
  permissionState,
  isStarting,
  isStopping,
  isTracking,
  activeSession,
  errorMessage,
  onStartTracking,
  onStopTracking,
}: ShareTabProps) {
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isTracking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isTracking]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void onStartTracking();
  };

  const handleCopyLink = async () => {
    if (!activeSession) return;
    const url = `${window.location.origin}/?track=${encodeURIComponent(activeSession.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  if (isTracking && activeSession) {
    const currentSpeedStyle = getSpeedColorInfo(activeSession.currentSpeedKmh);
    const avgSpeedStyle = getSpeedColorInfo(activeSession.avgSpeedKmh);

    return (
      <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
        <div className="lg:col-span-8 flex flex-col">
          <LiveMap session={activeSession} />
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between gap-4">
          <section className="rounded-3xl bg-white p-5 sm:p-6 border border-black/[0.07] shadow-xs space-y-5">
            <div>
              <p className="text-xs font-medium text-[#0D6E5C]">Broadcasting live</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#111C18] truncate">
                {activeSession.name}
              </h2>
              <p className="mt-1 text-xs text-[#4B5B55] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />
                <span className="truncate">
                  {activeSession.placeName || 'Locating street & area name...'}
                </span>
              </p>
              <p className="mt-1 text-xs text-[#4B5B55]">
                {formatDistance(activeSession.totalDistanceKm)}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                {formatElapsed(activeSession.startedAt, now)} elapsed
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                Viewers read-only
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className={`rounded-2xl p-4 transition-colors ${currentSpeedStyle.surfaceBg}`}>
                <div className="flex items-center justify-between gap-1">
                  <p className={`text-xs font-medium ${currentSpeedStyle.textColor}`}>Current speed</p>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span
                    className="font-telemetry text-3xl font-bold"
                    style={{ color: currentSpeedStyle.hex }}
                  >
                    {formatSpeed(activeSession.currentSpeedKmh)}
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
                    {formatSpeed(activeSession.avgSpeedKmh)}
                  </span>
                  <span className={`text-xs font-medium ${avgSpeedStyle.textColor}`}>km/h</span>
                </div>
                <p className={`mt-1 text-[11px] font-medium ${avgSpeedStyle.textColor}`}>
                  Trip average
                </p>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#CBECE3] text-[#06382E] font-medium text-sm flex items-center justify-center gap-2 hover:bg-[#bce5da] active:scale-[0.98] transition-all cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                <span className="whitespace-nowrap shrink-0">
                  {copied ? 'Share link copied' : 'Copy share link'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void onStopTracking()}
                disabled={isStopping}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#B3261E] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#9c2019] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current shrink-0" />
                <span className="whitespace-nowrap shrink-0">
                  {isStopping ? 'Stopping...' : 'Untrack Me'}
                </span>
              </button>
            </div>
          </section>

          <p className="px-2 text-xs text-[#4B5B55] leading-relaxed">
            Anyone opening your link or selecting your name in Tracking sees your live location, street name, and color-coded speed in read-only mode until you tap Untrack Me.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
      <div className="lg:col-span-5 flex flex-col justify-center">
        <section className="rounded-3xl bg-white p-6 sm:p-8 border border-black/[0.07] shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-[#CBECE3] text-[#06382E] flex items-center justify-center">
            <Navigation className="w-6 h-6" />
          </div>

          <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111C18] text-balance">
            Share your live speed and route
          </h1>
          <p className="mt-2 text-sm text-[#4B5B55] leading-relaxed">
            Enter your name, allow device location access, and tap Track Me. Viewers can watch your live trip without editing anything.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="broadcaster-name" className="block text-xs font-medium text-[#4B5B55] mb-2">
                Your display name
              </label>
              <input
                id="broadcaster-name"
                type="text"
                maxLength={32}
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="e.g. Pavan"
                autoComplete="name"
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#EFF3F1] text-[#111C18] placeholder:text-[#6B7C75] text-base border border-transparent focus:border-[#0D6E5C] focus:bg-white focus:outline-none transition-colors"
              />
            </div>

            <div className="rounded-2xl bg-[#F6F8F7] p-4 space-y-2.5 border border-black/[0.05]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#0D6E5C] mt-0.5 shrink-0" />
                <p className="text-xs text-[#4B5B55] leading-relaxed">
                  {permissionState === 'granted'
                    ? 'Location access is ready. Keep device Location and internet turned on while travelling.'
                    : permissionState === 'denied'
                      ? 'Location permission is blocked in this browser. Enable Location access to share your route.'
                      : 'Your browser will ask for Location permission when you tap Track Me.'}
                </p>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0D6E5C] mt-0.5 shrink-0" />
                <p className="text-xs text-[#4B5B55] leading-relaxed">
                  Protected by a browser session lock so only you can stop or update your broadcast.
                </p>
              </div>
            </div>

            {errorMessage && (
              <div role="alert" className="rounded-2xl bg-[#F9DEDC] text-[#410E0B] px-4 py-3 text-xs font-medium leading-relaxed">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isStarting || permissionState === 'unsupported'}
              className="w-full min-h-[50px] px-6 py-3.5 rounded-full bg-[#0D6E5C] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#0b5c4d] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              <Navigation className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap shrink-0">
                {isStarting ? 'Acquiring GPS signal...' : 'Track Me'}
              </span>
            </button>
          </form>
        </section>
      </div>

      <div className="lg:col-span-7 flex flex-col">
        <LiveMap
          session={null}
          emptyTitle="Ready to broadcast"
          emptySubtitle="Your live map marker, street name, speed-colored route trail, and km/h speed will stream here once you tap Track Me."
        />
      </div>
    </div>
  );
}
