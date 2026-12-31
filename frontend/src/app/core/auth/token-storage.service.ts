import { Injectable } from '@angular/core';
import { Subject, filter, fromEvent, merge } from 'rxjs';
import { jwtDecode } from 'jwt-decode';

const ACCESS_TOKEN_KEY = 'ent_access_token';
const REFRESH_TOKEN_KEY = 'ent_refresh_token';
const IMPERSONATION_ORIGIN_KEY = 'ent_impersonation_origin';
const IMPERSONATION_CONTEXT_KEY = 'ent_impersonation_context';

export interface ImpersonationContext {
  schoolId: string;
  schoolName: string;
}

interface ImpersonationOrigin {
  access: string;
  refresh: string;
}

// Un renouvellement ordinaire ne doit pas interrompre une saisie dans un autre onglet.
export function accessContext(token: string | null): string | null {
  if (!token) return null;
  try {
    const claims = jwtDecode<Record<string, unknown>>(token);
    if (!claims['sub']) return null;
    return JSON.stringify([
      claims['sub'],
      claims['ecole_id'],
      claims['impersonation_session_id'],
      claims['realm_access'],
      claims['impersonation_read_only'],
      claims['mfa_required'],
      claims['mfa_verified'],
      claims['mfa_setup_required'],
      claims['must_change_password'],
    ]);
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class TokenStorageService {
  private readonly localChange = new Subject<void>();
  readonly externalSessionChanges$ = fromEvent<StorageEvent>(window, 'storage').pipe(
    filter((event) => event.storageArea === null || event.storageArea === localStorage),
    filter((event) => event.key === ACCESS_TOKEN_KEY || event.key === null),
    filter((event) => {
      const previous = accessContext(event.oldValue);
      return !previous || previous !== accessContext(event.newValue);
    }),
  );
  readonly sessionChanges$ = merge(this.localChange, this.externalSessionChanges$);

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  setTokens(accessToken: string, refreshToken: string): void {
    const previous = this.getAccessToken();
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    if (!previous || accessContext(previous) !== accessContext(accessToken)) {
      this.localChange.next();
    }
  }

  clearTokens(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    // Une déconnexion normale pendant une incarnation ne doit pas laisser
    // de session super-admin orpheline en stockage.
    localStorage.removeItem(IMPERSONATION_ORIGIN_KEY);
    localStorage.removeItem(IMPERSONATION_CONTEXT_KEY);
    this.localChange.next();
    // Supprimer les données familiales sur les appareils partagés.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && /^(parent-summary|aide-maison|parent-selected-child):/.test(key)) {
        localStorage.removeItem(key);
      }
    }
  }

  hasAccessToken(): boolean {
    return !!this.getAccessToken();
  }

  /**
   * Sauvegarde la session super-admin courante avant de basculer sur un
   * token d'incarnation, pour pouvoir y revenir en un clic.
   */
  beginImpersonation(context: ImpersonationContext): void {
    const access = this.getAccessToken();
    const refresh = this.getRefreshToken();
    if (access && refresh) {
      const origin: ImpersonationOrigin = { access, refresh };
      localStorage.setItem(IMPERSONATION_ORIGIN_KEY, JSON.stringify(origin));
    }
    localStorage.setItem(IMPERSONATION_CONTEXT_KEY, JSON.stringify(context));
  }

  getImpersonationContext(): ImpersonationContext | null {
    const raw = localStorage.getItem(IMPERSONATION_CONTEXT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ImpersonationContext;
    } catch {
      return null;
    }
  }

  /** Efface le contexte d'incarnation et restitue la session d'origine. */
  endImpersonation(): ImpersonationOrigin | null {
    const raw = localStorage.getItem(IMPERSONATION_ORIGIN_KEY);
    localStorage.removeItem(IMPERSONATION_ORIGIN_KEY);
    localStorage.removeItem(IMPERSONATION_CONTEXT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ImpersonationOrigin;
    } catch {
      return null;
    }
  }
}
