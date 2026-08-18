import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { SubscriptionsService } from './subscriptions.service';
import { PLANS } from './subscription.schema';

class InitierPaiementDto {
  plan: 'standard' | 'premium';
}

// ── Webhooks public (sans auth) ───────────────────────────────────────────────
@Controller('api/v1/webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Post('cinetpay')
  @HttpCode(HttpStatus.OK)
  async cinetpay(@Body() body: Record<string, unknown>) {
    const transactionId = (body['cpm_trans_id'] ?? body['transaction_id']) as
      | string
      | undefined;

    if (!transactionId) {
      this.logger.warn('Webhook CinetPay sans transaction_id');
      return { status: 'ignored' };
    }

    try {
      await this.subscriptionsService.confirmerWebhook(transactionId, body);
    } catch (err) {
      this.logger.error(
        `Erreur traitement webhook CinetPay: ${(err as Error).message}`,
      );
    }

    return { status: 'ok' };
  }
}

// ── Subscriptions (authentifié DIRECTEUR/ADMIN d'école) ────────────────────────
@Controller('api/v1/subscriptions')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Post('initier')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async initier(
    @CurrentEcole() ecoleId: string,
    @Body() dto: InitierPaiementDto,
  ) {
    if (!PLANS[dto.plan])
      throw new BadRequestException(
        'Plan invalide. Valeurs acceptées : standard, premium',
      );
    return this.subscriptionsService.initierPaiement(ecoleId, dto.plan);
  }

  @Get('statut')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  async statut(@CurrentEcole() ecoleId: string) {
    const sub = await this.subscriptionsService.getStatut(ecoleId);
    return sub ?? { statut: 'aucun', message: 'Aucun abonnement actif' };
  }

  @Get('historique')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  async historique(@CurrentEcole() ecoleId: string) {
    return this.subscriptionsService.getHistorique(ecoleId);
  }

  @Get('plans')
  plans() {
    return Object.entries(PLANS).map(([key, val]) => ({
      id: key,
      label: val.label,
      montant: val.montant,
      devise: 'XOF',
    }));
  }
}
