import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument, SanteSubdoc } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import {
  UpdateSanteDto,
  UpdateSanteDirectionDto,
} from './dto/update-sante.dto';
import { CompletudeService } from '../completude/completude.service';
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

/**
 * Le reste de la fiche santé : constats et décisions qui n'appartiennent
 * qu'à la direction, et que la proposition parent ne touche jamais.
 */
type SanteDirectionDto = {
  asthme: boolean | null;
  eczema: boolean | null;
  vaccinationsAJour: boolean | null;
  autorisationDoliprane: boolean | null;
  seuilTemperatureDoliprane: number | null;
  numeroAssuranceMaladie: string | null;
  poids: string | null;
  taille: string | null;
  dateMesures: Date | string | null;
};

type SanteDto = Record<SanteFieldKey, string | null> &
  Partial<SanteDirectionDto> & {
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
    /**
     * Optionnelle : plusieurs suites instancient ce service à la main pour
     * éprouver le chiffrement et le cloisonnement, sans rien vouloir savoir
     * du score de complétude.
     */
    @Optional()
    private completude?: CompletudeService,
  ) {}

  async getSante(
    eleveId: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ): Promise<SanteDto | null> {
    const eleve = await this.eleveModel
      .findById(eleveId, '+parentIdsRevoques')
      .lean()
      .exec();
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
      // Vaccinations, autorisation de soins, mesures : la fiche santé ne se
      // limitait à quatre textes que parce que l'écran ne montrait qu'eux.
      // Le reste existait déjà en base, sans jamais ressortir.
      ...this.champsDirection(eleve.sante ?? null),
      updatedAt: official?.updatedAt ?? null,
      demandeParent,
    };
  }

  async updateSante(
    eleveId: string,
    dto: UpdateSanteDirectionDto,
    ecoleId?: string,
  ): Promise<SanteDto & { created: boolean }> {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (ecoleId && eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    const normalized = this.normalizeDto(dto);
    const created = !eleve.sante;
    eleve.sante = this.mergeSante(
      eleve.sante,
      {
        allergies: this.crypto.encryptIfPresent(normalized.allergies),
        pathologies: this.crypto.encryptIfPresent(normalized.pathologies),
        traitements: this.crypto.encryptIfPresent(normalized.traitements),
        medecinContact: this.crypto.encryptIfPresent(normalized.medecinContact),
      },
      dto,
    );
    eleve.santeDemandeParent = null;

    await eleve.save();

    // Allergies, vaccinations, mesures : la moitié du domaine SANTÉ du score
    // se saisit ici. Sans ce rafraîchissement, la fiche se remplissait et le
    // pourcentage restait figé sur l'état d'avant — la direction voyait son
    // travail refusé par un compteur qui n'avait simplement pas été relu.
    if (ecoleId) {
      await this.completude?.rafraichir(ecoleId, eleveId);
    }

    return {
      created,
      ...normalized,
      ...this.champsDirection(eleve.sante),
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
        ...parentLinkFilter(new Types.ObjectId(parentId)),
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
   * Applique une mise à jour en PRÉSERVANT tout ce qui n'est pas transmis.
   *
   * La règle vaut champ par champ, et c'est le point important : une clé
   * ABSENTE du patch garde sa valeur, une clé présente à `null` est un
   * effacement voulu. Écraser en bloc effacerait, à chaque enregistrement
   * partiel, des informations de sécurité que personne n'a demandé à
   * modifier — un statut vaccinal perdu parce qu'on venait de corriger une
   * allergie.
   */
  private mergeSante(
    existante: SanteSubdoc | null,
    champs: Pick<
      SanteSubdoc,
      'allergies' | 'pathologies' | 'traitements' | 'medecinContact'
    >,
    direction?: UpdateSanteDirectionDto,
  ): SanteSubdoc {
    const fourni = <T>(cle: keyof UpdateSanteDirectionDto, actuelle: T): T =>
      direction && cle in direction
        ? (direction[cle] as unknown as T)
        : actuelle;

    const poids = this.normalizeSensitiveValue(
      fourni('poids', existante?.poids ?? null),
    );
    const taille = this.normalizeSensitiveValue(
      fourni('taille', existante?.taille ?? null),
    );
    // Une mesure n'a de valeur que datée : un poids de 12 kg ne dit rien sans
    // le jour où il a été relevé. On horodate au moment où il change.
    const mesuresModifiees =
      poids !== (existante?.poids ?? null) ||
      taille !== (existante?.taille ?? null);

    const assurance = this.normalizeSensitiveValue(
      fourni<string | null>('numeroAssuranceMaladie', null),
    );

    return {
      ...champs,
      asthme: fourni('asthme', existante?.asthme ?? null),
      eczema: fourni('eczema', existante?.eczema ?? null),
      vaccinationsAJour: fourni(
        'vaccinationsAJour',
        existante?.vaccinationsAJour ?? null,
      ),
      autorisationDoliprane: fourni(
        'autorisationDoliprane',
        existante?.autorisationDoliprane ?? null,
      ),
      seuilTemperatureDoliprane: fourni(
        'seuilTemperatureDoliprane',
        existante?.seuilTemperatureDoliprane ?? null,
      ),
      // Donnée de santé identifiante : chiffrée comme les textes libres.
      numeroAssuranceMaladie:
        direction && 'numeroAssuranceMaladie' in direction
          ? this.crypto.encryptIfPresent(assurance)
          : (existante?.numeroAssuranceMaladie ?? null),
      poids,
      taille,
      dateMesures: mesuresModifiees
        ? new Date()
        : (existante?.dateMesures ?? null),
      updatedAt: new Date(),
    };
  }

  /**
   * Partie non textuelle de la fiche, déchiffrée pour l'affichage.
   *
   * Rendue séparément des quatre champs libres : elle ne suit pas le même
   * circuit d'autorisation, et un parent n'en propose jamais la correction.
   */
  private champsDirection(sante: SanteSubdoc | null): SanteDirectionDto {
    return {
      asthme: sante?.asthme ?? null,
      eczema: sante?.eczema ?? null,
      vaccinationsAJour: sante?.vaccinationsAJour ?? null,
      autorisationDoliprane: sante?.autorisationDoliprane ?? null,
      seuilTemperatureDoliprane: sante?.seuilTemperatureDoliprane ?? null,
      numeroAssuranceMaladie: this.normalizeSensitiveValue(
        this.dechiffrerSansEchouer(sante?.numeroAssuranceMaladie ?? null),
      ),
      poids: sante?.poids ?? null,
      taille: sante?.taille ?? null,
      dateMesures: sante?.dateMesures ?? null,
    };
  }

  /**
   * Un champ illisible ne fait pas échouer la consultation : il ressort à
   * `null`, comme le fait déjà `dechiffrerDossier`. Refuser d'afficher la
   * fiche entière pour un numéro d'assurance corrompu rendrait inaccessibles
   * des allergies parfaitement lisibles.
   */
  private dechiffrerSansEchouer(valeur: string | null): string | null {
    try {
      return this.crypto.decryptIfPresent(valeur);
    } catch {
      return null;
    }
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
    eleve: { parentIds?: unknown[]; parentIdsRevoques?: unknown[] },
    parentId: string,
  ): void {
    const ownsEleve = linkedParents(eleve).some(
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
