import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Presence,
  PresenceDocument,
  StatutPresence,
} from '../presences/presence.schema';
import {
  Acquis,
  AcquisDocument,
  NiveauMaitrise,
} from '../acquis/acquis.schema';
import { Message, MessageDocument } from '../messages/message.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { Evenement, EvenementDocument } from '../agenda/evenement.schema';
import { Pointage, PointageDocument } from '../pointage/pointage.schema';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from '../inscriptions/dossier-scolarite.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { CryptoService } from '../crypto/crypto.service';
import { CalendrierScolaireService } from '../calendrier-scolaire/calendrier-scolaire.service';

/** Anomalie de rattachement détectée entre élèves actifs et sections. */
export interface EleveOrphelin {
  eleveId: string;
  nom: string;
  sectionId: string;
}

export interface IntegriteEffectifs {
  fiable: boolean;
  elevesActifs: number;
  sommeElevesParSection: number;
  elevesSansClasse: number;
  elevesOrphelins: EleveOrphelin[];
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(Message.name) private messageModel: Model<MessageDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(Evenement.name)
    private evenementModel: Model<EvenementDocument>,
    @InjectModel(Pointage.name) private pointageModel: Model<PointageDocument>,
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    private crypto: CryptoService,
    @Optional()
    @InjectModel(School.name)
    private schoolModel?: Model<SchoolDocument>,
    // Optionnel : évite de casser les tests unitaires qui instancient le
    // service directement sans DI. En production, toujours fourni par
    // CalendrierScolaireModule.
    @Optional()
    private calendrierScolaire?: CalendrierScolaireService,
  ) {}

  /**
   * Sections de l'année scolaire donnée — le périmètre de l'effectif courant.
   *
   * L'élève ne porte PAS d'année scolaire : c'est sa section qui la porte.
   * Compter les élèves sur le seul `actif: true` revenait donc à cumuler
   * toutes les promotions depuis l'ouverture de l'école, et à afficher après
   * une clôture l'effectif de l'année qu'on venait de fermer.
   */
  private async sectionIdsDeLAnnee(
    ecoleId: Types.ObjectId,
    anneeScol: string,
  ): Promise<Types.ObjectId[]> {
    const sections = await this.sectionModel
      .find({ ecoleId, anneeScol, active: true })
      .select('_id')
      .lean()
      .exec();
    return sections.map((s) => s._id);
  }

  /** Compteurs généraux de l'école, sur l'année scolaire active */
  async getCompteurs(ecoleId: string, userId: string, anneeScol?: string) {
    const id = new Types.ObjectId(ecoleId);
    const annee = await this.resolveActiveSchoolYear(ecoleId, anneeScol);
    const sectionIds = await this.sectionIdsDeLAnnee(id, annee);
    const [elevesActifs, messagesNonLus] = await Promise.all([
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          sectionId: { $in: sectionIds },
        })
        .exec(),
      // Bug corrigé : comptait tous les messages non lus de TOUTE l'école
      // (tous destinataires confondus) au lieu de ceux adressés à
      // l'utilisateur courant — un directeur sans message personnel voyait
      // le total des non-lus de tous les parents/enseignants de l'école.
      this.messageModel
        .countDocuments({
          ecoleId: id,
          destinataireId: new Types.ObjectId(userId),
          lu: false,
        })
        .exec(),
    ]);
    return { elevesActifs, messagesNonLus };
  }

  /** Taux de présence pour une date donnée */
  async getPresencesJour(ecoleId: string, date: string) {
    const id = new Types.ObjectId(ecoleId);
    // Requête par PLAGE [jour, lendemain[ plutôt qu'égalité exacte de Date :
    // un enregistrement avec composante horaire (≠ minuit UTC) était sinon
    // silencieusement manqué, faussant le taux de présence du jour.
    const jour = new Date(date);
    const lendemain = new Date(jour.getTime() + 24 * 60 * 60 * 1000);

    const presences = await this.presenceModel
      .find({
        ecoleId: id,
        date: { $gte: jour, $lt: lendemain },
      })
      .lean()
      .exec();

    const total = presences.length;
    const present = presences.filter(
      (p) => p.statut === StatutPresence.PRESENT,
    ).length;
    const justifie = presences.filter(
      (p) => p.statut === StatutPresence.JUSTIFIE,
    ).length;
    const absent = presences.filter(
      (p) => p.statut === StatutPresence.ABSENT,
    ).length;
    const cantine = presences.filter(
      (p) => p.statut === StatutPresence.CANTINE,
    ).length;

    // Un jour de congé/vacances (calendrier scolaire saisi par la direction)
    // a un total à 0 sans que ce soit un signal de tendance à la baisse :
    // on l'expose explicitement plutôt que de laisser les consommateurs
    // (météo de l'école, etc.) déduire un jour férié de `total === 0`. On
    // récupère directement le détail (libellé + dates) plutôt qu'un simple
    // booléen : même requête, et `getVueEnsemble` n'a ainsi plus besoin d'un
    // second aller-retour pour l'afficher dans la météo.
    const fermeture = this.calendrierScolaire
      ? await this.calendrierScolaire.getFermetureDuJour(ecoleId, jour)
      : null;

    return {
      date,
      total,
      present,
      absent,
      justifie,
      cantine,
      jourFerme: fermeture !== null,
      fermeture,
      tauxPresence:
        total > 0 ? Math.round(((present + cantine) / total) * 100) : 0,
    };
  }

  /** Présences sur les 7 derniers jours */
  async getPresences7Jours(ecoleId: string) {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      const p = await this.getPresencesJour(ecoleId, dateStr);
      days.push(p);
    }
    return days;
  }

  /**
   * Résout la période acquis (format semestre, ex. "2025-S1") réellement
   * utilisée sur `Acquis.periode`. `getVueEnsemble` reçoit de l'appelant une
   * année scolaire (ex. "2025-2026", pour `getElevesParSection`) — un format
   * différent qui ne correspond jamais à `Acquis.periode` et faisait échouer
   * silencieusement `getSyntheseAcquis` (0 résultat, widget toujours vide).
   * On résout donc ici la période la plus récente réellement présente en
   * base pour cette école, indépendamment du paramètre reçu.
   */
  private async resolveActiveAcquisPeriode(
    ecoleId: string,
    fallback: string,
  ): Promise<string> {
    const id = new Types.ObjectId(ecoleId);
    const latest = await this.acquisModel
      .findOne({ ecoleId: id })
      .sort({ periode: -1 })
      .select('periode')
      .lean()
      .exec();
    return latest?.periode ?? fallback;
  }

  private async resolveActiveSchoolYear(
    ecoleId: string,
    requested?: string,
  ): Promise<string> {
    if (requested) return requested;
    const school = this.schoolModel
      ? await this.schoolModel
          .findById(ecoleId)
          .select('anneeScolaireActive anneesScolaires')
          .lean()
          .exec()
      : null;
    const active =
      school?.anneeScolaireActive ??
      school?.anneesScolaires?.find((annee) => annee.statut === 'active')?.code;
    if (active) return active;

    const now = new Date();
    const year = now.getFullYear();
    return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
  }

  /** Synthèse des acquis par niveau pour une école et une période */
  async getSyntheseAcquis(ecoleId: string, periode: string) {
    const id = new Types.ObjectId(ecoleId);

    const acquis = await this.acquisModel
      .find({
        ecoleId: id,
        periode,
      })
      .lean()
      .exec();

    const total = acquis.length;
    const parNiveau: Record<string, number> = {
      [NiveauMaitrise.NON_EVALUE]: 0,
      [NiveauMaitrise.EN_COURS]: 0,
      [NiveauMaitrise.ACQUIS]: 0,
    };
    for (const a of acquis) {
      parNiveau[a.niveau] = (parNiveau[a.niveau] ?? 0) + 1;
    }

    const acquis_total = parNiveau[NiveauMaitrise.ACQUIS] ?? 0;

    return {
      periode,
      total,
      parNiveau,
      tauxAcquis: total > 0 ? Math.round((acquis_total / total) * 100) : 0,
    };
  }

  /** Élèves par section active */
  async getElevesParSection(ecoleId: string, anneeScol: string) {
    const id = new Types.ObjectId(ecoleId);
    const sections = await this.sectionModel
      .find({ ecoleId: id, anneeScol, active: true })
      .lean()
      .exec();
    return Promise.all(
      sections.map(async (s) => {
        const nbEleves = await this.eleveModel
          .countDocuments({ ecoleId: id, sectionId: s._id, actif: true })
          .exec();
        return {
          sectionId: s._id.toString(),
          nom: s.nom,
          niveau: s.niveau,
          capacite: s.capacite,
          nbEleves,
          // Garde contre capacité nulle/absente (sinon NaN/Infinity).
          tauxRemplissage:
            s.capacite > 0 ? Math.round((nbEleves / s.capacite) * 100) : 0,
        };
      }),
    );
  }

  /**
   * Réconcilie l'effectif total (`Eleve.actif`) avec sa répartition par
   * section pour l'année scolaire donnée.
   *
   * `getElevesParSection` ne compte que les élèves rattachés à une section
   * `active: true` de l'année en cours ; `elevesSansClasse` (dans
   * `getVueEnsemble`) ne détecte que les élèves sans `sectionId` du tout.
   * Un élève dont le `sectionId` pointe vers une section supprimée,
   * archivée, ou d'une autre année scolaire (référence pendante — jamais
   * nettoyée lors d'une clôture d'année ou d'une suppression de section)
   * n'est signalé nulle part : il est compté dans `elevesActifs` mais
   * invisible dans toute répartition par classe. Ce contrôle rend ces
   * écarts explicites au lieu de laisser les totaux du dashboard ne pas
   * s'additionner silencieusement.
   */
  async verifyEffectifsIntegrity(
    ecoleId: string,
    anneeScol: string,
  ): Promise<IntegriteEffectifs> {
    const id = new Types.ObjectId(ecoleId);

    const [eleves, sectionsValides] = await Promise.all([
      this.eleveModel
        .find({ ecoleId: id, actif: true })
        .select('prenom nom sectionId')
        .lean()
        .exec(),
      this.sectionModel
        .find({ ecoleId: id, anneeScol, active: true })
        .select('_id')
        .lean()
        .exec(),
    ]);

    const sectionIdsValides = new Set(
      sectionsValides.map((s) => s._id.toString()),
    );

    let sommeElevesParSection = 0;
    let elevesSansClasse = 0;
    const elevesOrphelins: EleveOrphelin[] = [];

    for (const e of eleves) {
      if (!e.sectionId) {
        elevesSansClasse++;
        continue;
      }
      const sectionId = e.sectionId.toString();
      if (sectionIdsValides.has(sectionId)) {
        sommeElevesParSection++;
      } else {
        elevesOrphelins.push({
          eleveId: e._id.toString(),
          nom: `${e.prenom} ${e.nom}`,
          sectionId,
        });
      }
    }

    return {
      fiable: elevesOrphelins.length === 0,
      elevesActifs: eleves.length,
      sommeElevesParSection,
      elevesSansClasse,
      elevesOrphelins,
    };
  }

  /** Statistiques pointage du jour */
  async getPointageJour(ecoleId: string) {
    const today = new Date().toISOString().slice(0, 10);
    const id = new Types.ObjectId(ecoleId);
    const pointages = await this.pointageModel
      .find({ ecoleId: id, date: today })
      .lean()
      .exec();
    return {
      nbPointes: pointages.length,
      nbPresents: pointages.filter((p) => p.heureArrivee && !p.heureDepart)
        .length,
      nbPartis: pointages.filter((p) => !!p.heureDepart).length,
    };
  }

  /**
   * Alertes santé + personnes manquantes, sur les élèves RÉELLEMENT présents
   * cette année.
   *
   * Sans la borne d'année, « 160 élèves sans autorisation de retrait »
   * dénombrait les promotions passées : une alerte permanente, que rien ne
   * pouvait faire redescendre, et que la direction apprend donc à ignorer.
   */
  async getAlertesSecurite(ecoleId: string, anneeScol?: string) {
    const id = new Types.ObjectId(ecoleId);
    const annee = await this.resolveActiveSchoolYear(ecoleId, anneeScol);
    const sectionIds = await this.sectionIdsDeLAnnee(id, annee);
    const [elevesAvecSante, sansSortieAutorisee] = await Promise.all([
      this.eleveModel
        .find({
          ecoleId: id,
          actif: true,
          sectionId: { $in: sectionIds },
          sante: { $ne: null },
        })
        .select('sante.allergies sante.traitements')
        .lean()
        .exec(),
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          sectionId: { $in: sectionIds },
          personnesAutorisees: { $size: 0 },
        })
        .exec(),
    ]);

    const avecAllergie = elevesAvecSante.filter((eleve) =>
      this.hasMeaningfulEncryptedValue(eleve.sante?.allergies),
    ).length;
    const avecTraitement = elevesAvecSante.filter((eleve) =>
      this.hasMeaningfulEncryptedValue(eleve.sante?.traitements),
    ).length;

    return { avecAllergie, avecTraitement, sansSortieAutorisee };
  }

  private hasMeaningfulEncryptedValue(value?: string | null): boolean {
    if (!value) return false;
    try {
      return !!this.crypto.decryptIfPresent(value)?.trim();
    } catch {
      // Une donnée chiffrée invalide ne doit pas devenir une fausse alerte santé.
      return false;
    }
  }

  /** Vue d'ensemble pour le directeur */
  async getVueEnsemble(
    ecoleId: string,
    periode: string | undefined,
    userId: string,
  ) {
    const today = new Date().toISOString().slice(0, 10);
    const id = new Types.ObjectId(ecoleId);
    const anneeScolaire = await this.resolveActiveSchoolYear(ecoleId, periode);
    // `periode` reçu ici est l'année scolaire (ex. "2025-2026", pour
    // `getElevesParSection`) — pas le format semestre de `Acquis.periode`.
    const acquisPeriode = await this.resolveActiveAcquisPeriode(
      ecoleId,
      anneeScolaire,
    );
    // Périmètre des élèves de l'année, pour les requêtes menées ici même.
    // `getCompteurs` et `getAlertesSecurite` le refont chez eux : ils sont
    // aussi appelés seuls, et l'année leur est passée pour éviter au moins
    // la relecture de la configuration de l'école.
    const sectionIdsAnnee = await this.sectionIdsDeLAnnee(id, anneeScolaire);
    const [
      compteurs,
      presencesAujourdhui,
      acquis,
      presences7jours,
      elevesParSection,
      elevesArchives,
      prochainsEvenements,
      inscriptionsRecentes,
      pointageJour,
      alertesSecurite,
      elevesSansClasse,
      reinscriptionsEnAttente,
      integriteEffectifs,
    ] = await Promise.all([
      this.getCompteurs(ecoleId, userId, anneeScolaire),
      this.getPresencesJour(ecoleId, today),
      this.getSyntheseAcquis(ecoleId, acquisPeriode),
      this.getPresences7Jours(ecoleId),
      this.getElevesParSection(ecoleId, anneeScolaire),
      this.eleveModel.countDocuments({ ecoleId: id, actif: false }).exec(),
      this.evenementModel
        .find({ ecoleId: id, dateDebut: { $gte: new Date() } })
        .sort({ dateDebut: 1 })
        .limit(5)
        .select('titre type dateDebut dateFin destinataires')
        .lean()
        .exec(),
      // Nouveaux inscrits — de l'année en cours, pas de l'école depuis
      // toujours. Sans la borne, la clôture laissait la promotion précédente
      // en tête de liste : la direction voyait « nouveaux » des enfants
      // partis l'été précédent.
      this.eleveModel
        .find({
          ecoleId: id,
          actif: true,
          sectionId: { $in: sectionIdsAnnee },
        })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('prenom nom genre createdAt sectionId')
        .lean()
        .exec(),
      this.getPointageJour(ecoleId),
      this.getAlertesSecurite(ecoleId, anneeScolaire),
      // Élèves actifs non affectés à une classe — typiquement juste après
      // une clôture d'année, en attente de validation de réinscription.
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          $or: [{ sectionId: { $exists: false } }, { sectionId: null }],
        })
        .exec(),
      // Dossiers en attente d'une action de la direction.
      //
      // Le comptage portait encore sur l'ancienne collection
      // `reinscriptions`, que le portail public n'alimente plus depuis
      // EPIC-INS : le rappel de rentrée restait donc à zéro pendant que les
      // dossiers s'empilaient dans `dossiers_scolarite`. Les trois statuts
      // retenus sont ceux qui attendent quelqu'un côté école — un dossier
      // accepté en attente de paiement attend la famille, pas la direction.
      this.dossierModel
        .countDocuments({
          ecoleId: id,
          anneeScol: anneeScolaire,
          statut: { $in: ['SOUMIS', 'EN_INSTRUCTION', 'PIECES_MANQUANTES'] },
        })
        .exec(),
      this.verifyEffectifsIntegrity(ecoleId, anneeScolaire),
    ]);

    return {
      compteurs,
      // `presencesAujourdhui.fermeture` (libellé + dates, ADR-013) est déjà
      // porté par `getPresencesJour` — pas besoin d'un second aller-retour
      // au calendrier scolaire ici.
      presencesAujourdhui,
      acquis,
      presences7jours,
      elevesParSection,
      elevesArchives,
      prochainsEvenements,
      inscriptionsRecentes,
      pointageJour,
      alertesSecurite,
      elevesSansClasse,
      reinscriptionsEnAttente,
      // Signal de fiabilité des effectifs affichés — le détail des élèves
      // orphelins (référence de section pendante) s'obtient via
      // GET /dashboard/integrite-effectifs, réservé à un usage d'investigation.
      integrite: {
        effectifsFiables: integriteEffectifs.fiable,
        elevesOrphelins: integriteEffectifs.elevesOrphelins.length,
      },
    };
  }
}
