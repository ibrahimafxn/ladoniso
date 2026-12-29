import { ecoleObjectId, toObjectId } from '../common/tenant-scope';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { Eleve } from '../eleves/eleve.schema';
import { contexteScolaire } from '../schools/annee-active';
import { School, SchoolDocument } from '../schools/school.schema';
import { Section, NIVEAU_TO_CYCLE } from '../sections/section.schema';
import { AffectationDto, Cours } from './cours.schema';
import { Evaluation } from './evaluation.schema';
import type { RequestUser } from './evaluations.service';

// Modèle facultatif COSSEF 2026-2027. Aucun coefficient national présumé.
export const PROGRAMME_COSSEF = {
  maternelle: [
    'Langage & Communication',
    'Logique & Mathématiques',
    'Arts plastiques',
    'Musique & Chants',
    'Anglais (initiation)',
    'Éducation physique',
  ],
  primaire: [
    'Français',
    'Mathématiques',
    'Sciences & Éveil',
    'Anglais',
    'Histoire-Géographie',
    'Arts & Culture',
    'EPS & Taekwondo',
  ],
  college: [
    'Français & Littérature',
    'Mathématiques',
    'Sciences naturelles',
    'Physique-Chimie',
    'Anglais',
    'Histoire-Géographie',
    'Informatique',
    'EPS',
  ],
  lycee: [],
};

const direction = (u: RequestUser) =>
  u.roles.some((r) => r === Role.ADMIN || r === Role.DIRECTEUR);
const cle = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

@Injectable()
export class CoursService {
  constructor(
    @InjectModel(Cours.name) private cours: Model<Cours>,
    @InjectModel(School.name) private schools: Model<SchoolDocument>,
    @InjectModel(Section.name) private sections: Model<Section>,
    @InjectModel(User.name) private users: Model<User>,
    @InjectModel(Eleve.name) private pupils: Model<Eleve>,
    @InjectModel(Evaluation.name) private notes: Model<Evaluation>,
  ) {}

  private async contexte(
    ecoleId: string,
    anneeScol: string,
    user: RequestUser,
  ) {
    const ctx = await contexteScolaire(this.schools, ecoleId);
    if (ctx.pays !== 'ML') return false;
    if (
      !direction(user) &&
      (!user.roles.includes(Role.ENSEIGNANT) || anneeScol !== ctx.active)
    )
      throw new ForbiddenException();
    return true;
  }

  async programme(ecoleId: string, anneeScol: string, user: RequestUser) {
    if (!(await this.contexte(ecoleId, anneeScol, user)))
      throw new ForbiddenException();
    const admin = direction(user);
    const scope = { ecoleId: ecoleObjectId(ecoleId), anneeScol };
    const rows = await this.cours
      .find({
        ...scope,
        ...(!admin && { enseignants: toObjectId(user.userId) }),
      })
      .select('sectionId libelle coefficient' + (admin ? ' enseignants' : ''))
      .lean();
    const sections = await this.sections
      .find({
        ...scope,
        active: true,
        ...(!admin && { _id: { $in: rows.map((r) => r.sectionId) } }),
      })
      .select('ecoleId anneeScol nom niveau active')
      .sort({ nom: 1 })
      .lean();
    const ids = sections.map((s) => s._id);
    const [eleves, enseignants] = await Promise.all([
      this.pupils
        .find({
          ecoleId: ecoleObjectId(ecoleId),
          actif: true,
          sectionId: { $in: ids },
        })
        .select('ecoleId sectionId actif nom prenom genre dateNaissance')
        .lean(),
      admin
        ? this.users
            .find({ ecoleId, roles: Role.ENSEIGNANT })
            .select('nom prenom')
            .sort({ nom: 1 })
            .lean()
        : [],
    ]);
    const visible = new Set(ids.map(String));
    return {
      sections,
      eleves,
      enseignants,
      cours: rows.filter((r) => visible.has(String(r.sectionId))),
      suggestions: admin
        ? Object.fromEntries(
            sections.map((s) => [
              String(s._id),
              PROGRAMME_COSSEF[NIVEAU_TO_CYCLE[s.niveau]] ?? [],
            ]),
          )
        : {},
    };
  }

