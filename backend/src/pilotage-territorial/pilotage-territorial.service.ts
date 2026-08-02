import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  School,
  SchoolDocument,
  StatutGeolocalisation,
} from '../schools/school.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  NiveauSection,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { Role } from '../common/enums/roles.enum';
import { RapportTerritorialXlsxFormatter } from './rapport-territorial-xlsx.formatter';

interface CycleStats {
  cycle: CycleScolaire;
  nbEleves: number;
  garcons: number;
  filles: number;
}

interface EcoleAggregee {
  ecoleId: string;
  nom: string;
  ville: string;
  codeIepp: string | null;
  regionDrena: string | null;
  typeEtablissement: string;
  localisation: {
    latitude: number | null;
    longitude: number | null;
    statut: StatutGeolocalisation;
    source: string | null;
  };
  nbEleves: number;
  nbSections: number;
  nbEnseignants: number;
  alertes: string[];
}

export interface ConsolidationTerritoriale {
  scope: { type: 'iepp' | 'drena'; value: string };
  /** IEPP sur laquelle la vue DRENA est filtrée (drill-down), le cas échéant. */
  filtreIepp?: string | null;
  nbEcoles: number;
  totalEleves: number;
  totalGarcons: number;
  totalFilles: number;
  totalEnseignants: number;
  parCycle: CycleStats[];
  ecoles: EcoleAggregee[];
}

