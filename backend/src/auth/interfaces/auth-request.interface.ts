export interface RequestUser {
  planningActif?: boolean;
  pointageActif?: boolean;
  userId: string;
  email?: string;
  prenom?: string | null;
  nom?: string | null;
  roles: string[];
  mfaVerified?: boolean;
  /**
   * Régime figé à l'émission du jeton. Absent sur les jetons émis avant le
   * 19/08/2026 : le garde retombe alors sur les rôles.
   */
  mfaRequired?: boolean;
  mfaSetupRequired?: boolean;
  mustChangePassword?: boolean;
  ecoleId?: string;
  ecoleSlug?: string | null;
  scopeIepp?: string | null;
  scopeRegion?: string | null;
  institutionalProfileCode?: string | null;
  isDemo?: boolean;
  impersonated?: boolean;
  impersonationSessionId?: string | null;
  impersonatedByUserId?: string | null;
  impersonatedByEmail?: string | null;
  impersonatedByRoles?: string[];
  /** JTI/exp du token d'accès présenté — permet au logout de le révoquer. */
  tokenJti?: string | null;
  tokenExp?: number | null;
}

export interface AuthRequest {
  user: RequestUser;
  ip?: string;
  headers: Record<string, string | undefined>;
}
