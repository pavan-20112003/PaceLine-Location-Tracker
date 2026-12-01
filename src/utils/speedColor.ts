export interface SpeedColorInfo {
  label: string;
  hex: string;
  surfaceBg: string;
  textColor: string;
  ringColor: string;
}

export function getSpeedColorInfo(kmh: number): SpeedColorInfo {
  const safe = Number.isFinite(kmh) && kmh > 0 ? kmh : 0;

  if (safe < 2) {
    return {
      label: 'Stationary',
      hex: '#5C6B66',
      surfaceBg: 'bg-[#EFF3F1]',
      textColor: 'text-[#3A4A44]',
      ringColor: '#5C6B66',
    };
  }
  if (safe < 15) {
    return {
      label: 'Slow / Walking',
      hex: '#0D6E5C',
      surfaceBg: 'bg-[#CBECE3]',
      textColor: 'text-[#06382E]',
      ringColor: '#0D6E5C',
    };
  }
  if (safe < 45) {
    return {
      label: 'Cruising',
      hex: '#1D4ED8',
      surfaceBg: 'bg-[#DBEAFE]',
      textColor: 'text-[#1E3A8A]',
      ringColor: '#1D4ED8',
    };
  }
  if (safe < 80) {
    return {
      label: 'Fast',
      hex: '#D97706',
      surfaceBg: 'bg-[#FEF3C7]',
      textColor: 'text-[#78350F]',
      ringColor: '#D97706',
    };
  }
  return {
    label: 'High speed',
    hex: '#DC2626',
    surfaceBg: 'bg-[#FEE2E2]',
    textColor: 'text-[#7F1D1D]',
    ringColor: '#DC2626',
  };
}
