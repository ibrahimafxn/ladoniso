import {
  Body,
  Controller,
  Delete,
  Get,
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
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { CreateActiviteExtraScolaireDto } from './dto/create-activite-extra-scolaire.dto';
import { InscrireEleveActiviteDto } from './dto/inscrire-eleve-activite.dto';
import { UpdateActiviteExtraScolaireDto } from './dto/update-activite-extra-scolaire.dto';
import {
  CategorieActiviteExtraScolaire,
  StatutActiviteExtraScolaire,
} from './extra-scolaire.schema';
import {
  ExtraScolaireService,
  type ParentActiviteExtraScolaire,
} from './extra-scolaire.service';

@Controller('api/v1/extra-scolaire')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.DIRECTEUR, Role.ADMIN)
export class ExtraScolaireController {
  constructor(private readonly extraScolaireService: ExtraScolaireService) {}

  @Get('dashboard')
  dashboard(@CurrentEcole() ecoleId: string) {
    return this.extraScolaireService.dashboard(ecoleId);
  }

  @Get('activites')
  findActivites(
    @CurrentEcole() ecoleId: string,
    @Query('statut') statut?: StatutActiviteExtraScolaire,
    @Query('categorie') categorie?: CategorieActiviteExtraScolaire,
    @Query('q') recherche?: string,
  ) {
    return this.extraScolaireService.findActivites(ecoleId, {
      statut,
      categorie,
      recherche,
    });
  }

  @Get('parent/activites')
  @Roles(Role.PARENT)
  findParentActivites(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ): Promise<ParentActiviteExtraScolaire[]> {
    return this.extraScolaireService.findParentActivites(
      ecoleId,
      req.user.userId,
    );
  }

  @Get('activites/:id')
  findActiviteById(@Param('id') id: string, @CurrentEcole() ecoleId: string) {
    return this.extraScolaireService.findActiviteById(id, ecoleId);
  }

  @Post('activites')
  createActivite(
    @Body() dto: CreateActiviteExtraScolaireDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.extraScolaireService.createActivite(
      ecoleId,
      dto,
      req.user.userId,
    );
  }

  @Patch('activites/:id')
  updateActivite(
    @Param('id') id: string,
    @Body() dto: UpdateActiviteExtraScolaireDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.extraScolaireService.updateActivite(
      id,
      ecoleId,
      dto,
      req.user.userId,
    );
  }

  @Delete('activites/:id')
  archiveActivite(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.extraScolaireService.archiveActivite(
      id,
      ecoleId,
      req.user.userId,
    );
  }

  @Get('activites/:id/inscriptions')
  findInscriptions(@Param('id') id: string, @CurrentEcole() ecoleId: string) {
    return this.extraScolaireService.findInscriptions(id, ecoleId);
  }

  @Post('activites/:id/inscriptions')
  inscrireEleve(
    @Param('id') id: string,
    @Body() dto: InscrireEleveActiviteDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.extraScolaireService.inscrireEleve(
      id,
      ecoleId,
      dto,
      req.user.userId,
    );
  }

  @Delete('activites/:id/inscriptions/:eleveId')
  retirerEleve(
    @Param('id') id: string,
    @Param('eleveId') eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.extraScolaireService.retirerEleve(
      id,
      eleveId,
      ecoleId,
      req.user.userId,
    );
  }
}
