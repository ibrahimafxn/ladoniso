import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CantineRepas, CantineRepasDocument } from './cantine-repas.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { SaisirRepasDto } from './dto/saisir-repas.dto';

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
  ) {}

  async getBySection(
    ecoleId: string,
    sectionId: string | undefined,
    date: string,
    allowedSectionIds?: string[] | null,
  ) {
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
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    const repas = await this.repasModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), date })
      .lean()
      .exec();
    const map = new Map(repas.map((r) => [r.eleveId.toString(), r]));

    return eleves.map((e) => ({
      eleveId: e._id.toString(),
      prenom: e.prenom,
      nom: e.nom,
      genre: e.genre,
      photoMinioPath: e.photoMinioPath ?? null,
      etat: map.get(e._id.toString())?.etat ?? null,
      notes: map.get(e._id.toString())?.notes ?? null,
    }));
  }

  async saisir(
    ecoleId: string,
    eleveId: string,
    date: string,
    dto: SaisirRepasDto,
    user: JwtUserLike,
  ) {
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

    return this.repasModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
          date,
        },
        { $set: setFields },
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

    const eleveIdSet = [...new Set(repas.map((r) => r.eleveId.toString()))];
    const eleves = await this.eleveModel
      .find({ _id: { $in: eleveIdSet.map((id) => new Types.ObjectId(id)) } })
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
}
