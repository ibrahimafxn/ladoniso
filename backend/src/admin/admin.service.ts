import { isSchoolAssetPath } from '../upload/school-asset-path';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Drena, DrenaDocument } from '../referentiel-territorial/drena.schema';
import { Iepp, IeppDocument } from '../referentiel-territorial/iepp.schema';
import { UploadService } from '../upload/upload.service';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { School, SchoolDocument } from '../schools/school.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { AdminAudit, AdminAuditDocument } from './admin-audit.schema';
import { Role } from '../common/enums/roles.enum';
import {
  AuditCategorie,
  JournalAcces,
  JournalAccesDocument,
} from '../logs/journal-acces.schema';

export type SnpeOperationCode =
  | 'pai_purge'
  | 'tenant_isolation'
  | 'backup'
  | 'restore';

export const SNPE_OPERATION_ACTIONS: Record<SnpeOperationCode, string> = {
  pai_purge: 'PAI.PURGE_ANNUELLE',
  tenant_isolation: 'SECURITY.TENANT_ISOLATION_TEST',
  backup: 'BACKUP.SUCCESS',
  restore: 'RESTORE.TEST_SUCCESS',
};

export const SNPE_OPERATION_LABELS: Record<SnpeOperationCode, string> = {
  pai_purge: 'Purge annuelle PAI',
  tenant_isolation: 'Test isolation multi-tenant',
  backup: 'Sauvegarde',
  restore: 'Test de restauration',
};

// SEC-FIX (2026-07) : l'ancien mot de passe de repli codé en dur a été
// supprimé. Politique fail-closed : si `SUPERVISION_CONSOLE_PASSWORD` n'est
// pas configurée, la console est verrouillée pour tout le monde.

function currentSchoolYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(AdminAudit.name)
    private adminAuditModel: Model<AdminAuditDocument>,
    @InjectModel(JournalAcces.name)
    private journalAccesModel: Model<JournalAccesDocument>,
    private readonly config: ConfigService,
    @InjectModel(Drena.name) private readonly drenaModel: Model<DrenaDocument>,
    @InjectModel(Iepp.name) private readonly ieppModel: Model<IeppDocument>,
    private readonly uploadService: UploadService,
  ) {}

  /**
   * Vérifie le mot de passe d'accès à la console supervision (barrière
   * d'affichage secondaire — la sécurité réelle reste JWT + Role.SUPER_ADMIN,
   * déjà exigés par ce contrôleur). Comparaison à temps constant pour éviter
   * une fuite d'information par timing.
   */
  verifyConsolePassword(password: string): boolean {
    const configured = this.config
      .get<string>('SUPERVISION_CONSOLE_PASSWORD')
      ?.trim();

    if (!configured) {
      console.warn(
        '[admin] SUPERVISION_CONSOLE_PASSWORD non configurée — console supervision verrouillée (fail-closed).',
      );
      return false;
    }

    const a = Buffer.from(password);
    const b = Buffer.from(configured);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /** Vue d'ensemble plateforme pour le super-admin */
  async getDashboard() {
    const now = new Date();
    const dansSeptJours = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    // Fenêtre de tendance : 8 dernières semaines (lundi → dimanche).
    const NB_SEMAINES = 8;
    const debutTendance = new Date(now);
    debutTendance.setDate(debutTendance.getDate() - NB_SEMAINES * 7);
    const schoolIds = await this.schoolModel
      .find({ isDemo: { $ne: true } })
      .select('_id')
      .lean()
      .exec();
    // ecoleId est stocké tantôt en string, tantôt en ObjectId selon les seeds ;
    // on interroge les deux représentations (le schéma User le type en string).
    const schoolIdValues = schoolIds.flatMap((school) => [
      school._id,
      school._id.toString(),
    ]) as string[];

    const [
      totalEcoles,
      ecolesActives,
      ecolesTrial,
      ecolesSuspendues,
      ecolesTrialExpirantSoon,
      adminInactifs,
      totalUsers,
      utilisateursEcoles,
      utilisateursPlateforme,
      totalEleves,
      ecolesRecentes,
      ecolesPourTendance,
    ] = await Promise.all([
      this.schoolModel.countDocuments({ isDemo: { $ne: true } }).exec(),
      this.schoolModel
        .countDocuments({ isDemo: { $ne: true }, statut: 'active' })
        .exec(),
      this.schoolModel
        .countDocuments({ isDemo: { $ne: true }, statut: 'trial' })
        .exec(),
      this.schoolModel
        .countDocuments({ isDemo: { $ne: true }, statut: 'suspended' })
        .exec(),
      // Trials qui expirent dans les 7 prochains jours
      this.schoolModel
        .countDocuments({
          isDemo: { $ne: true },
          statut: 'trial',
          trialEndsAt: { $gte: now, $lte: dansSeptJours },
        })
        .exec(),
      // Écoles dont le compte direction n'est pas encore activé
      this.schoolModel
        .countDocuments({
          isDemo: { $ne: true },
          adminCompteActif: { $ne: true },
        })
        .exec(),
      this.userModel.countDocuments().exec(),
      // Sépare les comptes métier rattachés aux écoles conservées des comptes
      // plateforme (SUPER_ADMIN, supervision) pour éviter un total ambigu.
      this.userModel
        .countDocuments({ ecoleId: { $in: schoolIdValues } })
        .exec(),
      this.userModel
        .countDocuments({
          $or: [{ ecoleId: null }, { ecoleId: { $exists: false } }],
        })
        .exec(),
      this.eleveModel
        .countDocuments({
          actif: true,
          ecoleId: { $in: schoolIds.map((s) => s._id) },
        })
        .exec(),
      this.schoolModel
        .find()
        .sort({ createdAt: -1 })
        .limit(10)
        .select(
          'nom ville typeEtablissement statut adminEmail trialEndsAt adminCompteActif createdAt',
        )
        .lean()
        .exec(),
      this.schoolModel
        .find({ createdAt: { $gte: debutTendance }, isDemo: { $ne: true } })
        .select('createdAt')
        .lean()
        .exec(),
    ]);

    // Alertes actionnables (uniquement celles à traiter, count > 0).
    const alertes = [
      {
        type: 'trial_expirant',
        niveau: 'warning' as const,
        count: ecolesTrialExpirantSoon,
        message: `${ecolesTrialExpirantSoon} essai(s) expirent sous 7 jours`,
      },
      {
        type: 'admin_inactif',
        niveau: 'info' as const,
        count: adminInactifs,
        message: `${adminInactifs} école(s) sans compte direction activé`,
      },
      {
        type: 'ecole_suspendue',
        niveau: 'danger' as const,
        count: ecolesSuspendues,
        message: `${ecolesSuspendues} école(s) suspendue(s)`,
      },
    ].filter((a) => a.count > 0);

    return {
      generatedAt: now.toISOString(),
      scope:
        'Écoles réelles ; effectifs actifs à la date du calcul. Les utilisateurs incluent les démonstrations et anomalies identifiées séparément.',
      ecoles: {
        total: totalEcoles,
        actives: ecolesActives,
        trial: ecolesTrial,
        suspendues: ecolesSuspendues,
        trialsExpirantBientot: ecolesTrialExpirantSoon,
        adminInactifs,
      },
      utilisateurs: {
        total: totalUsers,
        ecoles: utilisateursEcoles,
        plateforme: utilisateursPlateforme,
        horsPerimetre: Math.max(
          0,
          totalUsers - utilisateursEcoles - utilisateursPlateforme,
        ),
      },
      eleves: { total: totalEleves },
      ecolesRecentes,
      alertes,
      tendances: {
        ecolesParSemaine: this.bucketParSemaine(
          ecolesPourTendance.map((e) => e.createdAt),
          NB_SEMAINES,
          now,
        ),
      },
    };
  }

  /**
   * Répartit des dates de création en `nbSemaines` buckets hebdomadaires
   * consécutifs se terminant à la semaine courante. Renvoie un tableau ordonné
   * (plus ancien → plus récent) de { semaine: 'YYYY-MM-DD' (lundi), count }.
   */
  private bucketParSemaine(
    dates: Array<Date | undefined>,
    nbSemaines: number,
    now: Date,
  ): Array<{ semaine: string; count: number }> {
    // Lundi de la semaine courante (UTC), à minuit.
    const lundiCourant = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const jour = (lundiCourant.getUTCDay() + 6) % 7; // 0 = lundi
    lundiCourant.setUTCDate(lundiCourant.getUTCDate() - jour);

    const buckets: Array<{ semaine: string; count: number }> = [];
    const debuts: number[] = [];
    for (let i = nbSemaines - 1; i >= 0; i--) {
      const d = new Date(lundiCourant);
      d.setUTCDate(d.getUTCDate() - i * 7);
      debuts.push(d.getTime());
      buckets.push({ semaine: d.toISOString().slice(0, 10), count: 0 });
    }

    for (const date of dates) {
      if (!date) continue;
      const t = new Date(date).getTime();
      // Dernier début de semaine ≤ t.
      for (let i = debuts.length - 1; i >= 0; i--) {
        if (t >= debuts[i]) {
          buckets[i].count += 1;
          break;
        }
      }
    }

    return buckets;
  }

  /** Liste des écoles avec leurs indicateurs */
  async getSchoolDirectory(query: {
    page?: number;
    limit?: number;
    q?: string;
    statut?: string;
    includeDemo?: boolean;
  }) {
    const page = Math.min(
      1_000_000,
      Math.max(1, Math.floor(Number(query.page)) || 1),
    );
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(query.limit)) || 20),
    );
    const filter: Record<string, unknown> = query.includeDemo
      ? {}
      : { isDemo: { $ne: true } };
    if (['trial', 'active', 'suspended'].includes(query.statut ?? ''))
      filter.statut = query.statut;
    if (query.q?.trim()) {
      const escaped = query.q
        .trim()
        .slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        'nom',
        'ville',
        'adminEmail',
        'regionDrena',
        'codeIepp',
      ].map((field) => ({ [field]: { $regex: escaped, $options: 'i' } }));
    }
    const [total, items, groups] = await Promise.all([
      this.schoolModel.countDocuments(filter).exec(),
      this.getEcoles(undefined, { filter, skip: (page - 1) * limit, limit }),
      this.schoolModel.aggregate([
        { $match: filter },
        {
          $lookup: {
            from: 'eleves',
            let: { id: '$_id' },
            pipeline: [
              { $match: { actif: true, $expr: { $eq: ['$ecoleId', '$$id'] } } },
              { $count: 'count' },
            ],
            as: 'pupils',
          },
        },
        {
          $lookup: {
            from: 'users',
            let: { id: { $toString: '$_id' } },
            pipeline: [
              {
                $match: { $expr: { $eq: [{ $toString: '$ecoleId' }, '$$id'] } },
              },
              { $count: 'count' },
            ],
            as: 'users',
          },
        },
        {
          $group: {
            _id: {
              $ifNull: [
                '$drenaId',
                {
                  $concat: [
                    'legacy:',
                    { $ifNull: ['$regionDrena', 'Non renseignée'] },
                  ],
                },
              ],
            },
            zone: { $first: { $ifNull: ['$regionDrena', 'Non renseignée'] } },
            drenaId: { $first: '$drenaId' },
            ecoles: { $sum: 1 },
            actives: {
              $sum: { $cond: [{ $eq: ['$statut', 'active'] }, 1, 0] },
            },
            trial: { $sum: { $cond: [{ $eq: ['$statut', 'trial'] }, 1, 0] } },
            suspendues: {
              $sum: { $cond: [{ $eq: ['$statut', 'suspended'] }, 1, 0] },
            },
            eleves: {
              $sum: { $ifNull: [{ $arrayElemAt: ['$pupils.count', 0] }, 0] },
            },
            utilisateurs: {
              $sum: { $ifNull: [{ $arrayElemAt: ['$users.count', 0] }, 0] },
            },
            sansAgrement: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$pays', 'CI'] },
                      {
                        $regexMatch: {
                          input: { $ifNull: ['$typeGestion', ''] },
                          regex: '^prive_',
                        },
                      },
                      { $eq: [{ $ifNull: ['$numeroAgrement', ''] }, ''] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            sansIepp: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$pays', 'CI'] },
                      {
                        $in: [
                          '$typeEtablissement',
                          [
                            'prescolaire',
                            'maternelle',
                            'primaire',
                            'maternelle_primaire',
                          ],
                        ],
                      },
                      { $eq: [{ $ifNull: ['$codeIepp', ''] }, ''] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            adminInactif: {
              $sum: { $cond: [{ $eq: ['$adminCompteActif', true] }, 0, 1] },
            },
            controlesApplicables: {
              $sum: {
                $add: [
                  1,
                  {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$pays', 'CI'] },
                          {
                            $regexMatch: {
                              input: { $ifNull: ['$typeGestion', ''] },
                              regex: '^prive_',
                            },
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                  {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$pays', 'CI'] },
                          {
                            $in: [
                              '$typeEtablissement',
                              [
                                'prescolaire',
                                'maternelle',
                                'primaire',
                                'maternelle_primaire',
                              ],
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                ],
              },
            },
            types: { $addToSet: '$typeEtablissement' },
          },
        },
        { $sort: { eleves: -1, zone: 1 } },
      ]),
    ]);
    const territories = await this.drenaModel.find().lean().exec();
    return {
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
      generatedAt: new Date().toISOString(),
      scope: query.includeDemo
        ? 'Écoles réelles et démonstrations, filtres appliqués'
        : 'Écoles réelles, filtres appliqués',
      zones: groups.map((group) => ({
        ...group,
        zone:
          territories.find((d) => d._id.toString() === group.drenaId)?.nom ??
          group.zone,
        schools: [],
      })),
    };
  }

  async getEcoles(
    statut?: string,
    options?: { filter: Record<string, unknown>; skip: number; limit: number },
  ) {
    const filter = options?.filter ?? (statut ? { statut: statut as any } : {});
    let request = this.schoolModel.find(filter as any);
    if (options) request = request.skip(options.skip).limit(options.limit);
    const ecoles = await request
      .sort({ createdAt: -1 })
      .select('-setupToken -setupTokenExpiresAt')
      .lean()
      .exec();

    const ids = ecoles.map((e) => e._id);
    const [pupils, users, drenas, iepps] = await Promise.all([
      this.eleveModel.aggregate<{ _id: unknown; count: number }>([
        { $match: { ecoleId: { $in: ids }, actif: true } },
        { $group: { _id: '$ecoleId', count: { $sum: 1 } } },
      ]),
      this.userModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ecoleId: { $in: ids.flatMap((id) => [id, id.toString()]) },
          },
        },
        { $group: { _id: { $toString: '$ecoleId' }, count: { $sum: 1 } } },
      ]),
      this.drenaModel.find().lean().exec(),
      this.ieppModel.find().lean().exec(),
    ]);
    return Promise.all(
      ecoles.map(async (ecole) => ({
        ...ecole,
        regionDrena:
          drenas.find((d) => d._id.toString() === ecole.drenaId)?.nom ??
          ecole.regionDrena,
        codeIepp:
          iepps.find((i) => i._id.toString() === ecole.ieppId)?.code ??
          ecole.codeIepp,
        nbEleves:
          pupils.find((p) => String(p._id) === String(ecole._id))?.count ?? 0,
        nbUtilisateurs:
          users.find((u) => u._id === String(ecole._id))?.count ?? 0,
        logoUrl:
          ecole.logoMinioPath &&
          isSchoolAssetPath(ecole.logoMinioPath, String(ecole._id), 'logo')
            ? await this.uploadService
                .getSignedUrl(ecole.logoMinioPath)
                .catch(() => null)
            : null,
        loginMarketingUrl:
          ecole.loginMarketingMinioPath &&
          isSchoolAssetPath(
            ecole.loginMarketingMinioPath,
            String(ecole._id),
            'login-marketing',
          )
            ? await this.uploadService
                .getSignedUrl(ecole.loginMarketingMinioPath)
                .catch(() => null)
            : null,
      })),
    );
  }

  /**
   * Préfiguration SNPE pour la console plateforme.
   * Agrège uniquement des compteurs par établissement : aucune donnée santé
   * nominative ni contenu médical chiffré ne sort de ce service.
   */
  async getSnpeReadiness() {
    const [schools, consentements, operations, santeApplication] =
      await Promise.all([
        this.schoolModel
          .find()
          .sort({ nom: 1 })
          .select('nom ville statut typeEtablissement')
          .lean()
          .exec(),
        this.eleveModel
          .aggregate<{
            _id: unknown;
            elevesActifs: number;
            consentementsImageAccordes: number;
            consentementsImageRefuses: number;
            consentementsImageRetires: number;
            dossiersPai: number;
            dossiersSante: number;
          }>([
            { $match: { actif: true } },
            {
              $group: {
                _id: '$ecoleId',
                elevesActifs: { $sum: 1 },
                consentementsImageAccordes: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$consentementImage.accord', true] },
                          {
                            $eq: [
                              {
                                $ifNull: [
                                  '$consentementImage.dateRetrait',
                                  null,
                                ],
                              },
                              null,
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                consentementsImageRefuses: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$consentementImage.accord', false] },
                          {
                            $eq: [
                              {
                                $ifNull: [
                                  '$consentementImage.dateRetrait',
                                  null,
                                ],
                              },
                              null,
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                consentementsImageRetires: {
                  $sum: {
                    $cond: [
                      {
                        $ne: [
                          {
                            $ifNull: ['$consentementImage.dateRetrait', null],
                          },
                          null,
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                dossiersPai: {
                  $sum: {
                    $cond: [
                      { $eq: ['$vulnerabilite.amenagementRequis', true] },
                      1,
                      0,
                    ],
                  },
                },
                dossiersSante: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $ne: ['$sante.allergies', null] },
                          { $ne: ['$sante.pathologies', null] },
                          { $ne: ['$sante.traitements', null] },
                          { $ne: ['$sante.medecinContact', null] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ])
          .exec(),
        this.getOperationalReadiness(),
        this.getApplicationHealthReadiness(),
      ]);

    const statsBySchool = new Map(
      consentements.map((row) => [String(row._id), row]),
    );

    const ecoles = schools.map((school) => {
      const stats = statsBySchool.get(String(school._id));
      const elevesActifs = stats?.elevesActifs ?? 0;
      const consentementsImageAccordes = stats?.consentementsImageAccordes ?? 0;
      const consentementsImageRefuses = stats?.consentementsImageRefuses ?? 0;
      const consentementsImageRetires = stats?.consentementsImageRetires ?? 0;
      const consentementsImageRenseignes =
        consentementsImageAccordes +
        consentementsImageRefuses +
        consentementsImageRetires;
      return {
        ecoleId: String(school._id),
        nom: school.nom,
        ville: school.ville,
        statut: school.statut,
        typeEtablissement: school.typeEtablissement,
        elevesActifs,
        consentementsImageAccordes,
        consentementsImageRefuses,
        consentementsImageRetires,
        consentementsImageNonRenseignes: Math.max(
          0,
          elevesActifs - consentementsImageRenseignes,
        ),
        tauxCompletudeConsentementImage:
          elevesActifs > 0
            ? Math.round((consentementsImageRenseignes / elevesActifs) * 100)
            : 0,
        tauxConsentementImage:
          elevesActifs > 0
            ? Math.round((consentementsImageAccordes / elevesActifs) * 100)
            : 0,
        dossiersPai: stats?.dossiersPai ?? 0,
        dossiersSante: stats?.dossiersSante ?? 0,
      };
    });

    const totalEleves = ecoles.reduce(
      (sum, ecole) => sum + ecole.elevesActifs,
      0,
    );
    const totalConsentements = ecoles.reduce(
      (sum, ecole) => sum + ecole.consentementsImageAccordes,
      0,
    );
    const totalConsentementsRenseignes = ecoles.reduce(
      (sum, ecole) =>
        sum +
        ecole.consentementsImageAccordes +
        ecole.consentementsImageRefuses +
        ecole.consentementsImageRetires,
      0,
    );
    return {
      synthese: {
        ecoles: ecoles.length,
        elevesActifs: totalEleves,
        tauxConsentementImage:
          totalEleves > 0
            ? Math.round((totalConsentements / totalEleves) * 100)
            : 0,
        tauxCompletudeConsentementImage:
          totalEleves > 0
            ? Math.round((totalConsentementsRenseignes / totalEleves) * 100)
            : 0,
        dossiersPai: ecoles.reduce((sum, ecole) => sum + ecole.dossiersPai, 0),
        dossiersSante: ecoles.reduce(
          (sum, ecole) => sum + ecole.dossiersSante,
          0,
        ),
      },
      ecoles,
      operations,
      santeApplication,
    };
  }

  private async getApplicationHealthReadiness() {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [
      adminAuditTotal30j,
      adminAuditChained30j,
      latestAdminAudit,
      journalTotal30j,
      journalChained30j,
      journalLegacy30j,
      journalDisi30j,
      journalImpersonations30j,
      latestJournal,
    ] = await Promise.all([
      this.adminAuditModel.countDocuments({ createdAt: { $gte: since } }),
      this.adminAuditModel.countDocuments({
        createdAt: { $gte: since },
        currentHash: { $type: 'string', $ne: '' },
      }),
      this.adminAuditModel
        .findOne()
        .sort({ createdAt: -1 })
        .select('createdAt currentHash action')
        .lean()
        .exec(),
      this.journalAccesModel.countDocuments({ timestamp: { $gte: since } }),
      this.journalAccesModel.countDocuments({
        timestamp: { $gte: since },
        currentHash: { $type: 'string', $ne: '' },
      }),
      this.journalAccesModel.countDocuments({
        timestamp: { $gte: since },
        $or: [{ currentHash: null }, { currentHash: { $exists: false } }],
      }),
      this.journalAccesModel.countDocuments({
        timestamp: { $gte: since },
        categorie: AuditCategorie.DISI,
      }),
      this.journalAccesModel.countDocuments({
        timestamp: { $gte: since },
        impersonated: true,
      }),
      this.journalAccesModel
        .findOne()
        .sort({ timestamp: -1 })
        .select('timestamp currentHash action categorie')
        .lean()
        .exec(),
    ]);

    const latestAdminAt = this.extractDate(latestAdminAudit, 'createdAt');
    const latestJournalAt = this.extractDate(latestJournal, 'timestamp');
    const controls = [
      this.applicationControl(
        'ADMIN_AUDIT',
        'Présence des empreintes d’audit (intégrité non vérifiée ici)',
        adminAuditTotal30j > 0 && adminAuditChained30j === adminAuditTotal30j,
        adminAuditTotal30j > 0,
        `${adminAuditChained30j}/${adminAuditTotal30j} entrée(s) chaînée(s) sur 30 jours`,
      ),
      this.applicationControl(
        'JOURNAL_ACCES',
        'Journalisation tenant',
        journalTotal30j > 0 && journalLegacy30j === 0,
        journalTotal30j > 0,
        `${journalChained30j}/${journalTotal30j} entrée(s) chaînée(s), ${journalLegacy30j} legacy`,
      ),
      this.applicationControl(
        'JOURNAL_DISI',
        'Rétention DISI des actions sensibles',
        journalDisi30j > 0,
        journalTotal30j > 0,
        `${journalDisi30j} entrée(s) DISI sur 30 jours`,
      ),
      ...(journalImpersonations30j > 0
        ? [
            this.applicationControl(
              'IMPERSONATION_AUDIT',
              'Traçabilité des incarnations super-admin',
              journalImpersonations30j > 0,
              journalImpersonations30j > 0,
              `${journalImpersonations30j} action(s) incarnée(s) tracée(s) sur 30 jours`,
            ),
          ]
        : []),
    ];
    const score = Math.round(
      (controls.reduce((sum, control) => sum + control.score, 0) /
        Math.max(1, controls.length * 100)) *
        100,
    );

    return {
      generatedAt: new Date().toISOString(),
      periodeJours: 30,
      score,
      definition:
        'Couverture des journaux, pas un score de disponibilité ni une certification d’intégrité cryptographique.',
      statut: score >= 85 ? 'ok' : score >= 65 ? 'stale' : 'missing',
      controles: controls,
      audit: {
        adminAuditTotal30j,
        adminAuditChained30j,
        latestAdminAuditAt: latestAdminAt?.toISOString() ?? null,
        journalAccesTotal30j: journalTotal30j,
        journalAccesChained30j: journalChained30j,
        journalAccesLegacy30j: journalLegacy30j,
        journalDisi30j,
        journalImpersonations30j,
        latestJournalAt: latestJournalAt?.toISOString() ?? null,
      },
    };
  }

  private applicationControl(
    code: string,
    label: string,
    ok: boolean,
    present: boolean,
    details: string,
  ) {
    return {
      code,
      label,
      statut: ok ? 'ok' : present ? 'stale' : 'missing',
      score: ok ? 100 : present ? 60 : 0,
      details,
    };
  }

  private extractDate(value: unknown, key: string): Date | null {
    const raw =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)[key]
        : null;
    const date = raw ? new Date(raw as string | Date) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  private async getOperationalReadiness() {
    const [purgePai, isolationTenant, backup, restore] = await Promise.all([
      this.findLatestAudit(['PAI.PURGE_ANNUELLE', 'HEALTH.PAI_PURGE']),
      this.findLatestAudit([
        'SECURITY.TENANT_ISOLATION_TEST',
        'TENANT.ISOLATION_TEST',
      ]),
      this.findLatestAudit(['BACKUP.SUCCESS', 'BACKUP.DAILY_SUCCESS']),
      this.findLatestAudit(['RESTORE.TEST_SUCCESS', 'BACKUP.RESTORE_TEST']),
    ]);

    return {
      purgePaiAnnuelle: this.operationStatus(
        purgePai,
        'PAI_LAST_ANNUAL_PURGE_AT',
        'À exécuter',
        370,
      ),
      isolationMultiTenant: this.operationStatus(
        isolationTenant,
        'TENANT_ISOLATION_LAST_TEST_AT',
        'À tester',
        90,
      ),
      sauvegardes: this.operationStatus(
        backup,
        'BACKUP_LAST_SUCCESS_AT',
        'À connecter',
        2,
      ),
      restauration: this.operationStatus(
        restore,
        'RESTORE_LAST_TEST_AT',
        'À tester',
        90,
      ),
    };
  }

  private async findLatestAudit(actions: string[]) {
    return this.adminAuditModel
      .findOne({
        action: { $in: actions },
        'metadata.source': { $ne: 'supervision.sante_technique' },
      })
      .sort({ createdAt: -1 })
      .select('action createdAt metadata')
      .lean()
      .exec();
  }

  private operationStatus(
    audit: {
      action: string;
      createdAt?: Date;
      metadata?: Record<string, unknown>;
    } | null,
    envKey: string,
    missingLabel: string,
    maxAgeDays: number,
  ) {
    const envDate: string | undefined = undefined; // Une variable d'environnement ne constitue pas une preuve d'exécution.
    const auditDate =
      audit?.metadata?.source === 'supervision.sante_technique'
        ? null
        : this.extractOperationDate(audit);
    const parsedEnvDate = envDate ? new Date(envDate) : null;
    const isAuditValid =
      auditDate instanceof Date && !Number.isNaN(auditDate.getTime());
    const isEnvValid =
      parsedEnvDate instanceof Date && !Number.isNaN(parsedEnvDate.getTime());
    const date =
      isAuditValid && isEnvValid
        ? auditDate.getTime() >= parsedEnvDate.getTime()
          ? auditDate
          : parsedEnvDate
        : isAuditValid
          ? auditDate
          : isEnvValid
            ? parsedEnvDate
            : null;
    const isValidDate = date instanceof Date && !Number.isNaN(date.getTime());
    const ageDays = isValidDate
      ? Math.floor((Date.now() - date.getTime()) / DAY_MS)
      : null;
    const isFuture = ageDays !== null && ageDays < 0;
    const isFresh = ageDays !== null && !isFuture && ageDays <= maxAgeDays;
    return {
      statut: isValidDate
        ? isFresh
          ? 'ok'
          : isFuture
            ? 'invalid'
            : 'stale'
        : 'missing',
      label: isValidDate
        ? isFresh
          ? 'OK'
          : isFuture
            ? 'Date invalide'
            : 'À renouveler'
        : missingLabel,
      date: isValidDate ? date.toISOString() : null,
      source:
        audit && isAuditValid && date?.getTime() === auditDate?.getTime()
          ? audit.action
          : isEnvValid && date?.getTime() === parsedEnvDate?.getTime()
            ? envKey
            : null,
      maxAgeDays,
      ageDays,
      details:
        typeof audit?.metadata?.details === 'string'
          ? audit.metadata.details
          : typeof audit?.metadata?.note === 'string'
            ? audit.metadata.note
            : null,
    };
  }

  private extractOperationDate(
    audit: {
      createdAt?: Date;
      metadata?: Record<string, unknown>;
    } | null,
  ): Date | null {
    const executedAt = audit?.metadata?.executedAt;
    const date = executedAt
      ? new Date(executedAt as string | Date)
      : audit?.createdAt
        ? new Date(audit.createdAt)
        : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  /**
   * KPI détaillés d'un établissement pour la console super-admin.
   * Combine effectifs, pédagogie et recouvrement sur une année scolaire.
   */
  async getSchoolKpis(ecoleId: string, anneeScol?: string) {
    const school = await this.schoolModel
      .findById(ecoleId)
      .select(
        'nom ville statut adminCompteActif anneeScolaireActive createdAt updatedAt',
      )
      .lean()
      .exec();

    if (!school) {
      throw new NotFoundException('Établissement introuvable');
    }

    const periode =
      anneeScol?.trim() || school.anneeScolaireActive || currentSchoolYear();
    const schoolObjectId = school._id;

    const [nbEleves, nbUtilisateurs, nbEnseignants, perfAgg, financeAgg] =
      await Promise.all([
        this.eleveModel.aggregate<{ count: number }>([
          { $match: { ecoleId: schoolObjectId } },
          {
            $lookup: {
              from: 'dossiers_scolarite',
              let: { pupil: '$_id' },
              pipeline: [
                {
                  $match: {
                    ecoleId: schoolObjectId,
                    anneeScol: periode,
                    statut: 'INSCRIT',
                    $expr: { $eq: ['$eleveId', '$$pupil'] },
                  },
                },
                { $limit: 1 },
              ],
              as: 'admissions',
            },
          },
          {
            $lookup: {
              from: 'reinscriptions',
              let: { pupil: '$_id' },
              pipeline: [
                {
                  $match: {
                    ecoleId: schoolObjectId,
                    anneeScol: periode,
                    statut: 'validee',
                    $expr: { $eq: ['$eleveId', '$$pupil'] },
                  },
                },
                { $limit: 1 },
              ],
              as: 'reinscriptions',
            },
          },
          {
            $match: {
              $or: [
                { 'admissions.0': { $exists: true } },
                { 'reinscriptions.0': { $exists: true } },
              ],
            },
          },
          { $count: 'count' },
        ]),
        this.userModel.countDocuments({ ecoleId: ecoleId.toString() }).exec(),
        this.userModel
          .countDocuments({
            ecoleId: ecoleId.toString(),
            roles: Role.ENSEIGNANT,
          })
          .exec(),
        this.evaluationModel.aggregate<{
          _id: null;
          moyenneAcademique: number;
          nbEvaluations: number;
          nbReussites: number;
          nbElevesEvalues: number;
        }>([
          {
            $match: {
              ecoleId: schoolObjectId,
              anneeScol: periode,
              bareme: { $gt: 0 },
              note: { $gte: 0 },
              $expr: {
                $and: [
                  { $lte: ['$note', '$bareme'] },
                  { $gt: [{ $ifNull: ['$coefficient', 1] }, 0] },
                ],
              },
            },
          },
          {
            $group: {
              _id: '$eleveId',
              nbEvaluations: { $sum: 1 },
              total: {
                $sum: {
                  $multiply: [
                    { $divide: ['$note', '$bareme'] },
                    20,
                    { $ifNull: ['$coefficient', 1] },
                  ],
                },
              },
              poids: { $sum: { $ifNull: ['$coefficient', 1] } },
            },
          },
          { $match: { poids: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              moyenneAcademique: {
                $avg: { $divide: ['$total', '$poids'] },
              },
              nbEvaluations: { $sum: '$nbEvaluations' },
              nbElevesEvalues: { $sum: 1 },
              nbReussites: {
                $sum: {
                  $cond: [
                    {
                      $gte: [{ $divide: ['$total', '$poids'] }, 10],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ]),
        this.fraisModel.aggregate<{
          _id: string;
          count: number;
          totalDu: number;
          totalPaye: number;
        }>([
          { $match: { ecoleId: schoolObjectId, anneeScol: periode } },
          {
            $group: {
              _id: '$statut',
              count: { $sum: 1 },
              totalDu: { $sum: '$montantDu' },
              totalPaye: { $sum: '$montantPaye' },
            },
          },
        ]),
      ]);

    const perf = perfAgg[0] ?? null;
    const finance = {
      IMPAYE: { count: 0, totalDu: 0, totalPaye: 0 },
      PARTIEL: { count: 0, totalDu: 0, totalPaye: 0 },
      SOLDE: { count: 0, totalDu: 0, totalPaye: 0 },
    };

    for (const row of financeAgg) {
      if (row._id in finance) {
        finance[row._id as keyof typeof finance] = {
          count: row.count,
          totalDu: row.totalDu,
          totalPaye: row.totalPaye,
        };
      }
    }

    const totalDu = Object.values(finance).reduce(
      (sum, row) => sum + row.totalDu,
      0,
    );
    const totalEncaisse = Object.values(finance).reduce(
      (sum, row) => sum + row.totalPaye,
      0,
    );
    const tauxRecouvrement =
      totalDu > 0 ? Math.round((totalEncaisse / totalDu) * 100) : null;
    const resteDu = Math.max(0, totalDu - totalEncaisse);
    const tauxReussite =
      perf && perf.nbElevesEvalues > 0
        ? Math.round((perf.nbReussites / perf.nbElevesEvalues) * 100)
        : null;

    return {
      ecoleId,
      generatedAt: new Date().toISOString(),
      definitions: {
        effectifs:
          'Élèves distincts avec dossier inscrit ou réinscription validée sur l’année. Les élèves historiques sans dossier ne sont pas inventés.',
        utilisateurs: 'Comptes actuels, indépendamment de l’année choisie.',
        performance:
          'Moyenne des moyennes pondérées par élève ; réussite = élèves évalués ayant une moyenne ≥ 10/20.',
        finance:
          'État des créances et montants imputés sur l’année ; ne constitue pas un relevé des encaissements bancaires.',
      },
      anneeScol: periode,
      structure: {
        nom: school.nom,
        ville: school.ville,
        statut: school.statut,
        adminCompteActif: school.adminCompteActif,
      },
      effectifs: {
        elevesActifs: nbEleves[0]?.count ?? 0,
        utilisateurs: nbUtilisateurs,
        enseignants: nbEnseignants,
      },
      performance: {
        moyenneAcademique: perf
          ? Math.round(perf.moyenneAcademique * 100) / 100
          : null,
        nbEvaluations: perf?.nbEvaluations ?? 0,
        nbElevesEvalues: perf?.nbElevesEvalues ?? 0,
        tauxReussite,
      },
      solvabilite: {
        totalDu,
        totalEncaisse,
        resteDu,
        tauxRecouvrement,
        impayes: finance.IMPAYE.count,
        partiels: finance.PARTIEL.count,
        soldes: finance.SOLDE.count,
      },
    };
  }

  /** Écoles dont le trial expire bientôt — pour déclencher les relances */
  async getTrialsExpirantAvant(date: Date): Promise<SchoolDocument[]> {
    return this.schoolModel
      .find({
        statut: 'trial',
        trialEndsAt: { $lte: date },
        adminCompteActif: true,
      })
      .lean()
      .exec();
  }
}
