import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { EmploiDuTempsService } from './emploi-du-temps.service';
import type {
  ConformiteRapport,
  CreateCreneauDto,
} from './emploi-du-temps.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/emploi-du-temps')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class EmploiDuTempsController {
  constructor(private readonly svc: EmploiDuTempsService) {}

  @Get()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  findBySection(
    @CurrentEcole() ecoleId: string,
    @Query('sectionId') sectionId: string,
    @Request() req: AuthRequest,
    @Query('semaine') semaine?: string,
  ) {
    return this.svc.findBySection(ecoleId, sectionId, req.user, semaine);
  }

  @Get('conformite')
  @Roles(
    Role.DIRECTEUR,
    Role.ADMIN,
    Role.ENSEIGNANT,
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.SUPERVISEUR_DRENA,
    Role.SUPERVISEUR_IEPP,
  )
  getConformite(
    @CurrentEcole() ecoleId: string,
    @Query('sectionId') sectionId: string,
    @Request() req: AuthRequest,
    @Query('semaine') semaine?: string,
  ): Promise<ConformiteRapport> {
    return this.svc.getConformiteBySection(
      ecoleId,
      sectionId,
      req.user,
      semaine,
    );
  }

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateCreneauDto, @Request() req: AuthRequest) {
    return this.svc.create(dto, req.user);
  }

  @Patch(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id') id: string,
    @Body() dto: Partial<CreateCreneauDto>,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.update(id, dto, ecoleId, req.user);
  }

  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.remove(id, ecoleId, req.user);
  }
}
