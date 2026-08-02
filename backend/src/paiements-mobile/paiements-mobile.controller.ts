import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { PaiementsMobileService } from './paiements-mobile.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';
import { InitierPaiementMobileDto } from './dto/initier-paiement-mobile.dto';
import { UpdatePaiementMobileSettingsDto } from './dto/update-paiement-mobile-settings.dto';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/paiements-mobile')
export class PaiementsMobileController {
  constructor(
    private readonly service: PaiementsMobileService,
    private readonly settingsService: PaiementMobileSettingsService,
  ) {}

  /**
   * GET /settings — configuration Orange Money / CinetPay de l'école du
   * directeur connecté. Ne renvoie jamais les secrets en clair.
   */
  @Get('settings')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getSettings(@CurrentEcole() ecoleId: string) {
    return this.settingsService.getSettings(ecoleId);
  }

  /**
   * PATCH /settings — configure ou met à jour les identifiants CinetPay de
   * l'établissement (mode, activation, API key/site id/secret).
   */
  @Patch('settings')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateSettings(
    @CurrentEcole() ecoleId: string,
    @Body() dto: UpdatePaiementMobileSettingsDto,
  ) {
    return this.settingsService.upsertSettings(ecoleId, dto);
  }

  /** Tarification exposable au parent pour afficher le devis avant paiement. */
  @Get('tarification')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.PARENT)
  getTarification(@CurrentEcole() ecoleId: string) {
    return this.service.getTarification(ecoleId);
  }

  /** Initie une transaction Mobile Money (parent connecté). */
  @Post('initier')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.PARENT)
  @HttpCode(HttpStatus.OK)
  initier(
    @Body() dto: InitierPaiementMobileDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.initier(
      req.user.userId,
      ecoleId,
      dto,
      req.user.ecoleSlug,
    );
  }

  /**
   * IPN CinetPay (notify_url) — public, ne pas mettre derrière JwtAuthGuard.
   * La signature HMAC est vérifiée dans le service si l'école concernée a
   * renseigné sa propre clé secrète CinetPay (`cinetpaySecretKey`, par école).
   */
  @Post('notify')
  @HttpCode(HttpStatus.OK)
  notify(
    @Body() payload: Record<string, string | number>,
    @Headers('x-token') signature?: string,
  ) {
    return this.service.handleNotify(payload, signature);
  }

  /** Webhook Paystack (public). */
  @Post('paystack-webhook')
  @HttpCode(HttpStatus.OK)
  paystackWebhook(
    @Body() payload: any,
    @Headers('x-paystack-signature') signature: string,
  ) {
    return this.service.handlePaystackWebhook(payload, signature);
  }

  /**
   * Webhook PayDunya (`actions.callback_url`, public). Le corps n'est
   * jamais fait confiance directement : le service revérifie toujours
   * auprès de PayDunya avant d'accepter la transaction.
   */
  @Post('paydunya-webhook')
  @HttpCode(HttpStatus.OK)
  paydunyaWebhook(@Body() payload: Record<string, unknown>) {
    return this.service.handlePaydunyaWebhook(payload);
  }

  /**
   * Callback navigateur après redirection CinetPay (return_url). Le front
   * appelle ce endpoint pour rafraîchir le statut sans attendre l'IPN.
   */
  @Get('retour')
  @UseGuards(JwtAuthGuard)
  verifierRetour(
    @Query('transaction_id') transactionId: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.verifierAuRetour(transactionId, req.user.userId);
  }

  /** Historique des transactions Mobile Money d'un parent. */
  @Get('parent/:parentId')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  listForParent(
    @Param('parentId') parentId: string,
    @Request() req: AuthRequest,
  ) {
    // Un parent ne voit que son propre historique
    const isParent = req.user.roles.includes(Role.PARENT);
    const isPrivilegie = req.user.roles.some((r) =>
      [Role.DIRECTEUR, Role.ADMIN].includes(r as Role),
    );
    if (isParent && !isPrivilegie && req.user.userId !== parentId) {
      return [];
    }
    // Le service borne à l'école de l'appelant : un DIRECTEUR ne peut plus
    // lire l'historique d'un parent d'un autre établissement.
    return this.service.listForParent(parentId, req.user.ecoleId ?? '');
  }
}