  async affecter(ecoleId: string, dto: AffectationDto, user: RequestUser) {
    const { sectionId, anneeScol, coefficient, enseignants } = dto;
    if (!direction(user) || !(await this.contexte(ecoleId, anneeScol, user)))
      throw new ForbiddenException();
    const scope = {
      ecoleId: ecoleObjectId(ecoleId),
      sectionId: toObjectId(sectionId),
      anneeScol,
    };
    if (
      !(await this.sections.exists({
        _id: sectionId,
        ecoleId: ecoleObjectId(ecoleId),
        anneeScol,
        active: true,
      })) ||
      (await this.users.countDocuments({
        ecoleId,
        roles: Role.ENSEIGNANT,
        _id: { $in: enseignants },
      })) !== enseignants.length
    )
      throw new BadRequestException(
        'Classe ou enseignant indisponible dans cette école.',
      );
    const libelle = dto.libelle.trim().replace(/\s+/g, ' ');
    const key = { ...scope, cle: cle(libelle) };
    const existing = await this.cours.findOne(key).lean();
    if (existing && existing.libelle !== libelle)
      throw new ConflictException(
        'Cette matière existe déjà. Sélectionnez-la dans la liste.',
      );
    if (
      existing &&
      existing.coefficient !== coefficient &&
      (await this.notes.exists({ ...scope, matiere: libelle }))
    )
      throw new ConflictException(
        'Coefficient verrouillé après la première note.',
      );
    return this.cours.findOneAndUpdate(
      key,
      {
        $setOnInsert: { libelle },
        $set: {
          enseignants: enseignants.map((id) => toObjectId(id)),
          coefficient,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  }

  // null laisse les autres profils nationaux suivre leurs règles existantes.
  async autoriser(
    ecoleId: string,
    anneeScol: string,
    sectionId: string,
    user: RequestUser,
    matiere: string,
    ancienne?: string,
  ) {
    if (!(await this.contexte(ecoleId, anneeScol, user))) return null;
    const scope = {
      ecoleId: ecoleObjectId(ecoleId),
      anneeScol,
      sectionId: toObjectId(sectionId),
      ...(!direction(user) && { enseignants: toObjectId(user.userId) }),
    };
    if (
      !(await this.sections.exists({
        _id: sectionId,
        ecoleId: ecoleObjectId(ecoleId),
        anneeScol,
        active: true,
      }))
    )
      throw new ForbiddenException();
    if (ancienne && ancienne !== matiere && !direction(user))
      throw new ForbiddenException();
    const row = await this.cours.findOne({ ...scope, libelle: matiere }).lean();
    if (!row) throw new ForbiddenException('Matière non affectée.');
    return row.coefficient;
  }

  async filtreNotes(
    ecoleId: string,
    anneeScol: string,
    eleveId: string,
    user: RequestUser,
  ) {
    if (
      direction(user) ||
      !user.roles.includes(Role.ENSEIGNANT) ||
      !(await this.contexte(ecoleId, anneeScol, user))
    )
      return null;
    const pupil = await this.pupils
      .findOne({ _id: eleveId, ecoleId: ecoleObjectId(ecoleId), actif: true })
      .select('sectionId')
      .lean();
    const sectionId = pupil?.sectionId;
    if (
      !sectionId ||
      !(await this.sections.exists({
        _id: sectionId,
        ecoleId: ecoleObjectId(ecoleId),
        anneeScol,
        active: true,
      }))
    )
      throw new ForbiddenException();
    const labels = await this.cours.distinct('libelle', {
      ecoleId: ecoleObjectId(ecoleId),
      anneeScol,
      sectionId,
      enseignants: toObjectId(user.userId),
    });
    if (!labels.length) throw new ForbiddenException();
    return { sectionId, matiere: { $in: labels } };
  }
}
