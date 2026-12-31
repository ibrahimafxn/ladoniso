import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { RequestUser } from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { ecoleObjectId, toObjectId } from '../common/tenant-scope';
import { Eleve } from '../eleves/eleve.schema';
import { Cours } from '../evaluations/cours.schema';
import { contexteScolaire } from '../schools/annee-active';
import { School, SchoolDocument } from '../schools/school.schema';
import { Section } from './section.schema';
import { GroupesClasse, SauverGroupesDto } from './groupes.schema';

@Injectable()
export class GroupesService {
  constructor(
    @InjectModel(School.name) private schools: Model<SchoolDocument>,
    @InjectModel(Section.name) private sections: Model<Section>,
    @InjectModel(Cours.name) private cours: Model<Cours>,
    @InjectModel(Eleve.name) private eleves: Model<Eleve>,
    @InjectModel(GroupesClasse.name) private groupes: Model<GroupesClasse>,
  ) {}

  // Périmètre restreint à cet outil. Une affectation à un cours ne donne
  // aucun accès supplémentaire aux dossiers individuels.
  async classes(id: string, user: RequestUser) {
    const result = await this.classesAccessibles(id, user);
    const counts = result.classes.length
      ? await this.eleves
          .aggregate<{ _id: unknown; effectif: number }>([
            {
              $match: {
                ecoleId: ecoleObjectId(id),
                actif: true,
                sectionId: { $in: result.classes.map((c) => c._id) },
              },
            },
            { $group: { _id: '$sectionId', effectif: { $sum: 1 } } },
          ])
          .exec()
      : [];
    const effectifs = new Map(counts.map((c) => [String(c._id), c.effectif]));
    const classes = result.classes.map((c) => ({
      _id: c._id,
      nom: c.nom,
      demo: c.sourceDemo != null || c.isSynthetic === true,
      effectif: effectifs.get(String(c._id)) ?? 0,
    }));
    // Présenter une classe peuplée au premier chargement, sans masquer les classes vides.
    classes.sort(
      (a, b) =>
        Number(b.effectif > 0) - Number(a.effectif > 0) ||
        Number(a.demo) - Number(b.demo) ||
        a.nom.localeCompare(b.nom, 'fr', { numeric: true }),
    );
    return { anneeScol: result.anneeScol, classes };
  }

  private async classesAccessibles(id: string, user: RequestUser) {
    const ecoleId = ecoleObjectId(id);
    const { active: anneeScol, pays } = await contexteScolaire(
      this.schools,
      id,
    );
    const scope = { ecoleId, anneeScol };
    const direction = user.roles.some(
      (r) => r === Role.ADMIN || r === Role.DIRECTEUR,
    );
    if (!direction && !user.roles.includes(Role.ENSEIGNANT))
      throw new ForbiddenException();
    const enseignantId = toObjectId(user.userId);
    const affectations =
      !direction && pays === 'ML'
        ? await this.cours.distinct('sectionId', {
            ...scope,
            enseignants: enseignantId,
          })
        : [];
    const classes = await this.sections
      .find({
        ...scope,
        active: true,
        ...(!direction && {
          $or: [{ enseignantId }, { _id: { $in: affectations } }],
        }),
      })
      .select('nom sourceDemo isSynthetic')
      .lean<
        Array<{
          _id: Types.ObjectId;
          nom: string;
          sourceDemo?: string;
          isSynthetic?: boolean;
        }>
      >();
    return { anneeScol, classes };
  }

  private async contexte(id: string, user: RequestUser, section: string) {
    const { anneeScol, classes } = await this.classesAccessibles(id, user);
    if (!classes.some((c) => String(c._id) === section))
      throw new ForbiddenException('Classe non accessible.');
    const scope = {
      ecoleId: ecoleObjectId(id),
      sectionId: toObjectId(section),
      anneeScol,
    };
    const eleves = await this.eleves
      .find({ ecoleId: scope.ecoleId, sectionId: scope.sectionId, actif: true })
      .select('prenom')
      .sort({ prenom: 1, _id: 1 })
      .lean();
    return { scope, eleves, ids: new Set(eleves.map((e) => String(e._id))) };
  }

  async lire(id: string, user: RequestUser, section: string) {
    const { scope, eleves, ids } = await this.contexte(id, user, section);
    const doc = await this.groupes.findOne(scope).lean();
    return {
      anneeScol: scope.anneeScol,
      eleves,
      revision: doc?.revision ?? 0,
      groupes: (doc?.groupes ?? []).map((g) => ({
        ...g,
        membres: g.membres.filter((m) => ids.has(m)),
      })),
    };
  }

  async sauver(
    id: string,
    user: RequestUser,
    section: string,
    dto: SauverGroupesDto,
  ) {
    const { scope, ids } = await this.contexte(id, user, section);
    if (dto.anneeScol !== scope.anneeScol)
      throw new ConflictException('Année modifiée. Rechargez la page.');
    const noms = new Set<string>(),
      fixes = new Set<string>();
    const groupes = dto.groupes.map((g) => {
      const nom = g.nom.trim().replace(/\s+/g, ' ');
      const cle = nom.normalize('NFC').toLocaleLowerCase('fr');
      if (!nom || noms.has(cle))
        throw new BadRequestException(
          'Chaque groupe doit avoir un nom distinct.',
        );
      noms.add(cle);
      for (const m of g.membres) {
        if (!ids.has(m))
          throw new BadRequestException(
            'Effectif modifié. Rechargez la classe.',
          );
        if (g.type === 'fixe') {
          if (fixes.has(m))
            throw new BadRequestException(
              'Un élève ne peut avoir qu’un groupe fixe.',
            );
          fixes.add(m);
        }
      }
      return { nom, type: g.type, membres: g.membres };
    });
    const conflit = new ConflictException(
      'La répartition a changé. Rechargez avant de modifier.',
    );
    try {
      const result = await this.groupes.updateOne(
        { ...scope, revision: dto.revision },
        { $set: { groupes }, $inc: { revision: 1 } },
        { upsert: dto.revision === 0, runValidators: true },
      );
      if (!result.matchedCount && !result.upsertedCount) throw conflit;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw conflit;
      throw err;
    }
    return { revision: dto.revision + 1 };
  }
}
