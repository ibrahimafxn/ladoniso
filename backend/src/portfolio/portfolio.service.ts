import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  PortfolioItem,
  PortfolioItemDocument,
  StatutValidationPortfolio,
} from './portfolio-item.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { UploadService } from '../upload/upload.service';
import { CreatePortfolioItemDto } from './dto/create-portfolio-item.dto';
import { SectionAccessService } from '../sections/section-access.service';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';
import { Role } from '../common/enums/roles.enum';

const ALLOWED_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'audio/mpeg',
  'audio/ogg',
  'video/mp4',
  'video/webm',
];
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 Mo

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class PortfolioService {
  constructor(
    @InjectModel(PortfolioItem.name)
    private itemModel: Model<PortfolioItemDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private uploadService: UploadService,
    private sectionAccess: SectionAccessService,
    private consentements: RegistreConsentementsService,
  ) {}

  /**
   * Vérifie que l'appelant peut accéder au portfolio d'un élève :
   * bonne école, périmètre parent, périmètre section enseignant.
   */
  private async assertAccesEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<void> {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    if (user.roles.includes(Role.PARENT)) {
      const owned = (eleve.parentIds ?? []).some(
        (p) => p.toString() === user.userId,
      );
      if (!owned)
        throw new ForbiddenException(
          'Accès refusé : élève hors périmètre parent',
        );
    }
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const sid = eleve.sectionId?.toString();
      if (!sid || !sectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre de section',
        );
      }
    }
  }

  async findByEleve(eleveId: string, ecoleId: string, user: RequestUser) {
    await this.assertAccesEleve(eleveId, ecoleId, user);

    const items = await this.itemModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
      })
      .lean()
      .exec();

    return Promise.all(
      items.map(async (item) => {
        let url: string | null = null;
        try {
          url = await this.uploadService.getSignedUrl(item.minioPath);
        } catch (err) {
          console.warn('[Portfolio] getSignedUrl failed:', err);
        }
        return { ...item, url };
      }),
    );
  }

  async addItem(
    dto: CreatePortfolioItemDto,
    file: Express.Multer.File,
    user: RequestUser,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      throw new BadRequestException('Type de fichier non autorisé');
    }
    if (
      (file.mimetype === 'video/mp4' || file.mimetype === 'video/webm') &&
      file.size > MAX_VIDEO_SIZE
    ) {
      throw new BadRequestException('La vidéo ne doit pas dépasser 50 Mo');
    }

    // L'élève doit appartenir à l'école et au périmètre section de l'enseignant.
    await this.assertAccesEleve(dto.eleveId, dto.ecoleId, user);

    // Le journal de vie publie des photos et des vidéos de l'enfant : sans
    // droit à l'image actif, la publication est refusée AVANT le
    // téléversement. Un contenu textuel n'est pas concerné.
    if (
      file.mimetype.startsWith('image/') ||
      file.mimetype.startsWith('video/')
    ) {
      await this.consentements.assertPublicationImageAutorisee(
        dto.ecoleId,
        dto.eleveId,
      );
    }

    const ext = file.originalname.split('.').pop() ?? 'bin';
    const objectPath = `portfolio/${dto.ecoleId}/${dto.eleveId}/${Date.now()}.${ext}`;

    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    return this.itemModel.create({
      ecoleId: new Types.ObjectId(dto.ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      titre: dto.titre,
      description: dto.description ?? null,
      typeFichier: this.mimeToType(file.mimetype) as any,
      minioPath: objectPath,
      ajoutePar: user.userId,
      domaine: (dto.domaine ?? null) as any,
      competenceIds: (dto.competenceIds ?? []).map(
        (id) => new Types.ObjectId(id),
      ),
      commentaireEnseignant: dto.commentaireEnseignant ?? null,
      niveauEleve: dto.niveauEleve ?? null,
      statutValidation: StatutValidationPortfolio.EN_ATTENTE,
      commentaireValidation: null,
      validePar: null,
      dateValidation: null,
    });
  }

  private mimeToType(mime: string): string {
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('video/')) return 'video';
    return 'document';
  }

  async deleteItem(id: string, ecoleId: string, user: RequestUser) {
    const item = await this.itemModel.findById(id).exec();
    if (!item) throw new NotFoundException('Fichier introuvable');
    if (item.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    // ENSEIGNANT/ATSEM : uniquement les fichiers d'élèves de leurs sections.
    await this.assertAccesEleve(item.eleveId.toString(), ecoleId, user);

    try {
      await this.uploadService.deletePhoto(item.minioPath);
    } catch {
      // Silencieux si MinIO indisponible
    }

    await this.itemModel.findByIdAndDelete(id).exec();
    return { message: 'Fichier supprimé' };
  }

  async validerItem(
    id: string,
    ecoleId: string,
    userId: string,
    statut: StatutValidationPortfolio,
    commentaire?: string,
  ) {
    const item = await this.itemModel.findById(id).select('ecoleId').exec();
    if (!item) throw new NotFoundException('Fichier introuvable');
    if (item.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    item.statutValidation = statut;
    item.commentaireValidation = commentaire?.trim() || null;
    item.validePar = userId;
    item.dateValidation = new Date();
    await item.save();
    return item.toObject();
  }
}
