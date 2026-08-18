import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  NiveauSection,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { SchoolsService } from '../schools/schools.service';
import {
  Reinscription,
  ReinscriptionDocument,
  ReinscriptionStatut,
} from './reinscription.schema';
import { InscrireEleveDto } from './dto/inscrire-eleve.dto';
import { ClotureAnneeDto } from './dto/cloture-annee.dto';
import { CreateReinscriptionDto } from './dto/create-reinscription.dto';
import { ValiderReinscriptionDto } from './dto/valider-reinscription.dto';
import { CryptoService } from '../crypto/crypto.service';
import {
  assertNiveauCoherence,
  categorieDuNiveau,
} from './reinscription-niveaux.rules';

/**
 * Seuil de température au-delà duquel le personnel peut administrer du
 * Doliprane, après avoir contacté le responsable légal. Valeur portée par
 * le document signé (« si sa température dépasse 38,5 °C »), stockée sur
 * la fiche santé avec l'autorisation pour rester opposable.
 *
 * Deviendra un attribut du consentement `ADMINISTRATION_DOLIPRANE` en
 * US-INS-10, quand chaque autorisation portera sa propre version.
 */
const SEUIL_TEMPERATURE_DOLIPRANE = 38.5;

/**
 * Mapping niveau demandé (formulaire public) → NiveauSection.
 * Seul NIDO_PLUS diverge (la valeur métier est « NIDO+ »).
 */
const NIVEAU_DEMANDE_TO_SECTION: Record<string, NiveauSection> = {
  NIDO: NiveauSection.NIDO,
  NIDO_PLUS: NiveauSection.NIDO_PLUS,
  TPS: NiveauSection.TPS,
  PS: NiveauSection.PS,
  MS: NiveauSection.MS,
  GS: NiveauSection.GS,
  CP: NiveauSection.CP,
  CE1: NiveauSection.CE1,
  CE2: NiveauSection.CE2,
  CM1: NiveauSection.CM1,
  CM2: NiveauSection.CM2,
};

