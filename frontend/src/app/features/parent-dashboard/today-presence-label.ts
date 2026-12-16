import type { ParentSummary, TodayPresenceStatus } from '../../core/services/parent-api.service';

const LABELS: Record<TodayPresenceStatus, string> = {
  present: 'parentDashboard.presentAujourdhui',
  absent: 'parentDashboard.absentAujourdhui',
  justifie: 'parentDashboard.absenceJustifiee',
  cantine: 'parentDashboard.presenceCantine',
  unknown: 'parentDashboard.pasEncorePointe',
};

/** L'absence d'une autre séance conserve la priorité donnée par le résumé serveur. */
export function todayPresenceLabelKey(summary?: ParentSummary | null): string {
  const today = summary?.todayPresence;
  if (
    today?.status === 'present' &&
    today.records?.some((r) => r.statut === 'present' && r.enRetard)
  ) {
    return 'presences.enRetard';
  }
  return LABELS[today?.status ?? 'unknown'];
}