@Injectable()
export class PilotageTerritorialService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly rapportXlsxFormatter: RapportTerritorialXlsxFormatter,
  ) {}

  /**
   * Vue consolidée à l'échelle d'un IEPP (Inspection préscolaire/primaire).
   * Le user doit avoir le rôle SUPERVISEUR_IEPP et un scopeIepp correspondant
   * (ou être ADMIN). Scope vérifié contre la base, pas contre le JWT.
   */
  async consolidationParIepp(
    codeIepp: string,
    userId: string,
  ): Promise<ConsolidationTerritoriale> {
    await this.assertScopeIepp(codeIepp, userId);
    const ecoles = await this.schoolModel
      .find({ codeIepp, statut: { $ne: 'suspended' } })
      .lean()
      .exec();
    return this.consolider({ type: 'iepp', value: codeIepp }, ecoles);
  }

  /**
   * Vue consolidée à l'échelle d'une DRENA (régionale).
   * Le user doit avoir le rôle SUPERVISEUR_DRENA et un scopeRegion correspondant
   * (ou être ADMIN). Scope vérifié contre la base, pas contre le JWT.
   */
  async consolidationParDrena(
    region: string,
    userId: string,
    filtreIepp?: string,
  ): Promise<ConsolidationTerritoriale> {
    await this.assertScopeDrena(region, userId);
    const filtre = filtreIepp?.trim() || null;
    const query: Record<string, unknown> = {
      regionDrena: region,
      statut: { $ne: 'suspended' },
    };
    if (filtre) query.codeIepp = filtre;
    const ecoles = await this.schoolModel.find(query).lean().exec();
    return this.consolider({ type: 'drena', value: region }, ecoles, filtre);
  }

  /**
   * Rapport régional structuré au format Excel (document de synthèse DREN).
   * Réutilise la consolidation et la vérification de périmètre.
   */
  async rapportXlsxParIepp(codeIepp: string, userId: string): Promise<Buffer> {
    const consolidation = await this.consolidationParIepp(codeIepp, userId);
    return this.rapportXlsxFormatter.format(consolidation);
  }

  async rapportXlsxParDrena(
    region: string,
    userId: string,
    filtreIepp?: string,
  ): Promise<Buffer> {
    const consolidation = await this.consolidationParDrena(
      region,
      userId,
      filtreIepp,
    );
    return this.rapportXlsxFormatter.format(consolidation);
  }

  /** Liste des régions DRENA présentes en base (pour menus admin). */
  async listRegions(): Promise<string[]> {
    const out = await this.schoolModel.distinct('regionDrena').exec();
    return (out as Array<string | null>).filter((r): r is string => !!r).sort();
  }

  /** Liste des codes IEPP présents en base. */
  async listIepps(): Promise<string[]> {
    const out = await this.schoolModel.distinct('codeIepp').exec();
    return (out as Array<string | null>).filter((c): c is string => !!c).sort();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async assertScopeIepp(
    codeIepp: string,
    userId: string,
  ): Promise<void> {
    const user = await this.userModel
      .findById(userId)
      .select('roles scopeIepp')
      .lean()
      .exec();
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');
    const roles = user.roles ?? [];
    if (roles.includes(Role.ADMIN) || roles.includes(Role.SUPER_ADMIN)) return;
    if (!roles.includes(Role.SUPERVISEUR_IEPP)) {
      throw new ForbiddenException('Accès réservé aux superviseurs IEPP.');
    }
    if (user.scopeIepp !== codeIepp) {
      throw new ForbiddenException('Accès hors périmètre IEPP autorisé.');
    }
  }

  private async assertScopeDrena(
    region: string,
    userId: string,
  ): Promise<void> {
    const user = await this.userModel
      .findById(userId)
      .select('roles scopeRegion')
      .lean()
      .exec();
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');
    const roles = user.roles ?? [];
    if (roles.includes(Role.ADMIN) || roles.includes(Role.SUPER_ADMIN)) return;
    if (!roles.includes(Role.SUPERVISEUR_DRENA) && !roles.includes(Role.DREN)) {
      throw new ForbiddenException('Accès réservé aux superviseurs DRENA.');
    }
    if (user.scopeRegion !== region) {
      throw new ForbiddenException('Accès hors périmètre DRENA autorisé.');
    }
  }

  private async consolider(
    scope: { type: 'iepp' | 'drena'; value: string },
    ecoles: Array<School & { _id: Types.ObjectId }>,
    filtreIepp: string | null = null,
  ): Promise<ConsolidationTerritoriale> {
    if (ecoles.length === 0) {
      throw new NotFoundException(
        filtreIepp
          ? `Aucune école rattachée à l'IEPP ${filtreIepp} dans ${scope.value}.`
          : `Aucune école rattachée à ${scope.type.toUpperCase()} ${scope.value}.`,
      );
    }

    const ecoleIds = ecoles.map((e) => e._id);

    const [
      elevesAggCycle,
      elevesAggGenre,
      sectionsCount,
      enseignantsCount,
      elevesParEcole,
    ] = await Promise.all([
      this.aggElevesParCycle(ecoleIds),
      this.aggElevesParGenre(ecoleIds),
      this.sectionModel
        .aggregate([
          { $match: { ecoleId: { $in: ecoleIds } } },
          { $group: { _id: '$ecoleId', count: { $sum: 1 } } },
        ])
        .exec(),
      this.userModel
        .aggregate([
          {
            $match: {
              ecoleId: { $in: ecoleIds.map((id) => id.toString()) },
              roles: Role.ENSEIGNANT,
            },
          },
          { $group: { _id: '$ecoleId', count: { $sum: 1 } } },
        ])
        .exec(),
      this.eleveModel
        .aggregate([
          { $match: { ecoleId: { $in: ecoleIds }, actif: true } },
          { $group: { _id: '$ecoleId', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const sectionsByEcole = this.mapBy(
      sectionsCount as Array<{ _id: Types.ObjectId; count: number }>,
      (x) => x._id.toString(),
    );
    const enseignantsByEcole = this.mapByString(
      enseignantsCount as Array<{ _id: string; count: number }>,
    );
    const elevesByEcole = this.mapBy(
      elevesParEcole as Array<{ _id: Types.ObjectId; count: number }>,
      (x) => x._id.toString(),
    );

    const ecolesAggregees: EcoleAggregee[] = ecoles.map((e) => {
      const nbEleves = elevesByEcole.get(e._id.toString()) ?? 0;
      const nbSections = sectionsByEcole.get(e._id.toString()) ?? 0;
      const nbEnseignants = enseignantsByEcole.get(e._id.toString()) ?? 0;

      return {
        ecoleId: e._id.toString(),
        nom: e.nom,
        ville: e.ville,
        codeIepp: e.codeIepp,
        regionDrena: e.regionDrena,
        typeEtablissement: e.typeEtablissement,
        localisation: {
          latitude: typeof e.latitude === 'number' ? e.latitude : null,
          longitude: typeof e.longitude === 'number' ? e.longitude : null,
          statut: e.statutGeolocalisation ?? 'non_renseignee',
          source: e.sourceGeolocalisation ?? null,
        },
        nbEleves,
        nbSections,
        nbEnseignants,
        alertes: this.alertesPourEcole(e, nbEleves, nbEnseignants),
      };
    });

    const totalEleves = ecolesAggregees.reduce((s, e) => s + e.nbEleves, 0);
    const totalEns = ecolesAggregees.reduce((s, e) => s + e.nbEnseignants, 0);
    const totalGarcons =
      elevesAggGenre.find((x) => x._id === 'Garçon')?.count ?? 0;
    const totalFilles =
      elevesAggGenre.find((x) => x._id === 'Fille')?.count ?? 0;

    return {
      scope,
      filtreIepp,
      nbEcoles: ecoles.length,
      totalEleves,
      totalGarcons,
      totalFilles,
      totalEnseignants: totalEns,
      parCycle: elevesAggCycle,
      ecoles: ecolesAggregees.sort((a, b) => b.nbEleves - a.nbEleves),
    };
  }

  private async aggElevesParCycle(
    ecoleIds: Types.ObjectId[],
  ): Promise<CycleStats[]> {
    const raw = (await this.eleveModel
      .aggregate([
        {
          $match: {
            ecoleId: { $in: ecoleIds },
            actif: true,
            sectionId: { $exists: true, $ne: null },
          },
        },
        {
          $lookup: {
            from: 'sections',
            localField: 'sectionId',
            foreignField: '_id',
            as: 'section',
          },
        },
        { $unwind: '$section' },
        {
          $group: {
            _id: { niveau: '$section.niveau', genre: '$genre' },
            count: { $sum: 1 },
          },
        },
      ])
      .exec()) as Array<{
      _id: { niveau: NiveauSection; genre: 'Garçon' | 'Fille' };
      count: number;
    }>;

    const map = new Map<CycleScolaire, CycleStats>();
    for (const cycle of [
      'maternelle',
      'primaire',
      'college',
      'lycee',
    ] as CycleScolaire[]) {
      map.set(cycle, { cycle, nbEleves: 0, garcons: 0, filles: 0 });
    }

    for (const row of raw) {
      const cycle = NIVEAU_TO_CYCLE[row._id.niveau];
      if (!cycle) continue;
      const stat = map.get(cycle)!;
      stat.nbEleves += row.count;
      if (row._id.genre === 'Garçon') stat.garcons += row.count;
      else if (row._id.genre === 'Fille') stat.filles += row.count;
    }

    return Array.from(map.values());
  }

  private async aggElevesParGenre(ecoleIds: Types.ObjectId[]) {
    return this.eleveModel
      .aggregate([
        { $match: { ecoleId: { $in: ecoleIds }, actif: true } },
        { $group: { _id: '$genre', count: { $sum: 1 } } },
      ])
      .exec() as Promise<Array<{ _id: string; count: number }>>;
  }

  private alertesPourEcole(
    ecole: School,
    nbEleves: number,
    nbEnseignants: number,
  ): string[] {
    const geolocalisee =
      typeof ecole.latitude === 'number' && typeof ecole.longitude === 'number';
    const alertes: string[] = [];

    if (!geolocalisee || ecole.statutGeolocalisation !== 'validee') {
      alertes.push('GEOLOCALISATION_A_VALIDER');
    }
    if (nbEleves > 0 && nbEnseignants === 0) {
      alertes.push('ENSEIGNANT_MANQUANT');
    }
    if (nbEnseignants > 0 && nbEleves / nbEnseignants >= 55) {
      alertes.push('SUREFFECTIF');
    }
    if (nbEleves === 0) {
      alertes.push('EFFECTIF_A_CONFIRMER');
    }

    return alertes;
  }

  private mapBy<T>(arr: T[], keyFn: (item: T) => string): Map<string, number> {
    const m = new Map<string, number>();
    for (const item of arr)
      m.set(keyFn(item), (item as unknown as { count: number }).count);
    return m;
  }

  private mapByString(
    arr: Array<{ _id: string; count: number }>,
  ): Map<string, number> {
    const m = new Map<string, number>();
    for (const item of arr) m.set(item._id, item.count);
    return m;
  }
}
