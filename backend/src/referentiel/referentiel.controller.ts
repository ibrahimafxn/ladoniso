import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ReferentielService } from './referentiel.service';
import { CreateCompetenceRefDto } from './dto/create-competence-ref.dto';
import { UpdateCompetenceRefDto } from './dto/update-competence-ref.dto';
import { ApplyReferentielDto } from './dto/apply-referentiel.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/referentiel')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class ReferentielController {
  constructor(private readonly referentielService: ReferentielService) {}

  /** GET /?ecoleId=&niveau= — lecture pour tous les rôles */
  @Get()
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findAll(@CurrentEcole() ecoleId: string, @Query('niveau') niveau?: string) {
    return this.referentielService.findByEcole(ecoleId, niveau);
  }

  /** POST / — création d'une compétence (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  create(@Body() dto: CreateCompetenceRefDto) {
    return this.referentielService.create(dto);
  }

  /** POST /repair-domaines — répare les acquis à domaine null (DIRECTEUR, ADMIN) */
  @Post('repair-domaines')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  repairDomaines(@CurrentEcole() ecoleId: string) {
    return this.referentielService.repairAcquisDomaines(ecoleId);
  }

  /** POST /seed — insérer le référentiel standard maternelle (DIRECTEUR, ADMIN) */
  @Post('seed')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  seed(@CurrentEcole() ecoleId: string) {
    return this.referentielService.seed(ecoleId);
  }

  /** POST /reset-seed-mena-ci — réinitialise avec le référentiel officiel MENA CI (ADMIN seulement) */
  @Post('reset-seed-mena-ci')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  resetSeedMenaCI(@CurrentEcole() ecoleId: string) {
    return this.referentielService.resetAndSeedMenaCI(ecoleId);
  }

  /** POST /apply — appliquer le référentiel à un élève (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Post('apply')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  apply(@Body() dto: ApplyReferentielDto, @Request() req: AuthRequest) {
    return this.referentielService.apply(dto, req.user.userId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** PUT /:id — modification (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Put(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCompetenceRefDto,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.referentielService.update(id, dto, ecoleId);
  }

  /** DELETE /:id — suppression (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  remove(@Param('id') id: string, @CurrentEcole() ecoleId: string) {
    return this.referentielService.remove(id, ecoleId);
  }

  /** POST /:id/photo — ajouter une photo à une compétence */
  @Post(':id/photo')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async addPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentEcole() ecoleId: string,
  ) {
    if (!file) throw new BadRequestException('Fichier manquant');
    return {
      photos: await this.referentielService.addPhoto(
        id,
        file.buffer,
        file.mimetype,
        ecoleId,
      ),
    };
  }

  /** DELETE /:id/photo — supprimer une photo d'une compétence */
  @Delete(':id/photo')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  async removePhoto(
    @Param('id') id: string,
    @Query('path') minioPath: string,
    @CurrentEcole() ecoleId: string,
  ) {
    if (!minioPath) throw new BadRequestException('Paramètre path manquant');
    return {
      photos: await this.referentielService.removePhoto(id, minioPath, ecoleId),
    };
  }

  /** GET /:id/photo-url — URL signée d'une photo */
  @Get(':id/photo-url')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  async getPhotoUrl(
    @Param('id') id: string,
    @Query('path') minioPath: string,
    @CurrentEcole() ecoleId: string,
  ) {
    if (!minioPath) throw new BadRequestException('Paramètre path manquant');
    return {
      url: await this.referentielService.getPhotoUrl(id, minioPath, ecoleId),
    };
  }
}
