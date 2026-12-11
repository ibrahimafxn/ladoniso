import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TypeResponsable } from './famille-api.service';

export interface ParentInvitationItem {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  createdAt: string;
  expiresAt: string;
  createdBy?: string;
}

export interface CreateInvitationResponse {
  success: boolean;
  message: string;
  token: string;
  invitationUrl: string;
  emailSent: boolean;
  invitation: {
    id: string;
    email: string;
    status: string;
  };
}

export interface ValidateInvitationResponse {
  email?: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  schoolCountry?: string | null;
  isGroupCode?: boolean;
  code?: string;
  firstName?: string;
  lastName?: string;
  message: string;
}

export interface GroupCodeResponse {
  success: boolean;
  code: string;
  token: string;
  invitationUrl: string;
  whatsappMessage: string;
  schoolName: string;
  schoolSlug: string;
}

export interface CampaignCommunication {
  mailStatus: { available: boolean | null; error: string | null; checkedAt: string | null };
  anneeScol: string;
  typesDemande: Array<'INSCRIPTION' | 'REINSCRIPTION'>;
  schoolName: string;
  schoolSlug: string;
  familyUrl: string;
  registrationUrl: string | null;
  whatsappMessage: string;
}
export interface CampaignEmailResult {
  mailStatus?: CampaignCommunication['mailStatus'];
  emailSent: boolean;
  accessUrl: string;
  accountExists: boolean;
  anneeScol: string;
}

export interface AcceptInvitationPayload {
  token?: string;
  code?: string;
  schoolSlug?: string;
  firstName: string;
  lastName: string;
  email: string;
  telephone: string;
  password: string;
  parentProfile: {
    qualite: TypeResponsable;
    telephone: string;
    adresse?: string;
    situationFamiliale?: string;
    autoriteParentale: boolean;
  };
}

export interface AcceptInvitationResponse {
  success: boolean;
  message: string;
  schoolSlug?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

@Injectable({ providedIn: 'root' })
export class InvitationsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/invitations`;

  createInvitation(
    schoolId: string,
    email: string,
    firstName?: string,
    lastName?: string,
  ): Observable<CreateInvitationResponse> {
    return this.http.post<CreateInvitationResponse>(`${this.base}/create`, {
      schoolId,
      email,
      firstName,
      lastName,
    });
  }

  campaignCommunication(schoolId: string, typeDemande?: 'INSCRIPTION' | 'REINSCRIPTION') {
    return this.http.get<CampaignCommunication>(
      `${this.base}/school/${encodeURIComponent(schoolId)}/campaign-communication`,
      {
        params: typeDemande ? { typeDemande } : {},
      },
    );
  }
  sendCampaignEmail(
    schoolId: string,
    email: string,
    typeDemande?: 'INSCRIPTION' | 'REINSCRIPTION',
    firstName?: string,
    lastName?: string,
  ) {
    return this.http.post<CampaignEmailResult>(
      `${this.base}/school/${encodeURIComponent(schoolId)}/campaign-email`,
      { email, typeDemande, firstName, lastName },
    );
  }

  getGroupCode(schoolId: string): Observable<GroupCodeResponse> {
    return this.http.get<GroupCodeResponse>(
      `${this.base}/school/${encodeURIComponent(schoolId)}/group-code`,
    );
  }

  validateToken(tokenOrCode: string, schoolSlug?: string): Observable<ValidateInvitationResponse> {
    return this.http.post<ValidateInvitationResponse>(`${this.base}/validate`, {
      token: tokenOrCode,
      code: tokenOrCode,
      schoolSlug,
    });
  }

  acceptInvitation(payload: AcceptInvitationPayload): Observable<AcceptInvitationResponse> {
    return this.http.post<AcceptInvitationResponse>(`${this.base}/accept`, payload);
  }

  revokeInvitation(id: string): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(`${this.base}/revoke/${id}`, {});
  }

  listInvitations(
    schoolId: string,
    status?: string,
  ): Observable<{ success: boolean; count: number; invitations: ParentInvitationItem[] }> {
    let params = new HttpParams();
    if (status) {
      params = params.set('status', status);
    }
    return this.http.get<{
      success: boolean;
      count: number;
      invitations: ParentInvitationItem[];
    }>(`${this.base}/school/${encodeURIComponent(schoolId)}`, { params });
  }
}
