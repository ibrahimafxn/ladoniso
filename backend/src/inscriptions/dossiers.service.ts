import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import {
  NiveauSection,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { Counter, CounterDocument } from '../frais/counter.schema';
import { CryptoService } from '../crypto/crypto.service';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from './campagne-inscription.schema';
import {
  DossierScolarite,
  DossierScolariteDocument,
  StatutDossier,
  TypeDemande,
  transitionAutorisee,
} from './dossier-scolarite.schema';
import {
  CHAMPS_RESUME_DOSSIER,
  chiffrerDossier,
  dechiffrerDossier,
} from './dossier-chiffrement';
import {
  construireElevePatch,
  construireSanteInitiale,
  construireSantePatch,
  nomAffichage,
} from './dossier-eleve.mapper';
import { PiecesService } from './pieces.service';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { categorieDuNiveau } from './reinscription-niveaux.rules';

/**
 * Seuil au-delà duquel le personnel peut administrer du Doliprane après avoir
 * joint le responsable légal. Il figure sur le document signé : il est stocké
 * avec l'autorisation pour rester opposable, et n'est ici qu'une valeur par
 * défaut.
 */
const SEUIL_TEMPERATURE_DOLIPRANE = 38.5;

@Injectable()
export class DossiersService {
  private readonly logger = new Logger(DossiersService.name);

  constructor(
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(CampagneInscription.name)
    private campagneModel: Model<CampagneInscriptionDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Counter.name) private counterModel: Model<CounterDocument>,
    private crypto: CryptoService,
    private pieces: PiecesService,
    private consentements: RegistreConsentementsService,
    private notificationRules: NotificationRulesService,
  ) {}

  // ── Dépôt public ─────────────────────────────────────────────────────

  /**
   * Dépôt d'un dossier depuis le portail public.
   *
   * L'ordre est défensif : tout ce qui peut refuser la demande est évalué
   * avant la moindre écriture — campagne ouverte, type ouvert, niveau ouvert.
   * Le numéro de dossier n'est consommé qu'une fois la demande acceptée.
   *
   * Le portail ne dépose que des PREMIÈRES INSCRIPTIONS. La réinscription en
   * ligne est retirée le temps d'en arrêter la politique : rien ne relie donc
   * un dossier à une fiche élève existante, et le type n'est pas laissé au
   * client — il serait sinon possible de forger un dossier de réinscription
   * en appelant la route publique directement.
   */
  async deposer(slug: string, dto: DeposerDossierDto) {
    const school = await this.findSchoolBySlug(slug);
    const ecoleId = new Types.ObjectId(school._id.toString());
    const campagne = await this.assertCampagneOuverte(ecoleId);

    const typeDemande: TypeDemande = 'INSCRIPTION';
    this.assertTypeOuvert(campagne, typeDemande);

    const niveauDemande = dto.niveauDemande;
    this.assertNiveauOuvert(campagne, niveauDemande);

    // Rejouer une soumission identique doit rendre le même dossier, pas en
    // créer un second.
    const existant = await this.retrouverParIdempotence(ecoleId, dto);
    if (existant) return this.reponseDepot(existant, true);

    const categorie = categorieDuNiveau(niveauDemande);
    const numeroDossier = await this.genererNumeroDossier(
      ecoleId.toString(),
      campagne.anneeScol,
      typeDemande,
    );

    const dossier = chiffrerDossier(
      {
        ecoleId,
        anneeScol: campagne.anneeScol,
        campagneId: campagne._id,
        numeroDossier,
        typeDemande,
        categorie,
        niveauDemande,
        formuleHoraire: dto.formuleHoraire,
        enfant: {
          prenom: dto.enfant.prenom.trim(),
          nom: dto.enfant.nom.trim(),
          dateNaissance: dto.enfant.dateNaissance,
          genre: dto.enfant.genre,
          villeNaissance: dto.enfant.villeNaissance?.trim() || null,
          paysNaissance: dto.enfant.paysNaissance?.trim() || null,
          nationalite: dto.enfant.nationalite?.trim() || null,
        },
        responsables: this.construireResponsables(dto),
        contactsUrgence: (dto.contactsUrgence ?? [])
          .filter((u) => u.nomComplet?.trim())
          .map((u) => ({
            nomComplet: u.nomComplet!.trim(),
            lien: u.lien?.trim() || null,
            telephone: u.telephone ?? null,
            email: u.email ?? null,
          })),
        // Renseignées par la direction sur la fiche élève, plus par la
        // famille au dépôt : le dossier naît donc avec une liste vide.
        personnesAutorisees: [],
        autorisations: this.construireAutorisations(dto),
        financier: dto.financier ?? null,
        creche: dto.creche ?? null,
        statut: 'SOUMIS' as StatutDossier,
        historique: [
          {
            de: 'BROUILLON',
            vers: 'SOUMIS',
            par: 'portail-public',
            motif: null,
            le: new Date(),
          },
        ],
        // Aucun élève n'est rattaché au dépôt : le jeton nominatif, qui le
        // permettait, a été retiré et la politique de réinscription reste à
        // définir. C'est la direction qui fait le lien à l'instruction.
        eleveId: null,
        idempotencyKey: dto.idempotencyKey?.trim() || null,
      },
      this.crypto,
    );

    let created: DossierScolariteDocument;
    try {
      created = await this.dossierModel.create(dossier);
    } catch (erreur) {
      // Course entre deux soumissions concurrentes portant la même clé :
      // l'index unique tranche, on renvoie le dossier gagnant.
      const rejoue = await this.retrouverParIdempotence(ecoleId, dto);
      if (rejoue) return this.reponseDepot(rejoue, true);
      throw erreur;
    }

    // Le référentiel de pièces est instancié tout de suite : la famille doit
    // savoir dès l'écran de confirmation ce qu'il lui reste à fournir. Le
    // service ne lève pas — un incident sur les pièces ne fait pas perdre un
    // dossier déjà accepté.
    await this.pieces.genererPourDossier({
      _id: created._id,
      ecoleId,
      anneeScol: created.anneeScol,
      campagneId: created.campagneId,
      typeDemande: created.typeDemande,
      categorie: created.categorie,
      eleveId: created.eleveId,
      // Les noms sont en clair dans le dossier (seules les coordonnées sont
      // chiffrées) : la démultiplication des pièces d'identité nominatives
      // n'a donc rien à déchiffrer.
      responsables: created.responsables,
      personnesAutorisees: created.personnesAutorisees,
    });

    await this.notifierDepotALaDirection(created);

    return this.reponseDepot(created, false);
  }

  /**
   * Prévient directeur et admins qu'un dossier vient d'arriver.
   *
   * Sans cela, le dépôt était silencieux : le dossier n'existait pour la
   * direction que le jour où quelqu'un pensait à ouvrir l'écran « Dossiers ».
   * Le titre porte le nom de l'enfant et le numéro, pour que la notification
   * soit actionnable telle quelle.
   *
   * Ne lève jamais : un incident de notification ne peut pas faire perdre un
   * dossier que la famille a déjà validé et dont elle tient le numéro.
   */
  private async notifierDepotALaDirection(
    dossier: DossierScolariteDocument,
  ): Promise<void> {
    try {
      const direction = await this.userModel
        .find({
          ecoleId: dossier.ecoleId.toString(),
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      if (direction.length === 0) return;

      const enfant = nomAffichage(dossier.enfant);
      const type =
        dossier.typeDemande === 'INSCRIPTION' ? 'inscription' : 'réinscription';
      await this.notificationRules.dispatch({
        ecoleId: dossier.ecoleId.toString(),
        // Le numéro de dossier est unique et stable : rejouer le même dépôt
        // ne peut pas produire une seconde notification.
        eventId: `dossier-depose:${dossier.numeroDossier}`,
        type: NotificationBusinessEventType.VALIDATION_REQUISE,
        recipients: { directionAdmins: direction.map((u) => u._id.toString()) },
        ressourceId: dossier._id.toString(),
        message: `Nouveau dossier de ${type} — ${enfant} (${dossier.niveauDemande}), dossier ${dossier.numeroDossier}, à instruire.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification de dépôt non envoyée pour le dossier ${dossier.numeroDossier}: ${message}`,
      );
    }
  }

  /**
   * Campagne en cours d'une école, pour le portail public.
   *
   * Le formulaire en a besoin AVANT toute saisie : l'année détermine les
   * règles de niveau, et les types d'entrée ouverts déterminent si le
   * parent peut demander une première inscription ou seulement une
   * réinscription. Rien de sensible n'y transite.
   */
  async campagnePublique(slug: string) {
    const school = await this.findSchoolBySlug(slug);
    const campagne = await this.assertCampagneOuverte(
      new Types.ObjectId(school._id.toString()),
    );
    return {
      slug,
      anneeScol: campagne.anneeScol,
      typesDemandeOuverts: campagne.typesDemandeOuverts?.length
        ? campagne.typesDemandeOuverts
        : (['INSCRIPTION', 'REINSCRIPTION'] as TypeDemande[]),
      niveauxOuverts: campagne.niveauxOuverts ?? [],
      dateFermeture: campagne.dateFermeture ?? null,
    };
  }

  /**
   * Suivi par la famille : numéro de dossier + date de naissance de
   * l'enfant. Le couple évite l'énumération — connaître un numéro ne suffit
   * pas. Aucune donnée sensible n'est renvoyée, seulement l'avancement.
   */
  async suivre(slug: string, numeroDossier: string, dateNaissance: string) {
    // Paramètres de requête : absents, ils valaient `undefined` et
    // `.trim()` levait une TypeError rendue en 500 au lieu d'un refus net.
    const numero = numeroDossier?.trim().toUpperCase();
    const naissance = dateNaissance?.trim();
    if (!numero || !naissance) {
      throw new BadRequestException(
        'Le numéro de dossier et la date de naissance de l’enfant sont requis.',
      );
    }
    const school = await this.findSchoolBySlug(slug);
    const dossier = await this.dossierModel
      .findOne({
        ecoleId: new Types.ObjectId(school._id.toString()),
        numeroDossier: numero,
        'enfant.dateNaissance': naissance,
      })
      .select(
        'numeroDossier statut typeDemande niveauDemande anneeScol enfant motifDecision updatedAt',
      )
      .lean()
      .exec();
    if (!dossier) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }
    // Libellés et états seulement : la famille voit ce qu'elle doit fournir,
    // pas le contenu de son dossier.
    const pieces = await this.pieces.manquantesPourFamille(dossier._id);
    return {
      pieces,
      numeroDossier: dossier.numeroDossier,
      anneeScol: dossier.anneeScol,
      typeDemande: dossier.typeDemande,
      niveauDemande: dossier.niveauDemande,
      enfantNomComplet: dossier.enfant ? nomAffichage(dossier.enfant) : null,
      statut: dossier.statut,
      motifDecision: dossier.motifDecision ?? null,
      misAJourLe: dossier.updatedAt ?? null,
    };
  }

  // ── Instruction (direction) ──────────────────────────────────────────

  /** Liste des dossiers de l'école — aucun déchiffrement, par construction. */
  async lister(
    ecoleIdStr: string,
    filtres: {
      statut?: StatutDossier;
      anneeScol?: string;
      typeDemande?: TypeDemande;
    } = {},
  ) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const query: Record<string, unknown> = { ecoleId };
    if (filtres.anneeScol) query.anneeScol = filtres.anneeScol;
    if (filtres.statut) query.statut = filtres.statut;
    if (filtres.typeDemande) query.typeDemande = filtres.typeDemande;

    const [items, parStatut] = await Promise.all([
      this.dossierModel
        .find(query)
        .select(CHAMPS_RESUME_DOSSIER)
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.dossierModel
        .aggregate<{
          _id: StatutDossier;
          count: number;
        }>([
          {
            $match: {
              ecoleId,
              ...(filtres.anneeScol ? { anneeScol: filtres.anneeScol } : {}),
            },
          },
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const compteurs: Record<string, number> = {};
    for (const s of parStatut) compteurs[s._id] = s.count;

    return { total: items.length, compteurs, items };
  }

  /** Détail complet, déchiffré pour instruction. */
  async detail(ecoleIdStr: string, id: string) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    return dechiffrerDossier(
      dossier as unknown as Record<string, unknown>,
      this.crypto,
    );
  }

  /**
   * Applique une transition d'état. Toute transition non déclarée dans la
   * table est refusée : un dossier refusé ne peut pas redevenir inscrit.
   */
  async changerStatut(
    ecoleIdStr: string,
    id: string,
    vers: StatutDossier,
    acteur: string,
    motif?: string,
  ) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const de = dossier.statut;
    if (!transitionAutorisee(de, vers)) {
      throw new BadRequestException(
        `Transition interdite : un dossier ${de} ne peut pas passer à ${vers}.`,
      );
    }
    if (vers === 'INSCRIT') {
      throw new BadRequestException(
        "Le passage à INSCRIT s'effectue via l'inscription effective du dossier.",
      );
    }

    await this.dossierModel
      .updateOne(
        { _id: dossier._id },
        {
          statut: vers,
          motifDecision: motif?.trim() || null,
          decideLe: new Date(),
          decidePar: acteur,
          $push: {
            historique: {
              de,
              vers,
              par: acteur,
              motif: motif?.trim() || null,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    return {
      message: `Dossier ${dossier.numeroDossier} : ${de} → ${vers}`,
      statut: vers,
    };
  }

  /**
   * Inscription effective : crée ou met à jour la fiche élève depuis le
   * dossier, l'affecte à une classe, puis passe le dossier à INSCRIT.
   *
   * Le contrôle de capacité et la cohérence d'année restent ceux des
   * sections — on ne les réimplémente pas ici.
   *
   * `niveauCorrige` couvre le seul cas où l'âge ne fait pas la classe : un
   * redoublant, ou une dérogation. La famille ne déclare plus le niveau, donc
   * c'est ici — et nulle part ailleurs — que la direction peut le rectifier,
   * avec trace dans l'historique du dossier.
   */
  async inscrireDepuisDossier(
    ecoleIdStr: string,
    id: string,
    acteur: string,
    sectionIdExplicite?: string,
    niveauCorrige?: string,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);
    if (!transitionAutorisee(brut.statut, 'INSCRIT')) {
      throw new BadRequestException(
        `Un dossier ${brut.statut} ne peut pas être inscrit. Acceptez-le d'abord.`,
      );
    }

    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const dossier = dechiffrerDossier(
      brut as unknown as Record<string, unknown>,
      this.crypto,
    ) as Record<string, unknown>;

    // Le niveau corrigé est validé avant tout : `niveauVersSection` refuse
    // déjà les valeurs inconnues, mais on veut le refus AVANT d'avoir touché
    // à la fiche élève.
    const niveauRetenu = niveauCorrige?.trim() || brut.niveauDemande;
    if (niveauRetenu !== brut.niveauDemande) {
      this.niveauVersSection(niveauRetenu);
    }

    const section = await this.resoudreSection(
      ecoleId,
      brut.anneeScol,
      niveauRetenu,
      sectionIdExplicite,
    );

    const patch = construireElevePatch(dossier as never, section._id);
    const autorisations = dossier.autorisations as Record<
      string,
      unknown
    > | null;

    let eleveId = brut.eleveId;
    if (eleveId) {
      const existe = await this.eleveModel
        .findOne({ _id: eleveId, ecoleId })
        .select('_id')
        .lean()
        .exec();
      if (!existe) {
        throw new NotFoundException('Élève introuvable dans cet établissement');
      }
      // Les champs de santé sont écrits un par un : remplacer le
      // sous-document effacerait allergies, pathologies et traitements
      // saisis par l'équipe depuis la dernière inscription.
      await this.eleveModel
        .findByIdAndUpdate(eleveId, {
          ...patch,
          ...(construireSantePatch(autorisations) ?? {}),
        })
        .exec();
    } else {
      const sante = construireSanteInitiale(autorisations);
      const cree = await this.eleveModel.create({
        ...patch,
        ...(sante ? { sante } : {}),
        ecoleId,
      });
      eleveId = cree._id;
    }

    // Les consentements sont instanciés maintenant, et pas au dépôt : ils
    // sont indexés par élève, or un dossier de première inscription n'a pas
    // d'élève avant cet instant précis.
    // Le registre attend encore le Doliprane sous `medical` : la donnée a
    // changé de place dans le dossier, pas de nature.
    await this.consentements.enregistrerDepuisDossier(
      {
        _id: brut._id,
        ecoleId,
        autorisations: autorisations as Record<string, boolean | null> | null,
        medical: {
          autorisationDoliprane: (autorisations?.autorisationDoliprane ??
            null) as boolean | null,
          seuilTemperatureDoliprane:
            (autorisations?.seuilTemperatureDoliprane ?? null) as number | null,
        },
        responsables: (
          (dossier.responsables as Array<{
            prenom?: string;
            nom?: string;
          }>) ?? []
        ).map((r) => ({ nomComplet: nomAffichage(r) })),
      },
      eleveId,
      acteur,
    );

    const motifNiveau =
      niveauRetenu === brut.niveauDemande
        ? null
        : `Niveau corrigé : ${brut.niveauDemande} → ${niveauRetenu}`;

    await this.dossierModel
      .updateOne(
        { _id: brut._id },
        {
          statut: 'INSCRIT',
          niveauDemande: niveauRetenu,
          eleveId,
          sectionAffecteeId: section._id,
          decideLe: new Date(),
          decidePar: acteur,
          $push: {
            historique: {
              de: brut.statut,
              vers: 'INSCRIT',
              par: acteur,
              motif: motifNiveau,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    return {
      message: `Dossier ${brut.numeroDossier} inscrit en ${section.nom} (${brut.anneeScol})`,
      eleveId: eleveId.toString(),
      sectionId: section._id.toString(),
      sectionNom: section.nom,
      niveauDemande: niveauRetenu,
    };
  }

  // ── Campagne (direction) ─────────────────────────────────────────────

  /**
   * Campagnes de l'école, telles qu'elles sont — y compris aucune.
   *
   * Distincte de `campagnePublique`, qui LÈVE quand rien n'est ouvert : la
   * direction a précisément besoin de voir qu'il n'y a pas de campagne, ou
   * qu'elle est fermée. L'écran affichait jusqu'ici un état inventé (case
   * décochée par défaut), au risque de refermer une campagne ouverte en
   * croyant l'enregistrer.
   */
  async campagnes(ecoleIdStr: string) {
    return this.campagneModel
      .find({ ecoleId: new Types.ObjectId(ecoleIdStr) })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
  }

  /** Crée ou met à jour la campagne d'une année scolaire. */
  async definirCampagne(
    ecoleIdStr: string,
    anneeScol: string,
    patch: Partial<CampagneInscription>,
  ) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    return this.campagneModel
      .findOneAndUpdate(
        { ecoleId, anneeScol },
        { $set: { ...patch, ecoleId, anneeScol } },
        { returnDocument: 'after', upsert: true },
      )
      .lean()
      .exec();
  }

  // ── Internes ─────────────────────────────────────────────────────────

  private async findSchoolBySlug(slug: string) {
    const school = await this.schoolModel
      .findOne({ slug: slug.toLowerCase() })
      .lean()
      .exec();
    if (!school) throw new NotFoundException('École introuvable');
    return school;
  }

  private async assertCampagneOuverte(ecoleId: Types.ObjectId) {
    // L'unicité porte sur (ecoleId, anneeScol) : rien n'empêche une école
    // de laisser deux années ouvertes. Sans tri, `findOne` rendrait un
    // résultat arbitraire et le dossier serait rattaché à l'année au
    // hasard — on retient explicitement la plus récente.
    const campagne = await this.campagneModel
      .findOne({ ecoleId, ouverte: true })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
    if (!campagne) {
      throw new BadRequestException(
        "Les inscriptions ne sont pas ouvertes pour cet établissement. Merci de contacter l'école.",
      );
    }
    const maintenant = new Date();
    if (campagne.dateOuverture && maintenant < campagne.dateOuverture) {
      throw new BadRequestException(
        `Les inscriptions ouvrent le ${campagne.dateOuverture.toISOString().slice(0, 10)}.`,
      );
    }
    if (campagne.dateFermeture && maintenant > campagne.dateFermeture) {
      throw new BadRequestException(
        `Les inscriptions sont closes depuis le ${campagne.dateFermeture.toISOString().slice(0, 10)}.`,
      );
    }
    return campagne;
  }

  private assertTypeOuvert(
    campagne: { typesDemandeOuverts?: TypeDemande[] },
    typeDemande: TypeDemande,
  ) {
    const ouverts = campagne.typesDemandeOuverts ?? [];
    if (ouverts.length > 0 && !ouverts.includes(typeDemande)) {
      throw new BadRequestException(
        typeDemande === 'INSCRIPTION'
          ? "Cet établissement n'accepte pas de nouvelle inscription pour cette campagne."
          : "Cet établissement n'accepte pas de réinscription pour cette campagne.",
      );
    }
  }

  private assertNiveauOuvert(
    campagne: { niveauxOuverts?: string[] },
    niveau: string,
  ) {
    const ouverts = campagne.niveauxOuverts ?? [];
    if (ouverts.length > 0 && !ouverts.includes(niveau)) {
      throw new BadRequestException(
        `Le niveau ${niveau} n'est pas ouvert pour cette campagne.`,
      );
    }
  }

  private async retrouverParIdempotence(
    ecoleId: Types.ObjectId,
    dto: DeposerDossierDto,
  ) {
    const cle = dto.idempotencyKey?.trim();
    if (!cle) return null;
    return this.dossierModel.findOne({ ecoleId, idempotencyKey: cle }).exec();
  }

  private async genererNumeroDossier(
    ecoleId: string,
    anneeScol: string,
    typeDemande: TypeDemande,
  ): Promise<string> {
    const prefixe = typeDemande === 'INSCRIPTION' ? 'INS' : 'REI';
    const annee = anneeScol.slice(0, 4);
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: `dossier:${prefixe}:${ecoleId}:${annee}` },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true },
      )
      .exec();
    return `${prefixe}-${annee}-${String(counter.seq).padStart(5, '0')}`;
  }

  private async chargerPourEcole(ecoleIdStr: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Dossier introuvable');
    }
    const dossier = await this.dossierModel
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .lean()
      .exec();
    if (!dossier) throw new NotFoundException('Dossier introuvable');
    return dossier;
  }

  /**
   * Section cible : celle demandée explicitement, sinon la première section
   * active du niveau ayant une place. Une capacité atteinte n'est pas une
   * erreur technique — c'est le signal d'une mise en liste d'attente.
   */
  private async resoudreSection(
    ecoleId: Types.ObjectId,
    anneeScol: string,
    niveauDemande: string,
    sectionIdExplicite?: string,
  ) {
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
      if (section.anneeScol !== anneeScol) {
        throw new BadRequestException(
          `La classe "${section.nom}" n'appartient pas à l'année ${anneeScol}`,
        );
      }
      if (!section.active) {
        throw new BadRequestException(
          `La classe "${section.nom}" est archivée ou inactive.`,
        );
      }
      // Sans ce contrôle, une classe cible saisie par erreur affecterait un
      // dossier de CM2 en Petite Section : le niveau du dossier ne doit
      // jamais être contredit par la classe choisie à la main.
      if (section.niveau !== this.niveauVersSection(niveauDemande)) {
        throw new BadRequestException(
          `La classe "${section.nom}" ne correspond pas au niveau demandé (${niveauDemande}).`,
        );
      }
      await this.assertPlaceDisponible(ecoleId, section);
      return section;
    }

    const niveau = this.niveauVersSection(niveauDemande);
    const sections = await this.sectionModel
      .find({ ecoleId, anneeScol, niveau, active: true })
      .lean()
      .exec();
    if (sections.length === 0) {
      throw new BadRequestException(
        `Aucune classe active de niveau ${niveauDemande} pour ${anneeScol}. ` +
          `Créez d'abord la classe de l'année courante.`,
      );
    }
    for (const section of sections) {
      const inscrits = await this.eleveModel
        .countDocuments({ ecoleId, sectionId: section._id, actif: true })
        .exec();
      if (inscrits < section.capacite) return section;
    }
    throw new BadRequestException(
      `Toutes les classes de niveau ${niveauDemande} (${anneeScol}) sont complètes. ` +
        `Placez le dossier en liste d'attente ou choisissez une autre classe.`,
    );
  }

  private async assertPlaceDisponible(
    ecoleId: Types.ObjectId,
    section: { _id: Types.ObjectId; nom: string; capacite: number },
  ) {
    const inscrits = await this.eleveModel
      .countDocuments({ ecoleId, sectionId: section._id, actif: true })
      .exec();
    if (inscrits >= section.capacite) {
      throw new BadRequestException(
        `La classe "${section.nom}" est complète (${section.capacite} élèves max).`,
      );
    }
  }

  /** « NIDO_PLUS » est la seule valeur qui diverge (métier : « NIDO+ »). */
  private niveauVersSection(niveauDemande: string): NiveauSection {
    const niveau = (
      niveauDemande === 'NIDO_PLUS' ? 'NIDO+' : niveauDemande
    ) as NiveauSection;
    if (!Object.values(NiveauSection).includes(niveau)) {
      throw new BadRequestException(`Niveau inconnu : ${niveauDemande}`);
    }
    return niveau;
  }

  /**
   * Un parent n'est retenu que s'il porte au moins un élément d'identité :
   * une fiche « père » entièrement vide n'a rien à faire dans la liste des
   * responsables légaux.
   */
  private construireResponsables(dto: DeposerDossierDto) {
    return (['pere', 'mere'] as const)
      .map((type) => {
        const personne = dto.parents?.[type];
        const prenom = personne?.prenom?.trim();
        const nom = personne?.nom?.trim();
        if (!prenom && !nom) return null;
        return {
          type,
          prenom: prenom || 'Non renseigné',
          nom: nom || 'Non renseigné',
          telephone: personne?.telephone ?? null,
          email: personne?.email ?? null,
          adresse: null,
          situationFamiliale: null,
          autoriteParentale: true,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }

  /**
   * Le seuil de Doliprane n'est posé que si l'autorisation est donnée :
   * conserver un seuil sans autorisation laisserait croire à un accord.
   */
  private construireAutorisations(dto: DeposerDossierDto) {
    const a = dto.autorisations;
    if (!a) return null;
    return {
      initiationIslamique: a.initiationIslamique ?? null,
      activitesSorties: a.activitesSorties ?? null,
      droitImage: a.droitImage ?? null,
      retraitParPersonnesAutorisees: a.retraitParPersonnesAutorisees ?? null,
      reglementInterieurAccepte: a.reglementInterieurAccepte ?? null,
      vaccinationsAJour: a.vaccinationsAJour ?? null,
      autorisationDoliprane: a.autorisationUrgenceDoliprane ?? null,
      seuilTemperatureDoliprane: a.autorisationUrgenceDoliprane
        ? SEUIL_TEMPERATURE_DOLIPRANE
        : null,
    };
  }

  private reponseDepot(dossier: DossierScolariteDocument, rejoue: boolean) {
    return {
      id: dossier._id.toString(),
      numeroDossier: dossier.numeroDossier,
      anneeScol: dossier.anneeScol,
      typeDemande: dossier.typeDemande,
      statut: dossier.statut,
      message: rejoue
        ? 'Votre dossier avait déjà été reçu. Conservez votre numéro de dossier.'
        : 'Votre dossier a bien été reçu. Conservez votre numéro de dossier pour suivre son avancement.',
    };
  }
}
