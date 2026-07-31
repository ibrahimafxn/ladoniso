import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { BreachNotificationService } from './breach-notification.service';
import { DeclareBreachDto } from './dto/declare-breach.dto';
import { ClotureBreachDto } from './dto/cloture-breach.dto';

function callerFrom(req: AuthRequest) {
  return {
    userId: req.user.userId,
    email: req.user.email ?? 'inconnu@doniso.ci',
    roles: req.user.roles ?? [],
    ecoleId: req.user.ecoleId ?? null,
  };
}

/**
 * Déclaration et suivi des violations de données (loi 2013-450, art. sur la
 * notification ARTCI sous 72h). Un SUPER_ADMIN pilote la notification ARTCI
 * et la clôture ; direction/ADMIN d'école peuvent déclarer un incident local
 * et notifier les personnes concernées.
 */
@Controller('api/v1/breach-notifications')
@UseGuards(JwtAuthGuard, RolesGuard, MfaGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DIRECTEUR)
export class BreachNotificationController {
  constructor(private readonly service: BreachNotificationService) {}

  @Post()
  declarer(@Body() dto: DeclareBreachDto, @Request() req: AuthRequest) {
    return this.service.declarer(dto, callerFrom(req));
  }

  @Get()
  lister(@Request() req: AuthRequest) {
    return this.service.lister(callerFrom(req));
  }

  @Patch(':id/notifier-artci')
  @Roles(Role.SUPER_ADMIN)
  notifierArtci(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.notifierArtci(id, callerFrom(req));
  }

  @Patch(':id/notifier-personnes')
  notifierPersonnes(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.notifierPersonnes(id, callerFrom(req));
  }

  @Patch(':id/cloturer')
  @Roles(Role.SUPER_ADMIN)
  cloturer(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ClotureBreachDto,
    @Request() req: AuthRequest,
  ) {
    return this.service.cloturer(id, dto, callerFrom(req));
  }
}
