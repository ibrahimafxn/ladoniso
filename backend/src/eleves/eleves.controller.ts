import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Request,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ElevesService } from './eleves.service';
import { ElevesImportService } from './eleves-import.service';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateVulnerabiliteDto } from './dto/update-vulnerabilite.dto';
import { MettreAJourFicheDto } from './dto/mettre-a-jour-fiche.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/eleves', 'api/v2/eleves'])
@UseGuards(JwtAuthGuard, MfaGuard, RolesGuard, TenantGuard)
export class ElevesController {
  constructor(
    private readonly elevesService: ElevesService,
    private readonly importService: ElevesImportService,
  ) {}

  /** GET /import/template — télécharge le modèle Excel à remplir. */
  @Get('import/template')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  async downloadTemplate(@Res() res: Response): Promise<void> {
    const buf = await this.importService.genererTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="modele-import-eleves.xlsx"',
    );
    res.send(buf);
  }

  /**
   * POST /import — analyse un fichier Excel d'élèves.
   * ?commit=false (défaut) : aperçu validé sans insertion (dry-run).
   * ?commit=true            : insère les lignes valides.
   */
  @Post('import')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('fichier', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _: unknown,
        file: { mimetype: string; originalname: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        const ok =
          /\.(xlsx|xls)$/i.test(file.originalname) ||
          file.mimetype.includes('spreadsheet') ||
          file.mimetype.includes('excel');
        cb(
          ok ? null : new BadRequestException('Fichier Excel (.xlsx) attendu'),
          ok,
        );
      },
    }),
  )
  importEleves(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentEcole() ecoleId: string,
    @Query('commit') commit?: string,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier reçu.');
    return this.importService.analyser(file.buffer, ecoleId, commit === 'true');
  }

  @Get()
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  findAll(@Request() req: AuthRequest, @CurrentEcole() ecoleId: string) {
    return this.elevesService.findAll(req.user, ecoleId);
  }

  @Get(':id')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  findOne(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.elevesService.findOne(id, req.user, ecoleId);
  }

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  create(@Body() dto: CreateEleveDto, @CurrentEcole() ecoleId: string) {
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    return this.elevesService.create({ ...dto, ecoleId });
  }

  @Put(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateEleveDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.update(id, dto, ecoleId, req.user);
  }

  /**
   * PATCH /:id/fiche — tenue de la fiche par la direction.
   *
   * Réservée à DIRECTEUR/ADMIN, à la différence de `PUT /:id` : un enseignant
   * peut corriger une identité, il n'a pas à réécrire l'entourage d'un enfant
   * ni la liste de qui a le droit de repartir avec lui.
   */
  @Patch(':id/fiche')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  mettreAJourFiche(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: MettreAJourFicheDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.mettreAJourFiche(id, dto, ecoleId, req.user);
  }

  @Patch(':id/cantine')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  setCantine(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body('inscrit') inscrit: boolean,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.setCantine(id, inscrit, ecoleId, req.user);
  }

  @Post(':id/photo')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _: unknown,
        file: { mimetype: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/))
          cb(new BadRequestException('JPEG/PNG/WebP uniquement'), false);
        else cb(null, true);
      },
    }),
  )
  uploadPhotoEleve(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Photo requise');
    return this.elevesService.uploadPhotoEleve(id, file, ecoleId, req.user);
  }

  /** PATCH /:id/vulnerabilite — marqueurs d'inclusion / vulnérabilité. */
  @Patch(':id/vulnerabilite')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  updateVulnerabilite(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateVulnerabiliteDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.updateVulnerabilite(
      id,
      { ...dto },
      ecoleId,
      req.user,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  archive(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.elevesService.archive(id, ecoleId);
  }

  // ── Personnes autorisées retrait ─────────────────────────────────────────

  // Le personnel de terrain (ENSEIGNANT/ATSEM/SURVEILLANT) garde un accès
  // en lecture : savoir qui est autorisé à récupérer l'enfant est une
  // information de sécurité nécessaire à la sortie des classes. Seules la
  // création/suppression restent réservées à la direction + parent.
  @Get(':id/personnes-autorisees')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  getPersonnesAutorisees(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.getPersonnesAutorisees(id, ecoleId, req.user);
  }

  @Post(':id/personnes-autorisees')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _: unknown,
        file: { mimetype: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/))
          cb(new BadRequestException('JPEG/PNG/WebP uniquement'), false);
        else cb(null, true);
      },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  addPersonneAutorisee(
    @Param('id', ParseObjectIdPipe) eleveId: string,
    @Body()
    body: {
      prenom: string;
      nom: string;
      telephone?: string;
      lienAvecEnfant: string;
    },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!body.prenom || !body.nom || !body.lienAvecEnfant) {
      throw new BadRequestException(
        'prenom, nom et lienAvecEnfant sont requis',
      );
    }
    return this.elevesService.addPersonneAutorisee(
      eleveId,
      body,
      file,
      ecoleId,
      req.user,
    );
  }

  @Post(':id/personnes-autorisees/:personneId/photo')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _: unknown,
        file: { mimetype: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/))
          cb(new BadRequestException('JPEG/PNG/WebP uniquement'), false);
        else cb(null, true);
      },
    }),
  )
  uploadPhotoPersonne(
    @Param('id', ParseObjectIdPipe) eleveId: string,
    @Param('personneId') personneId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Photo requise');
    return this.elevesService.uploadPhotoPersonne(
      eleveId,
      personneId,
      file,
      ecoleId,
      req.user,
    );
  }

  @Delete(':id/personnes-autorisees/:personneId')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  removePersonneAutorisee(
    @Param('id', ParseObjectIdPipe) eleveId: string,
    @Param('personneId') personneId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.elevesService.removePersonneAutorisee(
      eleveId,
      personneId,
      ecoleId,
      req.user,
    );
  }
}
