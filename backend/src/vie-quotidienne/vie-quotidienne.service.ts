import { MealDayService } from '../cantine/meal-day.service';
import { CantineRepas, EtatRepas } from '../cantine/cantine-repas.schema';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  VieQuotidienne,
  VieQuotidienneDocument,
} from './vie-quotidienne.schema';
import { UpsertVqDto } from './dto/upsert-vq.dto';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';

interface RequestUser {
  userId: string;
  roles: string[];
}

interface HistoriqueOptions {
  includeMeals?: boolean;
  dateDebut?: string;
  dateFin?: string;
  sectionId?: string;
  allowedSectionIds?: string[] | null;
}

@Injectable()
export class VieQuotidienneService {
  constructor(
    @InjectModel(VieQuotidienne.name)
    private readonly model: Model<VieQuotidienneDocument>,
    @InjectModel(Eleve.name)
    private readonly eleveModel: Model<EleveDocument>,
    private readonly sectionAccess: SectionAccessService,
    @InjectModel(CantineRepas.name) private readonly meals: Model<CantineRepas>,
    private readonly days: MealDayService,
  ) {}

  /**
   * Vérifie que l'appelant peut consulter la vie quotidienne d'un élève :
   *  - bonne école (anti cross-tenant) ;
   *  - PARENT : uniquement ses propres enfants ;
   *  - ENSEIGNANT/ATSEM : uniquement les élèves de leurs sections.
   * Lève `ForbiddenException` sinon.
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
      if (!owned) throw new ForbiddenException('Accès refusé');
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

  async upsert(
    dto: UpsertVqDto,
    ecoleId: string,
    user: RequestUser,
  ): Promise<VieQuotidienne> {
    // ENSEIGNANT/ATSEM : interdit de saisir un compte rendu pour un élève
    // hors de leurs sections. L'ecoleId écrit vient du token, pas du corps.
    await this.assertAccesEleve(dto.eleveId, ecoleId, user);
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      date: dto.date,
    };
    // Le champ repas historique est conservé en lecture seule. Les formulaires
    // partiels ne doivent pas effacer un menu ou une activité non envoyés.
    const { repas, eleveId, date, ecoleId: _ignoredSchool, ...fields } = dto;
    if (repas !== undefined && repas !== null)
      throw new ForbiddenException(
        'Saisir les repas dans le registre cantine.',
      );
    const values = Object.fromEntries(
      Object.entries(fields).filter(([, v]) => v !== undefined),
    );
    return this.days.write(
      ecoleId,
      date,
      'daily:' + eleveId.toLowerCase(),
      () =>
        this.model
          .findOneAndUpdate(
            filter,
            { $set: { ...values, auteurId: user.userId } },
            {
              upsert: true,
              returnDocument: 'after',
            },
          )
          .lean()
          .exec(),
    );
  }

  /** Projection de lecture uniquement. Le filtre est celui du périmètre déjà autorisé. */
  private async withMeals<T extends { eleveId: Types.ObjectId; date: string }>(
    rows: T[],
    filter: Record<string, unknown>,
    limit?: number,
  ) {
    const query = this.meals
      .find(filter)
      .select('eleveId date etat')
      .sort({ date: -1 });
    if (limit) query.limit(limit);
    const meals = await query.lean().exec();
    const key = (entry: { eleveId: Types.ObjectId; date: string }) =>
      entry.date + ':' + entry.eleveId.toString();
    type MealOnly = {
      _id: string;
      eleveId: Types.ObjectId;
      date: string;
      repas: null;
      cantineEtat: EtatRepas;
      mealOnly: true;
    };
    const merged = new Map<
      string,
      (T & { cantineEtat?: EtatRepas }) | MealOnly
    >();
    for (const row of rows) merged.set(key(row), row);
    for (const meal of meals) {
      const id = key(meal);
      const row = merged.get(id);
      merged.set(
        id,
        row
          ? { ...row, repas: null, cantineEtat: meal.etat }
          : {
              _id: 'meal:' + id,
              eleveId: meal.eleveId,
              date: meal.date,
              repas: null,
              cantineEtat: meal.etat,
              mealOnly: true,
            },
      );
    }
    const sorted = [...merged.values()].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    return limit ? sorted.slice(0, limit) : sorted;
  }

