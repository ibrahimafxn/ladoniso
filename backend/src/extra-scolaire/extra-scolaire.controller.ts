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
import { SignerPresencesActiviteDto } from './dto/signer-presences-activite.dto';
import { UpdateActiviteExtraScolaireDto } from './dto/update-activite-extra-scolaire.dto';
import {
  CategorieActiviteExtraScolaire,
  StatutActiviteExtraScolaire,
} from './extra-scolaire.schema';
import {
  ExtraScolaireService,
  type ParentActiviteExtraScolaire,
} from './extra-scolaire.service';
import { ActiviteAccessService } from './activite-access.service';
import { PresenceActiviteService } from './presence-activite.service';

@Controller('api/v1/extra-scolaire')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.DIRECTEUR, Role.ADMIN)
export class ExtraScolaireController {
  constructor(
    private readonly extraScolaireService: ExtraScolaireService,
    private readonly activiteAccessService: ActiviteAccessService,
    private readonly presenceActiviteService: PresenceActiviteService,
  ) {}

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

  /**
   * L'activité affectée au responsable connecté. Déclarée AVANT
   * `activites/:id` : Nest matche les routes dans l'ordre de déclaration, un
   * ordre inverse ferait passer "mon-activite" pour une valeur de `:id`.
   */
  @Get('activites/mon-activite')
  @Roles(Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
  async findMonActivite(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const id = await this.activiteAccessService.getOwnActiviteId(
      req.user.userId,
      ecoleId,
    );
    return this.extraScolaireService.findActiviteById(id, ecoleId);
  }

  @Get('activites/:id')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
  async findActiviteById(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    await this.activiteAccessService.assertActiviteAllowed(
      id,
      { userId: req.user.userId, roles: req.user.roles },
      ecoleId,
    );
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
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
  async findInscriptions(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    await this.activiteAccessService.assertActiviteAllowed(
      id,
      { userId: req.user.userId, roles: req.user.roles },
      ecoleId,
    );
    return this.extraScolaireService.findInscriptions(id, ecoleId);
  }

  @Get('activites/:id/presences')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
  async findPresences(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('date') date?: string,
  ) {
    await this.activiteAccessService.assertActiviteAllowed(
      id,
      { userId: req.user.userId, roles: req.user.roles },
      ecoleId,
    );
    return this.presenceActiviteService.findByActivite(id, ecoleId, date);
  }

  @Post('activites/:id/presences')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
  async signerPresences(
    @Param('id') id: string,
    @Body() dto: SignerPresencesActiviteDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    await this.activiteAccessService.assertActiviteAllowed(
      id,
      { userId: req.user.userId, roles: req.user.roles },
      ecoleId,
    );
    return this.presenceActiviteService.signer(
      id,
      ecoleId,
      dto,
      req.user.userId,
    );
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
