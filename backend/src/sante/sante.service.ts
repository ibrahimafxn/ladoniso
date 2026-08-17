import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument, SanteSubdoc } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UpdateSanteDto } from './dto/update-sante.dto';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';

type SanteFieldKey =
  | 'allergies'
  | 'pathologies'
  | 'traitements'
  | 'medecinContact';

type SanteStored = Record<SanteFieldKey, string | null> & {
  updatedAt?: Date | string | null;
};

type SanteDemandeStored = Record<SanteFieldKey, string | null> & {
  submittedBy?: Types.ObjectId | string;
  submittedAt?: Date | string | null;
  statut?: 'en_attente';
};

type SanteDto = Record<SanteFieldKey, string | null> & {
  updatedAt?: Date | string | null;
  demandeParent?: SanteDemandeDto | null;
};

type SanteDemandeDto = Record<SanteFieldKey, string | null> & {
  submittedAt: Date | string | null;
  statut: 'en_attente';
};

const SANTE_FIELDS: SanteFieldKey[] = [
  'allergies',
  'pathologies',
  'traitements',
  'medecinContact',
];

@Injectable()
export class SanteService {
  private readonly logger = new Logger(SanteService.name);

  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private crypto: CryptoService,
    private sectionAccess: SectionAccessService,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private notificationRules: NotificationRulesService,
  ) {}

  async getSante(
    eleveId: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ): Promise<SanteDto | null> {
    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    if (this.usesParentScope(user.roles)) {
      this.assertParentOwnsEleve(eleve, user.userId);
    } else {
      // ENSEIGNANT/ATSEM : la fiche santé n'est lisible que pour les élèves
      // de leurs propres sections.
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

    const official = eleve.sante
      ? this.toOfficialDto(eleve.sante as SanteStored)
      : null;
    const demandeParent = eleve.santeDemandeParent
      ? this.toDemandeParentDto(eleve.santeDemandeParent as SanteDemandeStored)
      : null;

    if (!official && !demandeParent) return null;

    return {
      allergies: official?.allergies ?? null,
      pathologies: official?.pathologies ?? null,
      traitements: official?.traitements ?? null,
      medecinContact: official?.medecinContact ?? null,
      updatedAt: official?.updatedAt ?? null,
      demandeParent,
    };
  }

  async updateSante(
    eleveId: string,
    dto: UpdateSanteDto,
    ecoleId?: string,
  ): Promise<SanteDto> {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (ecoleId && eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    const normalized = this.normalizeDto(dto);
    eleve.sante = this.mergeSante(eleve.sante, {
      allergies: this.crypto.encryptIfPresent(normalized.allergies),
      pathologies: this.crypto.encryptIfPresent(normalized.pathologies),
      traitements: this.crypto.encryptIfPresent(normalized.traitements),
      medecinContact: this.crypto.encryptIfPresent(normalized.medecinContact),
    });
    eleve.santeDemandeParent = null;

    await eleve.save();

    return {
      ...normalized,
      updatedAt: eleve.sante.updatedAt,
      demandeParent: null,
    };
  }

  async proposerCorrectionParent(
    eleveId: string,
    dto: UpdateSanteDto,
    ecoleId: string,
    parentId: string,
  ): Promise<SanteDemandeDto> {
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        parentIds: new Types.ObjectId(parentId),
      })
      .exec();
    if (!eleve) {
      throw new ForbiddenException(
        'Accès refusé : élève hors périmètre parent',
      );
    }

    const normalized = this.normalizeDto(dto);
    const submittedAt = new Date();
    eleve.santeDemandeParent = {
      allergies: this.crypto.encryptIfPresent(normalized.allergies),
      pathologies: this.crypto.encryptIfPresent(normalized.pathologies),
      traitements: this.crypto.encryptIfPresent(normalized.traitements),
      medecinContact: this.crypto.encryptIfPresent(normalized.medecinContact),
      submittedBy: new Types.ObjectId(parentId),
      submittedAt,
      statut: 'en_attente',
    };

    await eleve.save();

    await this.notifyDirectionAdmins(eleveId, ecoleId, eleve.prenom, eleve.nom);

    return {
      ...normalized,
      submittedAt,
      statut: 'en_attente',
    };
  }

  async accepterDemandeParent(
    eleveId: string,
    ecoleId: string,
  ): Promise<SanteDto> {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    const demande = eleve.santeDemandeParent as SanteDemandeStored | null;
    if (!demande) {
      throw new NotFoundException('Aucune demande parent en attente');
    }

    // La demande est déjà chiffrée avec la même clé que la fiche officielle :
    // un simple transfert des valeurs suffit, pas besoin de déchiffrer/rechiffrer.
    eleve.sante = this.mergeSante(eleve.sante, {
      allergies: demande.allergies,
      pathologies: demande.pathologies,
      traitements: demande.traitements,
      medecinContact: demande.medecinContact,
    });
    eleve.santeDemandeParent = null;

    await eleve.save();

    return {
      ...this.decryptSanteFields(demande),
      updatedAt: eleve.sante.updatedAt,
      demandeParent: null,
    };
  }

  async rejeterDemandeParent(
    eleveId: string,
    ecoleId: string,
  ): Promise<SanteDto> {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    if (!eleve.santeDemandeParent) {
      throw new NotFoundException('Aucune demande parent en attente');
    }

    eleve.santeDemandeParent = null;
    await eleve.save();

    const official = eleve.sante
      ? this.toOfficialDto(eleve.sante as SanteStored)
      : null;
    return {
      allergies: official?.allergies ?? null,
      pathologies: official?.pathologies ?? null,
      traitements: official?.traitements ?? null,
      medecinContact: official?.medecinContact ?? null,
      updatedAt: official?.updatedAt ?? null,
      demandeParent: null,
    };
  }

  private async notifyDirectionAdmins(
    eleveId: string,
    ecoleId: string,
    elevePrenom: string,
    eleveNom: string,
  ): Promise<void> {
    try {
      const directionAdmins = await this.userModel
        .find({
          ecoleId,
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      const destinataireIds = directionAdmins.map((u) => u._id.toString());
      if (destinataireIds.length === 0) return;

      await this.notificationRules.dispatch({
        ecoleId,
        eventId: `sante-demande-parent:${eleveId}:${Date.now()}`,
        type: NotificationBusinessEventType.VALIDATION_REQUISE,
        recipients: { directionAdmins: destinataireIds },
        ressourceId: eleveId,
        message: `${elevePrenom} ${eleveNom} — nouvelle demande de correction de la fiche santé à valider.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification santé (demande parent) non envoyée pour l'élève ${eleveId}: ${message}`,
      );
    }
  }

  /**
   * Applique une mise à jour des quatre champs de texte libre en
   * PRÉSERVANT le reste de la fiche santé.
   *
   * Ce service ne pilote que les champs couverts par `UpdateSanteDto`. Le
   * statut vaccinal, l'autorisation Doliprane et son seuil, le numéro
   * d'assurance et les mesures viennent du dossier d'inscription : les
   * remplacer en bloc effacerait des informations de sécurité que
   * personne n'a demandé à modifier.
   */
  private mergeSante(
    existante: SanteSubdoc | null,
    champs: Pick<
      SanteSubdoc,
      'allergies' | 'pathologies' | 'traitements' | 'medecinContact'
    >,
  ): SanteSubdoc {
    return {
      ...champs,
      asthme: existante?.asthme ?? null,
      eczema: existante?.eczema ?? null,
      vaccinationsAJour: existante?.vaccinationsAJour ?? null,
      autorisationDoliprane: existante?.autorisationDoliprane ?? null,
      seuilTemperatureDoliprane: existante?.seuilTemperatureDoliprane ?? null,
      numeroAssuranceMaladie: existante?.numeroAssuranceMaladie ?? null,
      poids: existante?.poids ?? null,
      taille: existante?.taille ?? null,
      dateMesures: existante?.dateMesures ?? null,
      updatedAt: new Date(),
    };
  }

  private normalizeDto(
    dto: UpdateSanteDto,
  ): Record<SanteFieldKey, string | null> {
    return {
      allergies: this.normalizeSensitiveValue(dto.allergies),
      pathologies: this.normalizeSensitiveValue(dto.pathologies),
      traitements: this.normalizeSensitiveValue(dto.traitements),
      medecinContact: this.normalizeSensitiveValue(dto.medecinContact),
    };
  }

  private toOfficialDto(data: SanteStored): SanteDto {
    const values = this.decryptSanteFields(data);
    return {
      ...values,
      updatedAt: data.updatedAt ?? null,
    };
  }

  private toDemandeParentDto(data: SanteDemandeStored): SanteDemandeDto {
    const values = this.decryptSanteFields(data);
    return {
      ...values,
      submittedAt: data.submittedAt ?? null,
      statut: 'en_attente',
    };
  }

  private decryptSanteFields(
    data: Partial<Record<SanteFieldKey, string | null>>,
  ): Record<SanteFieldKey, string | null> {
    return SANTE_FIELDS.reduce(
      (acc, field) => {
        acc[field] = this.normalizeSensitiveValue(
          this.crypto.decryptIfPresent(data[field] ?? null),
        );
        return acc;
      },
      {} as Record<SanteFieldKey, string | null>,
    );
  }

  private assertParentOwnsEleve(
    eleve: { parentIds?: unknown[] },
    parentId: string,
  ): void {
    const ownsEleve = (eleve.parentIds ?? []).some(
      (id) => id?.toString() === parentId,
    );
    if (!ownsEleve) {
      throw new ForbiddenException(
        'Accès refusé : élève hors périmètre parent',
      );
    }
  }

  private usesParentScope(roles: string[]): boolean {
    const staffRoles = [
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.ENSEIGNANT,
      Role.ATSEM,
    ];
    return (
      roles.includes(Role.PARENT) &&
      !staffRoles.some((role) => roles.includes(role))
    );
  }

  private normalizeSensitiveValue(value?: string | null): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
