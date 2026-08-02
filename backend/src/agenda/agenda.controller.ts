import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AgendaService } from './agenda.service';
import { CreateEvenementDto } from './dto/create-evenement.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

const AGENDA_IMAGE_FILTER = (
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

@Controller('api/v1/agenda')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AgendaController {
  constructor(private readonly agendaService: AgendaService) {}

  /** GET / — liste événements (parents voient uniquement visibleParents=true ;
   *  enseignant : événements école + ceux de ses sections). */
  @Get()
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findByEcole(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('dateDebut') dateDebut?: string,
    @Query('dateFin') dateFin?: string,
  ) {
    return this.agendaService.findByEcole(ecoleId, dateDebut, dateFin, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** GET /:id */
  @Get(':id')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findById(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.agendaService.findById(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /** POST — créer */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreateEvenementDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    return this.agendaService.create(
      { ...dto, ecoleId },
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
  }

  /** POST /cover — téléverser une image de couverture avant création/édition */
  @Post('cover')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: AGENDA_IMAGE_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  uploadCover(
    @CurrentEcole() ecoleId: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Aucune image fournie');
    return this.agendaService.uploadCover(
      ecoleId,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
      file,
    );
  }

  /** PUT /:id — modifier */
  @Put(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: Partial<CreateEvenementDto>,
    @Request() req: AuthRequest,
  ) {
    const isDirecteur = req.user.roles?.includes(Role.DIRECTEUR) ?? false;
    return this.agendaService.update(
      id,
      dto,
      req.user.userId,
      isDirecteur,
      req.user.ecoleId ?? '',
    );
  }

  /** DELETE /:id */
  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
  ) {
    const isDirecteur = req.user.roles?.includes(Role.DIRECTEUR) ?? false;
    return this.agendaService.remove(
      id,
      req.user.userId,
      isDirecteur,
      req.user.ecoleId ?? '',
    );
  }
}
