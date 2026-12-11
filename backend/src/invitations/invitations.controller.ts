import {
  CampaignCommunicationQueryDto,
  SendCampaignEmailDto,
} from './dto/campaign-communication.dto';
import { Throttle } from '@nestjs/throttler';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';
import type { Request as ExpressRequest } from 'express';
import {
  Controller,
  Post,
  Get,
  Body,
  ForbiddenException,
  Query,
  Param,
  Req,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import { InvitationsService } from './invitations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { AcceptParentInvitationDto } from './dto/accept-parent-invitation.dto';

@Controller('api/v1/invitations')
export class InvitationsController {
  constructor(
    private readonly invitationsService: InvitationsService,
    private readonly audit: AdminAuditService,
  ) {}

  /**
   * Créer une invitation pour un parent (protégé pour directeurs/admins)
   */
  @Post('create')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  @HttpCode(201)
  async createInvitation(
    @Body()
    body: {
      schoolId: string;
      email: string;
      firstName?: string;
      lastName?: string;
    },
    @Req() req: AuthRequest,
  ) {
    const user = req.user;
    const ecoleId = this.resolveTargetSchoolId(body.schoolId, user);

    const { invitation, token, invitationUrl, emailSent } =
      await this.invitationsService.createInvitation(
        ecoleId,
        body.email,
        body.firstName,
        body.lastName,
        user?.email,
      );

    return {
      success: true,
      message: emailSent
        ? 'Invitation envoyée avec succès'
        : "Invitation créée, mais l'e-mail n'a pas pu être envoyé",
      token,
      invitationUrl,
      emailSent,
      invitation: {
        id: invitation._id,
        email: invitation.email,
        status: invitation.status,
      },
    };
  }

  /**
   * Récupérer ou initialiser le code d'invitation partagé WhatsApp pour l'école (protégé)
   */
  @Get('school/:ecoleId/group-code')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  async getGroupCode(
    @Param('ecoleId') ecoleId: string,
    @Req() req: AuthRequest,
  ) {
    const user = req.user;
    const targetEcoleId = user?.roles?.includes(Role.SUPER_ADMIN)
      ? ecoleId
      : user?.ecoleId || ecoleId;

    const data = await this.invitationsService.getOrCreateGroupCode(
      targetEcoleId,
      undefined,
      user?.email,
    );

    return {
      success: true,
      ...data,
    };
  }

  /**
   * Valider un token ou un code d'invitation (endpoint public)
   */
  @Get('school/:ecoleId/campaign-communication')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  campaignCommunication(
    @Param('ecoleId') schoolId: string,
    @Query() query: CampaignCommunicationQueryDto,
    @Req() req: AuthRequest,
  ) {
    const target = this.resolveTargetSchoolId(schoolId, req.user);
    return this.invitationsService.campaignCommunication(
      target,
      query.typeDemande,
      req.user.email,
    );
  }

  @Post('school/:ecoleId/campaign-email')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  @HttpCode(200)
  async sendCampaignEmail(
    @Param('ecoleId') schoolId: string,
    @Body() dto: SendCampaignEmailDto,
    @Req() req: AuthRequest,
  ) {
    const target = this.resolveTargetSchoolId(schoolId, req.user);
    const result = await this.invitationsService.sendCampaignEmail(
      target,
      dto.email,
      dto.typeDemande,
      dto.firstName,
      dto.lastName,
      req.user.email,
    );
    await this.audit.log({
      ...auditContext(req as unknown as ExpressRequest),
      action: 'CAMPAGNE.EMAIL',
      targetId: target,
      metadata: {
        anneeScol: result.anneeScol,
        typeDemande: dto.typeDemande ?? 'TOUTES',
        emailSent: result.emailSent,
      },
    });
    return result;
  }

  @Post('validate')
  @HttpCode(200)
  async validateToken(
    @Body() body: { token?: string; code?: string; schoolSlug?: string },
  ) {
    const tokenOrCode = body.token || body.code || '';
    const { invitation, schoolSlug, schoolName, isGroupCode } =
      await this.invitationsService.validateToken(tokenOrCode, body.schoolSlug);

    return {
      email: invitation.email,
      schoolId: invitation.schoolId,
      schoolSlug,
      schoolName,
      isGroupCode,
      code: invitation.code,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      message: 'Invitation valide',
    };
  }

  /**
   * Accepter une invitation et créer un compte parent + son profil famille.
   *
   * Un DTO dédié garantit que le contrat reste versionnable et que téléphone,
   * qualité et autorité parentale ne puissent pas être omis par un client.
   */
  @Post('accept')
  @HttpCode(200)
  async acceptInvitation(@Body() body: AcceptParentInvitationDto) {
    const tokenOrCode = body.token || body.code || '';
    return this.invitationsService.acceptInvitation(
      tokenOrCode,
      body.schoolSlug,
      body.firstName,
      body.lastName,
      body.email,
      body.telephone,
      body.password,
      body.parentProfile,
    );
  }

  /**
   * Révoquer une invitation (protégé)
   */
  @Post('revoke/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  @HttpCode(200)
  async revokeInvitation(@Param('id') id: string, @Req() req: AuthRequest) {
    const user = req.user;
    await this.invitationsService.revokeInvitation(
      id,
      user?.ecoleId,
      user?.roles?.includes(Role.SUPER_ADMIN),
    );

    return {
      success: true,
      message: 'Invitation révoquée',
    };
  }

  /**
   * Lister les invitations d'une école (protégé)
   */
  @Get('school/:ecoleId')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  async listInvitations(
    @Param('ecoleId') ecoleId: string,
    @Query('status') status?: string,
    @Req() req?: AuthRequest,
  ) {
    const user = req?.user;
    const targetEcoleId = user?.roles?.includes(Role.SUPER_ADMIN)
      ? ecoleId
      : user?.ecoleId || ecoleId;
    const invitations = await this.invitationsService.listInvitations(
      targetEcoleId,
      status,
    );

    return {
      success: true,
      count: invitations.length,
      invitations: invitations.map((inv) => ({
        id: inv._id,
        email: inv.email,
        firstName: inv.firstName,
        lastName: inv.lastName,
        status: inv.status,
        createdAt: inv.createdAt,
        expiresAt: inv.expiresAt,
        createdBy: inv.createdBy,
      })),
    };
  }

  private resolveTargetSchoolId(
    requestedSchoolId: string,
    user: AuthRequest['user'],
  ): string {
    if (user?.roles?.includes(Role.SUPER_ADMIN)) return requestedSchoolId;
    if (!user?.ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    if (requestedSchoolId && requestedSchoolId !== user.ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    return user.ecoleId;
  }
}
