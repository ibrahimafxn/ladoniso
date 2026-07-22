import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { UploadService } from '../upload/upload.service';
import { CreateConsentementDto } from './dto/create-consentement.dto';
import { EleveAccessService } from '../eleves/eleve-access.service';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class ConsentsService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private uploadService: UploadService,
    private eleveAccess: EleveAccessService,
  ) {}

  async getConsentement(eleveId: string, ecoleId: string, user: RequestUser) {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('ecoleId sectionId parentIds consentementImage')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);
    return eleve.consentementImage ?? null;
  }

  async createConsentement(
    dto: CreateConsentementDto,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(dto.eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);

    if (
      eleve.consentementImage?.accord &&
      !eleve.consentementImage.dateRetrait
    ) {
      throw new BadRequestException(
        'Un consentement actif existe déjà pour cet élève',
      );
    }

    eleve.consentementImage = {
      accord: dto.accord,
      dateSignature: new Date(),
      fichierSigneUrl: dto.fichierSigneUrl ?? undefined,
      dateRetrait: null,
    };

    await eleve.save();
    return eleve.consentementImage;
  }

  /**
   * Retrait immédiat du consentement + suppression de la photo MinIO
   */
  async revoquerConsentement(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);

    if (!eleve.consentementImage || eleve.consentementImage.dateRetrait) {
      throw new BadRequestException('Aucun consentement actif à révoquer');
    }

    // Suppression immédiate de la photo
    if (eleve.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(eleve.photoMinioPath);
      } catch {
        // Silencieux — on révoque même si MinIO est indisponible
      }
      eleve.photoMinioPath = null;
    }

    eleve.consentementImage.dateRetrait = new Date();
    await eleve.save();

    return {
      message: 'Consentement révoqué et photo supprimée',
      dateRetrait: eleve.consentementImage.dateRetrait,
    };
  }
}
