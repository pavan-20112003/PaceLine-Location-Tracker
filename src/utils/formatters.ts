export function formatSpeed(kmh: number): string {
  if (!Number.isFinite(kmh) || kmh < 0) return '0.0';
  return kmh.toFixed(1);
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '0 m';
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(2)} km`;
}

export function formatElapsed(startedAt: number, now = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

export function formatUpdatedAgo(updatedAt: number, now = Date.now()): string {
  const sec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (sec < 3) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const mins = Math.floor(sec / 60);
  return `${mins}m ago`;
}
