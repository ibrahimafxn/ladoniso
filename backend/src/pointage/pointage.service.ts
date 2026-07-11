import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Pointage, PointageDocument } from './pointage.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

@Injectable()
export class PointageService {
  constructor(
    @InjectModel(Pointage.name) private pointageModel: Model<PointageDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
  ) {}

  async getBySection(
    ecoleId: string,
    sectionId: string | undefined,
    date: string,
    allowedSectionIds?: string[] | null,
  ) {
    if (allowedSectionIds !== undefined && allowedSectionIds !== null && allowedSectionIds.length === 0) {
      return [];
    }

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };
    if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    } else if (allowedSectionIds !== undefined && allowedSectionIds !== null) {
      filter.sectionId = { $in: allowedSectionIds.map((id) => new Types.ObjectId(id)) };
    }

    const eleves = await this.eleveModel
      .find(filter)
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    const pointages = await this.pointageModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), date })
      .lean()
      .exec();

    const map = new Map(pointages.map((p) => [p.eleveId.toString(), p]));

    return eleves.map((e) => ({
      eleveId: e._id.toString(),
      prenom: e.prenom,
      nom: e.nom,
      genre: e.genre,
      photoMinioPath: e.photoMinioPath ?? null,
      heureArrivee: map.get(e._id.toString())?.heureArrivee ?? null,
      heureDepart: map.get(e._id.toString())?.heureDepart ?? null,
    }));
  }

  async pointerArrivee(ecoleId: string, eleveId: string, date: string) {
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return this.pointageModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
          date,
        },
        {
          $set: { heureArrivee: nowHHMM(), sectionId: eleve.sectionId ?? null },
        },
        { upsert: true, returnDocument: 'after', lean: true },
      )
      .exec();
  }

  async pointerDepart(ecoleId: string, eleveId: string, date: string) {
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return this.pointageModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
          date,
        },
        {
          $set: { heureDepart: nowHHMM(), sectionId: eleve.sectionId ?? null },
        },
        { upsert: true, returnDocument: 'after', lean: true },
      )
      .exec();
  }

  async getHistorique(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    sectionIds?: string[] | null,
  ) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: dateDebut, $lte: dateFin },
    };
    // sectionIds === null/undefined → aucune restriction (staff non-enseignant)
    // sectionIds === []            → enseignant sans section → aucun résultat
    if (sectionIds !== undefined && sectionIds !== null) {
      if (sectionIds.length === 0) return [];
      filter.sectionId = {
        $in: sectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const pointages = await this.pointageModel
      .find(filter)
      .sort({ date: -1, heureArrivee: 1 })
      .lean()
      .exec();

    const eleveIdSet = [...new Set(pointages.map((p) => p.eleveId.toString()))];
    const eleves = await this.eleveModel
      .find({ _id: { $in: eleveIdSet.map((id) => new Types.ObjectId(id)) } })
      .select('prenom nom genre')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [e._id.toString(), e]));

    return pointages.map((p) => ({
      ...p,
      prenom: eleveMap.get(p.eleveId.toString())?.prenom ?? '—',
      nom: eleveMap.get(p.eleveId.toString())?.nom ?? '—',
      genre: eleveMap.get(p.eleveId.toString())?.genre ?? '—',
    }));
  }

  async resetPointage(ecoleId: string, eleveId: string, date: string) {
    await this.pointageModel
      .deleteOne({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        date,
      })
      .exec();
    return { reset: true };
  }
}
