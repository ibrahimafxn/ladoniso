import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { CalendrierScolaireService } from './calendrier-scolaire.service';
import { CreatePeriodeFermetureDto } from './dto/create-periode-fermeture.dto';
import { UpdatePeriodeFermetureDto } from './dto/update-periode-fermeture.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

const STAFF_ROLES = [Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN];

@Controller('api/v1/calendrier-scolaire')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class CalendrierScolaireController {
  constructor(
    private readonly calendrierScolaireService: CalendrierScolaireService,
  ) {}

  /** GET / — liste des périodes de fermeture de l'école, filtrable par année scolaire. */
  @Get()
  @Roles(...STAFF_ROLES)
  findByEcole(
    @CurrentEcole() ecoleId: string,
    @Query('anneeScolaireCode') anneeScolaireCode?: string,
  ) {
    return this.calendrierScolaireService.findByEcole(
      ecoleId,
      anneeScolaireCode,
    );
  }

  /** GET /:id */
  @Get(':id')
  @Roles(...STAFF_ROLES)
  findById(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.calendrierScolaireService.findById(id, ecoleId);
  }

  /** POST — créer une période de congé/vacances (réservé DIRECTEUR/ADMIN). */
  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreatePeriodeFermetureDto, @Request() req: AuthRequest) {
    return this.calendrierScolaireService.create(
      dto,
      req.user.ecoleId ?? '',
      req.user.userId,
    );
  }

  /** PUT /:id — modifier (réservé DIRECTEUR/ADMIN). */
  @Put(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdatePeriodeFermetureDto,
    @Request() req: AuthRequest,
  ) {
    return this.calendrierScolaireService.update(
      id,
      dto,
      req.user.ecoleId ?? '',
    );
  }

  /** DELETE /:id — supprimer (réservé DIRECTEUR/ADMIN). */
  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
  ) {
    return this.calendrierScolaireService.remove(id, req.user.ecoleId ?? '');
  }
}
