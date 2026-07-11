import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface RequiredPolicy {
  id: string;
  type: string;
  version: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  required: boolean;
  checksum: string;
  effectiveAt: string;
  accepted: boolean;
}

export interface RequiredPoliciesResponse {
  allAccepted: boolean;
  required: RequiredPolicy[];
}

@Injectable({ providedIn: 'root' })
export class PoliciesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/policies`;

  requiredForMe() {
    return this.http.get<RequiredPoliciesResponse>(`${this.base}/required/me`);
  }

  accept(policyIds: string[], locale = 'fr') {
    return this.http.post<{ accepted: boolean; missing: string[] }>(`${this.base}/accept`, {
      policyIds,
      locale,
      source: 'web',
    });
  }
}
