import { schoolSpace } from '../auth/school-space';
import type { OfflineSummary } from './offline-db.service';
import { HttpContextToken } from '@angular/common/http';

/** A replay must keep its author, including across token refreshes. */
export const OFFLINE_REQUEST_SUMMARY = new HttpContextToken<Partial<OfflineSummary> | null>(
  () => null,
);

export const OFFLINE_REQUEST_SCOPE = new HttpContextToken<string | null>(() => null);

export function offlineSessionScope(token: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
    if (!payload.sub || !payload.ecole_id) return null;
    return JSON.stringify([
      payload.sub,
      payload.ecole_id,
      payload.impersonation_session_id ?? null,
      ...(schoolSpace(payload) ? [schoolSpace(payload)] : []),
    ]);
  } catch {
    return null;
  }
}

export function newOfflineOperationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