  private showMeals(user: RequestUser) {
    return !user.roles.includes(Role.ENSEIGNANT);
  }

  async getByEleveDate(
    eleveId: string,
    date: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
      date,
    };
    const row = await this.model.findOne(filter).lean().exec();
    if (!this.showMeals(user)) return row ? { ...row, repas: null } : null;
    return (await this.withMeals(row ? [row] : [], filter, 1))[0] ?? null;
  }

  async getByEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
    opts:
      | { dateDebut?: string; dateFin?: string; limit?: number }
      | number = 30,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const options = typeof opts === 'number' ? { limit: opts } : opts;
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    const dateFilter: Record<string, string> = {};
    if (options.dateDebut) dateFilter.$gte = options.dateDebut;
    if (options.dateFin) dateFilter.$lte = options.dateFin;
    if (Object.keys(dateFilter).length > 0) filter.date = dateFilter;
    const limit = Number.isFinite(options.limit)
      ? Math.max(1, Math.min(Math.trunc(options.limit!), 300))
      : 30;
    const rows = await this.model
      .find(filter)
      .sort({ date: -1 })
      .limit(limit)
      .lean()
      .exec();
    return this.showMeals(user)
      ? this.withMeals(rows, filter, limit)
      : rows.map((row) => ({ ...row, repas: null }));
  }

  async getByEcoleDate(
    ecoleId: string,
    date: string,
    sectionIds?: string[] | null,
  ): Promise<VieQuotidienne[]> {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date,
    };
    // sectionIds === null/undefined → aucune restriction (staff non-enseignant)
    // sectionIds === []            → enseignant sans section → aucun résultat
    if (sectionIds !== undefined && sectionIds !== null) {
      if (sectionIds.length === 0) return [];
      const eleves = await this.eleveModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          actif: true,
          sectionId: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
        })
        .select('_id')
        .lean()
        .exec();

      if (eleves.length === 0) return [];
      filter.eleveId = { $in: eleves.map((eleve) => eleve._id) };
    }
    return this.model.find(filter).lean().exec();
  }

  async getHistorique(ecoleId: string, opts: HistoriqueOptions) {
    const eleveFilter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };

    if (
      opts.allowedSectionIds !== undefined &&
      opts.allowedSectionIds !== null
    ) {
      if (opts.allowedSectionIds.length === 0) return [];
      eleveFilter.sectionId = {
        $in: opts.allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    } else if (opts.sectionId) {
      eleveFilter.sectionId = new Types.ObjectId(opts.sectionId);
    }

    const eleves = await this.eleveModel
      .find(eleveFilter)
      .select('_id prenom nom sectionId')
      .lean()
      .exec();

    if (eleves.length === 0) return [];

    const eleveMap = new Map(
      eleves.map((eleve) => [eleve._id.toString(), eleve]),
    );
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: { $in: eleves.map((eleve) => eleve._id) },
    };

    const dateFilter: Record<string, string> = {};
    if (opts.dateDebut) dateFilter.$gte = opts.dateDebut;
    if (opts.dateFin) dateFilter.$lte = opts.dateFin;
    if (Object.keys(dateFilter).length > 0) {
      filter.date = dateFilter;
    }

    const entries = await this.model
      .find(filter)
      .sort({ date: -1, updatedAt: -1, createdAt: -1 })
      .lean()
      .exec();

    const records = opts.includeMeals
      ? await this.withMeals(entries, filter)
      : entries.map((row) => ({ ...row, repas: null }));
    return records.map((entry) => {
      const eleve = eleveMap.get(entry.eleveId.toString());
      return {
        ...entry,
        elevePrenom: eleve?.prenom ?? '',
        eleveNom: eleve?.nom ?? '',
        sectionId: eleve?.sectionId?.toString() ?? null,
      };
    });
  }
}
