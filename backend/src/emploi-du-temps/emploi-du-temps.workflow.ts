import { Section } from '../sections/section.schema';
import { Facility, TypeLocal } from '../facility/facility.schema';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Schema, Model, Types } from 'mongoose';
import { validate } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Role } from '../common/enums/roles.enum';
import { SectionAccessService } from '../sections/section-access.service';
import { EmploiDuTemps } from './emploi-du-temps.schema';
import {
  EmploiDuTempsService,
  CreateCreneauDto,
  RequestUser,
} from './emploi-du-temps.service';

const modes = ['collaboratif', 'centralise', 'autonome'] as const;
type Mode = (typeof modes)[number];
type Action = 'creation' | 'modification' | 'suppression';
type Slot = CreateCreneauDto;
interface Config {
  mode: Mode;
  verrou?: string;
  expiration?: Date;
}
export interface Proposition {
  ecoleId: string;
  sectionId: string;
  auteur: string;
  action: Action;
  cible?: string;
  avant?: Slot;
  apres?: Slot;
  etat: 'attente' | 'validee' | 'refusee';
  decisionPar?: string;
}
export const ConfigSchema = new Schema<Config>({
  mode: { type: String, enum: modes, default: 'collaboratif' },
  verrou: String,
  expiration: Date,
});
export const PropositionSchema = new Schema<Proposition>(
  {
    ecoleId: String,
    sectionId: String,
    auteur: String,
    action: String,
    cible: String,
    avant: Schema.Types.Mixed,
    apres: Schema.Types.Mixed,
    etat: { type: String, default: 'attente' },
    decisionPar: String,
  },
  { timestamps: true },
);
PropositionSchema.index({ ecoleId: 1, sectionId: 1, etat: 1, createdAt: -1 });

