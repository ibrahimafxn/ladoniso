import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import type { UpdateNotificationSettingsDto } from './notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/notifications', 'api/v2/notifications'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** GET / — liste des notifications */
  @Get()
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  findByUser(
    @CurrentEcole() ecoleId: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Request() req: AuthRequest,
  ) {
    const p = Math.max(1, Math.floor(+page) || 1);
    const l = Math.min(100, Math.max(1, Math.floor(+limit) || 20));
    return this.notificationsService.findByUser(ecoleId, req.user.userId, p, l);
  }

  /** GET /non-lues — compteur */
  @Get('non-lues')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  countUnread(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.notificationsService.countUnread(ecoleId, req.user.userId);
  }

  /** GET /settings — préférences de notifications */
  @Get('settings')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  getSettings(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.notificationsService.getSettings(ecoleId, req.user.userId);
  }

  /** PATCH /settings — mise à jour immédiate des préférences */
  @Patch('settings')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  updateSettings(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Body() body: UpdateNotificationSettingsDto,
  ) {
    return this.notificationsService.updateSettings(
      ecoleId,
      req.user.userId,
      body,
    );
  }

  /** PATCH /ressources/lue — marque plusieurs notifications liées à des ressources comme lues */
  @Patch('ressources/lue')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  markResourcesAsRead(
    @Body() body: { ids?: string[] },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.notificationsService.markResourcesAsRead(
      ecoleId,
      req.user.userId,
      body.ids ?? [],
    );
  }

  /** PATCH /ressource/:id/lue — marque les notifications liées à une ressource comme lues */
  @Patch('ressource/:id/lue')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  markResourceAsRead(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.notificationsService.markResourceAsRead(
      ecoleId,
      req.user.userId,
      id,
    );
  }

  /** PATCH /:id/lue — marquer une notification comme lue (vérification ownership) */
  @Patch(':id/lue')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  markAsRead(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.notificationsService.markAsRead(id, ecoleId, req.user.userId);
  }

  /** PATCH /lue-tout — marquer toutes comme lues */
  @Patch('lue-tout')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  markAllAsRead(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.notificationsService.markAllAsRead(ecoleId, req.user.userId);
  }
}
