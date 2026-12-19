import { PlanningWorkflow } from './emploi-du-temps.workflow';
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
import { CreateCreneauDto } from './emploi-du-temps.service';
import type { ConformiteRapport } from './emploi-du-temps.service';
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
  constructor(
    private readonly svc: EmploiDuTempsService,
    private readonly workflow: PlanningWorkflow,
  ) {}

  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  @Get()
  findBySection(
    @CurrentEcole() ecoleId: string,
    @Query('sectionId') sectionId: string,
    @Request() req: AuthRequest,
    @Query('semaine') semaine?: string,
  ) {
    return this.svc.findBySection(ecoleId, sectionId, req.user, semaine);
  }

  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @Get('conformite')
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

  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @Get('suivi')
  suivi(
    @CurrentEcole() e: string,
    @Request() req: AuthRequest,
    @Query('sectionId') s: string,
  ) {
    return this.workflow.suivi(e, req.user, s);
  }
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @Patch('reglages/mode')
  mode(
    @CurrentEcole() e: string,
    @Request() req: AuthRequest,
    @Body('mode') mode: 'collaboratif' | 'centralise' | 'autonome',
  ) {
    return this.workflow.regler(e, req.user, mode);
  }
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @Patch('propositions/:id')
  decider(
    @CurrentEcole() e: string,
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body('accepter') accepter: boolean,
  ) {
    return this.workflow.decider(e, req.user, id, accepter);
  }
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.CREATED)
  @Post()
  create(
    @Body() dto: CreateCreneauDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('proposer') proposer?: string,
  ) {
    return this.workflow.ecrire(
      ecoleId,
      req.user,
      'creation',
      dto,
      undefined,
      proposer === 'true',
    );
  }

  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.OK)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: Partial<CreateCreneauDto>,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('proposer') proposer?: string,
  ) {
    return this.workflow.ecrire(
      ecoleId,
      req.user,
      'modification',
      dto,
      id,
      proposer === 'true',
    );
  }

  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  @HttpCode(HttpStatus.OK)
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('proposer') proposer?: string,
  ) {
    return this.workflow.ecrire(
      ecoleId,
      req.user,
      'suppression',
      {},
      id,
      proposer === 'true',
    );
  }
}
