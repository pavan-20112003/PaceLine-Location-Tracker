import { Gauge, Lock, Map, Wifi } from 'lucide-react';

export function AboutTab() {
  const steps = [
    {
      index: '01.',
      title: 'Enter your name and allow GPS',
      body: 'Open the Share tab, type your display name (for example, Pavan), and grant browser Location access.',
    },
    {
      index: '02.',
      title: 'Tap Track Me to go live',
      body: 'Your coordinates, route trail, current speed, and average speed in km/h stream immediately to the map.',
    },
    {
      index: '03.',
      title: 'Share with read-only viewers',
      body: 'Anyone who opens the app or your shared link can open Tracking, pick your name, and watch live with zero editing access.',
    },
    {
      index: '04.',
      title: 'Tap Untrack Me to finish',
      body: 'Ending your session immediately stops GPS sharing and removes your live marker and route trail from public view.',
    },
  ];

  return (
    <div className="max-w-3xl mx-auto py-2 sm:py-4 space-y-6">
      <section className="rounded-3xl bg-white p-6 sm:p-8 border border-black/[0.07] shadow-xs">
        <p className="text-xs font-medium text-[#0D6E5C]">About the app</p>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111C18] text-balance">
          PaceLine Live Location & Speed Tracker
        </h1>
        <p className="mt-3 text-sm sm:text-base text-[#4B5B55] leading-relaxed">
          PaceLine lets you broadcast your real-time location, breadcrumb route, current speed, and trip average speed in kilometers per hour on an open-source OpenStreetMap light vector map—without requiring viewers to sign in or letting anyone alter your trip.
        </p>
      </section>

      <section className="rounded-3xl bg-white p-6 sm:p-8 border border-black/[0.07] shadow-xs">
        <h2 className="font-display text-lg font-semibold text-[#111C18]">How live tracking works</h2>
        <div className="mt-4 divide-y divide-black/[0.06]">
          {steps.map((step) => (
            <div key={step.index} className="py-4 first:pt-1 last:pb-1 flex items-baseline gap-4">
              <span className="font-telemetry text-sm font-semibold text-[#0D6E5C] shrink-0">
                {step.index}
              </span>
              <div>
                <h3 className="font-display text-sm sm:text-base font-semibold text-[#111C18]">
                  {step.title}
                </h3>
                <p className="mt-1 text-sm text-[#4B5B55] leading-relaxed">{step.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-white p-6 border border-black/[0.07] shadow-xs">
          <div className="w-10 h-10 rounded-2xl bg-[#EFF3F1] text-[#0D6E5C] flex items-center justify-center">
            <Gauge className="w-5 h-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-[#111C18]">
            Speed & average calculation
          </h3>
          <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">
            Uses your device GPS velocity when available, smoothed with distance-over-time Haversine tracking and stationary jitter filtering. Average speed reflects your total trip distance divided by active tracking time.
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 border border-black/[0.07] shadow-xs">
          <div className="w-10 h-10 rounded-2xl bg-[#EFF3F1] text-[#0D6E5C] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-[#111C18]">
            Read-only browser lock
          </h3>
          <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">
            When you tap Track Me, the server binds your broadcast to an in-memory browser token. Viewers cannot pause, rename, or end someone else&apos;s active trip.
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 border border-black/[0.07] shadow-xs">
          <div className="w-10 h-10 rounded-2xl bg-[#EFF3F1] text-[#0D6E5C] flex items-center justify-center">
            <Wifi className="w-5 h-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-[#111C18]">
            Location & internet required
          </h3>
          <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">
            Keep device Location services and mobile data or Wi-Fi turned on while sharing. If your connection drops briefly, live updates resume automatically when back online.
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 border border-black/[0.07] shadow-xs">
          <div className="w-10 h-10 rounded-2xl bg-[#EFF3F1] text-[#0D6E5C] flex items-center justify-center">
            <Map className="w-5 h-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-[#111C18]">
            Open-source map &amp; privacy
          </h3>
          <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">
            Maps render open-source OpenStreetMap roads, footpaths, and street names with speed-colored route trails. Live coordinates and place names clear immediately when you tap Untrack Me.
          </p>
        </div>
      </section>
    </div>
  );
}
