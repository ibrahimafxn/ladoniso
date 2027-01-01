import { RequireRecentAuth } from './session-policy';
import {
  Controller,
  Header,
  Get,
  Post,
  Patch,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { MfaVerifyDto } from './dto/mfa-verify.dto';
import { MfaDisableDto } from './dto/mfa-disable.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ImpersonateDto } from './dto/impersonate.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { MfaGuard } from './guards/mfa.guard';
import { Roles } from './decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';
import type { AuthRequest } from './interfaces/auth-request.interface';
import { AllowPendingAuth } from './session-policy';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly audit: AdminAuditService,
  ) {}

  /**
   * POST /register — créer un compte (ADMIN/DIRECTEUR d'école, ou SUPER_ADMIN
   * éditeur). L'autorisation fine (école forcée, rôles attribuables) est
   * appliquée côté service — cf. `AuthService.register` (SEC-FIX).
   */
  @Post('register')
  @UseGuards(JwtAuthGuard, MfaGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  register(@Body() dto: RegisterDto, @Request() req: AuthRequest) {
    return this.authService.register(dto, {
      roles: req.user.roles ?? [],
      ecoleId: req.user.ecoleId ?? null,
    });
  }

  /**
   * POST /login — protégé par le throttler nommé « login » (5 tentatives
   * par IP par minute) en plus du global. Renvoie HTTP 429 au-delà.
   * Cf. SEC-10.
   */
  @Post('login')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto, @Request() req: ExpressRequest) {
    return this.authService.login(dto, this.contexteRequete(req));
  }

  /**
   * IP et User-Agent de la requête, pour la traçabilité des évènements
   * d'authentification. L'IP réelle est derrière le reverse proxy :
   * `x-forwarded-for` prime sur `req.ip`.
   */
  private contexteRequete(req: ExpressRequest): {
    ip: string | null;
    userAgent: string | null;
  } {
    const xff = req.headers['x-forwarded-for'];
    const premier = Array.isArray(xff)
      ? xff[0]
      : typeof xff === 'string'
        ? xff.split(',')[0]?.trim()
        : null;
    return {
      ip: premier ?? req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string) ?? null,
    };
  }

  /**
   * POST /refresh — throttle modéré (20/min/IP) : un rafraîchissement
   * légitime ne consomme qu'un appel toutes les 5-15 min.
   */
  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  /** POST /logout — pas de throttle (route bénigne, déjà JWT-gated). */
  @Post('logout')
  @AllowPendingAuth('logout')
  @SkipThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  logout(@Body() dto: RefreshTokenDto, @Request() req: AuthRequest) {
    return this.authService.logout(
      dto.refresh_token,
      {
        jti: req.user.tokenJti ?? null,
        exp: req.user.tokenExp ?? null,
      },
      {
        userId: req.user.userId ?? null,
        email: req.user.email ?? null,
        ecoleId: req.user.ecoleId ?? null,
        roles: req.user.roles ?? [],
      },
      this.contexteRequete(req as unknown as ExpressRequest),
    );
  }

  @Get('me/contact')
  @UseGuards(JwtAuthGuard)
  contact(@Request() req: AuthRequest) {
    return this.authService.contact(req.user.userId);
  }

  /** PATCH /me — mettre à jour le profil (telephone, smsOptIn) */
  @Patch('me')
  @UseGuards(JwtAuthGuard)
  updateMe(
    @Request() req: AuthRequest,
    @Body() body: { telephone?: string; smsOptIn?: boolean; whatsappOptIn?: boolean },
  ) {
    return this.authService.updateMe(req.user.userId, body);
  }

  /**
   * POST /change-password — self-service. Sert aussi bien au changement
   * volontaire qu'à la réinitialisation obligatoire imposée à la 1ère
   * connexion (`mustChangePassword`) : cf. AuthService.changePassword.
   * Throttle « login » : le mot de passe actuel est un secret brute-forçable.
   */
  @Post('change-password')
  @AllowPendingAuth('password')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @Request() req: AuthRequest,
  ) {
    const result = await this.authService.changePassword(req.user.userId, dto, {
      mfaVerified: req.user.mfaVerified ?? false,
    });
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'AUTH.PASSWORD_CHANGE',
      targetId: req.user.userId,
    });
    return result;
  }

  /**
   * POST /impersonate/:ecoleId — un SUPER_ADMIN entre dans un établissement
   * avec les droits de son administrateur réel, sans ressaisir de mot de
   * passe. Token court (1h), journalisé (SCHOOL.IMPERSONATE).
   */
  @Post('impersonate/:ecoleId')
  @RequireRecentAuth()
  @UseGuards(JwtAuthGuard, MfaGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async impersonate(
    @Param('ecoleId') ecoleId: string,
    @Body() dto: ImpersonateDto,
    @Request() req: ExpressRequest,
  ) {
    const user = (
      req as ExpressRequest & {
        user?: {
          sub?: string;
          userId?: string;
          email?: string;
          roles?: string[];
          realm_access?: { roles?: string[] };
        };
      }
    ).user;
    const result = await this.authService.impersonateEcoleAdmin(ecoleId, {
      userId: user?.sub ?? user?.userId ?? 'unknown',
      email: user?.email ?? 'anonyme@inconnu',
      roles: user?.realm_access?.roles ?? user?.roles ?? [],
      readOnly: dto.readOnly ?? true,
    });
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.IMPERSONATE',
      targetId: ecoleId,
      targetLabel: result.ecole.nom,
      metadata: {
        adminEmail: result.adminUser.email,
        adminUserId: result.adminUser.id,
        impersonationSessionId: result.impersonationSessionId,
        motif: dto.motif,
        readOnly: dto.readOnly ?? true,
      },
    });
    return result;
  }

  /**
   * POST /revoke-all/:userId — révoque tous les refresh tokens d'un user
   * (compromission, licenciement, désactivation). Réservé SUPER_ADMIN.
   */
  @Post('revoke-all/:userId')
  @UseGuards(JwtAuthGuard, MfaGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeAll(
    @Param('userId') userId: string,
    @Request()
    req: ExpressRequest & { user: { roles?: string[]; ecoleId?: string } },
  ) {
    await this.authService.revokeAllForUser(userId, {
      roles: req.user.roles ?? [],
      ecoleId: req.user.ecoleId ?? null,
    });
    await this.audit.log({
      ...auditContext(req),
      action: 'USER.REVOKE_TOKENS',
      targetId: userId,
    });
  }

  /**
   * POST /mfa/verify — strict (5/min/IP) car brute force d'un code TOTP
   * à 6 chiffres = 10⁶ valeurs ; sans rate-limit le second facteur est
   * cassable en quelques minutes.
   */
  @Post('mfa/verify')
  @AllowPendingAuth('mfa')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async verifyMfa(@Body() dto: MfaVerifyDto, @Request() req: AuthRequest) {
    const result = await this.authService.verifyMfaForUser(
      req.user.userId,
      dto,
    );
    if (dto.recovery_code)
      await this.audit.log({
        ...auditContext(req as unknown as ExpressRequest),
        action: 'AUTH.MFA_RECOVERY_USE',
        targetId: req.user.userId,
      });
    return result;
  }

  /**
   * POST /mfa/enroll — SEC-08 étape 1/2. Génère un secret + QR (otpauthUrl).
   * Le secret n'est validé que par /mfa/activate.
   */
  @Header('Cache-Control', 'no-store')
  @Post('mfa/enroll')
  @AllowPendingAuth('mfa-setup')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async enrollMfa(@Request() req: AuthRequest) {
    const result = await this.authService.enrollMfa(req.user.userId);
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'AUTH.MFA_ENROLL',
      targetId: req.user.userId,
    });
    return result;
  }

  /**
   * POST /mfa/activate — SEC-08 étape 2/2. Valide le code TOTP et fige
   * le secret. Throttle pour empêcher le brute-force du setup.
   */
  @Header('Cache-Control', 'no-store')
  @Post('mfa/activate')
  @AllowPendingAuth('mfa-setup')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async activateMfa(@Body() body: MfaDisableDto, @Request() req: AuthRequest) {
    const result = await this.authService.activateMfa(
      req.user.userId,
      body.code,
    );
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'AUTH.MFA_ACTIVATE',
      targetId: req.user.userId,
    });
    return result;
  }

  /**
   * POST /mfa/recovery-codes — nouveaux secours après preuve TOTP.
   * Les anciens secours sont annulés ; aucune clé n'est incluse dans l'audit.
   */
  @Header('Cache-Control', 'no-store')
  @Post('mfa/recovery-codes')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, MfaGuard)
  @HttpCode(HttpStatus.OK)
  async regenerateRecoveryCodes(
    @Body() body: MfaDisableDto,
    @Request() req: AuthRequest,
  ) {
    const result = await this.authService.regenerateMfaRecoveryCodes(
      req.user.userId,
      body.code,
    );
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'AUTH.MFA_RECOVERY_REGENERATE',
      targetId: req.user.userId,
    });
    return result;
  }

  @Get('mfa/status')
  @AllowPendingAuth('mfa')
  @UseGuards(JwtAuthGuard)
  getMfaStatus(@Request() req: AuthRequest) {
    return this.authService.getMfaStatus(req.user.userId);
  }

  /**
   * POST /mfa/disable — retire le second facteur (rôles où la MFA est
   * facultative uniquement). Throttlé comme /mfa/activate : la route consomme
   * un code TOTP, elle est donc brute-forçable — et l'enjeu ici est la
   * SUPPRESSION d'une protection.
   */
  @Post('mfa/disable')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async disableMfa(@Body() dto: MfaDisableDto, @Request() req: AuthRequest) {
    const result = await this.authService.disableMfa(req.user.userId, dto.code);
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'AUTH.MFA_DISABLE',
      targetId: req.user.userId,
    });
    return result;
  }
}
