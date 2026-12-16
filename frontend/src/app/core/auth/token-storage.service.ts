import { Injectable } from '@angular/core';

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

@Injectable({ providedIn: 'root' })
export class TokenStorageService {
  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  setTokens(accessToken: string, refreshToken: string): void {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }

  clearTokens(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    // Une déconnexion normale pendant une incarnation ne doit pas laisser
    // de session super-admin orpheline en stockage.
    localStorage.removeItem(IMPERSONATION_ORIGIN_KEY);
    localStorage.removeItem(IMPERSONATION_CONTEXT_KEY);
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
