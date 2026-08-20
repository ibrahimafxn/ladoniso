import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { Frais, FraisDocument, StatutFrais } from './frais.schema';
import { Paiement, PaiementDocument } from './paiement.schema';
import { Counter, CounterDocument } from './counter.schema';
import {
  FraisIntegriteCache,
  FraisIntegriteCacheDocument,
} from './frais-integrite-cache.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { CreateFraisDto } from './dto/create-frais.dto';
import { CreatePaiementDto } from './dto/create-paiement.dto';
import PDFDocument from 'pdfkit';

/** Anomalie détectée entre l'agrégat en cache (Frais) et les paiements réels. */
export interface AnomalieFrais {
  fraisId: string;
  eleveId: string;
  libelle: string;
  montantDu: number;
  montantPayeEnregistre: number;
  montantPayeReel: number;
  ecart: number;
  statutEnregistre: StatutFrais;
  statutAttendu: StatutFrais;
}

export interface IntegriteRecouvrement {
  fiable: boolean;
  anomaliesDetectees: number;
  verifieLe: Date;
}

export interface EleveFraisOption {
  _id: string;
  prenom: string;
  nom: string;
  sectionId: string | null;
  actif: boolean;
  classe: string | null;
}

@Injectable()
export class FraisService {
  /** Fraîcheur acceptable du signal d'intégrité affiché sur le dashboard. */
  private static readonly INTEGRITY_CACHE_TTL_MS = 30 * 60 * 1000;

