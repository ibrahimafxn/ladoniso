import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, ClientSession } from 'mongoose';
import {
  EcoleProgramme,
  EcoleProgrammeDocument,
} from './ecole-programme.schema';
import {
  CATALOGUE_PROGRAMMES_CI,
  findProgrammeOfficiel,
} from './programmes-ci.const';
import {
  NiveauSection,
  SerieLycee,
  CycleScolaire,
  NIVEAU_TO_CYCLE,
} from '../sections/section.schema';
import { UpsertProgrammeDto } from './dto/upsert-programme.dto';
import { BootstrapEcoleDto } from './dto/bootstrap-ecole.dto';

@Injectable()
export class ReferentielCiService {
  constructor(
    @InjectModel(EcoleProgramme.name)
    private readonly model: Model<EcoleProgrammeDocument>,
  ) {}

  /** Renvoie le catalogue officiel complet (lecture publique pour le front). */
  getCatalogueOfficiel() {
    return CATALOGUE_PROGRAMMES_CI;
  }

  /** Liste les programmes configurés pour une école. */
  async findByEcole(ecoleId: string) {
    return this.model
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .sort({ niveau: 1, serie: 1 })
      .lean()
      .exec();
  }

  /** Récupère le programme d'une école pour un (niveau, série?). */
  async findOne(
    ecoleId: string,
    niveau: NiveauSection,
    serie?: SerieLycee | null,
  ) {
    return this.model
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        niveau,
        serie: serie ?? null,
      })
      .lean()
      .exec();
  }

  /** Crée ou met à jour un programme (snapshot d'école, customisé). */
  async upsert(ecoleId: string, dto: UpsertProgrammeDto) {
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      niveau: dto.niveau,
      serie: dto.serie ?? null,
    };
    const update = {
      $set: {
        matieres: dto.matieres.map((m) => ({
          code: m.code,
          libelle: m.libelle,
          coefficient: m.coefficient,
          horaireHebdo: m.horaireHebdo,
          obligatoire: m.obligatoire ?? true,
        })),
        domaines: dto.domaines ?? [],
        customise: true,
      },
    };
    return this.model
      .findOneAndUpdate(filter, update, {
        returnDocument: 'after',
        upsert: true,
        setDefaultsOnInsert: true,
      })
      .lean()
      .exec();
  }

  async remove(
    ecoleId: string,
    niveau: NiveauSection,
    serie?: SerieLycee | null,
  ) {
    const res = await this.model
      .findOneAndDelete({
        ecoleId: new Types.ObjectId(ecoleId),
        niveau,
        serie: serie ?? null,
      })
      .lean()
      .exec();
    if (!res)
      throw new NotFoundException('Programme introuvable pour cette école');
    return { message: 'Programme supprimé' };
  }

  /**
   * Bootstrap : crée les programmes officiels pour les cycles choisis par l'école.
   * Idempotent — n'écrase pas un programme déjà customisé.
   */
  async bootstrap(
    ecoleId: string,
    dto: BootstrapEcoleDto,
    session?: ClientSession,
  ) {
    const ecoleObjId = new Types.ObjectId(ecoleId);
    const cyclesActifs = new Set<CycleScolaire>(dto.cycles);
    const niveauxSupp = new Set<NiveauSection>(
      dto.niveauxSupplementaires ?? [],
    );

    const programmesACrer = CATALOGUE_PROGRAMMES_CI.filter((p) => {
      const cycle = NIVEAU_TO_CYCLE[p.niveau];
      return cyclesActifs.has(cycle) || niveauxSupp.has(p.niveau);
    });

    let crees = 0;
    let ignores = 0;

    for (const prog of programmesACrer) {
      const lookup = this.model
        .findOne({
          ecoleId: ecoleObjId,
          niveau: prog.niveau,
          serie: prog.serie ?? null,
        })
        .select('_id customise');
      if (session) lookup.session(session);
      const existing = await lookup.lean().exec();

      if (existing?.customise) {
        ignores++;
        continue;
      }

      await this.model.findOneAndUpdate(
        { ecoleId: ecoleObjId, niveau: prog.niveau, serie: prog.serie ?? null },
        {
          $set: {
            matieres: prog.matieres,
            domaines: prog.domaines ?? [],
            customise: false,
          },
        },
        {
          upsert: true,
          setDefaultsOnInsert: true,
          ...(session ? { session } : {}),
        },
      );
      crees++;
    }

    return { crees, ignores, total: programmesACrer.length };
  }

  /**
   * Résout les matières applicables à une section donnée.
   * Priorité : programme école customisé > catalogue officiel.
   */
  async resolveMatieresForSection(
    ecoleId: string,
    niveau: NiveauSection,
    serie?: SerieLycee | null,
  ) {
    const ecoleProg = await this.findOne(ecoleId, niveau, serie);
    if (ecoleProg) {
      return {
        source: 'ecole' as const,
        matieres: ecoleProg.matieres,
        domaines: ecoleProg.domaines,
      };
    }
    const off = findProgrammeOfficiel(niveau, serie);
    return {
      source: 'catalogue' as const,
      matieres: off?.matieres ?? [],
      domaines: off?.domaines ?? [],
    };
  }
}
