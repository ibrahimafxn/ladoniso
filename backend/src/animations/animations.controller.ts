import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AnimationsService } from './animations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/animations')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AnimationsController {
  constructor(private readonly svc: AnimationsService) {}

  @Get()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  findByEcole(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('sectionId') sectionId?: string,
    @Query('eleveId') eleveId?: string,
  ) {
    return this.svc.findByEcole(ecoleId, sectionId, eleveId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Get(':id')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  findById(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.findById(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FilesInterceptor('medias', 50, {
      limits: { fileSize: 200 * 1024 * 1024 }, // 200 MB par fichier
      fileFilter: (
        _: unknown,
        file: { mimetype: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        if (
          !file.mimetype.match(
            /^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime|webm|avi|mov|x-msvideo))$/,
          )
        ) {
          return cb(
            new BadRequestException(
              'Formats acceptés : JPEG, PNG, WebP, GIF, MP4, MOV, WebM',
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  create(
    @UploadedFiles() files: Express.Multer.File[],
    @Body()
    body: {
      titre: string;
      description?: string;
      sectionId?: string;
      eleveId?: string;
    },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!files?.length)
      throw new BadRequestException('Au moins un fichier est requis');
    if (!body.titre?.trim())
      throw new BadRequestException('Le titre est requis');
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    return this.svc.create(
      ecoleId,
      body.titre.trim(),
      req.user.userId,
      files,
      body.description,
      body.sectionId,
      body.eleveId,
    );
  }

  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(@Param('id') id: string, @CurrentEcole() ecoleId: string) {
    return this.svc.remove(id, ecoleId);
  }
}
