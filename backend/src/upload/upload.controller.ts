import {
  Controller,
  Post,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UploadService } from './upload.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';

export const photoFileFilter = (
  _: unknown,
  file: { mimetype: string },
  cb: (err: Error | null, accept: boolean) => void,
) => {
  if (!file.mimetype.match(/^image\/(jpeg|png|webp)$/)) {
    return cb(
      new BadRequestException('Format accepté : JPEG, PNG, WebP'),
      false,
    );
  }
  cb(null, true);
};

@Controller('api/v1/eleves')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class UploadController {
  constructor(
    private readonly uploadService: UploadService,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
  ) {}

  @Post(':id/photo')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
      fileFilter: photoFileFilter,
    }),
  )
  async uploadPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier fourni');

    const eleve = await this.eleveModel.findById(id).exec();
    if (!eleve) throw new BadRequestException('Élève introuvable');

    const objectPath = await this.uploadService.uploadPhoto(
      id,
      eleve.ecoleId.toString(),
      file.buffer,
      file.mimetype,
    );

    await this.eleveModel.findByIdAndUpdate(id, { photoMinioPath: objectPath });

    const signedUrl = await this.uploadService.getSignedUrl(objectPath);
    return { photoUrl: signedUrl };
  }
}