  constructor(
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name) private paiementModel: Model<PaiementDocument>,
    @InjectModel(Counter.name) private counterModel: Model<CounterDocument>,
    @InjectModel(FraisIntegriteCache.name)
    private integriteCacheModel: Model<FraisIntegriteCacheDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectConnection() private connection: Connection,
  ) {}

  // ── Frais ──────────────────────────────────────────────────────────────

  async createFrais(ecoleId: string, dto: CreateFraisDto) {
    // Sans ce contrôle, un DIRECTEUR pouvait créer un frais pour l'`eleveId`
    // de N'IMPORTE QUELLE école (aucune vérification d'appartenance) : le
    // frais restait certes cloisonné par `ecoleId` sur ses propres requêtes,
    // mais `listFraisEcole`/`getImpayesParFamille` résolvent ensuite le nom
    // de l'élève par un lookup non filtré par école — de quoi révéler le nom
    // d'un élève d'un établissement tiers via un `eleveId` connu/deviné.
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(dto.eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .select('_id')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return this.fraisModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      libelle: dto.libelle,
      type: dto.type,
      montantDu: dto.montantDu,
      montantPaye: 0,
      statut: 'IMPAYE' as StatutFrais,
      anneeScol: dto.anneeScol,
      dateEcheance: dto.dateEcheance ? new Date(dto.dateEcheance) : null,
    });
  }

  async listElevesPourFrais(ecoleId: string): Promise<EleveFraisOption[]> {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleves = await this.eleveModel
      .find({ ecoleId: ecoleObjectId, actif: true })
      .select('_id prenom nom sectionId actif')
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    const sectionIds = [
      ...new Set(
        eleves
          .map((eleve) => eleve.sectionId?.toString())
          .filter((id): id is string => !!id),
      ),
    ];
    const sections = sectionIds.length
      ? await this.sectionModel
          .find({
            _id: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
            ecoleId: ecoleObjectId,
          })
          .select('nom niveau')
          .lean()
          .exec()
      : [];
    const sectionMap = new Map(
      sections.map((section) => [
        section._id.toString(),
        `${section.nom} (${section.niveau})`,
      ]),
    );

    return eleves.map((eleve) => {
      const sectionId = eleve.sectionId?.toString() ?? null;
      return {
        _id: eleve._id.toString(),
        prenom: eleve.prenom,
        nom: eleve.nom,
        sectionId,
        actif: Boolean(eleve.actif),
        classe: sectionId ? (sectionMap.get(sectionId) ?? null) : null,
      };
    });
  }

  async listFraisEleve(ecoleId: string, eleveId: string, parentId?: string) {
    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(eleveId),
          ecoleId: new Types.ObjectId(ecoleId),
          parentIds: new Types.ObjectId(parentId),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    }
    return this.fraisModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
      })
      .sort({ createdAt: -1 })
      .lean();
  }

  async listFraisEcole(ecoleId: string, anneeScol: string, statut?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      anneeScol,
    };
    if (statut) filter.statut = statut;
    const fraisList = await this.fraisModel
      .find(filter)
      .sort({ createdAt: -1 })
      .lean();

    const eleveIds = [...new Set(fraisList.map((f) => f.eleveId.toString()))];
    const eleveMap = await this.buildEleveNomMap(ecoleId, eleveIds);

    return fraisList.map((f) => ({
      ...f,
      eleveNom: eleveMap.get(f.eleveId.toString()) ?? '—',
    }));
  }

  /**
   * "Prénom Nom · Classe (Niveau)" par élève — classe omise si l'élève n'en
   * a pas. Défense en profondeur : élèves ET sections filtrés par `ecoleId`,
   * pour qu'un `eleveId`/`sectionId` mal rattaché (bug, migration, donnée
   * d'un autre établissement) ne révèle jamais d'info hors tenant.
   */
  private async buildEleveNomMap(
    ecoleId: string,
    eleveIds: string[],
  ): Promise<Map<string, string>> {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleves = await this.eleveModel
      .find({
        _id: { $in: eleveIds.map((id) => new Types.ObjectId(id)) },
        ecoleId: ecoleObjectId,
      })
      .select('prenom nom sectionId dateNaissance')
      .lean();

    const sectionIds = [
      ...new Set(
        eleves
          .map((e) => e.sectionId?.toString())
          .filter((id): id is string => !!id),
      ),
    ];
    const sections = sectionIds.length
      ? await this.sectionModel
          .find({
            _id: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
            ecoleId: ecoleObjectId,
          })
          .select('nom niveau')
          .lean()
      : [];
    const sectionMap = new Map(
      sections.map((s) => [s._id.toString(), `${s.nom} (${s.niveau})`]),
    );

    return new Map(
      eleves.map((e) => {
        const classe = e.sectionId
          ? sectionMap.get(e.sectionId.toString())
          : undefined;
        const naissance = this.formatDateFr(e.dateNaissance);
        const nom = naissance
          ? `${naissance} - ${e.prenom} ${e.nom}`
          : `${e.prenom} ${e.nom}`;
        return [e._id.toString(), classe ? `${nom} · ${classe}` : nom];
      }),
    );
  }

  /** "JJ/MM/AAAA", vide si la date est absente. */
  private formatDateFr(date: Date | string | null | undefined): string {
    if (!date) return '';
    return new Date(date).toLocaleDateString('fr-FR');
  }

  async deleteFrais(ecoleId: string, fraisId: string) {
    const session = await this.connection.startSession();
    try {
      let deleted: FraisDocument | null = null;
      await session.withTransaction(async () => {
        deleted = await this.fraisModel
          .findOneAndDelete({
            _id: new Types.ObjectId(fraisId),
            ecoleId: new Types.ObjectId(ecoleId),
          })
          .session(session);
        if (!deleted) throw new NotFoundException('Frais introuvable');
        await this.paiementModel
          .deleteMany({ fraisId: new Types.ObjectId(fraisId) })
          .session(session);
      });
      return { deleted: true };
    } finally {
      await session.endSession();
    }
  }

  // ── Paiements ──────────────────────────────────────────────────────────

  /**
   * Enregistre un paiement de façon transactionnelle et atomique.
   *
   * L'ancienne implémentation lisait `frais.montantPaye`, calculait le
   * restant dû côté application, puis écrivait le nouveau total dans une
   * requête séparée. Deux paiements concurrents sur le même frais (ex. deux
   * onglets, ou une resoumission réseau) pouvaient tous deux lire le même
   * état initial, passer la validation, puis s'écraser l'un l'autre —
   * perdant silencieusement un paiement dans `montantPaye`/`statut` tout en
   * laissant le `Paiement` réel en base : le KPI de recouvrement mentait.
   *
   * Ici, la mise à jour de `montantPaye`/`statut` est une seule opération
   * atomique dont le filtre revalide le restant dû au moment précis de
   * l'écriture (`$expr`), et la création du reçu est faite dans la même
   * transaction Mongo — soit tout est cohérent, soit rien n'est appliqué.
   */
  async enregistrerPaiement(
    ecoleId: string,
    saisiPar: string,
    dto: CreatePaiementDto,
  ) {
    if (dto.montant <= 0) throw new BadRequestException('Montant invalide');

    const session = await this.connection.startSession();
    try {
      let paiement: PaiementDocument | null = null;
      await session.withTransaction(async () => {
        const frais = await this.fraisModel
          .findOne({
            _id: new Types.ObjectId(dto.fraisId),
            ecoleId: new Types.ObjectId(ecoleId),
          })
          .session(session);
        if (!frais) throw new NotFoundException('Frais introuvable');

        const updated = await this.fraisModel
          .findOneAndUpdate(
            {
              _id: frais._id,
              $expr: {
                $lte: [{ $add: ['$montantPaye', dto.montant] }, '$montantDu'],
              },
            },
            [
              {
                $set: {
                  montantPaye: { $add: ['$montantPaye', dto.montant] },
                  statut: {
                    $switch: {
                      branches: [
                        {
                          case: {
                            $gte: [
                              { $add: ['$montantPaye', dto.montant] },
                              '$montantDu',
                            ],
                          },
                          then: 'SOLDE',
                        },
                        {
                          case: {
                            $gt: [{ $add: ['$montantPaye', dto.montant] }, 0],
                          },
                          then: 'PARTIEL',
                        },
                      ],
                      default: 'IMPAYE',
                    },
                  },
                },
              },
            ],
            // `updatePipeline: true` est requis par Mongoose 9 pour accepter
            // un tableau d'étapes d'agrégation comme document de mise à
            // jour — sans cette option, la requête lève une erreur au lieu
            // d'atteindre MongoDB (jamais détecté par les tests unitaires,
            // qui mockent `findOneAndUpdate` et n'exercent donc pas la
            // construction réelle de la requête Mongoose).
            {
              returnDocument: 'after',
              session,
              updatePipeline: true,
            },
          )
          .exec();

        if (!updated) {
          // Le restant affiché doit refléter l'état réel au moment du rejet,
          // pas l'état lu avant la tentative d'écriture — sous concurrence,
          // un autre paiement a pu s'intercaler entre les deux lectures et
          // rendre `frais.montantPaye` périmé.
          const fraisActuel = await this.fraisModel
            .findById(frais._id)
            .session(session)
            .lean();
          const restant = fraisActuel
            ? fraisActuel.montantDu - fraisActuel.montantPaye
            : 0;
          throw new BadRequestException(
            `Montant dépasse le restant dû (${restant} FCFA)`,
          );
        }

        const numeroRecu = await this.generateNumeroRecu(ecoleId, session);
        const [created] = await this.paiementModel.create(
          [
            {
              ecoleId: new Types.ObjectId(ecoleId),
              fraisId: new Types.ObjectId(dto.fraisId),
              eleveId: frais.eleveId,
              montant: dto.montant,
              modePaiement: dto.modePaiement as any,
              reference: dto.reference ?? null,
              saisiPar,
              numeroRecu,
            },
          ],
          { session },
        );
        paiement = created;
      });
      return paiement;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Réconcilie l'agrégat en cache (`Frais.montantPaye`/`statut`) avec la
   * somme réelle des `Paiement` en base. Le cache est maintenu atomiquement
   * à l'écriture (voir `enregistrerPaiement`), mais toute intervention hors
   * de ce chemin — script de migration, correction manuelle en base,
   * restauration partielle — peut le désynchroniser sans que rien ne le
   * signale. Ce contrôle rend l'écart visible au lieu de laisser le KPI de
   * recouvrement afficher un chiffre faux avec confiance.
   *
   * Calcul complet (scan de tous les `Frais` + agrégat de tous les
   * `Paiement` de l'école) : à réserver à une vérification explicite
   * (`GET /frais/integrite`) ou au réarmement du cache — pas à appeler sur
   * un chemin chaud. Le résultat, quand `anneeScol` est fourni, est
   * persisté dans `FraisIntegriteCache` pour servir `getIntegriteRecouvrement`.
   */
  async verifyFraisIntegrity(
    ecoleId: string,
    anneeScol?: string,
  ): Promise<AnomalieFrais[]> {
    const anomalies = await this.calculerAnomaliesFrais(ecoleId, anneeScol);
    if (anneeScol) {
      await this.persisterIntegriteCache(ecoleId, anneeScol, anomalies.length);
    }
    return anomalies;
  }

  /** Calcul pur de la réconciliation, sans effet de bord sur le cache. */
  private async calculerAnomaliesFrais(
    ecoleId: string,
    anneeScol?: string,
  ): Promise<AnomalieFrais[]> {
    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (anneeScol) match.anneeScol = anneeScol;

    const [fraisList, sommesParFrais] = await Promise.all([
      this.fraisModel.find(match).lean(),
      this.paiementModel.aggregate<{ _id: Types.ObjectId; total: number }>([
        { $match: { ecoleId: new Types.ObjectId(ecoleId) } },
        { $group: { _id: '$fraisId', total: { $sum: '$montant' } } },
      ]),
    ]);

    const paiementsParFrais = new Map(
      sommesParFrais.map((s) => [s._id.toString(), s.total]),
    );

    const anomalies: AnomalieFrais[] = [];
    for (const f of fraisList) {
      const montantPayeReel = paiementsParFrais.get(f._id.toString()) ?? 0;
      const statutAttendu: StatutFrais =
        montantPayeReel >= f.montantDu
          ? 'SOLDE'
          : montantPayeReel > 0
            ? 'PARTIEL'
            : 'IMPAYE';

      if (montantPayeReel !== f.montantPaye || statutAttendu !== f.statut) {
        anomalies.push({
          fraisId: f._id.toString(),
          eleveId: f.eleveId.toString(),
          libelle: f.libelle,
          montantDu: f.montantDu,
          montantPayeEnregistre: f.montantPaye,
          montantPayeReel,
          ecart: f.montantPaye - montantPayeReel,
          statutEnregistre: f.statut,
          statutAttendu,
        });
      }
    }

    return anomalies;
  }

  /**
   * Écrit le résultat de la réconciliation en cache et renvoie l'horodatage
   * effectivement persisté — évite qu'un appelant recalcule son propre
   * `new Date()` séparé, qui pourrait diverger (même de quelques
   * millisecondes) de ce qui est réellement en base.
   */
  private async persisterIntegriteCache(
    ecoleId: string,
    anneeScol: string,
    anomaliesDetectees: number,
  ): Promise<Date> {
    const verifieLe = new Date();
    await this.integriteCacheModel
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId), anneeScol },
        {
          $set: {
            fiable: anomaliesDetectees === 0,
            anomaliesDetectees,
            verifieLe,
          },
        },
        { upsert: true },
      )
      .exec();
    return verifieLe;
  }

  /**
   * Signal d'intégrité rapide pour le dashboard recouvrement : lit le
   * dernier résultat connu de `verifyFraisIntegrity` s'il a moins de
   * `INTEGRITY_CACHE_TTL_MS`, sinon relance le calcul complet (qui
   * rafraîchit le cache au passage). Évite de payer le coût d'un scan
   * complet des `Frais`/`Paiement` à chaque chargement du dashboard, alors
   * qu'une dérive ne peut survenir que par une intervention hors du chemin
   * applicatif — rare par nature.
   */
  async getIntegriteRecouvrement(
    ecoleId: string,
    anneeScol: string,
  ): Promise<IntegriteRecouvrement> {
    const cached = await this.integriteCacheModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), anneeScol })
      .lean()
      .exec();

    const isFresh =
      !!cached &&
      Date.now() - new Date(cached.verifieLe).getTime() <
        FraisService.INTEGRITY_CACHE_TTL_MS;

    if (isFresh) {
      return {
        fiable: cached.fiable,
        anomaliesDetectees: cached.anomaliesDetectees,
        verifieLe: cached.verifieLe,
      };
    }

    const anomalies = await this.calculerAnomaliesFrais(ecoleId, anneeScol);
    const verifieLe = await this.persisterIntegriteCache(
      ecoleId,
      anneeScol,
      anomalies.length,
    );
    return {
      fiable: anomalies.length === 0,
      anomaliesDetectees: anomalies.length,
      verifieLe,
    };
  }

  async listPaiementsFrais(ecoleId: string, fraisId: string) {
    return this.paiementModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        fraisId: new Types.ObjectId(fraisId),
      })
      .sort({ date: -1 })
      .lean();
  }

  async listPaiementsEleve(
    ecoleId: string,
    eleveId: string,
    parentId?: string,
  ) {
    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(eleveId),
          ecoleId: new Types.ObjectId(ecoleId),
          parentIds: new Types.ObjectId(parentId),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    }

    const paiements = await this.paiementModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
      })
      .sort({ date: -1 })
      .lean();

    const fraisIds = [...new Set(paiements.map((p) => p.fraisId.toString()))];
    const fraisList = await this.fraisModel
      .find({ _id: { $in: fraisIds.map((id) => new Types.ObjectId(id)) } })
      .select('libelle')
      .lean();
    const libelleMap = new Map(
      fraisList.map((f) => [f._id.toString(), f.libelle]),
    );

    return paiements.map((p) => ({
      ...p,
      libelle: libelleMap.get(p.fraisId.toString()) ?? '—',
    }));
  }

  // ── Dashboard recouvrement ─────────────────────────────────────────────

  async getDashboard(ecoleId: string, anneeScol: string) {
    const stats = await this.fraisModel.aggregate([
      { $match: { ecoleId: new Types.ObjectId(ecoleId), anneeScol } },
      {
        $group: {
          _id: '$statut',
          count: { $sum: 1 },
          totalDu: { $sum: '$montantDu' },
          totalPaye: { $sum: '$montantPaye' },
        },
      },
    ]);

    const result = {
      IMPAYE: { count: 0, totalDu: 0, totalPaye: 0 },
      PARTIEL: { count: 0, totalDu: 0, totalPaye: 0 },
      SOLDE: { count: 0, totalDu: 0, totalPaye: 0 },
    };
    for (const s of stats) {
      result[s._id as StatutFrais] = {
        count: s.count,
        totalDu: s.totalDu,
        totalPaye: s.totalPaye,
      };
    }

    const totalDu = Object.values(result).reduce((a, r) => a + r.totalDu, 0);
    const totalEncaisse = Object.values(result).reduce(
      (a, r) => a + r.totalPaye,
      0,
    );
    const tauxRecouvrement =
      totalDu > 0 ? Math.round((totalEncaisse / totalDu) * 100) : 0;

    // Le KPI de recouvrement s'appuie sur l'agrégat en cache (`Frais`) pour
    // rester rapide ; on l'accompagne d'un signal de fiabilité, lui-même
    // servi depuis un cache à courte durée de vie plutôt que recalculé à
    // chaque chargement (voir `getIntegriteRecouvrement`).
    const integrite = await this.getIntegriteRecouvrement(ecoleId, anneeScol);

    return {
      ...result,
      totalDu,
      totalEncaisse,
      tauxRecouvrement,
      anneeScol,
      integrite,
    };
  }

  async getImpayesParFamille(ecoleId: string, anneeScol: string) {
    const impayes = await this.fraisModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        anneeScol,
        statut: { $in: ['IMPAYE', 'PARTIEL'] },
      })
      .lean();

    const grouped = new Map<string, { eleveId: string; restant: number }>();
    for (const f of impayes) {
      const key = f.eleveId.toString();
      const restant = f.montantDu - f.montantPaye;
      if (!grouped.has(key)) grouped.set(key, { eleveId: key, restant: 0 });
      grouped.get(key)!.restant += restant;
    }

    const eleveIds = [...grouped.keys()];
    const eleveMap = await this.buildEleveNomMap(ecoleId, eleveIds);

    return [...grouped.values()]
      .map((g) => ({ ...g, eleveNom: eleveMap.get(g.eleveId) ?? '—' }))
      .sort((a, b) => b.restant - a.restant);
  }

  // ── PDF reçu ───────────────────────────────────────────────────────────

  async generateRecu(
    ecoleId: string,
    paiementId: string,
    parentId?: string,
  ): Promise<Buffer> {
    const paiement = await this.paiementModel
      .findOne({
        _id: new Types.ObjectId(paiementId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .lean();
    if (!paiement) throw new NotFoundException('Paiement introuvable');

    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: paiement.eleveId,
          ecoleId: new Types.ObjectId(ecoleId),
          parentIds: new Types.ObjectId(parentId),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à ce reçu');
    }

    const [frais, eleve, school] = await Promise.all([
      this.fraisModel.findById(paiement.fraisId).lean(),
      this.eleveModel.findById(paiement.eleveId).select('prenom nom').lean(),
      this.schoolModel
        .findOne({ _id: new Types.ObjectId(ecoleId) })
        .select('nom adresse telephone')
        .lean(),
    ]);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A5', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const BRAND = '#6c47ff';
      const schoolNom = school?.nom ?? 'École Doniso';
      const schoolAddr = school?.adresse ?? '';
      const schoolTel = school?.telephone ?? '';
      const eleveNom = eleve ? `${eleve.prenom} ${eleve.nom}` : '—';
      const dateStr = new Date(paiement.date).toLocaleDateString('fr-FR');
      const modeMap: Record<string, string> = {
        ESPECES: 'Espèces',
        MOBILE_MONEY: 'Mobile Money',
        VIREMENT: 'Virement',
        CHEQUE: 'Chèque',
      };

      // ── En-tête ──
      doc.rect(0, 0, doc.page.width, 80).fill(BRAND);
      doc
        .fill('#fff')
        .fontSize(16)
        .font('Helvetica-Bold')
        .text(schoolNom, 40, 20);
      doc
        .fontSize(9)
        .font('Helvetica')
        .text([schoolAddr, schoolTel].filter(Boolean).join(' — '), 40, 42);
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('REÇU DE PAIEMENT', 0, 22, {
          align: 'right',
          width: doc.page.width - 40,
        });

      doc.fill('#111').moveDown(3.5);

      // ── Numéro + date ──
      doc
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(`N° ${paiement.numeroRecu}`, { align: 'right' });
      doc
        .fontSize(9)
        .font('Helvetica')
        .text(`Date : ${dateStr}`, { align: 'right' });
      doc.moveDown(1);

      // ── Infos élève ──
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Élève :')
        .font('Helvetica')
        .text(eleveNom, { continued: false });
      doc.moveDown(0.5);

      // ── Ligne séparatrice ──
      doc
        .moveTo(40, doc.y)
        .lineTo(doc.page.width - 40, doc.y)
        .strokeColor('#e5e7eb')
        .lineWidth(1)
        .stroke();
      doc.moveDown(0.5);

      // ── Détail ──
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Libellé :')
        .font('Helvetica')
        .text(frais?.libelle ?? '—');
      doc.moveDown(0.3);
      doc
        .font('Helvetica-Bold')
        .text('Mode de paiement :')
        .font('Helvetica')
        .text(modeMap[paiement.modePaiement] ?? paiement.modePaiement);
      if (paiement.reference) {
        doc
          .moveDown(0.3)
          .font('Helvetica-Bold')
          .text('Référence :')
          .font('Helvetica')
          .text(paiement.reference);
      }
      doc.moveDown(0.5);

      // ── Montant ──
      doc.rect(40, doc.y, doc.page.width - 80, 44).fill('#f5f3ff');
      doc
        .fill(BRAND)
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(
          `${paiement.montant.toLocaleString('fr-FR')} FCFA`,
          40,
          doc.y - 40,
          { align: 'center', width: doc.page.width - 80 },
        );
      doc
        .fill('#374151')
        .fontSize(9)
        .font('Helvetica')
        .text('Montant reçu', 40, doc.y - 18, {
          align: 'center',
          width: doc.page.width - 80,
        });

      doc.fill('#111').moveDown(1.5);

      // ── Reste dû ──
      if (frais) {
        const restant = frais.montantDu - frais.montantPaye;
        const label =
          restant <= 0
            ? '✓ Solde complet'
            : `Reste dû : ${restant.toLocaleString('fr-FR')} FCFA`;
        doc.fontSize(9).font('Helvetica').text(label, { align: 'center' });
      }

      doc.moveDown(2);

      // ── Signature ──
      doc
        .moveTo(doc.page.width - 180, doc.y)
        .lineTo(doc.page.width - 40, doc.y)
        .strokeColor('#374151')
        .lineWidth(0.5)
        .stroke();
      doc
        .fontSize(8)
        .font('Helvetica')
        .text('Signature / Cachet', doc.page.width - 180, doc.y + 4, {
          width: 140,
          align: 'center',
        });

      // ── Pied de page ──
      doc
        .fontSize(7)
        .fillColor('#9ca3af')
        .text(
          'Document généré par Doniso — ladoniso.vercel.app',
          40,
          doc.page.height - 30,
          { align: 'center', width: doc.page.width - 80 },
        );

      doc.end();
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  /**
   * Génère un numéro de reçu séquentiel via un compteur atomique.
   *
   * L'ancienne implémentation dérivait le numéro de `countDocuments()` au
   * moment de l'écriture : sous concurrence, deux paiements pouvaient lire
   * le même compte et produire le même numéro (rejeté par l'index unique,
   * mais l'un des deux paiements échouait alors sans raison métier) ; pire,
   * `deleteFrais` supprime des `Paiement` en cascade, donc le compte peut
   * redescendre et réémettre un numéro déjà attribué à un reçu archivé
   * ailleurs (PDF déjà remis à une famille). Le compteur dédié est
   * monotone et jamais décrémenté par une suppression.
   */
  private async generateNumeroRecu(
    ecoleId: string,
    session: ClientSession,
  ): Promise<string> {
    const year = new Date().getFullYear();
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: `numeroRecu:${ecoleId}:${year}` },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true, session },
      )
      .exec();
    const seq = String(counter.seq).padStart(5, '0');
    return `REC-${year}-${seq}`;
  }
}
