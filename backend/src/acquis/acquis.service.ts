import { schoolUpdates } from '../common/school-updates';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Acquis, AcquisDocument, NiveauMaitrise } from './acquis.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { UpsertAcquisDto } from './dto/upsert-acquis.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { TypeNotification } from '../notifications/notification.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';
import { assertAcquisPeriode } from './acquis-periode';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class AcquisService {
  constructor(
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private notifService: NotificationsService,
    private sectionAccess: SectionAccessService,
  ) {}

  /**
   * Vérifie que l'appelant peut accéder aux acquis d'un élève :
   * bonne école, périmètre parent, périmètre section enseignant.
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
      if (!owned)
        throw new ForbiddenException(
          'Accès refusé : élève hors périmètre parent',
        );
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

  async remove(id: string, ecoleId: string, user: RequestUser) {
    const acquis = await this.acquisModel
      .findById(id)
      .select('ecoleId eleveId')
      .lean()
      .exec();
    if (!acquis) throw new NotFoundException('Acquis introuvable');
    if (acquis.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    await this.assertAccesEleve(acquis.eleveId.toString(), ecoleId, user);
    await this.acquisModel.findByIdAndDelete(id).exec();
    schoolUpdates.next({ ecoleId, eleves: [String(acquis.eleveId)] });
    return { deleted: true };
  }

  async findByEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
    periode?: string,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    if (periode)
      filter.periode =
        periode === 'legacy' ? { $not: /^\d{4}-\d{4}-T[123]$/ } : periode;
    return this.acquisModel
      .find(filter)
      .sort({ domaine: 1, competence: 1 })
      .lean()
      .exec();
  }

  async upsert(dto: UpsertAcquisDto, user: RequestUser) {
    assertAcquisPeriode(dto.periode);
    // L'élève doit appartenir à l'école et au périmètre section de l'enseignant.
    await this.assertAccesEleve(dto.eleveId, dto.ecoleId, user);

    const setFields: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(dto.ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      competence: dto.competence,
      niveau: dto.niveau,
      commentaire: dto.commentaire ?? null,
      saisiPar: user.userId,
      periode: dto.periode,
    };
    // Ne mettre à jour le domaine que s'il est explicitement fourni,
    // pour ne pas écraser un domaine existant lors d'un simple changement de niveau
    if (dto.domaine !== undefined) setFields['domaine'] = dto.domaine;

    const result = await this.acquisModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(dto.ecoleId),
          eleveId: new Types.ObjectId(dto.eleveId),
          competence: dto.competence,
          periode: dto.periode,
        },
        { $set: setFields },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    // Notifier les parents si la compétence est nouvellement acquise
    if (dto.niveau === NiveauMaitrise.ACQUIS) {
      const eleve = await this.eleveModel
        .findById(dto.eleveId)
        .select('prenom nom parentIds')
        .lean()
        .exec();
      if (eleve?.parentIds?.length) {
        for (const parentId of eleve.parentIds) {
          this.notifService
            .create({
              ecoleId: dto.ecoleId,
              destinataireId: parentId.toString(),
              type: TypeNotification.NOUVEAU_ACQUIS,
              titre: `Nouvelle compétence acquise — ${eleve.prenom}`,
              corps: `${eleve.prenom} a acquis : « ${dto.competence} ».`,
              ressourceId: dto.eleveId,
            })
            .catch(() => {});
        }
      }
    }

    schoolUpdates.next({ ecoleId: dto.ecoleId, eleves: [dto.eleveId] });
    return result;
  }

  async applyFromReferentiel(
    ecoleId: string,
    eleveId: string,
    entries: { libelle: string; domaine?: string | null }[],
    periode: string,
    saisiPar: string,
  ) {
    assertAcquisPeriode(periode);
    const ops = entries.map((e) => ({
      updateOne: {
        filter: {
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
          competence: e.libelle,
          periode,
        },
        update: {
          $setOnInsert: {
            ecoleId: new Types.ObjectId(ecoleId),
            eleveId: new Types.ObjectId(eleveId),
            competence: e.libelle,
            domaine: e.domaine ?? null,
            niveau: NiveauMaitrise.NON_EVALUE,
            commentaire: null,
            saisiPar,
            periode,
          },
        },
        upsert: true,
      },
    }));
    return this.acquisModel.bulkWrite(ops);
  }

  /** Répare les acquis qui ont domaine: null en les reliant aux domaines du référentiel */
  async repairDomaines(
    ecoleId: string,
    entries: Array<{ libelle: string; domaine: string }>,
  ) {
    if (entries.length === 0) return { fixed: 0 };
    const libelleMap = new Map(entries.map((e) => [e.libelle, e.domaine]));
    const acquis = await this.acquisModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), domaine: null })
      .lean()
      .exec();
    const ops = acquis
      .filter((a) => libelleMap.has(a.competence))
      .map((a) => ({
        updateOne: {
          filter: { _id: a._id },
          update: { $set: { domaine: libelleMap.get(a.competence) } },
        },
      }));
    if (ops.length === 0) return { fixed: 0 };
    await this.acquisModel.bulkWrite(ops);
    return { fixed: ops.length };
  }

  async getSyntheseSection(
    ecoleId: string,
    periode: string,
    user: RequestUser,
    sectionId?: string,
  ) {
    const ecoleObjId = new Types.ObjectId(ecoleId);
    const emptyResult = {
      eleves: [],
      totaux: { acquis: 0, enCours: 0, nonEvalue: 0, total: 0 },
    };

    // ENSEIGNANT/ATSEM : restreint à leurs sections ; une section demandée
    // doit leur appartenir (sinon ForbiddenException).
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
    );

    // 1. Elèves actifs (filtrés par section selon le périmètre)
    const eleveFilter: Record<string, unknown> = {
      ecoleId: ecoleObjId,
      actif: true,
    };
    if (allowedSectionIds !== null) {
      if (allowedSectionIds.length === 0) return emptyResult;
      eleveFilter.sectionId = {
        $in: allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    }
    const eleves = await this.eleveModel
      .find(eleveFilter)
      .select('_id prenom nom sectionId')
      .lean()
      .exec();
    if (eleves.length === 0) return emptyResult;

    const eleveIds = eleves.map((e) => e._id);

    // 2. Tous les acquis de ces élèves pour la période
    const allAcquis = await this.acquisModel
      .find({ eleveId: { $in: eleveIds }, periode })
      .lean()
      .exec();

    // 3. Regrouper par élève
    const acquisParEleve = new Map<string, typeof allAcquis>();
    for (const a of allAcquis) {
      const key = a.eleveId.toString();
      if (!acquisParEleve.has(key)) acquisParEleve.set(key, []);
      acquisParEleve.get(key)!.push(a);
    }

    const rows = eleves.map((eleve) => {
      const list = acquisParEleve.get(eleve._id.toString()) ?? [];
      const acquis = list.filter(
        (a) => a.niveau === NiveauMaitrise.ACQUIS,
      ).length;
      const enCours = list.filter(
        (a) => a.niveau === NiveauMaitrise.EN_COURS,
      ).length;
      const nonEvalue = list.filter(
        (a) => a.niveau === NiveauMaitrise.NON_EVALUE,
      ).length;
      const total = list.length;
      const pct = total > 0 ? Math.round((acquis / total) * 100) : 0;
      return {
        eleveId: eleve._id.toString(),
        prenom: eleve.prenom,
        nom: eleve.nom,
        sectionId: eleve.sectionId?.toString() ?? null,
        acquis,
        enCours,
        nonEvalue,
        total,
        pct,
      };
    });

    const totaux = rows.reduce(
      (acc, r) => ({
        acquis: acc.acquis + r.acquis,
        enCours: acc.enCours + r.enCours,
        nonEvalue: acc.nonEvalue + r.nonEvalue,
        total: acc.total + r.total,
      }),
      { acquis: 0, enCours: 0, nonEvalue: 0, total: 0 },
    );

    return { eleves: rows, totaux };
  }

  async getRadarSection(
    ecoleId: string,
    periode: string,
    user: RequestUser,
    sectionId?: string,
  ): Promise<{
    periode: string;
    nbEleves: number;
    domaines: Array<{
      domaine: string;
      acquis: number;
      enCours: number;
      nonEvalue: number;
      total: number;
      pct: number;
    }>;
  }> {
    const ecoleObjId = new Types.ObjectId(ecoleId);
    const empty = { periode, nbEleves: 0, domaines: [] };

    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
    );

    const eleveFilter: Record<string, unknown> = {
      ecoleId: ecoleObjId,
      actif: true,
    };
    if (allowedSectionIds !== null) {
      if (allowedSectionIds.length === 0) return empty;
      eleveFilter.sectionId = {
        $in: allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const eleves = await this.eleveModel
      .find(eleveFilter)
      .select('_id')
      .lean()
      .exec();
    if (eleves.length === 0) return empty;

    const eleveIds = eleves.map((e) => e._id);
    const allAcquis = await this.acquisModel
      .find({ eleveId: { $in: eleveIds }, periode })
      .select('domaine niveau')
      .lean()
      .exec();

    const map = new Map<
      string,
      { acquis: number; enCours: number; nonEvalue: number; total: number }
    >();
    for (const a of allAcquis) {
      const d = a.domaine ?? 'Général';
      if (!map.has(d))
        map.set(d, { acquis: 0, enCours: 0, nonEvalue: 0, total: 0 });
      const row = map.get(d)!;
      row.total++;
      if (a.niveau === NiveauMaitrise.ACQUIS) row.acquis++;
      else if (a.niveau === NiveauMaitrise.EN_COURS) row.enCours++;
      else row.nonEvalue++;
    }

    const domaines = [...map.entries()]
      .map(([domaine, stats]) => ({
        domaine,
        ...stats,
        pct:
          stats.total > 0 ? Math.round((stats.acquis / stats.total) * 100) : 0,
      }))
      .sort((a, b) => a.domaine.localeCompare(b.domaine, 'fr'));

    return { periode, nbEleves: eleves.length, domaines };
  }

  async countByCompetenceLibelle(
    ecoleId: string,
    libelle: string,
  ): Promise<number> {
    return this.acquisModel
      .countDocuments({
        ecoleId: new Types.ObjectId(ecoleId),
        competence: libelle,
      })
      .exec();
  }

  async getSynthese(
    eleveId: string,
    periode: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const items = await this.acquisModel
      .find({ eleveId: new Types.ObjectId(eleveId), periode })
      .lean()
      .exec();

    const parDomaine: Record<string, { acquis: number; total: number }> = {};
    for (const item of items) {
      const d = item.domaine ?? 'Général';
      if (!parDomaine[d]) parDomaine[d] = { acquis: 0, total: 0 };
      parDomaine[d].total++;
      if (item.niveau === 'acquis') {
        parDomaine[d].acquis++;
      }
    }
    return { eleveId, periode, total: items.length, parDomaine };
  }

  async getAssistantPedagogique(
    eleveId: string,
    periode: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const [eleve, items] = await Promise.all([
      this.eleveModel.findById(eleveId).select('prenom nom').lean().exec(),
      this.acquisModel
        .find({ eleveId: new Types.ObjectId(eleveId), periode })
        .sort({ domaine: 1, competence: 1 })
        .lean()
        .exec(),
    ]);
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const total = items.length;
    const acquis = items.filter(
      (item) => item.niveau === NiveauMaitrise.ACQUIS,
    );
    const enCours = items.filter(
      (item) => item.niveau === NiveauMaitrise.EN_COURS,
    );
    const nonEvalue = items.filter(
      (item) => item.niveau === NiveauMaitrise.NON_EVALUE,
    );
    const priorites = [...enCours, ...nonEvalue].slice(0, 5);
    const pct = total > 0 ? Math.round((acquis.length / total) * 100) : 0;

    const parDomaine = new Map<
      string,
      {
        domaine: string;
        acquis: number;
        enCours: number;
        nonEvalue: number;
        total: number;
      }
    >();
    for (const item of items) {
      const domaine = item.domaine ?? 'Général';
      if (!parDomaine.has(domaine))
        parDomaine.set(domaine, {
          domaine,
          acquis: 0,
          enCours: 0,
          nonEvalue: 0,
          total: 0,
        });
      const row = parDomaine.get(domaine)!;
      row.total += 1;
      if (item.niveau === NiveauMaitrise.ACQUIS) row.acquis += 1;
      if (item.niveau === NiveauMaitrise.EN_COURS) row.enCours += 1;
      if (item.niveau === NiveauMaitrise.NON_EVALUE) row.nonEvalue += 1;
    }

    const suggestions = priorites.map((item) => ({
      competence: item.competence,
      domaine: item.domaine ?? 'Général',
      niveau: item.niveau,
      activites: [
        `Atelier court de manipulation autour de : ${item.competence}`,
        `Observation guidée en petit groupe puis verbalisation par l'élève`,
        `Réinvestissement en binôme avec une consigne simple et mesurable`,
      ],
      ressources: [
        'Fiche activité différenciée',
        'Grille d observation rapide',
        'Trace photo ou audio dans le carnet numérique',
      ],
    }));

    const resume =
      total === 0
        ? `${eleve.prenom} ${eleve.nom} n'a pas encore d'évaluation enregistrée pour ${periode}.`
        : `${eleve.prenom} ${eleve.nom} maîtrise ${acquis.length} compétence(s) sur ${total} (${pct} %). ${enCours.length} compétence(s) sont en consolidation et ${nonEvalue.length} restent à évaluer.`;

    return {
      eleveId,
      periode,
      resume,
      progression: {
        total,
        acquis: acquis.length,
        enCours: enCours.length,
        nonEvalue: nonEvalue.length,
        pct,
      },
      parDomaine: [...parDomaine.values()],
      priorites: priorites.map((item) => ({
        competence: item.competence,
        domaine: item.domaine ?? 'Général',
        niveau: item.niveau,
        commentaire: item.commentaire,
      })),
      suggestions,
    };
  }
}
