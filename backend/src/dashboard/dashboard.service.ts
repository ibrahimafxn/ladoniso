import { anneeActive } from '../schools/annee-active';
import { currentSchoolYear } from '../common/school-year';
import { Injectable, Optional } from '@nestjs/common';
import { acquisPeriodesAnnee } from '../acquis/acquis-periode';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage, Types } from 'mongoose';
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
import { ecoleObjectId } from '../common/tenant-scope';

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

type FermetureScolaire = Awaited<
  ReturnType<CalendrierScolaireService['getFermetureDuJour']>
>;

interface PresenceCount {
  _id: StatutPresence;
  count: number;
}

interface PresenceDayCount {
  _id: { date: string; statut: StatutPresence };
  count: number;
}

interface CountById {
  _id: Types.ObjectId;
  count: number;
}

interface SectionDashboardRow {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  capacite: number;
}

interface EleveIntegrityRow {
  _id: Types.ObjectId;
  prenom: string;
  nom: string;
  sectionId?: Types.ObjectId | null;
}

interface PointageJourRow {
  _id: null;
  nbPointes: number;
  nbPresents: number;
  nbPartis: number;
}

// Situation quotidienne : dernier appel disponible par élève et jour UTC.
// Le tri explicite évite toute dépendance à l’ordre des insertions.
function dernierAppel(): PipelineStage[] {
  return [
    {
      $set: {
        priorite: { $cond: [{ $eq: ['$session', 'apres_midi'] }, 1, 0] },
      },
    },
    { $sort: { priorite: -1, updatedAt: -1, _id: -1 } },
    {
      $group: {
        _id: {
          eleve: '$eleveId',
          jour: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
        },
        date: { $first: '$date' },
        statut: { $first: '$statut' },
      },
    },
  ];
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
    const sections = await this.sectionsActivesDeLAnnee(ecoleId, anneeScol);
    return sections.map((s) => s._id);
  }

  private async sectionsActivesDeLAnnee(
    ecoleId: Types.ObjectId,
    anneeScol: string,
  ): Promise<SectionDashboardRow[]> {
    return this.sectionModel
      .find({ ecoleId, anneeScol, active: true })
      .select('_id nom niveau capacite')
      .lean()
      .exec();
  }

  /** Compteurs généraux de l'école, sur l'année scolaire active */
  async getCompteurs(
    ecoleId: string,
    userId: string,
    anneeScol?: string,
    sectionIdsCourants?: Types.ObjectId[],
  ) {
    const id = ecoleObjectId(ecoleId);
    const annee = await this.resolveActiveSchoolYear(ecoleId, anneeScol);
    const sectionIds =
      sectionIdsCourants ?? (await this.sectionIdsDeLAnnee(id, annee));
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
  async getPresencesJour(
    ecoleId: string,
    date: string,
    sectionsCourantes?: Types.ObjectId[],
  ) {
    const id = ecoleObjectId(ecoleId);
    // Requête par PLAGE [jour, lendemain[ plutôt qu'égalité exacte de Date :
    // un enregistrement avec composante horaire (≠ minuit UTC) était sinon
    // silencieusement manqué, faussant le taux de présence du jour.
    const jour = new Date(date);
    const lendemain = new Date(jour.getTime() + 24 * 60 * 60 * 1000);

    // Sur la vue du jour, compter les mêmes inscrits que getCompteurs.
    // Les consultations historiques gardent le périmètre de la date demandée.
    const perimetre: PipelineStage[] = sectionsCourantes
      ? [
          {
            $lookup: {
              from: 'eleves',
              localField: '_id.eleve',
              foreignField: '_id',
              pipeline: [
                { $match: { ecoleId: id, actif: true, sectionId: { $in: sectionsCourantes } } },
                { $project: { _id: 1 } },
              ],
              as: 'inscrit',
            },
          },
          { $match: { 'inscrit.0': { $exists: true } } },
        ]
      : [];
    const rows = await this.presenceModel
      .aggregate<PresenceCount>([
        {
          $match: {
            ecoleId: id,
            date: { $gte: jour, $lt: lendemain },
          },
        },
        ...dernierAppel(),
        ...perimetre,
        { $group: { _id: '$statut', count: { $sum: 1 } } },
      ])
      .exec();

    const counts = this.presenceCounts(rows);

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

    return this.formatPresenceStats(date, counts, fermeture);
  }

  private presenceCounts(
    rows: PresenceCount[],
  ): Partial<Record<StatutPresence, number>> {
    return rows.reduce<Partial<Record<StatutPresence, number>>>((acc, row) => {
      acc[row._id] = row.count;
      return acc;
    }, {});
  }

  private formatPresenceStats(
    date: string,
    counts: Partial<Record<StatutPresence, number>>,
    fermeture: FermetureScolaire | null,
  ) {
    const present = counts[StatutPresence.PRESENT] ?? 0;
    const absent = counts[StatutPresence.ABSENT] ?? 0;
    const justifie = counts[StatutPresence.JUSTIFIE] ?? 0;
    const cantine = counts[StatutPresence.CANTINE] ?? 0;
    const total = present + absent + justifie + cantine;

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
    const dates: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dates.push(d.toISOString().slice(0, 10));
    }

    const id = ecoleObjectId(ecoleId);
    const debut = new Date(dates[0]);
    const fin = new Date(
      new Date(dates[dates.length - 1]).getTime() + 24 * 60 * 60 * 1000,
    );

    const rows = await this.presenceModel
      .aggregate<PresenceDayCount>([
        {
          $match: {
            ecoleId: id,
            date: { $gte: debut, $lt: fin },
          },
        },
        ...dernierAppel(),
        {
          $group: {
            _id: {
              date: {
                $dateToString: { format: '%Y-%m-%d', date: '$date' },
              },
              statut: '$statut',
            },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    const countsByDate = new Map<
      string,
      Partial<Record<StatutPresence, number>>
    >();
    for (const row of rows) {
      const counts = countsByDate.get(row._id.date) ?? {};
      counts[row._id.statut] = row.count;
      countsByDate.set(row._id.date, counts);
    }

    const fermetures = await Promise.all(
      dates.map((date) =>
        this.calendrierScolaire
          ? this.calendrierScolaire.getFermetureDuJour(ecoleId, new Date(date))
          : Promise.resolve(null),
      ),
    );

    return dates.map((date, index) =>
      this.formatPresenceStats(
        date,
        countsByDate.get(date) ?? {},
        fermetures[index],
      ),
    );
  }

  /** Dernier trimestre de l'année demandée, sans mêler les anciennes clés ambiguës. */
  private async resolveActiveAcquisPeriode(
    ecoleId: string,
    fallback: string,
  ): Promise<string> {
    const id = ecoleObjectId(ecoleId);
    const periodes = /^\d{4}-\d{4}$/.test(fallback)
      ? acquisPeriodesAnnee(fallback)
      : null;
    const latest = await this.acquisModel
      .findOne({
        ecoleId: id,
        periode: periodes ? { $in: periodes } : fallback,
      })
      .sort({ periode: -1 })
      .select('periode')
      .lean()
      .exec();
    return latest?.periode ?? periodes?.[0] ?? fallback;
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
    return school ? anneeActive(school) : currentSchoolYear();
  }

  /** Synthèse des acquis par niveau pour une école et une période */
  async getSyntheseAcquis(ecoleId: string, periode: string) {
    const id = ecoleObjectId(ecoleId);

    const rows = await this.acquisModel
      .aggregate<{
        _id: NiveauMaitrise;
        count: number;
      }>([
        { $match: { ecoleId: id, periode } },
        { $group: { _id: '$niveau', count: { $sum: 1 } } },
      ])
      .exec();

    const parNiveau: Record<string, number> = {
      [NiveauMaitrise.NON_EVALUE]: 0,
      [NiveauMaitrise.EN_COURS]: 0,
      [NiveauMaitrise.ACQUIS]: 0,
    };
    for (const row of rows) {
      parNiveau[row._id] = row.count;
    }

    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const acquis_total = parNiveau[NiveauMaitrise.ACQUIS] ?? 0;

    return {
      periode,
      total,
      parNiveau,
      tauxAcquis: total > 0 ? Math.round((acquis_total / total) * 100) : 0,
    };
  }

  /** Élèves par section active */
  async getElevesParSection(
    ecoleId: string,
    anneeScol: string,
    sectionsCourantes?: SectionDashboardRow[],
  ) {
    const id = ecoleObjectId(ecoleId);
    const sections =
      sectionsCourantes ?? (await this.sectionsActivesDeLAnnee(id, anneeScol));
    const sectionIds = sections.map((section) => section._id);
    const rows =
      sectionIds.length > 0
        ? await this.eleveModel
            .aggregate<CountById>([
              {
                $match: {
                  ecoleId: id,
                  sectionId: { $in: sectionIds },
                  actif: true,
                },
              },
              { $group: { _id: '$sectionId', count: { $sum: 1 } } },
            ])
            .exec()
        : [];
    const counts = new Map(rows.map((row) => [row._id.toString(), row.count]));

    return sections.map((s) => {
      const nbEleves = counts.get(s._id.toString()) ?? 0;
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
    });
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
    sectionIdsCourants?: Types.ObjectId[],
  ): Promise<IntegriteEffectifs> {
    const id = ecoleObjectId(ecoleId);
    const sectionIds =
      sectionIdsCourants ?? (await this.sectionIdsDeLAnnee(id, anneeScol));
    const sectionIdOrphelinQuery: Record<string, unknown> = {
      $exists: true,
      $ne: null,
    };
    if (sectionIds.length > 0) {
      sectionIdOrphelinQuery.$nin = sectionIds;
    }

    const [
      elevesActifs,
      sommeElevesParSection,
      elevesSansClasse,
      elevesOrphelinsRows,
    ] = await Promise.all([
      this.eleveModel.countDocuments({ ecoleId: id, actif: true }).exec(),
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          sectionId: { $in: sectionIds },
        })
        .exec(),
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          $or: [{ sectionId: { $exists: false } }, { sectionId: null }],
        })
        .exec(),
      this.eleveModel
        .find({
          ecoleId: id,
          actif: true,
          sectionId: sectionIdOrphelinQuery,
        })
        .select('prenom nom sectionId')
        .lean<EleveIntegrityRow[]>()
        .exec(),
    ]);

    const elevesOrphelins = elevesOrphelinsRows.map((e) => ({
      eleveId: e._id.toString(),
      nom: `${e.prenom} ${e.nom}`,
      sectionId: e.sectionId?.toString() ?? '',
    }));

    return {
      fiable: elevesOrphelinsRows.length === 0,
      elevesActifs,
      sommeElevesParSection,
      elevesSansClasse,
      elevesOrphelins,
    };
  }

  /** Statistiques pointage du jour */
  async getPointageJour(ecoleId: string) {
    const today = new Date().toISOString().slice(0, 10);
    const id = ecoleObjectId(ecoleId);
    const [stats] = await this.pointageModel
      .aggregate<PointageJourRow>([
        { $match: { ecoleId: id, date: today } },
        {
          $group: {
            _id: null,
            nbPointes: { $sum: 1 },
            nbPresents: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$heureArrivee', null] },
                      { $eq: ['$heureDepart', null] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            nbPartis: {
              $sum: {
                $cond: [{ $ne: ['$heureDepart', null] }, 1, 0],
              },
            },
          },
        },
      ])
      .exec();

    return {
      nbPointes: stats?.nbPointes ?? 0,
      nbPresents: stats?.nbPresents ?? 0,
      nbPartis: stats?.nbPartis ?? 0,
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
  async getAlertesSecurite(
    ecoleId: string,
    anneeScol?: string,
    sectionIdsCourants?: Types.ObjectId[],
  ) {
    const id = ecoleObjectId(ecoleId);
    const annee = await this.resolveActiveSchoolYear(ecoleId, anneeScol);
    const sectionIds =
      sectionIdsCourants ?? (await this.sectionIdsDeLAnnee(id, annee));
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
      this.hasDeclaredAllergy(eleve.sante?.allergies),
    ).length;
    const avecTraitement = elevesAvecSante.filter((eleve) =>
      this.readHealthText(eleve.sante?.traitements),
    ).length;

    return { avecAllergie, avecTraitement, sansSortieAutorisee };
  }

  private hasDeclaredAllergy(value?: string | null): boolean {
    const text = this.readHealthText(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[.! ]+$/, '');
    // Comme dans Santé classe, conserver les précisions (« Aucune sauf … »).
    if (!text || /^(r\.? ?a\.? ?s|rien a signaler|non|neant)$/.test(text))
      return false;
    return !/^aucune?(?: allergie)?(?: (?:signale|declare|connu)e?| en cours)?$/.test(
      text,
    );
  }

  private readHealthText(value?: string | null): string {
    if (!value) return '';
    try {
      return this.crypto.decryptIfPresent(value)?.trim() ?? '';
    } catch {
      // Une donnée chiffrée invalide ne doit pas devenir une fausse alerte santé.
      return '';
    }
  }

  /** Vue d'ensemble pour le directeur */
  async getVueEnsemble(
    ecoleId: string,
    periode: string | undefined,
    userId: string,
  ) {
    const today = new Date().toISOString().slice(0, 10);
    const id = ecoleObjectId(ecoleId);
    // Les anciens liens précisent parfois un trimestre. Seuls les acquis
    // utilisent cette précision, les dossiers et effectifs portent sur l’année.
    const trimestre = periode?.match(/^(\d{4}-\d{4})-T[123]$/);
    const anneeScolaire = await this.resolveActiveSchoolYear(
      ecoleId,
      trimestre?.[1] ?? periode,
    );
    const acquisPeriode = trimestre?.[0] ??
      (await this.resolveActiveAcquisPeriode(ecoleId, anneeScolaire));
    // Périmètre des élèves de l'année, pour les requêtes menées ici même.
    // `getCompteurs` et `getAlertesSecurite` le refont chez eux : ils sont
    // aussi appelés seuls, et l'année leur est passée pour éviter au moins
    // la relecture de la configuration de l'école.
    const sectionsAnnee = await this.sectionsActivesDeLAnnee(id, anneeScolaire);
    const sectionIdsAnnee = sectionsAnnee.map((section) => section._id);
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
      dossiersParStatut,
      integriteEffectifs,
    ] = await Promise.all([
      this.getCompteurs(ecoleId, userId, anneeScolaire, sectionIdsAnnee),
      this.getPresencesJour(ecoleId, today, sectionIdsAnnee),
      this.getSyntheseAcquis(ecoleId, acquisPeriode),
      this.getPresences7Jours(ecoleId),
      this.getElevesParSection(ecoleId, anneeScolaire, sectionsAnnee),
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
      this.getAlertesSecurite(ecoleId, anneeScolaire, sectionIdsAnnee),
      // Élèves actifs non affectés à une classe — typiquement juste après
      // une clôture d'année, en attente de validation de réinscription.
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          $or: [{ sectionId: { $exists: false } }, { sectionId: null }],
        })
        .exec(),
      // Une place en attente reste ouverte sans être à instruire.
      this.dossierModel
        .aggregate<{ _id: string; count: number }>([
          {
            $match: {
              ecoleId: id,
              anneeScol: anneeScolaire,
              statut: { $in: ['SOUMIS', 'EN_INSTRUCTION', 'PIECES_MANQUANTES', 'LISTE_ATTENTE'] },
            },
          },
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ])
        .exec(),
      this.verifyEffectifsIntegrity(ecoleId, anneeScolaire, sectionIdsAnnee),
    ]);

    const enAttentePlace = dossiersParStatut.find((s) => s._id === 'LISTE_ATTENTE')?.count ?? 0;
    const ouverts = dossiersParStatut.reduce((total, s) => total + s.count, 0);
    const aTraiter = ouverts - enAttentePlace;

    return {
      compteurs,
      // `presencesAujourdhui.fermeture` (libellé + dates, ADR-013) est déjà
      // porté par `getPresencesJour` — pas besoin d'un second aller-retour
      // au calendrier scolaire ici.
      presencesAujourdhui: {
        ...presencesAujourdhui,
        couvertureAppel:
          !presencesAujourdhui.jourFerme &&
          compteurs.elevesActifs > 0 &&
          presencesAujourdhui.total <= compteurs.elevesActifs
            ? Math.round((10_000 * presencesAujourdhui.total) / compteurs.elevesActifs) / 100
            : null,
      },
      acquis,
      presences7jours,
      elevesParSection,
      elevesArchives,
      prochainsEvenements,
      inscriptionsRecentes,
      pointageJour,
      alertesSecurite,
      elevesSansClasse,
      dossiers: { anneeScol: anneeScolaire, ouverts, aTraiter, enAttentePlace },
      // Compatibilité avec les clients antérieurs à la v1.
      reinscriptionsEnAttente: aTraiter,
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
