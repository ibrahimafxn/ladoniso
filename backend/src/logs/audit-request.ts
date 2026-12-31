import { AsyncLocalStorage } from 'node:async_hooks';
import type { ActionLog } from './journal-acces.schema';

// Local à une seule souscription HTTP, y compris si plusieurs requêtes
// du même compte s’exécutent en parallèle.
export const auditRequest = new AsyncLocalStorage<{
  ecoleId: string;
  userId: string;
  actions: Set<ActionLog>;
}>();

export function markDomainLog(
  action: ActionLog,
  ctx: { ecoleId: string; userId: string },
) {
  const request = auditRequest.getStore();
  if (
    request &&
    request.ecoleId === String(ctx.ecoleId) &&
    request.userId === String(ctx.userId)
  ) {
    request.actions.add(action);
  }
}
