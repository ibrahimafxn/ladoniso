import { Subject } from 'rxjs';
/** Bus du processus. Les identifiants restent côté serveur. */
export const schoolUpdates = new Subject<{
  ecoleId: string;
  eleves?: string[];
  sectionId?: string;
}>();
