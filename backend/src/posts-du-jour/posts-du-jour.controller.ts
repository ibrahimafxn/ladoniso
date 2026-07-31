import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Request,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PostsDuJourService } from './posts-du-jour.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

const IMAGE_FILTER = (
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

@Controller('api/v1/posts-du-jour')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class PostsDuJourController {
  constructor(private readonly svc: PostsDuJourService) {}

  /** POST — publier ou remplacer le post du jour d'une section */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: IMAGE_FILTER,
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  async upsert(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { sectionId: string; date?: string; legende?: string },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Photo requise');
    if (!body.sectionId) throw new BadRequestException('sectionId requis');

    const date = body.date ?? new Date().toISOString().slice(0, 10);
    return this.svc.upsert({
      ecoleId,
      sectionId: body.sectionId,
      date,
      file,
      legende: body.legende,
      auteurId: req.user.userId,
      user: req.user,
    });
  }

  /** GET — posts d'une section (récents) ou de toute l'école pour une date */
  @Get()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  getBySection(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('sectionId') sectionId?: string,
    @Query('date') date?: string,
    @Query('limit') limit?: string,
  ) {
    if (date && !sectionId) {
      return this.svc.getByEcoleDate(ecoleId, date, req.user);
    }
    if (!sectionId) throw new BadRequestException('sectionId ou date requis');
    return this.svc.getBySection(
      ecoleId,
      sectionId,
      req.user,
      limit ? parseInt(limit, 10) : 30,
    );
  }

  /** DELETE */
  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.remove(id, ecoleId, req.user);
  }
}