@Injectable()
export class InscriptionsService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Reinscription.name)
    private reinscriptionModel: Model<ReinscriptionDocument>,
    private crypto: CryptoService,
    private schoolsService: SchoolsService,
  ) {}

  /** Affecter un élève à une section pour l'année scolaire courante de l'école. */
  async inscrire(
    ecoleIdStr: string,
    dto: InscrireEleveDto,
  ): Promise<{ message: string; sectionId: string }>;
  async inscrire(
    dto: InscrireEleveDto,
  ): Promise<{ message: string; sectionId: string }>;
  async inscrire(
    ecoleIdOrDto: string | InscrireEleveDto,
    dtoMaybe?: InscrireEleveDto,
  ) {
    const dto = typeof ecoleIdOrDto === 'string' ? dtoMaybe : ecoleIdOrDto;
    const ecoleIdStr = typeof ecoleIdOrDto === 'string' ? ecoleIdOrDto : null;
    if (!dto) throw new BadRequestException('Données d’inscription manquantes');
    this.assertValidObjectId(dto.eleveId, 'Élève introuvable');
    this.assertValidObjectId(dto.sectionId, 'Section introuvable');

    const ecoleId = ecoleIdStr ? new Types.ObjectId(ecoleIdStr) : null;
    const eleveQuery = ecoleId
      ? { _id: new Types.ObjectId(dto.eleveId), ecoleId }
      : { _id: new Types.ObjectId(dto.eleveId) };
    const sectionQuery = ecoleId
      ? { _id: new Types.ObjectId(dto.sectionId), ecoleId }
      : { _id: new Types.ObjectId(dto.sectionId) };
    const [eleve, section] = await Promise.all([
      this.findEleveLean(eleveQuery),
      this.findSectionLean(sectionQuery),
    ]);
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (!section) throw new NotFoundException('Section introuvable');
    if (!section.active) {
      throw new BadRequestException(
        `La section "${section.nom}" est archivée ou inactive.`,
      );
    }
    if (section.anneeScol !== dto.anneeScol) {
      throw new BadRequestException(
        `La section "${section.nom}" n'appartient pas à l'année ${dto.anneeScol}`,
      );
    }

    // Vérifier la capacité
    const capacityFilter: Record<string, unknown> = {
      sectionId: new Types.ObjectId(dto.sectionId),
      actif: true,
    };
    if (ecoleId) capacityFilter.ecoleId = ecoleId;
    const enrolled = await this.eleveModel
      .countDocuments(capacityFilter)
      .exec();
    if (enrolled >= section.capacite) {
      throw new BadRequestException(
        `La section "${section.nom}" est complète (${section.capacite} élèves max)`,
      );
    }

    await this.eleveModel
      .findByIdAndUpdate(dto.eleveId, {
        sectionId: new Types.ObjectId(dto.sectionId),
        actif: true,
      })
      .exec();

    return {
      message: `Élève inscrit en ${section.nom} (${dto.anneeScol})`,
      sectionId: dto.sectionId,
    };
  }

  /** Changer un élève de section */
  async changerSection(
    ecoleIdStr: string,
    eleveId: string,
    sectionId: string,
  ): Promise<{ message: string; sectionId: string }>;
  async changerSection(
    eleveId: string,
    sectionId: string,
  ): Promise<{ message: string; sectionId: string }>;
  async changerSection(
    ecoleIdOrEleveId: string,
    eleveIdOrSectionId: string,
    sectionIdMaybe?: string,
  ) {
    const hasEcoleScope = !!sectionIdMaybe;
    const ecoleIdStr = hasEcoleScope ? ecoleIdOrEleveId : null;
    const eleveId = hasEcoleScope ? eleveIdOrSectionId : ecoleIdOrEleveId;
    const sectionId = hasEcoleScope ? sectionIdMaybe : eleveIdOrSectionId;
    this.assertValidObjectId(eleveId, 'Élève introuvable');
    this.assertValidObjectId(sectionId, 'Section introuvable');

    const ecoleId = ecoleIdStr ? new Types.ObjectId(ecoleIdStr) : null;
    const eleveQuery = ecoleId
      ? { _id: new Types.ObjectId(eleveId), ecoleId }
      : { _id: new Types.ObjectId(eleveId) };
    const sectionQuery = ecoleId
      ? { _id: new Types.ObjectId(sectionId), ecoleId }
      : { _id: new Types.ObjectId(sectionId) };
    const [eleve, section] = await Promise.all([
      this.findEleveLean(eleveQuery),
      this.findSectionLean(sectionQuery),
    ]);
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (!section) throw new NotFoundException('Section introuvable');
    if (!section.active) {
      throw new BadRequestException(
        `La section "${section.nom}" est archivée ou inactive.`,
      );
    }

    await this.eleveModel
      .findByIdAndUpdate(eleveId, {
        sectionId: new Types.ObjectId(sectionId),
      })
      .exec();

    return { message: `Élève transféré en ${section.nom}`, sectionId };
  }

  /**
   * Protocole complet de clôture d'année scolaire (RG-EDU-03 → RG-EDU-06).
   *
   * Ordre volontairement défensif :
   *  1. VALIDATION (lecture seule) — l'année demandée doit être l'année
   *     active de l'école et ne pas être déjà clôturée/archivée. Aucun
   *     effet de bord tant que cette étape n'a pas réussi.
   *  2. CLÔTURE DES DONNÉES — les sections de l'année sont archivées
   *     (active = false, elles restent consultables en historique) et les
   *     élèves sont désaffectés de leurs classes (ils restent actifs :
   *     ils seront réaffectés via la validation des réinscriptions).
   *  3. BASCULE DE CONFIGURATION — statuts d'années (cloturee → archivee,
   *     active → cloturee, suivante → active) et `anneeScolaireActive`.
   *
   * Le dashboard et tous les écrans filtrés par `anneeScol` basculent alors
   * naturellement sur les données de la nouvelle période courante.
   */
  async clotureAnnee(ecoleIdStr: string, dto: ClotureAnneeDto) {
    // 1. Validation de la configuration avant toute écriture.
    await this.schoolsService.assertAnneeCloturable(ecoleIdStr, dto.anneeScol);

    const ecoleId = new Types.ObjectId(ecoleIdStr);

    // 2. Clôture des données métier de l'année.
    const sections = await this.sectionModel
      .find({ ecoleId, anneeScol: dto.anneeScol })
      .lean()
      .exec();
    const sectionIds = sections.map((s) => s._id);

    /*
     * Désaffecter ET archiver la promotion de l'année clôturée.
     *
     * La clôture ne faisait que retirer le `sectionId`. Les élèves restaient
     * `actif: true`, et comme l'élève ne porte pas d'année scolaire — c'est
     * sa section qui la porte — ils restaient comptés comme l'effectif de
     * l'école : « 160 actifs · 0 archivé » au lendemain d'une clôture, avec
     * les alertes de sécurité et les « nouveaux inscrits » qui allaient avec.
     *
     * L'archivage est le pendant exact de la réinscription : `inscrire`
     * depuis un dossier repose `actif: true` en même temps que la nouvelle
     * section. Un élève qui ne revient pas reste archivé — c'est bien l'état
     * qu'on veut, et celui que la purge RGPD attend.
     */
    const updateResult =
      sectionIds.length > 0
        ? await this.eleveModel.updateMany(
            { ecoleId, sectionId: { $in: sectionIds } },
            { $unset: { sectionId: '' }, $set: { actif: false } },
          )
        : { modifiedCount: 0 };

    // Archiver les sections de l'année clôturée.
    await this.sectionModel.updateMany(
      { ecoleId, anneeScol: dto.anneeScol },
      { active: false },
    );

    // 3. Bascule de configuration (statuts + année active suivante).
    const config = await this.schoolsService.basculerApresCloture(
      ecoleIdStr,
      dto.anneeScol,
    );

    return {
      message:
        `Clôture ${dto.anneeScol} effectuée — ${config.anneeActivee} est maintenant l'année active. ` +
        `${updateResult.modifiedCount} élève(s) archivé(s) : leur réinscription les réactivera.`,
      anneeCloturee: dto.anneeScol,
      anneeActivee: config.anneeActivee,
      sectionsArchivees: sections.length,
      elevesDesaffectes: updateResult.modifiedCount,
      elevesArchives: updateResult.modifiedCount,
      anneesScolaires: config.anneesScolaires,
      anneeScolaireActive: config.anneeScolaireActive,
    };
  }

  async deposerReinscription(slug: string, dto: CreateReinscriptionDto) {
    this.assertParcoursCoherent(dto);
    const school = await this.findSchoolBySlug(slug);
    // L'année vient de la configuration de l'école ciblée par le slug, et
    // non plus d'une constante figée sur 2026-2027.
    const anneeScol = await this.resolveAnneeScolaireCampagne(
      school._id.toString(),
    );
    assertNiveauCoherence({ ...dto, anneeScol });

    const categorie = categorieDuNiveau(dto.niveauDemande);
    const payload = {
      ...dto,
      anneeScol,
      categorie,
      source: 'formulaire-public-ladoniso',
      submittedAt: new Date().toISOString(),
    };
    const parentContact = dto.parents.mere?.telephone
      ? dto.parents.mere
      : dto.parents.pere;
    const created = await this.reinscriptionModel.create({
      ecoleId: new Types.ObjectId(school._id.toString()),
      anneeScol,
      parcours: dto.parcours,
      categorie,
      niveauDemande: dto.niveauDemande,
      enfantNomComplet: dto.enfant.nomComplet,
      parentContactNom: parentContact?.nomComplet ?? null,
      parentContactTelephone: parentContact?.telephone ?? null,
      parentContactEmail: parentContact?.email ?? null,
      donneesChiffrees: this.crypto.encrypt(JSON.stringify(payload)),
      statut: 'soumise',
    });
    return {
      id: created._id.toString(),
      anneeScol,
      statut: created.statut,
      message: 'Votre dossier de réinscription a bien été soumis.',
    };
  }

  /** Année de la campagne d'un portail public, résolue par slug d'école. */
  async anneeScolaireDuPortail(slug: string): Promise<string> {
    const school = await this.findSchoolBySlug(slug);
    return this.resolveAnneeScolaireCampagne(school._id.toString());
  }

  /**
   * Année scolaire de la campagne d'inscription d'une école.
   *
   * Une école sans année active configurée ne peut pas recevoir de dossier :
   * l'accepter créerait un dossier orphelin, rattaché à aucune période, que
   * ni la liste ni la validation ne sauraient retrouver.
   */
  async resolveAnneeScolaireCampagne(ecoleIdStr: string): Promise<string> {
    const { anneeScolaireActive } =
      await this.schoolsService.getAnneesScolaires(ecoleIdStr);
    if (!anneeScolaireActive) {
      throw new BadRequestException(
        "Les inscriptions ne sont pas ouvertes pour cet établissement. Merci de contacter l'école.",
      );
    }
    return anneeScolaireActive;
  }

  // ── Gestion administrative des réinscriptions (admin/directeur) ──────────

  /**
   * Liste les dossiers de réinscription de l'école (cloisonnement : l'école
   * provient TOUJOURS du JWT via @CurrentEcole, jamais du client).
   * Les données chiffrées ne sont pas renvoyées ici — uniquement le résumé
   * administratif + les compteurs par statut pour l'entête de l'écran.
   */
  async listerReinscriptions(
    ecoleIdStr: string,
    filtres: { statut?: ReinscriptionStatut; anneeScol?: string } = {},
  ) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const anneeScol =
      filtres.anneeScol ??
      (await this.schoolsService.getAnneesScolaires(ecoleIdStr))
        .anneeScolaireActive;
    const query: Record<string, unknown> = { ecoleId, anneeScol };
    if (filtres.statut) query.statut = filtres.statut;

    const [items, parStatut] = await Promise.all([
      this.reinscriptionModel
        .find(query)
        .select('-donneesChiffrees')
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.reinscriptionModel
        .aggregate<{
          _id: ReinscriptionStatut;
          count: number;
        }>([
          { $match: { ecoleId, anneeScol } },
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const compteurs = { soumise: 0, validee: 0, rejetee: 0 };
    for (const s of parStatut) {
      if (s._id in compteurs) compteurs[s._id] = s.count;
    }

    return {
      total: items.length,
      compteurs,
      items: items.map((r) => this.toReinscriptionSummary(r)),
    };
  }

  /**
   * Détail d'un dossier : résumé + dossier complet déchiffré pour instruction
   * par la direction. Un échec de déchiffrement ne bloque pas la consultation
   * (dossier = null, l'écran affiche le résumé administratif).
   */
  async detailReinscription(ecoleIdStr: string, id: string) {
    const reinscription = await this.findReinscriptionForEcole(ecoleIdStr, id);
    let dossier: unknown = null;
    try {
      dossier = JSON.parse(this.crypto.decrypt(reinscription.donneesChiffrees));
    } catch {
      dossier = null;
    }
    return { ...this.toReinscriptionSummary(reinscription), dossier };
  }

  /**
   * Valide un dossier de réinscription puis affecte AUTOMATIQUEMENT l'élève
   * à sa classe, en respectant le cloisonnement multi-tenant à chaque étape :
   *  - le dossier, l'élève et la section doivent appartenir à l'école du JWT ;
   *  - la section doit être active, de l'année du dossier, du niveau demandé,
   *    et disposer d'une place (contrôle de capacité identique à `inscrire`).
   * L'élève est résolu par correspondance de nom (dossier ↔ fiches élèves).
   * En cas d'homonymes, l'admin précise `eleveId`. Si aucune fiche n'existe,
   * elle est créée depuis le dossier validé, puis affectée à la classe cible.
   */
  async validerReinscription(
    ecoleIdStr: string,
    id: string,
    validateur: string,
    dto: ValiderReinscriptionDto = {},
  ) {
    const reinscription = await this.findReinscriptionForEcole(ecoleIdStr, id);
    if (reinscription.statut !== 'soumise') {
      throw new BadRequestException(
        `Ce dossier a déjà été ${reinscription.statut === 'validee' ? 'validé' : 'rejeté'}.`,
      );
    }

    const ecoleId = new Types.ObjectId(ecoleIdStr);
    let eleve = await this.resolveEleveDuDossier(
      ecoleId,
      reinscription,
      dto.eleveId,
    );
    const section = await this.resolveSectionCible(
      ecoleId,
      reinscription,
      dto.sectionId,
    );
    const payload = this.lirePayloadReinscription(reinscription);

    // Contrôle de capacité — même règle que l'inscription manuelle.
    const enrolled = await this.eleveModel
      .countDocuments({ ecoleId, sectionId: section._id, actif: true })
      .exec();
    // Si l'élève existe déjà dans cette section, il ne consomme pas de place en plus.
    const dejaDansSection =
      eleve?.sectionId?.toString() === section._id.toString();
    if (!dejaDansSection && enrolled >= section.capacite) {
      throw new BadRequestException(
        `La classe "${section.nom}" est complète (${section.capacite} élèves max). ` +
          `Choisissez une autre classe via le champ « classe cible ».`,
      );
    }

    if (eleve) {
      // Affectation automatique de l'élève existant à sa classe.
      await this.eleveModel
        .findByIdAndUpdate(
          eleve._id,
          this.buildElevePatchDepuisReinscription(
            payload,
            section._id,
            reinscription.enfantNomComplet,
          ),
        )
        .exec();
    } else {
      // Aucun élève existant : la validation direction crée la fiche élève
      // depuis le dossier public, puis l'affecte directement à la classe.
      eleve = await this.creerEleveDepuisReinscription(
        ecoleId,
        reinscription,
        section,
        payload,
      );
    }

    // Traçabilité de la décision sur le dossier.
    await this.reinscriptionModel
      .findByIdAndUpdate(reinscription._id, {
        statut: 'validee',
        valideeAt: new Date(),
        valideePar: validateur,
        eleveId: eleve._id,
        sectionAffecteeId: section._id,
        motifRejet: null,
      })
      .exec();

    return {
      message: `Dossier validé — ${eleve.prenom} ${eleve.nom} affecté(e) en ${section.nom} (${reinscription.anneeScol})`,
      eleveId: eleve._id.toString(),
      sectionId: section._id.toString(),
      sectionNom: section.nom,
    };
  }

  /** Rejette un dossier de réinscription avec un motif facultatif. */
  async rejeterReinscription(
    ecoleIdStr: string,
    id: string,
    validateur: string,
    motif?: string,
  ) {
    const reinscription = await this.findReinscriptionForEcole(ecoleIdStr, id);
    if (reinscription.statut !== 'soumise') {
      throw new BadRequestException(
        `Ce dossier a déjà été ${reinscription.statut === 'validee' ? 'validé' : 'rejeté'}.`,
      );
    }
    await this.reinscriptionModel
      .findByIdAndUpdate(reinscription._id, {
        statut: 'rejetee',
        valideeAt: new Date(),
        valideePar: validateur,
        motifRejet: motif?.trim() || null,
      })
      .exec();
    return { message: 'Dossier rejeté.' };
  }

  /** Transforme les identifiants invalides en erreur métier contrôlée. */
  private assertValidObjectId(value: string, message: string): void {
    if (!Types.ObjectId.isValid(value)) {
      throw new NotFoundException(message);
    }
  }

  private findEleveLean(query: Record<string, unknown>) {
    if ('findOne' in this.eleveModel && this.eleveModel.findOne) {
      return this.eleveModel.findOne(query).lean().exec();
    }
    return this.eleveModel.findById(query._id).lean().exec();
  }

  private findSectionLean(query: Record<string, unknown>) {
    if ('findOne' in this.sectionModel && this.sectionModel.findOne) {
      return this.sectionModel.findOne(query).lean().exec();
    }
    return this.sectionModel.findById(query._id).lean().exec();
  }

  /** Charge un dossier en vérifiant qu'il appartient bien à l'école du JWT. */
  private async findReinscriptionForEcole(ecoleIdStr: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Dossier de réinscription introuvable');
    }
    const reinscription = await this.reinscriptionModel
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .lean()
      .exec();
    if (!reinscription) {
      throw new NotFoundException('Dossier de réinscription introuvable');
    }
    return reinscription;
  }

  /**
   * Résout l'élève concerné par le dossier :
   *  - `eleveIdExplicite` fourni → vérification stricte d'appartenance à l'école ;
   *  - sinon, correspondance de nom normalisé (accents/casse/espaces ignorés,
   *    « Prénom Nom » et « Nom Prénom » acceptés) parmi les élèves de l'école.
   * Une correspondance multiple (homonymes) demande une résolution manuelle
   * explicite plutôt qu'un choix arbitraire. Une absence de correspondance
   * retourne `null` : la validation créera alors la fiche depuis le dossier.
   */
  private async resolveEleveDuDossier(
    ecoleId: Types.ObjectId,
    reinscription: { enfantNomComplet: string },
    eleveIdExplicite?: string,
  ) {
    if (eleveIdExplicite) {
      const eleve = await this.eleveModel
        .findOne({ _id: new Types.ObjectId(eleveIdExplicite), ecoleId })
        .lean()
        .exec();
      if (!eleve) {
        throw new NotFoundException('Élève introuvable dans cet établissement');
      }
      return eleve;
    }

    const cible = this.normaliserNom(reinscription.enfantNomComplet);
    const eleves = await this.eleveModel
      // Les anciens élèves peuvent avoir été archivés lors du nettoyage de
      // rentrée. La validation les réactive ensuite explicitement.
      .find({ ecoleId })
      .select('prenom nom sectionId actif')
      .lean()
      .exec();
    const correspondances = eleves.filter((e) => {
      const prenomNom = this.normaliserNom(`${e.prenom} ${e.nom}`);
      const nomPrenom = this.normaliserNom(`${e.nom} ${e.prenom}`);
      return prenomNom === cible || nomPrenom === cible;
    });

    if (correspondances.length === 1) return correspondances[0];
    if (correspondances.length > 1) {
      throw new BadRequestException(
        `Plusieurs élèves correspondent à « ${reinscription.enfantNomComplet} ». ` +
          `Sélectionnez l'élève concerné puis validez à nouveau.`,
      );
    }
    return null;
  }

  private async creerEleveDepuisReinscription(
    ecoleId: Types.ObjectId,
    reinscription: {
      enfantNomComplet: string;
      donneesChiffrees: string;
    },
    section: { _id: Types.ObjectId },
    payload: CreateReinscriptionDto | null,
  ) {
    const enfant = payload?.enfant;
    if (!payload || !enfant?.dateNaissance || !enfant.genre) {
      throw new BadRequestException(
        `Aucune fiche élève ne correspond à « ${reinscription.enfantNomComplet} » ` +
          `et le dossier ne contient pas assez d'informations pour la créer.`,
      );
    }

    const { prenom, nom } = this.decouperNomComplet(
      enfant.nomComplet || reinscription.enfantNomComplet,
    );
    return this.eleveModel.create({
      ...this.buildElevePatchDepuisReinscription(
        payload,
        section._id,
        reinscription.enfantNomComplet,
      ),
      ecoleId,
      prenom,
      nom,
    });
  }

  private buildElevePatchDepuisReinscription(
    payload: CreateReinscriptionDto | null,
    sectionId: Types.ObjectId,
    fallbackNomComplet: string,
  ): Record<string, unknown> {
    const patch: Record<string, unknown> = {
      sectionId,
      actif: true,
    };
    if (!payload?.enfant) return patch;

    const enfant = payload.enfant;
    patch.dateNaissance = new Date(`${enfant.dateNaissance}T00:00:00.000Z`);
    patch.genre = enfant.genre;
    patch.nationalite = enfant.nationalite || 'Malienne';
    patch.inscritCantine =
      payload.formuleHoraire === 'journee_complete_cantine';
    if (enfant.lieuNaissance?.trim()) {
      patch.lieuNaissance = enfant.lieuNaissance.trim();
    }
    if (typeof enfant.nombreFreresSoeurs === 'number') {
      patch.nombreFreresSoeurs = enfant.nombreFreresSoeurs;
    }

    const responsables = [
      this.buildResponsableLegal('pere', payload.parents?.pere),
      this.buildResponsableLegal('mere', payload.parents?.mere),
    ].filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (responsables.length > 0) patch.responsablesLegaux = responsables;

    const personnesAutorisees = (payload.personnesAutorisees ?? [])
      .map((p) => this.buildPersonneAutorisee(p))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (personnesAutorisees.length > 0)
      patch.personnesAutorisees = personnesAutorisees;

    const contactsUrgence = (payload.urgences ?? [])
      .map((p) => this.buildContactUrgence(p))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (contactsUrgence.length > 0) patch.contactsUrgence = contactsUrgence;

    if (payload.attentesObjectifs?.trim()) {
      patch.attentesObjectifs = payload.attentesObjectifs.trim();
    }

    if (payload.medical) patch.sante = this.buildSante(payload);
    if (payload.autorisations) {
      patch.consentementImage = {
        accord: payload.autorisations.droitImage,
        dateSignature: new Date(),
        dateRetrait: payload.autorisations.droitImage ? null : new Date(),
      };
      // Les quatre autres autorisations du dossier étaient jusqu'ici
      // collectées, signées, puis abandonnées : seul le droit à l'image
      // survivait à la validation.
      patch.autorisations = {
        initiationIslamique: payload.autorisations.initiationIslamique,
        activitesSorties: payload.autorisations.activitesSorties,
        retraitParPersonnesAutorisees:
          payload.autorisations.retraitParPersonnesAutorisees,
        reglementInterieurAccepte:
          payload.autorisations.reglementInterieurAccepte,
        dateSignature: new Date(),
      };
    }

    // La validation direction rend le dossier de réinscription prioritaire :
    // l'identité affichée dans la fiche élève reflète le formulaire validé.
    if (fallbackNomComplet) {
      const identite = this.decouperNomComplet(
        enfant.nomComplet || fallbackNomComplet,
      );
      patch.prenom = identite.prenom;
      patch.nom = identite.nom;
    }

    return patch;
  }

  private buildResponsableLegal(
    type: 'pere' | 'mere',
    personne?: { nomComplet?: string; telephone?: string; email?: string },
  ) {
    const identite = this.decouperNomCompletOptionnel(personne?.nomComplet);
    if (!identite) return null;
    return {
      type,
      prenom: identite.prenom,
      nom: identite.nom,
      telephone: personne?.telephone || null,
      email: personne?.email || null,
      adresse: null,
      situationFamiliale: null,
      autoriteParentale: true,
    };
  }

  private buildPersonneAutorisee(personne?: {
    nomComplet?: string;
    lien?: string;
    telephone?: string;
  }) {
    const identite = this.decouperNomCompletOptionnel(personne?.nomComplet);
    const lien = personne?.lien?.trim();
    if (!identite || !lien) return null;
    return {
      prenom: identite.prenom,
      nom: identite.nom,
      lienAvecEnfant: lien,
      telephone: personne?.telephone || null,
      photoMinioPath: null,
    };
  }

  /** Contact d'urgence du dossier ; ignoré si aucun nom n'est fourni. */
  private buildContactUrgence(personne?: {
    nomComplet?: string;
    telephone?: string;
    email?: string;
    lien?: string;
  }) {
    const nomComplet = personne?.nomComplet?.trim();
    if (!nomComplet) return null;
    return {
      nomComplet,
      telephone: personne?.telephone?.trim() || null,
      email: personne?.email?.trim() || null,
      lien: personne?.lien?.trim() || null,
    };
  }

  /**
   * Construit la fiche santé depuis le dossier.
   *
   * Deux changements par rapport au comportement historique :
   *  - asthme et eczéma ne sont plus fondus dans la chaîne `pathologies` :
   *    ce sont des indicateurs catégoriels distincts, non chiffrés, donc
   *    requêtables (l'équipe doit pouvoir lister les enfants concernés) ;
   *  - le statut vaccinal, l'autorisation Doliprane et son seuil, le
   *    numéro d'assurance et les mesures sont désormais persistés. Ils
   *    étaient jusqu'ici saisis et signés par le parent, puis perdus.
   */
  private buildSante(payload: CreateReinscriptionDto) {
    const medical = payload.medical;
    const pathologies = [medical.autresProblemes, medical.antecedentsMedicaux]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(' ; ');
    const medecinContact = [
      medical.medecinTraitant?.nomComplet,
      medical.medecinTraitant?.telephone,
      medical.medecinTraitant?.email,
      medical.adresseMedecin,
    ]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(' · ');

    return {
      allergies: this.crypto.encryptIfPresent(
        medical.allergies?.trim() || null,
      ),
      pathologies: this.crypto.encryptIfPresent(pathologies || null),
      traitements: this.crypto.encryptIfPresent(
        medical.traitementsEnCours?.trim() || null,
      ),
      medecinContact: this.crypto.encryptIfPresent(medecinContact || null),
      asthme: medical.asthme ?? null,
      eczema: medical.eczema ?? null,
      vaccinationsAJour: medical.vaccinationsAJour ?? null,
      autorisationDoliprane: medical.autorisationUrgenceDoliprane ?? null,
      // Le seuil figure sur le document signé : il n'est stocké que si
      // l'autorisation est effectivement accordée.
      seuilTemperatureDoliprane: medical.autorisationUrgenceDoliprane
        ? SEUIL_TEMPERATURE_DOLIPRANE
        : null,
      numeroAssuranceMaladie: this.crypto.encryptIfPresent(
        medical.numeroAssuranceMaladie?.trim() || null,
      ),
      poids: medical.poids?.trim() || null,
      taille: medical.taille?.trim() || null,
      dateMesures:
        medical.poids?.trim() || medical.taille?.trim() ? new Date() : null,
      updatedAt: new Date(),
    };
  }

  private lirePayloadReinscription(reinscription: {
    donneesChiffrees: string;
  }): CreateReinscriptionDto | null {
    try {
      return JSON.parse(
        this.crypto.decrypt(reinscription.donneesChiffrees),
      ) as CreateReinscriptionDto;
    } catch {
      return null;
    }
  }

  private decouperNomComplet(nomComplet: string) {
    const parts = nomComplet.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      throw new BadRequestException(
        `Le nom complet « ${nomComplet} » ne permet pas de créer automatiquement la fiche élève.`,
      );
    }
    return {
      prenom: parts.slice(0, -1).join(' '),
      nom: parts[parts.length - 1],
    };
  }

  private decouperNomCompletOptionnel(nomComplet?: string | null) {
    const parts = nomComplet?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (parts.length === 0) return null;
    if (parts.length === 1) {
      return { prenom: parts[0], nom: 'Non renseigné' };
    }
    return {
      prenom: parts.slice(0, -1).join(' '),
      nom: parts[parts.length - 1],
    };
  }

  /**
   * Résout la classe cible de l'affectation :
   *  - `sectionIdExplicite` fournie → vérification école + année du dossier ;
   *  - sinon, première section ACTIVE du niveau demandé (année du dossier)
   *    disposant d'une place libre.
   */
  private async resolveSectionCible(
    ecoleId: Types.ObjectId,
    reinscription: { anneeScol: string; niveauDemande: string },
    sectionIdExplicite?: string,
  ) {
    const niveau = NIVEAU_DEMANDE_TO_SECTION[reinscription.niveauDemande];
    if (!niveau) {
      throw new BadRequestException(
        `Niveau demandé inconnu : ${reinscription.niveauDemande}. Sélectionnez la classe cible manuellement.`,
      );
    }

    if (sectionIdExplicite) {
      if (!Types.ObjectId.isValid(sectionIdExplicite)) {
        throw new NotFoundException(
          'Classe introuvable dans cet établissement',
        );
      }
      const section = await this.sectionModel
        .findOne({ _id: new Types.ObjectId(sectionIdExplicite), ecoleId })
        .lean()
        .exec();
      if (!section) {
        throw new NotFoundException(
          'Classe introuvable dans cet établissement',
        );
      }
      if (section.anneeScol !== reinscription.anneeScol) {
        throw new BadRequestException(
          `La classe "${section.nom}" n'appartient pas à l'année ${reinscription.anneeScol}`,
        );
      }
      if (!section.active) {
        throw new BadRequestException(
          `La classe "${section.nom}" est archivée ou inactive.`,
        );
      }
      if (section.niveau !== niveau) {
        throw new BadRequestException(
          `La classe "${section.nom}" ne correspond pas au niveau demandé (${reinscription.niveauDemande}).`,
        );
      }
      return section;
    }
    const sections = await this.sectionModel
      .find({
        ecoleId,
        anneeScol: reinscription.anneeScol,
        niveau,
        active: true,
      })
      .lean()
      .exec();
    if (sections.length === 0) {
      throw new BadRequestException(
        `Aucune classe active de niveau ${reinscription.niveauDemande} pour ${reinscription.anneeScol}. ` +
          `Créez d'abord la classe de l'année courante avant de valider.`,
      );
    }
    for (const section of sections) {
      const enrolled = await this.eleveModel
        .countDocuments({ ecoleId, sectionId: section._id, actif: true })
        .exec();
      if (enrolled < section.capacite) return section;
    }
    throw new BadRequestException(
      `Toutes les classes de niveau ${reinscription.niveauDemande} (${reinscription.anneeScol}) sont complètes.`,
    );
  }

  /** Comparaison de noms robuste : accents, casse et espaces multiples ignorés. */
  private normaliserNom(nom: string): string {
    return nom
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  /** Projection « résumé administratif » d'un dossier (sans données chiffrées). */
  private toReinscriptionSummary(r: {
    _id: Types.ObjectId;
    anneeScol: string;
    parcours: string;
    niveauDemande: string;
    enfantNomComplet: string;
    parentContactNom: string | null;
    parentContactTelephone: string | null;
    parentContactEmail: string | null;
    statut: string;
    valideeAt: Date | null;
    valideePar: string | null;
    motifRejet?: string | null;
    eleveId?: Types.ObjectId | null;
    sectionAffecteeId?: Types.ObjectId | null;
    createdAt?: Date;
  }) {
    return {
      _id: r._id.toString(),
      anneeScol: r.anneeScol,
      parcours: r.parcours,
      niveauDemande: r.niveauDemande,
      enfantNomComplet: r.enfantNomComplet,
      parentContactNom: r.parentContactNom,
      parentContactTelephone: r.parentContactTelephone,
      parentContactEmail: r.parentContactEmail,
      statut: r.statut,
      valideeAt: r.valideeAt,
      valideePar: r.valideePar,
      motifRejet: r.motifRejet ?? null,
      eleveId: r.eleveId?.toString() ?? null,
      sectionAffecteeId: r.sectionAffecteeId?.toString() ?? null,
      createdAt: r.createdAt ?? null,
    };
  }

  private async findSchoolBySlug(slug: string) {
    const school = await this.schoolModel
      .findOne({ slug: slug.toLowerCase() })
      .exec();
    if (!school) throw new NotFoundException('École introuvable');
    return school;
  }

  private assertParcoursCoherent(dto: CreateReinscriptionDto) {
    const creche = ['NIDO', 'NIDO_PLUS', 'TPS'];
    const maternelleElementaire = [
      'PS',
      'MS',
      'GS',
      'CP',
      'CE1',
      'CE2',
      'CM1',
      'CM2',
    ];
    if (dto.parcours === 'creche' && !creche.includes(dto.niveauDemande)) {
      throw new BadRequestException(
        'Niveau incompatible avec le formulaire crèche',
      );
    }
    if (
      dto.parcours === 'maternelle-elementaire' &&
      !maternelleElementaire.includes(dto.niveauDemande)
    ) {
      throw new BadRequestException(
        'Niveau incompatible avec le formulaire maternelle-élémentaire',
      );
    }
  }
}
