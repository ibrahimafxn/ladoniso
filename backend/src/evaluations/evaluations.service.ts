import { checkStudentScope, STUDENT_SCOPE_FIELDS } from '../eleves/student-scope';
import { schoolUpdates } from '../common/school-updates';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Evaluation, EvaluationDocument, Trimestre } from './evaluation.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';
import { SectionAccessService } from '../sections/section-access.service';
import { PeriodeClotureService } from './periode-cloture.service';

export interface MoyenneMatiere {
  matiere: string;
  moyenne: number; // moyenne pondérée des notes ramenées sur 20
  coefficient: number; // coef appliqué dans la moyenne générale
  notes: number; // nombre d'évaluations agrégées
}

export interface BulletinTrimestriel {
  details?: Array<{
    matiere: string;
    type: string;
    note: number;
    bareme: number;
    coefficient: number;
    dateEval: Date;
  }>;
  eleveId: string;
  trimestre: Trimestre;
  anneeScol: string;
  parMatiere: MoyenneMatiere[];
  moyenneGenerale: number; // sur 20
  rang: number | null; // calculé en classe (null si pas demandé)
  effectifClasse: number | null;
}

/** Identité minimale de l'appelant pour les contrôles d'accès. */
export interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class EvaluationsService {
  constructor(
    @InjectModel(Evaluation.name) private evalModel: Model<EvaluationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private sectionAccess: SectionAccessService,
    private periodeCloture: PeriodeClotureService,
  ) {}

  // ── CRUD ────────────────────────────────────────────────────────────────

  async create(ecoleId: string, user: RequestUser, dto: CreateEvaluationDto) {
    const eleve = await this.eleveModel
      .findById(dto.eleveId)
      .select('ecoleId sectionId actif')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    if (eleve.actif === false && this.sectionAccess.isTeacher(user.roles)) {
      throw new ForbiddenException('Élève inactif : saisie refusée');
    }

    // Intégrité : la note doit être rattachée à la section réelle de l'élève,
    // sinon le calcul du classement / bulletin (basé sur evaluation.sectionId)
    // serait faussé.
    const sectionEleve = eleve.sectionId?.toString();
    if (!sectionEleve) {
      throw new BadRequestException("L'élève n'est affecté à aucune section");
    }
    if (dto.sectionId !== sectionEleve) {
      throw new BadRequestException(
        "La section indiquée ne correspond pas à celle de l'élève",
      );
    }

    // ENSEIGNANT/ATSEM : la section doit être l'une des leurs.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      sectionEleve,
      dto.anneeScol,
    );

    // Le trimestre clôturé par le DIRECTEUR n'accepte plus de nouvelle note
    // (le bulletin envoyé aux parents doit rester fiable).
    await this.periodeCloture.assertPeriodeOuverte(
      ecoleId,
      dto.anneeScol,
      dto.trimestre,
    );

    const bareme = dto.bareme ?? 20;
    if (dto.note > bareme) {
      throw new BadRequestException('La note ne peut pas dépasser le barème');
    }

    const created = await this.evalModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      sectionId: new Types.ObjectId(sectionEleve),
      matiere: dto.matiere,
      type: dto.type,
      note: dto.note,
      bareme,
      coefficient: dto.coefficient ?? 1,
      trimestre: dto.trimestre,
      anneeScol: dto.anneeScol,
      dateEval: dto.dateEval ? new Date(dto.dateEval) : new Date(),
      commentaire: dto.commentaire ?? null,
      saisiPar: new Types.ObjectId(user.userId),
    });
    schoolUpdates.next({ ecoleId, eleves: [dto.eleveId] });
    return created;
  }

  async update(
    id: string,
    ecoleId: string,
    user: RequestUser,
    dto: UpdateEvaluationDto,
  ) {
    const evalu = await this.evalModel
      .findById(id)
      .select('ecoleId eleveId sectionId bareme note anneeScol trimestre')
      .lean()
      .exec();
    if (!evalu) throw new NotFoundException('Évaluation introuvable');
    if (evalu.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    // ENSEIGNANT/ATSEM : ne peut corriger que les notes de ses sections.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      evalu.sectionId.toString(),
      evalu.anneeScol,
    );

    // Après transfert, seule la direction peut corriger la note d’origine.
    if (this.sectionAccess.isTeacher(user.roles)) {
      const student = await this.eleveModel
        .findById(evalu.eleveId)
        .select('ecoleId sectionId actif')
        .lean()
        .exec();
      if (!student || student.actif === false || student.ecoleId.toString() !== ecoleId ||
          student.sectionId?.toString() !== evalu.sectionId.toString()) {
        throw new ForbiddenException('Élève transféré ou inactif. Correction réservée à la direction.');
      }
    }

    // Une note d'un trimestre clôturé ne peut plus être corrigée.
    await this.periodeCloture.assertPeriodeOuverte(
      ecoleId,
      evalu.anneeScol,
      evalu.trimestre,
    );

    // Revalider avec la note EFFECTIVE (celle du PATCH, sinon celle déjà en
    // base) : un PATCH ne touchant que le barème passait inaperçu, la note
    // existante restant stockée au-delà du nouveau barème (ex. 18/20 puis
    // barème ramené à 10 → 18/10, moyenne pouvant dépasser 20 au bulletin).
    const newBareme = dto.bareme ?? evalu.bareme;
    const newNote = dto.note ?? evalu.note;
    if (newNote > newBareme) {
      throw new BadRequestException('La note ne peut pas dépasser le barème');
    }
    const updated = await this.evalModel
      .findOneAndUpdate(
        { _id: id, ecoleId: evalu.ecoleId, eleveId: evalu.eleveId, sectionId: evalu.sectionId },
        { $set: dto },
        { returnDocument: 'after', runValidators: true },
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Évaluation introuvable');
    if (updated.eleveId)
      schoolUpdates.next({ ecoleId, eleves: [String(updated.eleveId)] });
    return updated;
  }

  async remove(id: string, ecoleId: string) {
    const evalu = await this.evalModel
      .findById(id)
      .select('ecoleId eleveId anneeScol trimestre')
      .lean()
      .exec();
    if (!evalu) throw new NotFoundException('Évaluation introuvable');
    if (evalu.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    // Un trimestre clôturé est immuable : la suppression doit passer par une
    // réouverture explicite, comme la création/correction.
    await this.periodeCloture.assertPeriodeOuverte(
      ecoleId,
      evalu.anneeScol,
      evalu.trimestre,
    );
    const removed = await this.evalModel.findOneAndDelete({
      _id: id, ecoleId: evalu.ecoleId, eleveId: evalu.eleveId,
    }).exec();
    if (!removed) throw new NotFoundException('Évaluation introuvable');
    if (evalu.eleveId)
      schoolUpdates.next({ ecoleId, eleves: [String(evalu.eleveId)] });
    return { deleted: true };
  }

  async findByEleve(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre | undefined,
    user: RequestUser,
  ) {
    const scope = await this.evaluationScope(eleveId, ecoleId, user, anneeScol);
    const filter: Record<string, unknown> = {
      ...scope,
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
      anneeScol,
    };
    if (trimestre) filter.trimestre = trimestre;
    return this.evalModel
      .find(filter)
      .sort({ trimestre: 1, matiere: 1, dateEval: -1 })
      .lean()
      .exec();
  }

  // ── Calculs pédagogiques ────────────────────────────────────────────────

  /**
   * Bulletin trimestriel d'un élève : moyennes pondérées par matière puis
   * moyenne générale (pondération par coefficient de matière).
   * Si `withRang` = true, calcule également le rang dans la section.
   */
  async getBulletinTrimestre(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    withRang: boolean,
    user: RequestUser,
  ): Promise<BulletinTrimestriel> {
    const scope = await this.evaluationScope(eleveId, ecoleId, user, anneeScol);
    const evals = await this.evalModel
      .find({
        ...scope,
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        anneeScol,
        trimestre,
      })
      .lean()
      .exec();

    const parMatiere = this.calculerMoyennesParMatiere(evals);
    const moyenneGenerale = this.calculerMoyenneGenerale(parMatiere);

    let rang: number | null = null;
    let effectifClasse: number | null = null;

    if (withRang && evals.length > 0) {
      const sectionId = evals[0].sectionId;
      const ranking = await this.calculerRangSection(
        sectionId.toString(),
        ecoleId,
        anneeScol,
        trimestre,
      );
      const me = ranking.find((r) => r.eleveId === eleveId);
      rang = me?.rang ?? null;
      effectifClasse = ranking.length || null;
    }

    return {
      eleveId,
      trimestre,
      anneeScol,
      parMatiere,
      details: evals
        .map(({ matiere, type, note, bareme, coefficient, dateEval }) => ({
          matiere,
          type,
          note,
          bareme,
          coefficient,
          dateEval,
        }))
        .sort((a, b) => Number(b.dateEval) - Number(a.dateEval)),
      moyenneGenerale,
      rang,
      effectifClasse,
    };
  }

  /**
   * Liste tous les bulletins trimestriels (T1/T2/T3) d'un élève, sur toutes
   * les années où il a des évaluations. Utilisé par le carnet numérique
   * (V2-22) pour le registre des notes primaire→Tle.
   */
  async listBulletins(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<BulletinTrimestriel[]> {
    const scope = await this.evaluationScope(eleveId, ecoleId, user);
    const evals = await this.evalModel
      .find({
        ...scope,
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        trimestre: { $in: [Trimestre.T1, Trimestre.T2, Trimestre.T3] },
      })
      .select('anneeScol trimestre')
      .lean()
      .exec();

    // Périodes distinctes (anneeScol, trimestre), triées chronologiquement.
    const keys = new Map<string, { anneeScol: string; trimestre: Trimestre }>();
    for (const e of evals) {
      keys.set(`${e.anneeScol}|${e.trimestre}`, {
        anneeScol: e.anneeScol,
        trimestre: e.trimestre,
      });
    }
    const periodes = [...keys.values()].sort(
      (a, b) =>
        a.anneeScol.localeCompare(b.anneeScol) ||
        a.trimestre.localeCompare(b.trimestre),
    );

    return Promise.all(
      periodes.map((p) =>
        this.getBulletinTrimestre(
          eleveId,
          ecoleId,
          p.anneeScol,
          p.trimestre,
          true,
          user,
        ),
      ),
    );
  }

  /**
   * Classement d'une section pour un trimestre donné.
   * Retourne tous les élèves de la section avec leur moyenne et leur rang.
   * En cas d'ex-aequo, on attribue le même rang (méthode "dense").
   */
  async classementSection(
    sectionId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    user: RequestUser,
  ) {
    // ENSEIGNANT/ATSEM : seul le classement de leurs sections est consultable.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
      anneeScol,
    );
    return this.calculerRangSection(sectionId, ecoleId, anneeScol, trimestre);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Vérifie que l'appelant peut accéder aux données pédagogiques d'un élève :
   * bonne école, périmètre parent, périmètre section enseignant.
   */
  async assertAccesEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<void> {
    await this.evaluationScope(eleveId, ecoleId, user);
  }

  // Les archives des familles et de la direction restent accessibles.
  // Une affectation actuelle ne donne pas accès aux notes des autres classes.
  private async evaluationScope(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
    anneeScol?: string,
  ) {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select(STUDENT_SCOPE_FIELDS)
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    return checkStudentScope(eleve, user, ecoleId, this.sectionAccess, anneeScol);
  }

  private calculerMoyennesParMatiere(
    evals: Array<{
      matiere: string;
      note: number;
      bareme: number;
      coefficient: number;
    }>,
  ): MoyenneMatiere[] {
    const groupes = new Map<
      string,
      Array<{ noteSur20: number; coef: number }>
    >();

    for (const e of evals) {
      // Ramener systématiquement la note sur 20 (barème garanti >= 1 par le schéma)
      const noteSur20 = (e.note / e.bareme) * 20;
      if (!groupes.has(e.matiere)) groupes.set(e.matiere, []);
      groupes.get(e.matiere)!.push({ noteSur20, coef: e.coefficient });
    }

    return Array.from(groupes.entries())
      .map(([matiere, notes]) => {
        const sommePond = notes.reduce(
          (acc, n) => acc + n.noteSur20 * n.coef,
          0,
        );
        const sommeCoef = notes.reduce((acc, n) => acc + n.coef, 0);
        const moyenne = sommeCoef > 0 ? sommePond / sommeCoef : 0;
        // Coef de la matière dans la moy générale = max coef trouvé pour cette matière
        // (convention CI : on retient le coef officiel défini pour la matière).
        const coefMatiere = Math.max(...notes.map((n) => n.coef));
        return {
          matiere,
          moyenne: Math.round(moyenne * 100) / 100,
          coefficient: coefMatiere,
          notes: notes.length,
        };
      })
      .sort((a, b) => a.matiere.localeCompare(b.matiere));
  }

  private calculerMoyenneGenerale(parMatiere: MoyenneMatiere[]): number {
    const sommePond = parMatiere.reduce(
      (acc, m) => acc + m.moyenne * m.coefficient,
      0,
    );
    const sommeCoef = parMatiere.reduce((acc, m) => acc + m.coefficient, 0);
    if (sommeCoef === 0) return 0;
    return Math.round((sommePond / sommeCoef) * 100) / 100;
  }

  private async calculerRangSection(
    sectionId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
  ): Promise<
    Array<{ eleveId: string; moyenne: number; nbNotes: number; rang: number | null }>
  > {
    // 1. Tous les élèves actifs de la section
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
        actif: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (eleves.length === 0) return [];

    // 2. Toutes les évaluations de la section sur le trimestre
    const evals = await this.evalModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
        anneeScol,
        trimestre,
      })
      .lean()
      .exec();

    // Une seule passe sur les notes, même dans une classe nombreuse.
    const byStudent = new Map<string, typeof evals>();
    for (const note of evals) {
      const key = note.eleveId.toString();
      const group = byStudent.get(key);
      if (group) group.push(note);
      else byStudent.set(key, [note]);
    }
    const moyennes = eleves.map((eleve) => {
      const evalsEleve = byStudent.get(eleve._id.toString()) ?? [];
      const parMat = this.calculerMoyennesParMatiere(evalsEleve);
      return {
        eleveId: eleve._id.toString(),
        moyenne: this.calculerMoyenneGenerale(parMat),
        // Nombre d'évaluations agrégées — permet de distinguer un élève
        // réellement noté d'un élève sans note (moyenne 0 par défaut).
        nbNotes: evalsEleve.length,
      };
    });

    // 4. Tri décroissant + rang (méthode dense : ex-aequo partagent le rang)
    moyennes.sort((a, b) =>
      Number(b.nbNotes > 0) - Number(a.nbNotes > 0) ||
      b.moyenne - a.moyenne || a.eleveId.localeCompare(b.eleveId),
    );
    let lastMoy: number | null = null;
    let rang = 0;
    return moyennes.map((m) => {
      if (!m.nbNotes) return { ...m, rang: null };
      if (lastMoy === null || m.moyenne !== lastMoy) {
        rang += 1;
        lastMoy = m.moyenne;
      }
      return { ...m, rang };
    });
  }
}