function direction(u: RequestUser) {
  return u.roles.includes(Role.DIRECTEUR) || u.roles.includes(Role.ADMIN);
}
function staff(u: RequestUser) {
  if (!direction(u) && !u.roles.includes(Role.ENSEIGNANT))
    throw new ForbiddenException();
}
function lundi(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s);
  return d.getUTCDay() === 1 && d.toISOString().slice(0, 10) === s;
}
export function conflit(a: Slot, b: Slot) {
  if (
    a.jour !== b.jour ||
    a.heureFin <= b.heureDebut ||
    b.heureFin <= a.heureDebut
  )
    return false;
  if (a.semaine && b.semaine && a.semaine !== b.semaine) return false;
  const semaine = a.semaine || b.semaine;
  if (
    semaine &&
    ((!a.semaine && a.semainesAnnulees?.includes(semaine)) ||
      (!b.semaine && b.semainesAnnulees?.includes(semaine)))
  )
    return false;
  const salle = (s?: string | null) =>
    s?.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return (
    a.sectionId.toLowerCase() === b.sectionId.toLowerCase() ||
    !!(
      a.enseignantId &&
      a.enseignantId.toLowerCase() === b.enseignantId?.toLowerCase()
    ) ||
    !!(salle(a.salle) && salle(a.salle) === salle(b.salle))
  );
}
function snapshot(s: EmploiDuTemps): Slot {
  return {
    sectionId: String(s.sectionId),
    jour: s.jour,
    heureDebut: s.heureDebut,
    heureFin: s.heureFin,
    matiere: s.matiere,
    enseignantId: s.enseignantId ? String(s.enseignantId) : null,
    salle: s.salle ?? null,
    semaine: s.semaine ?? null,
    semainesAnnulees: s.semainesAnnulees ?? [],
    description: s.description ?? '',
    couleur: s.couleur ?? '#1565c0',
  };
}
@Injectable()
export class PlanningWorkflow {
  constructor(
    @InjectModel('PlanningConfig') private configs: Model<Config>,
    @InjectModel('PlanningProposition')
    private propositions: Model<Proposition>,
    @InjectModel(EmploiDuTemps.name) private slots: Model<EmploiDuTemps>,
    private access: SectionAccessService,
    private service: EmploiDuTempsService,
    @InjectModel(Section.name) private sections: Model<Section>,
    @InjectModel(Facility.name) private rooms: Model<Facility>,
  ) {}
  private async mode(ecoleId: string) {
    return (
      (await this.configs.findById(ecoleId).lean().exec())?.mode ??
      'collaboratif'
    );
  }
  // Un seul contrôle de conflits suivi d'une écriture à la fois par école, même sur plusieurs instances.
  private async serial<T>(ecoleId: string, run: () => Promise<T>) {
    if (!Types.ObjectId.isValid(ecoleId)) throw new ForbiddenException();
    const verrou = randomUUID();
    try {
      await this.configs
        .findOneAndUpdate(
          {
            _id: ecoleId,
            $or: [{ verrou: null }, { expiration: { $lt: new Date() } }],
          },
          { $set: { verrou, expiration: new Date(Date.now() + 120000) } },
          { upsert: true },
        )
        .exec();
    } catch (e) {
      if ((e as { code?: number }).code === 11000)
        throw new ConflictException(
          'Planning en cours de modification. Réessayez.',
        );
      throw e;
    }
    try {
      return await run();
    } finally {
      await this.configs
        .updateOne(
          { _id: ecoleId, verrou },
          { $unset: { verrou: 1, expiration: 1 } },
        )
        .exec();
    }
  }
  async regler(ecoleId: string, user: RequestUser, mode: Mode) {
    if (!direction(user)) throw new ForbiddenException();
    if (!modes.includes(mode)) throw new BadRequestException('Mode invalide');
    return this.serial(ecoleId, async () => {
      if (
        mode !== 'collaboratif' &&
        (await this.propositions.exists({ ecoleId, etat: 'attente' }))
      )
        throw new ConflictException(
          'Traitez les propositions en attente de toutes les classes avant de changer de mode.',
        );
      await this.configs.updateOne({ _id: ecoleId }, { $set: { mode } }).exec();
      return { mode };
    });
  }
  private async salleClasse(ecoleId: string, sectionId: string) {
    const section = await this.sections
      .findOne({
        _id: new Types.ObjectId(sectionId),
        ecoleId: new Types.ObjectId(ecoleId),
        active: true,
      })
      .select('localId')
      .lean()
      .exec();
    if (!section?.localId) return null;
    const room = await this.rooms
      .findOne({
        _id: section.localId,
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
        type: TypeLocal.SALLE_CLASSE,
      })
      .select('nom')
      .lean()
      .exec();
    return room?.nom ?? null;
  }
  async suivi(ecoleId: string, user: RequestUser, sectionId: string) {
    staff(user);
    await this.access.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
    );
    const filtre = {
      ecoleId,
      sectionId,
      ...(direction(user) ? {} : { auteur: user.userId }),
    };
    const [mode, attente, historique, classes, salleClasse] = await Promise.all(
      [
        this.mode(ecoleId),
        this.propositions
          .find({ ...filtre, etat: 'attente' })
          .sort({ createdAt: 1 })
          .lean()
          .exec(),
        this.propositions
          .find({ ...filtre, etat: { $ne: 'attente' } })
          .sort({ updatedAt: -1 })
          .limit(10)
          .lean()
          .exec(),
        direction(user)
          ? this.propositions
              .distinct('sectionId', { ecoleId, etat: 'attente' })
              .exec()
          : [],
        this.salleClasse(ecoleId, sectionId),
      ],
    );
    return {
      mode,
      classes,
      salleClasse,
      propositions: [...attente, ...historique],
    };
  }
  private async lire(ecoleId: string, id?: string) {
    if (!id || !Types.ObjectId.isValid(id))
      throw new BadRequestException('Créneau invalide');
    const s = await this.slots
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .lean()
      .exec();
    if (!s) throw new NotFoundException('Créneau introuvable');
    return snapshot(s);
  }
  private async verifier(ecoleId: string, s: Slot, id?: string) {
    const dto = Object.assign(new CreateCreneauDto(), s);
    if (
      (await validate(dto, { whitelist: true, forbidNonWhitelisted: true }))
        .length ||
      !s.matiere.trim() ||
      s.heureDebut >= s.heureFin ||
      (s.semaine != null && !lundi(s.semaine)) ||
      s.semainesAnnulees?.some((w) => !lundi(w))
    )
      throw new BadRequestException(
        'Vérifiez la matière, les horaires et les semaines.',
      );
    const autres = await this.slots
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        jour: s.jour,
        heureDebut: { $lt: s.heureFin },
        heureFin: { $gt: s.heureDebut },
        ...(id ? { _id: { $ne: new Types.ObjectId(id) } } : {}),
      })
      .lean()
      .exec();
    if (autres.some((c) => conflit(s, snapshot(c))))
      throw new ConflictException(
        'La classe, la salle ou l’enseignant est déjà occupé sur cette plage.',
      );
  }
  async ecrire(
    ecoleId: string,
    user: RequestUser,
    action: Action,
    data: Partial<Slot>,
    id?: string,
    proposer = false,
  ) {
    staff(user);
    return this.serial(ecoleId, async () => {
      const mode = await this.mode(ecoleId);
      if (
        proposer
          ? direction(user) || mode !== 'collaboratif'
          : !direction(user) && mode !== 'autonome'
      )
        throw new ForbiddenException(
          'Action incompatible avec le mode actuel. Actualisez le planning.',
        );
      const avant =
        action === 'creation' ? undefined : await this.lire(ecoleId, id);
      const sectionId = avant?.sectionId ?? data.sectionId;
      if (!sectionId || !Types.ObjectId.isValid(sectionId))
        throw new BadRequestException('Classe invalide');
      await this.access.assertSectionAllowed(
        user.userId,
        user.roles,
        ecoleId,
        sectionId,
      );
      const apres =
        action === 'suppression'
          ? undefined
          : ({ ...avant, ...data, sectionId, ecoleId } as Slot);
      if (apres) await this.verifier(ecoleId, apres, id);
      if (proposer) {
        if (
          id &&
          (await this.propositions.exists({
            ecoleId,
            cible: id,
            etat: 'attente',
            auteur: user.userId,
          }))
        )
          throw new ConflictException(
            'Vous avez déjà une proposition en attente pour ce créneau.',
          );
        await this.propositions.create({
          ecoleId,
          sectionId,
          action,
          auteur: user.userId,
          cible: id,
          avant,
          apres,
          etat: 'attente',
        });
        return { propose: true };
      }
      return this.appliquer(ecoleId, user, action, apres, id);
    });
  }
  private async appliquer(
    ecoleId: string,
    user: RequestUser,
    action: Action,
    s?: Slot,
    id?: string,
  ) {
    if (action === 'suppression')
      return this.service.remove(id!, ecoleId, user);
    if (action === 'creation')
      return this.service.create({ ...s!, ecoleId }, user);
    return this.service.update(id!, s!, ecoleId, user);
  }
  async decider(
    ecoleId: string,
    user: RequestUser,
    id: string,
    accepter: boolean,
  ) {
    if (!direction(user)) throw new ForbiddenException();
    if (!Types.ObjectId.isValid(id) || typeof accepter !== 'boolean')
      throw new BadRequestException();
    return this.serial(ecoleId, async () => {
      const p = await this.propositions
        .findOne({ _id: id, ecoleId, etat: 'attente' })
        .lean()
        .exec();
      if (!p)
        throw new ConflictException(
          'Proposition déjà traitée ou indisponible.',
        );
      if (accepter) {
        if ((await this.mode(ecoleId)) !== 'collaboratif')
          throw new ConflictException();
        await this.access.assertSectionAllowed(
          p.auteur,
          [Role.ENSEIGNANT],
          ecoleId,
          p.sectionId,
        );
        if (
          p.cible &&
          JSON.stringify(await this.lire(ecoleId, p.cible)) !==
            JSON.stringify(p.avant)
        )
          throw new ConflictException(
            'Créneau modifié depuis la demande. Refusez cette proposition.',
          );
        if (p.apres) await this.verifier(ecoleId, p.apres, p.cible);
        await this.appliquer(ecoleId, user, p.action, p.apres, p.cible);
      }
      const etat = accepter ? 'validee' : 'refusee';
      await this.propositions
        .updateOne(
          { _id: id, ecoleId, etat: 'attente' },
          { $set: { etat, decisionPar: user.userId } },
        )
        .exec();
      return { etat };
    });
  }
}
