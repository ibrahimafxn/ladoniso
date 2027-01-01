import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { FacilityService } from './facility.service';
import { CreateFacilityDto, UpdateFacilityDto } from './dto/create-facility.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

/** Rôles à portée NATIONALE : ils consultent toutes les régions. */
const PORTEE_NATIONALE: Role[] = [
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
];

interface AuthRequest {
  user: {
    ecoleId?: string;
    ecole_id?: string;
    roles?: string[];
    /** Région DRENA de rattachement — borne le périmètre d'un superviseur. */
    scopeRegion?: string | null;
  };
}

@Controller([
  'api/v1/facilities',
  'api/v2/infrastructures',
  'api/v2/facilities',
])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class FacilityController {
  constructor(private readonly service: FacilityService) {}

  private getEcoleId(req: AuthRequest): string {
    return req.user.ecoleId ?? req.user.ecole_id ?? '';
  }

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateFacilityDto, @Request() req: AuthRequest) {
    return this.service.create(this.getEcoleId(req), dto);
  }

  @Get()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  findAll(@Request() req: AuthRequest) {
    return this.service.findAll(this.getEcoleId(req));
  }

  @Patch(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateFacilityDto,
    @Request() req: AuthRequest,
  ) {
    return this.service.update(this.getEcoleId(req), id, dto);
  }

  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseObjectIdPipe) id: string, @Request() req: AuthRequest) {
    return this.service.remove(this.getEcoleId(req), id);
  }
}

/**
 * Vues de TUTELLE sur le bâti scolaire (échelle nationale / régionale).
 *
 * Contrôleur séparé, volontairement SANS `TenantGuard`.
 *
 * Pourquoi : le TenantGuard exige un `ecoleId` dans le jeton et refuse tout
 * compte qui n'en a pas. Or les rôles de tutelle (MENA, ministre, DRENA…) ne
 * sont rattachés à AUCUNE école. Portées par le contrôleur établissement, ces
 * deux routes renvoyaient donc 403 à l'intégralité de leur public : elles
 * étaient inatteignables pour tout le monde sauf le SUPER_ADMIN (seul à
 * traverser le guard). Ce n'était pas une fuite — c'était une route morte.
 *
 * Le cloisonnement pertinent ici n'est pas l'école mais le PÉRIMÈTRE
 * TERRITORIAL : un superviseur régional ne doit voir que SA région. C'est ce
 * que fait déjà `PilotageTerritorialService.assertScopeDrena` ; on applique la
 * même règle, explicitement, ci-dessous.
 */
@Controller([
  'api/v1/facilities',
  'api/v2/infrastructures',
  'api/v2/facilities',
])
@UseGuards(JwtAuthGuard, RolesGuard)
export class FacilityTutelleController {
  constructor(private readonly service: FacilityService) {}

  @Get('summary')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
    Role.SUPERVISEUR_DRENA,
    Role.DREN,
  )
  getNationalSummary(@Request() req: AuthRequest) {
    const roles = req.user.roles ?? [];
    const estNational = roles.some((r) => PORTEE_NATIONALE.includes(r as Role));

    // Un superviseur régional n'obtient jamais la vue nationale en creux : on
    // la restreint d'office à sa propre région.
    if (!estNational) {
      const region = req.user.scopeRegion;
      if (!region) {
        throw new ForbiddenException('Aucun périmètre territorial associé.');
      }
      return this.service.getNationalSummary(region);
    }
    return this.service.getNationalSummary();
  }

  /**
   * Synthèse régionale. Le périmètre territorial n'est pas vérifiable par le
   * TenantGuard (qui ne connaît que `ecoleId`) : sans le contrôle ci-dessous,
   * un SUPERVISEUR_DRENA de la région A consulterait la région B en changeant
   * simplement le paramètre d'URL.
   */
  @Get('summary/drena/:region')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
    Role.SUPERVISEUR_DRENA,
    Role.DREN,
  )
  getDrenSummary(@Param('region') region: string, @Request() req: AuthRequest) {
    const roles = req.user.roles ?? [];
    const estNational = roles.some((r) => PORTEE_NATIONALE.includes(r as Role));

    if (!estNational && req.user.scopeRegion !== region) {
      throw new ForbiddenException('Accès hors périmètre DRENA autorisé.');
    }
    return this.service.getNationalSummary(region);
  }
}
