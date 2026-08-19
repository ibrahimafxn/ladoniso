import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SectionsService } from './sections.service';
import { CreateSectionDto } from './dto/create-section.dto';
import { UpdateSectionDto } from './dto/update-section.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/sections', 'api/v2/sections', 'api/v2/classes'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SectionsController {
  constructor(private readonly sectionsService: SectionsService) {}

  /** GET / — liste par école (filtrée par enseignant pour ENSEIGNANT/ATSEM) */
  @Get()
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  findByEcole(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('anneeScol') anneeScol?: string,
  ) {
    const { userId, roles } = req.user;
    const isTeacher =
      roles.includes(Role.ENSEIGNANT) || roles.includes(Role.ATSEM);
    const isParentOnly =
      roles.includes(Role.PARENT) &&
      !roles.some((role) =>
        [Role.SUPER_ADMIN, Role.DIRECTEUR, Role.ADMIN].includes(role as Role),
      );
    return this.sectionsService.findByEcole(
      ecoleId,
      anneeScol,
      isTeacher
        ? { enseignantId: userId }
        : isParentOnly
          ? { parentId: userId }
          : undefined,
    );
  }

  /**
   * POST /reconduire — recrée la structure de classes pour l'année active.
   *
   * Réservée à la direction : c'est un geste de rentrée, pas une opération
   * courante. Le corps est facultatif — sans `depuisAnnee`, la dernière année
   * portant des classes sert de modèle.
   */
  @Post('reconduire')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  reconduire(
    @CurrentEcole() ecoleId: string,
    @Body() body: { depuisAnnee?: string } = {},
  ) {
    return this.sectionsService.reconduire(ecoleId, body?.depuisAnnee);
  }

  /** GET /:id — détail (restreint à ses sections pour ENSEIGNANT/ATSEM) */
  @Get(':id')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findById(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.sectionsService.findById(id, ecoleId, req.user);
  }

  /** GET /:id/eleves — élèves de la section (restreint à ses sections pour ENSEIGNANT/ATSEM) */
  @Get(':id/eleves')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findEleves(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.sectionsService.findElevesBySection(id, ecoleId, req.user);
  }

  /** POST — créer */
  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateSectionDto, @CurrentEcole() ecoleId: string) {
    return this.sectionsService.create(dto, ecoleId);
  }

  /** PUT /:id — modifier */
  @Put(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSectionDto,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.sectionsService.update(id, dto, ecoleId);
  }

  /** DELETE /:id */
  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(@Param('id') id: string, @CurrentEcole() ecoleId: string) {
    return this.sectionsService.remove(id, ecoleId);
  }
}
