import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AcquisService } from './acquis.service';
import { UpsertAcquisDto } from './dto/upsert-acquis.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/acquis', 'api/v2/acquis'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AcquisController {
  constructor(private readonly acquisService: AcquisService) {}

  /** GET /radar-section — % acquis par domaine pour la classe (spider chart) */
  @Get('radar-section')
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  getRadarSection(
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.acquisService.getRadarSection(
      ecoleId,
      periode,
      { userId: req.user.userId, roles: req.user.roles },
      sectionId,
    );
  }

  /** GET /synthese-section — synthèse par section */
  @Get('synthese-section')
  @Throttle({ default: { limit: 1200, ttl: 60_000 } })
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  getSyntheseSection(
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.acquisService.getSyntheseSection(
      ecoleId,
      periode,
      { userId: req.user.userId, roles: req.user.roles },
      sectionId,
    );
  }

  /** GET /:eleveId — PARENT (filtré ses enfants), ENSEIGNANT, DIRECTEUR */
  @Get(':eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  findByEleve(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @Request() req: AuthRequest,
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode?: string,
  ) {
    return this.acquisService.findByEleve(
      eleveId,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      periode,
    );
  }

  /** GET /:eleveId/synthese — ENSEIGNANT, DIRECTEUR */
  @Get(':eleveId/synthese')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  getSynthese(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
  ) {
    return this.acquisService.getSynthese(eleveId, periode, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** GET /:eleveId/assistant — suggestions pédagogiques et résumé des progrès. */
  @Get(':eleveId/assistant')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  getAssistantPedagogique(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
  ) {
    return this.acquisService.getAssistantPedagogique(
      eleveId,
      periode,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
    );
  }

  /** DELETE /:id — supprimer un acquis (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.acquisService.remove(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** POST — ENSEIGNANT, DIRECTEUR */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  upsert(
    @Body() dto: UpsertAcquisDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.acquisService.upsert(
      { ...dto, ecoleId },
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
  }
}
