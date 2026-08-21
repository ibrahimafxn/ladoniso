interface CapacitorGlobal {
  getPlatform?: () => string;
  isNativePlatform?: () => boolean;
  platform?: string;
}

function capacitorGlobal(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  return (window as typeof window & { Capacitor?: CapacitorGlobal }).Capacitor ?? null;
}

export function isNativePlatform(): boolean {
  const capacitor = capacitorGlobal();
  if (!capacitor) return false;
  if (typeof capacitor.isNativePlatform === 'function') {
    return capacitor.isNativePlatform();
  }
  const platform =
    typeof capacitor.getPlatform === 'function' ? capacitor.getPlatform() : capacitor.platform;
  return platform === 'android' || platform === 'ios';
}
