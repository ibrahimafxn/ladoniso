import { RequireRecentAuth } from '../auth/session-policy';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  ForbiddenException,
  Header,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { FileInterceptor } from '@nestjs/platform-express';
import { SchoolsService } from './schools.service';
import { CreateSchoolDto } from './dto/create-school.dto';
import { SetupSchoolDto } from './dto/setup-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';
import { UpdateMonEcoleDto } from './dto/update-mon-ecole.dto';
import { UpdateAnneesScolairesDto } from './dto/update-annees-scolaires.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { Throttle } from '@nestjs/throttler';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';

const SCHOOL_BRANDING_FILTER = (
  _: unknown,
  file: { mimetype: string },
  cb: (e: Error | null, ok: boolean) => void,
) => {
  if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/)) {
    return cb(
      new BadRequestException('Format accepté : JPEG, PNG, WebP'),
      false,
    );
  }
  cb(null, true);
};

// ── Routes publiques (aucun guard) ──────────────────────────────────────────
@Controller(['api/v1/schools', 'api/v2/schools', 'api/v2/etablissements'])
export class SchoolsPublicController {
  constructor(private readonly schoolsService: SchoolsService) {}

  /**
   * POST /setup/:token — finalisation du compte directeur.
   * L'admin clique sur le lien reçu par email, choisit son mot de passe.
   */
  @Post('setup/:token')
  @HttpCode(HttpStatus.OK)
  setup(@Param('token') token: string, @Body() dto: SetupSchoolDto) {
    return this.schoolsService.setup(token, dto);
  }

  /**
   * POST /resend-setup — renvoi de l'email d'activation.
   */
  @Post('resend-setup')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  resendSetup(@Body('adminEmail') adminEmail: unknown) {
    return this.schoolsService.resendSetupEmail(adminEmail);
  }

  @Get('public/:id/login-branding')
  getPublicLoginBranding(@Param('id') id: string) {
    return this.schoolsService.getPublicLoginBranding(id);
  }

  @Get('public/by-slug/:slug/login-branding')
  getPublicLoginBrandingBySlug(@Param('slug') slug: string) {
    return this.schoolsService.getPublicLoginBrandingBySlug(slug);
  }

  @Get('public/:id/manifest.webmanifest')
  @Header('Content-Type', 'application/manifest+json')
  getPublicManifest(@Param('id') id: string) {
    return this.schoolsService.getPublicManifest(id);
  }

  @Get('public/directory')
  searchPublicDirectory(@Req() req: Request) {
    const query = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    return this.schoolsService.searchPublicDirectory(query);
  }
}

