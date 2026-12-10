import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface EnrollResponse {
  otpauthUrl: string;
  manualKey: string;
}

/**
 * État du second facteur. `mandatory` et `canChoose` ne se déduisent pas du
 * JWT : c'est le backend qui tranche, à partir des rôles, si la MFA est
 * imposée ou laissée au choix du titulaire.
 */
export interface MfaStatus {
  /** Un secret TOTP est actif sur le compte. */
  enabled: boolean;
  /** Le rôle impose la MFA — la case doit être verrouillée. */
  mandatory: boolean;
  /** Le titulaire peut activer ou désactiver lui-même. */
  canChoose: boolean;
  /** MFA active ET désactivable — conditionne l'affichage du champ de code. */
  canDisable: boolean;
}

@Injectable({ providedIn: 'root' })
export class MfaApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/auth`;

  enroll() {
    return this.http.post<EnrollResponse>(`${this.base}/mfa/enroll`, {});
  }

  activate(code: string) {
    return this.http.post<{ activated: true; recoveryCodes: string[] }>(
      `${this.base}/mfa/activate`,
      { code },
    );
  }

  regenerateRecoveryCodes(code: string) {
    return this.http.post<{ recoveryCodes: string[] }>(`${this.base}/mfa/recovery-codes`, { code });
  }

  status() {
    return this.http.get<MfaStatus>(`${this.base}/mfa/status`);
  }

  /** Le code TOTP courant vaut ré-authentification forte — cf. backend. */
  disable(code: string) {
    return this.http.post<{ disabled: true }>(`${this.base}/mfa/disable`, { code });
  }
}
