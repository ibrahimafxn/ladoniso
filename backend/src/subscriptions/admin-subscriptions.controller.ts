import { RequireRecentAuth } from '../auth/session-policy';
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { SubscriptionsService } from './subscriptions.service';
import { GrantSubscriptionDto } from './dto/grant-subscription.dto';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';

/**
 * Pilotage des abonnements multi-écoles pour le SUPER_ADMIN — vue
 * consolidée + octroi/révocation manuels (partenariats, pilotes gratuits,
 * régularisations), en dehors du flux de paiement CinetPay.
 */
@Controller('api/v1/admin/subscriptions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminSubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly audit: AdminAuditService,
  ) {}

  /** GET /admin/subscriptions — vue consolidée toutes écoles. */
  @Get()
  overview() {
    return this.subscriptionsService.getVueGlobale();
  }

  /** GET /admin/subscriptions/ecoles/:id — statut + historique d'une école. */
  @Get('ecoles/:id')
  async detail(@Param('id') id: string) {
    const [statut, historique] = await Promise.all([
      this.subscriptionsService.getStatut(id),
      this.subscriptionsService.getHistorique(id),
    ]);
    return { ecoleId: id, statut, historique };
  }

  /**
   * POST /admin/subscriptions/ecoles/:id/accorder — octroi manuel
   * (partenariat, pilote gratuit, régularisation). Réactive l'école si
   * suspendue.
   */
  @Post('ecoles/:id/accorder')
  @RequireRecentAuth()
  @HttpCode(HttpStatus.CREATED)
  async accorder(
    @Param('id') id: string,
    @Body() dto: GrantSubscriptionDto,
    @Req() req: Request,
  ) {
    const subscription = await this.subscriptionsService.accorderManuel(
      id,
      dto.plan,
      dto.dureeJours,
      dto.montant,
    );
    await this.audit.log({
      ...auditContext(req),
      action: 'SUBSCRIPTION.GRANT_MANUAL',
      targetId: id,
      metadata: {
        plan: dto.plan,
        dureeJours: dto.dureeJours,
        montant: dto.montant ?? null,
      },
    });
    return subscription;
  }

  /** POST /admin/subscriptions/ecoles/:id/annuler — annulation manuelle. */
  @Post('ecoles/:id/annuler')
  @RequireRecentAuth()
  @HttpCode(HttpStatus.OK)
  async annuler(@Param('id') id: string, @Req() req: Request) {
    const result = await this.subscriptionsService.annulerManuel(id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SUBSCRIPTION.CANCEL_MANUAL',
      targetId: id,
    });
    return result;
  }
}
