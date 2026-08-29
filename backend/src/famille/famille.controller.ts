import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Request,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { FamilleService } from './famille.service';
import { EnseignantsImportService } from './enseignants-import.service';
import { UpdateFamilleDto } from './dto/update-famille.dto';
import { CreateParentDto } from './dto/create-parent.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { LogsService } from '../logs/logs.service';
import { ActionLog } from '../logs/journal-acces.schema';
import { photoFileFilter } from '../upload/upload.controller';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/parents')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AllParentsController {
  constructor(private readonly familleService: FamilleService) {}

  @Get()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listAllParents(@Request() req: AuthRequest) {
    return this.familleService.listAllParents(req.user.ecoleId ?? '');
  }

  @Get('par-section')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  parentsParSection(@Request() req: AuthRequest) {
    return this.familleService.parentsParSection(req.user.ecoleId ?? '');
  }
}

@Controller('api/v1/users')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class UsersListController {
  constructor(
    private readonly familleService: FamilleService,
    private readonly enseignantsImport: EnseignantsImportService,
  ) {}

  /** GET /users/enseignants/import/template — modèle Excel d'import. */
  @Get('enseignants/import/template')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  async downloadEnseignantsTemplate(@Res() res: Response): Promise<void> {
    const buf = await this.enseignantsImport.genererTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="modele-import-enseignants.xlsx"',
    );
    res.send(buf);
  }

  /**
   * POST /users/enseignants/import — import en masse des enseignants.
   * ?commit=false (défaut) : aperçu validé ; ?commit=true : crée les comptes.
   */
  @Post('enseignants/import')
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
  importEnseignants(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Request() req: AuthRequest,
    @Query('commit') commit?: string,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier reçu.');
    const ecoleId = req.user.ecoleId;
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte.');
    return this.enseignantsImport.analyser(
      file.buffer,
      ecoleId,
      commit === 'true',
    );
  }

  @Get()
  @Roles(
    Role.DIRECTEUR,
    Role.ADMIN,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SUPER_ADMIN,
  )
  listUsers(@Request() req: AuthRequest, @Query('role') role?: string) {
    // SUPER_ADMIN n'est rattaché à aucune école → on passe ecoleId='' pour
    // demander la liste globale. Les autres rôles restent scopés à leur école
    // ET à leur périmètre métier (enseignant = staff + parents de ses élèves).
    return this.familleService.listUsersByRole(req.user.ecoleId ?? '', role, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** GET /users/me — profil du compte connecté (photo incluse), pour l'en-tête d'accueil. */
  @Get('me')
  getMe(@Request() req: AuthRequest) {
    return this.familleService.getOwnProfile(req.user.userId);
  }

  @Get('enseignants')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT, Role.ATSEM, Role.PARENT)
  listEnseignants(@Request() req: AuthRequest) {
    // Pour un PARENT, le service ne retournera que les enseignants
    // des sections où sont scolarisés ses propres enfants.
    return this.familleService.listUsersByRole(
      req.user.ecoleId ?? '',
      'ENSEIGNANT',
      { userId: req.user.userId, roles: req.user.roles },
    );
  }

  @Patch(':userId/reset-password')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  resetPassword(
    @Param('userId') userId: string,
    @Body() dto: ResetPasswordDto,
    @Request() req: AuthRequest,
  ) {
    return this.familleService.resetPassword(userId, dto.password, {
      userId: req.user.userId,
      roles: req.user.roles ?? [],
      ecoleId: req.user.ecoleId ?? null,
    });
  }

  /**
   * POST /users/:userId/photo — change la photo de profil d'un membre du
   * personnel ou d'un parent. DIRECTEUR/ADMIN peuvent viser n'importe quel
   * compte de leur école ; les autres rôles (dont SUPER_ADMIN, qui n'a pas
   * d'ecoleId) ne peuvent viser qu'eux-mêmes (vérifié dans
   * FamilleService.uploadUserPhoto).
   */
  @Post(':userId/photo')
  @Roles(
    Role.DIRECTEUR,
    Role.ADMIN,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.PARENT,
    Role.SUPER_ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: photoFileFilter,
    }),
  )
  uploadUserPhoto(
    @Param('userId') userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Request() req: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier fourni');
    return this.familleService.uploadUserPhoto(
      userId,
      req.user.ecoleId ?? '',
      file.buffer,
      file.mimetype,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
    );
  }

  @Patch(':userId')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  updateUser(
    @Param('userId') userId: string,
    @Body() dto: UpdateUserDto,
    @Request() req: AuthRequest,
  ) {
    return this.familleService.updateUser(userId, dto, {
      userId: req.user.userId,
      roles: req.user.roles ?? [],
      ecoleId: req.user.ecoleId ?? null,
    });
  }

  @Delete(':userId')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  deleteUser(@Param('userId') userId: string, @Request() req: AuthRequest) {
    return this.familleService.deleteUser(userId, {
      userId: req.user.userId,
      roles: req.user.roles ?? [],
      ecoleId: req.user.ecoleId ?? null,
    });
  }
}

@Controller('api/v1/eleves/:id/famille')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class FamilleController {
  constructor(
    private readonly familleService: FamilleService,
    private readonly logsService: LogsService,
  ) {}

  /**
   * GET — Direction et parent (de son propre enfant) uniquement. Le
   * personnel de terrain (ENSEIGNANT/ATSEM/SURVEILLANT) n'a plus accès aux
   * coordonnées des responsables légaux : il consulte la fiche enfant
   * allégée à la place.
   */
  @Get()
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  async getFamille(@Param('id') id: string, @Request() req: AuthRequest) {
    const result = await this.familleService.getFamille(
      id,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
    );
    this.logsService
      .log(ActionLog.ACCESS_FAMILLE, `eleve:${id}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * PUT — Directeur uniquement
   */
  @Put()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async updateFamille(
    @Param('id') id: string,
    @Body() dto: UpdateFamilleDto,
    @Request() req: AuthRequest,
  ) {
    const result = await this.familleService.updateFamille(
      id,
      dto,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
    );
    this.logsService
      .log(ActionLog.UPDATE_FAMILLE, `eleve:${id}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * GET /parents — comptes parents liés. Réservé direction + parent
   * concerné (mêmes raisons que GET / ci-dessus).
   */
  @Get('parents')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  getParents(@Param('id') id: string, @Request() req: AuthRequest) {
    return this.familleService.getParents(
      id,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
    );
  }

  /** POST /parents — créer un compte parent et le lier */
  @Post('parents')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  createParent(
    @Param('id') id: string,
    @Body() dto: CreateParentDto,
    @Request() req: AuthRequest,
  ) {
    const ecoleId = req.user.ecoleId ?? '';
    return this.familleService.createParent(id, dto, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles ?? [],
    });
  }

  /** DELETE /parents/:userId — délier un compte parent */
  @Delete('parents/:userId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  unlinkParent(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Request() req: AuthRequest,
  ) {
    return this.familleService.unlinkParent(
      id,
      userId,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
    );
  }
}
