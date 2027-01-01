import { MealDayService } from './meal-day.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  CantineRepas,
  CantineRepasDocument,
  EtatRepas,
} from './cantine-repas.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { SaisirRepasDto } from './dto/saisir-repas.dto';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface JwtUserLike {
  userId: string;
  email?: string;
}

@Injectable()
export class CantineRepasService {
  constructor(
    @InjectModel(CantineRepas.name)
    private readonly repasModel: Model<CantineRepasDocument>,
    @InjectModel(Eleve.name) private readonly eleveModel: Model<EleveDocument>,
    private readonly days: MealDayService,
  ) {}

  async getBySection(
    ecoleId: string,
    sectionId: string | undefined,
    date: string,
    allowedSectionIds?: string[] | null,
  ) {
    this.assertObjectId(ecoleId, 'École');
    if (sectionId) this.assertObjectId(sectionId, 'Section');
    this.assertDateOnly(date, 'date');
    this.assertObjectIds(allowedSectionIds, 'Section autorisée');

    if (
      allowedSectionIds !== undefined &&
      allowedSectionIds !== null &&
      allowedSectionIds.length === 0
    ) {
      return [];
    }

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };
    if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    } else if (allowedSectionIds !== undefined && allowedSectionIds !== null) {
      filter.sectionId = {
        $in: allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const eleves = await this.eleveModel
      .find(filter)
      .select('prenom nom genre photoMinioPath consentementImage')
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    const repas = await this.repasModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        date,
        eleveId: { $in: eleves.map((e) => e._id) },
      })
      .select('eleveId etat notes revision')
      .lean()
      .exec();
    const map = new Map(repas.map((r) => [r.eleveId.toString(), r]));

    return eleves.map((e) => ({
      eleveId: e._id.toString(),
      prenom: e.prenom,
      nom: e.nom,
      genre: e.genre,
      photoMinioPath: e.consentementImage?.accord && !e.consentementImage.dateRetrait ? e.photoMinioPath ?? null : null,
      etat: map.get(e._id.toString())?.etat ?? null,
      notes: map.get(e._id.toString())?.notes ?? null,
      revision: map.get(e._id.toString())?.revision ?? 0,
    }));
  }

  async saisir(
    ecoleId: string,
    eleveId: string,
    date: string,
    dto: SaisirRepasDto,
    user: JwtUserLike,
  ) {
    this.assertObjectId(ecoleId, 'École');
    this.assertObjectId(eleveId, 'Élève');
    this.assertDateOnly(date, 'date');

    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const setFields: Record<string, unknown> = {
      etat: dto.etat,
      sectionId: eleve.sectionId ?? null,
      saisiParId: user.userId ?? null,
      saisiParEmail: user.email ?? null,
    };
    // `notes` n'est mis à jour que si explicitement fourni (même `null` pour
    // l'effacer). Absent du DTO → la note déjà enregistrée n'est pas touchée,
    // pour ne pas l'écraser silencieusement à chaque changement de statut.
    if (dto.notes !== undefined) {
      setFields.notes = dto.notes?.trim() || null;
    }

    const key = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
      date,
    };
    return this.days.write(
      ecoleId,
      date,
      'meal:' + eleveId.toLowerCase(),
      async () => {
        const current = await this.repasModel.findOne(key).lean().exec();
        const revision = current?.revision ?? 0;
        if (dto.revision !== undefined && dto.revision !== revision)
          throw new ConflictException(
            'Le repas a déjà été modifié. Actualisez avant de corriger.',
          );
        const notes =
          dto.notes === undefined
            ? (current?.notes ?? null)
            : dto.notes?.trim() || null;
        if (current && current.etat === dto.etat && current.notes === notes)
          return current;
        const change = {
          at: new Date(),
          actor: user.email || user.userId,
          before: current?.etat ?? null,
          after: dto.etat,
          noteBefore: current?.notes ?? null,
          noteAfter: notes,
        };
        // Le changement et sa trace sont écrits atomiquement dans la même fiche.
        const saved = await this.repasModel
          .findOneAndUpdate(
            {
              ...key,
              ...(current
                ? { _id: current._id }
                : { etat: { $exists: false } }),
            },
            {
              $set: setFields,
              $inc: { revision: 1 },
              $push: { changes: change },
            },
            { upsert: !current, returnDocument: 'after', lean: true },
          )
          .exec()
          .catch((err: { code?: number }) => {
            if (err.code === 11000)
              throw new ConflictException('Repas déjà saisi.');
            throw err;
          });
        if (!saved) throw new ConflictException('Repas modifié.');
        return saved;
      },
    );
  }

  async journal(ecoleId: string, date: string) {
    this.assertDateOnly(date, 'date');
    const school = new Types.ObjectId(ecoleId);
    const records = await this.repasModel
      .find({ ecoleId: school, date })
      .select('eleveId +changes')
      .lean();
    const students = await this.eleveModel
      .find({ ecoleId: school, _id: { $in: records.map((r) => r.eleveId) } })
      .select('prenom nom')
      .lean();
    const names = new Map(
      students.map((e) => [String(e._id), e.prenom + ' ' + e.nom]),
    );
    const changes = records.flatMap((r) =>
      (r.changes ?? []).map((change) => ({
        ...change,
        student: names.get(String(r.eleveId)) ?? '—',
      })),
    );
    return {
      changes: changes.sort((a, b) => b.at.getTime() - a.at.getTime()),
      events: await this.days.events(ecoleId, date),
    };
  }

  /**
   * Bouton « Tous ont bien mangé » : marque `mange` tous les élèves actifs
   * de la section qui n'ont PAS ENCORE de saisie ce jour-là. Ne touche
   * jamais un élève déjà saisi (partiel/non_mange/absent compris) — l'ordre
   * dans lequel le gestionnaire saisit les exceptions (avant ou après avoir
   * cliqué le bouton) ne doit jamais effacer une saisie individuelle.
   */
  async marquerSectionMange(
    ecoleId: string,
    sectionId: string,
    date: string,
    user: JwtUserLike,
  ): Promise<{ marques: number }> {
    this.assertObjectId(ecoleId, 'École');
    this.assertObjectId(sectionId, 'Section');
    this.assertDateOnly(date, 'date');

    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
        actif: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (eleves.length === 0) return { marques: 0 };

    const existing = await this.repasModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        date,
        eleveId: { $in: eleves.map((e) => e._id) },
      })
      .select('eleveId')
      .lean()
      .exec();
    const dejaSaisis = new Set(existing.map((r) => r.eleveId.toString()));
    const aMarquer = eleves.filter((e) => !dejaSaisis.has(e._id.toString()));
    if (aMarquer.length === 0) return { marques: 0 };

    return this.days.write(
      ecoleId,
      date,
      'bulk:' + sectionId.toLowerCase(),
      async () => {
        const result = await this.repasModel.bulkWrite(
          aMarquer.map((e) => ({
            updateOne: {
              filter: {
                ecoleId: new Types.ObjectId(ecoleId),
                eleveId: e._id,
                date,
              },
              update: {
                // Une correction concurrente prime toujours sur la saisie collective.
                $setOnInsert: {
                  etat: EtatRepas.MANGE,
                  revision: 1,
                  changes: [
                    {
                      at: new Date(),
                      actor: user.email || user.userId,
                      before: null,
                      after: EtatRepas.MANGE,
                      noteBefore: null,
                      noteAfter: null,
                    },
                  ],
                  sectionId: new Types.ObjectId(sectionId),
                  saisiParId: user.userId ?? null,
                  saisiParEmail: user.email ?? null,
                },
              },
              upsert: true,
            },
          })),
        );

        return { marques: result.upsertedCount };
      },
    );
  }

  async getHistorique(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    sectionIds?: string[] | null,
  ) {
    this.assertObjectId(ecoleId, 'École');
    this.assertDateRange(dateDebut, dateFin);
    this.assertObjectIds(sectionIds, 'Section');

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: dateDebut, $lte: dateFin },
    };
    // sectionIds === null/undefined → aucune restriction (gestionnaire cantine, direction)
    // sectionIds === []            → enseignant/ATSEM sans section → aucun résultat
    if (sectionIds !== undefined && sectionIds !== null) {
      if (sectionIds.length === 0) return [];
      filter.sectionId = {
        $in: sectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const repas = await this.repasModel
      .find(filter)
      .sort({ date: -1 })
      .lean()
      .exec();

    if (repas.length === 0) return [];

    const eleveIdSet = [...new Set(repas.map((r) => r.eleveId.toString()))];
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        _id: { $in: eleveIdSet.map((id) => new Types.ObjectId(id)) },
      })
      .select('prenom nom genre')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [e._id.toString(), e]));

    return repas.map((r) => ({
      ...r,
      prenom: eleveMap.get(r.eleveId.toString())?.prenom ?? '—',
      nom: eleveMap.get(r.eleveId.toString())?.nom ?? '—',
      genre: eleveMap.get(r.eleveId.toString())?.genre ?? '—',
    }));
  }

  private assertObjectId(value: string | undefined, label: string): void {
    if (!value || !isValidObjectId(value)) {
      throw new BadRequestException(`${label} invalide`);
    }
  }

  private assertObjectIds(
    values: string[] | null | undefined,
    label: string,
  ): void {
    if (!values) return;
    for (const value of values) {
      this.assertObjectId(value, label);
    }
  }

  private assertDateOnly(value: string | undefined, label: string): void {
    if (!value || !DATE_ONLY_RE.test(value)) {
      throw new BadRequestException(`${label} doit être au format YYYY-MM-DD`);
    }

    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(`${label} est invalide`);
    }
  }

  private assertDateRange(dateDebut: string, dateFin: string): void {
    this.assertDateOnly(dateDebut, 'dateDebut');
    this.assertDateOnly(dateFin, 'dateFin');
    if (dateDebut > dateFin) {
      throw new BadRequestException(
        'dateDebut doit être antérieure ou égale à dateFin',
      );
    }
  }
}