// ── Routes authentifiées ─────────────────────────────────────────────────────
@Controller(['api/v1/schools', 'api/v2/schools', 'api/v2/etablissements'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SchoolsController {
  constructor(
    private readonly schoolsService: SchoolsService,
    private readonly audit: AdminAuditService,
  ) {}

  /**
   * POST / — création directe par le concepteur SaaS (SUPER_ADMIN).
   */
  @Post()
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateSchoolDto, @Req() req: Request) {
    const ecole = await this.schoolsService.create(dto);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.CREATE',
      targetId:
        (ecole as { _id?: { toString(): string } })?._id?.toString() ?? null,
      targetLabel: dto.nom,
      metadata: {
        typeEtablissement: dto.typeEtablissement,
        ville: dto.ville,
        regionDrena: dto.regionDrena ?? null,
        compteAdminCree: !!dto.adminPassword,
      },
    });
    return ecole;
  }

  /**
   * GET / — liste de tous les établissements (SUPER_ADMIN uniquement).
   * L'admin d'une école n'a pas le droit de voir les autres tenants.
   */
  @Get()
  @Roles(Role.SUPER_ADMIN)
  findAll() {
    return this.schoolsService.findAll();
  }

  /**
   * GET /mon-ecole — infos de l'école du directeur connecté.
   */
  @Get('mon-ecole')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getMonEcole(@CurrentEcole() ecoleId: string) {
    return this.schoolsService.findByEcoleId(ecoleId);
  }

  /**
   * PATCH /mon-ecole — le directeur (ou un ADMIN) met à jour les
   * informations descriptives de son établissement. Le DTO restreint
   * les champs modifiables (cf. UpdateMonEcoleDto) — pas d'accès à
   * adminEmail, statut, tokens…
   */
  @Patch('mon-ecole')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateMonEcole(
    @CurrentEcole() ecoleId: string,
    @Body() dto: UpdateMonEcoleDto,
  ) {
    return this.schoolsService.updateMonEcole(ecoleId, dto);
  }

  /**
   * GET /mon-ecole/profil — sous-ensemble non sensible du profil de
   * l'établissement (nom, logo, localisation, année scolaire active),
   * accessible à tout utilisateur authentifié du tenant (parent, staff…).
   * Contrairement à `mon-ecole`, n'expose ni adminEmail ni coordonnées
   * du directeur.
   */
  @Get('mon-ecole/profil')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  getProfilLeger(@CurrentEcole() ecoleId: string) {
    return this.schoolsService.getProfilLeger(ecoleId);
  }

  @Get('mon-ecole/annees-scolaires')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getAnneesScolaires(@CurrentEcole() ecoleId: string) {
    return this.schoolsService.getAnneesScolaires(ecoleId);
  }

  @Patch('mon-ecole/annees-scolaires')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateAnneesScolaires(
    @CurrentEcole() ecoleId: string,
    @Body() dto: UpdateAnneesScolairesDto,
  ) {
    return this.schoolsService.updateAnneesScolaires(ecoleId, dto);
  }

  @Post('mon-ecole/logo')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: SCHOOL_BRANDING_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  uploadMonEcoleLogo(
    @CurrentEcole() ecoleId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Aucune image fournie');
    return this.schoolsService.uploadBrandingAsset(ecoleId, 'logo', file);
  }

  @Post('mon-ecole/login-visual')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: SCHOOL_BRANDING_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  uploadMonEcoleLoginVisual(
    @CurrentEcole() ecoleId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Aucune image fournie');
    return this.schoolsService.uploadBrandingAsset(
      ecoleId,
      'login-marketing',
      file,
    );
  }

  @Post(':id/logo')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: SCHOOL_BRANDING_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  async uploadSchoolLogo(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) throw new BadRequestException('Aucune image fournie');
    const result = await this.schoolsService.uploadBrandingAsset(
      id,
      'logo',
      file,
    );
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.LOGO_UPDATE',
      targetId: id,
    });
    return result;
  }

  @Post(':id/login-visual')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: SCHOOL_BRANDING_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  async uploadSchoolLoginVisual(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) throw new BadRequestException('Aucune image fournie');
    const result = await this.schoolsService.uploadBrandingAsset(
      id,
      'login-marketing',
      file,
    );
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.LOGIN_VISUAL_UPDATE',
      targetId: id,
    });
    return result;
  }

  /**
   * GET /:id — détail d'un établissement (lui-même ou n'importe lequel
   * pour le SUPER_ADMIN). Pour DIRECTEUR/ADMIN, le TenantGuard veillera
   * à ce que l'id corresponde bien à leur école.
   */
  /**
   * La route est indexée par `:id` (et non `:ecoleId`) : le TenantGuard n'y voit
   * aucune école à comparer et laissait un DIRECTEUR lire le dossier complet
   * d'un établissement tiers. Seul le SUPER_ADMIN traverse les écoles.
   */
  @Get(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  findById(@Param('id') id: string, @Req() req: AuthRequest) {
    const roles = req.user.roles ?? [];
    if (!roles.includes(Role.SUPER_ADMIN) && id !== req.user.ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    return this.schoolsService.findById(id);
  }

  /**
   * PATCH /:id — mise à jour d'un établissement par le SUPER_ADMIN.
   */
  @Patch(':id')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async updateById(
    @Param('id') id: string,
    @Body() dto: UpdateSchoolDto,
    @Req() req: Request,
  ) {
    const ecole = await this.schoolsService.updateById(id, dto);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.UPDATE',
      targetId: id,
      targetLabel: (ecole as { nom?: string })?.nom ?? null,
      metadata: {
        updatedFields: Object.keys(dto).filter(
          (key) => (dto as Record<string, unknown>)[key] !== undefined,
        ),
      },
    });
    return ecole;
  }

  @Post(':id/archiver')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  async archive(@Param('id') id: string, @Req() req: Request) {
    const school = await this.schoolsService.archive(id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.ARCHIVE',
      targetId: id,
    });
    return school;
  }

  @Delete(':id')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async deletePermanently(
    @Param('id') id: string,
    @Body('confirmationName') confirmationName: unknown,
    @Req() req: Request,
  ) {
    const result = await this.schoolsService.deletePermanently(
      id,
      confirmationName,
    );
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.DELETE',
      targetId: id,
      targetLabel: result.schoolName,
      metadata: {
        documentsDeleted: result.documentsDeleted,
        filesDeleted: result.filesDeleted,
      },
    });
    return {
      message: 'École et données supprimées définitivement.',
      ...result,
    };
  }

  @Post(':id/restaurer')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  async restore(@Param('id') id: string, @Req() req: Request) {
    const school = await this.schoolsService.archive(id, true);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.RESTORE',
      targetId: id,
    });
    return school;
  }

  @Post(':id/preparer')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  async resumeProvisioning(@Param('id') id: string, @Req() req: Request) {
    const school = await this.schoolsService.resumeProvisioning(id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.PROVISION',
      targetId: id,
      metadata: { statut: school.provisioningStatus },
    });
    return school;
  }

  @Post(':id/invitation')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  async invite(@Param('id') id: string, @Req() req: Request) {
    const school = await this.schoolsService.findById(id);
    await this.schoolsService.resendSetupEmail(school.adminEmail, id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.INVITE',
      targetId: id,
    });
    return this.schoolsService.findById(id);
  }

  /** PATCH /:id/activer — réactivation d'un établissement (SUPER_ADMIN). */
  @Patch(':id/activer')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async activate(@Param('id') id: string, @Req() req: Request) {
    const ecole = await this.schoolsService.activate(id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.ACTIVATE',
      targetId: id,
      targetLabel: (ecole as { nom?: string })?.nom ?? null,
    });
    return ecole;
  }

  /** PATCH /:id/suspendre — suspension d'un établissement (SUPER_ADMIN). */
  @Patch(':id/suspendre')
  @RequireRecentAuth()
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async suspend(@Param('id') id: string, @Req() req: Request) {
    const ecole = await this.schoolsService.suspend(id);
    await this.audit.log({
      ...auditContext(req),
      action: 'SCHOOL.SUSPEND',
      targetId: id,
      targetLabel: (ecole as { nom?: string })?.nom ?? null,
    });
    return ecole;
  }
}
