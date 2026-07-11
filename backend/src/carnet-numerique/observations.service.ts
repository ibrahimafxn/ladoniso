import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Observation, ObservationDocument } from './observation.schema';
import { CreateObservationDto } from './dto/create-observation.dto';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { CryptoService } from '../crypto/crypto.service';
import { LogsService } from '../logs/logs.service';
import { ActionLog } from '../logs/journal-acces.schema';
import { Role } from '../common/enums/roles.enum';
import type { RequestUser } from '../auth/interfaces/auth-request.interface';

@Injectable()
export class ObservationsService {
  constructor(
    @InjectModel(Observation.name)
    private observationModel: Model<ObservationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    private readonly sectionAccess: SectionAccessService,
    private readonly crypto: CryptoService,
    private readonly logs: LogsService,
  ) {}

  /**
   * Vérifie que l'appelant peut accéder à l'élève : bonne école, périmètre
   * parent, périmètre section enseignant. Calque sur AcquisService.
   */
  private async assertAccesEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<{ sectionId: string | null }> {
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
    return { sectionId: eleve.sectionId?.toString() ?? null };
  }

  /** Dérive le cycle depuis la section de l'élève ; fallback sur le cycle fourni. */
  private async resolveCycle(
    sectionId: string | null,
    fourni?: CycleScolaire,
  ): Promise<CycleScolaire> {
    if (sectionId) {
      const section = await this.sectionModel
        .findById(sectionId)
        .select('niveau')
        .lean()
        .exec();
      const niveau = section?.niveau;
      if (niveau && NIVEAU_TO_CYCLE[niveau]) return NIVEAU_TO_CYCLE[niveau];
    }
    if (fourni) return fourni;
    throw new ForbiddenException(
      'Cycle indéterminable : élève sans section et cycle non fourni',
    );
  }

  async create(dto: CreateObservationDto, ecoleId: string, user: RequestUser) {
    const { sectionId } = await this.assertAccesEleve(
      dto.eleveId,
      ecoleId,
      user,
    );
    const cycle = await this.resolveCycle(sectionId, dto.cycle);

    const created = await this.observationModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      auteurId: user.userId,
      auteurNom: [user.prenom, user.nom].filter(Boolean).join(' ') || null,
      cycle,
      periode: dto.periode,
      texteChiffre: this.crypto.encrypt(dto.texte),
      visibleParent: false,
      valideePar: null,
      valideeAt: null,
    });

    this.logs
      .logAudit(
        ActionLog.CREATE_OBSERVATION,
        `observation:${created._id.toString()}`,
        {
          userId: user.userId,
          userEmail: user.email,
          ecoleId,
          resourceId: dto.eleveId,
          details: `cycle=${cycle};periode=${dto.periode}`,
          impersonated: user.impersonated ?? false,
          impersonationSessionId: user.impersonationSessionId ?? null,
          impersonatedByUserId: user.impersonatedByUserId ?? null,
          impersonatedByEmail: user.impersonatedByEmail ?? null,
          impersonatedByRoles: user.impersonatedByRoles ?? [],
        },
      )
      .catch(() => {});

    return this.toDto(
      created.toObject() as Observation & { _id: Types.ObjectId },
      user,
    );
  }

  /** Validation direction : rend l'observation visible au parent. */
  async validate(id: string, ecoleId: string, user: RequestUser) {
    const obs = await this.observationModel.findById(id).exec();
    if (!obs) throw new NotFoundException('Observation introuvable');
    if (obs.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    obs.visibleParent = true;
    obs.valideePar = user.userId;
    obs.valideeAt = new Date();
    await obs.save();

    this.logs
      .logAudit(ActionLog.VALIDATE_OBSERVATION, `observation:${id}`, {
        userId: user.userId,
        userEmail: user.email,
        ecoleId,
        resourceId: obs.eleveId.toString(),
        impersonated: user.impersonated ?? false,
        impersonationSessionId: user.impersonationSessionId ?? null,
        impersonatedByUserId: user.impersonatedByUserId ?? null,
        impersonatedByEmail: user.impersonatedByEmail ?? null,
        impersonatedByRoles: user.impersonatedByRoles ?? [],
      })
      .catch(() => {});

    return this.toDto(
      obs.toObject() as Observation & { _id: Types.ObjectId },
      user,
    );
  }

  async findByEleve(eleveId: string, ecoleId: string, user: RequestUser) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    // Un parent ne voit que les observations validées par la direction.
    if (user.roles.includes(Role.PARENT)) filter.visibleParent = true;

    const list = await this.observationModel
      .find(filter)
      .sort({ periode: -1, createdAt: -1 })
      .lean<Array<Observation & { _id: Types.ObjectId }>>()
      .exec();
    return list.map((o) => this.toDto(o, user));
  }

  async remove(id: string, ecoleId: string, user: RequestUser) {
    const obs = await this.observationModel
      .findById(id)
      .select('ecoleId eleveId')
      .lean()
      .exec();
    if (!obs) throw new NotFoundException('Observation introuvable');
    if (obs.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    await this.observationModel.findByIdAndDelete(id).exec();

    this.logs
      .logAudit(ActionLog.DELETE_OBSERVATION, `observation:${id}`, {
        userId: user.userId,
        userEmail: user.email,
        ecoleId,
        resourceId: obs.eleveId.toString(),
        impersonated: user.impersonated ?? false,
        impersonationSessionId: user.impersonationSessionId ?? null,
        impersonatedByUserId: user.impersonatedByUserId ?? null,
        impersonatedByEmail: user.impersonatedByEmail ?? null,
        impersonatedByRoles: user.impersonatedByRoles ?? [],
      })
      .catch(() => {});

    return { deleted: true };
  }

  /** Sérialise une observation en déchiffrant le texte. */
  private toDto(o: Observation & { _id: Types.ObjectId }, _user: RequestUser) {
    return {
      id: o._id.toString(),
      eleveId: o.eleveId.toString(),
      auteurId: o.auteurId,
      auteurNom: o.auteurNom,
      cycle: o.cycle,
      periode: o.periode,
      texte: this.crypto.decrypt(o.texteChiffre),
      visibleParent: o.visibleParent,
      valideePar: o.valideePar,
      valideeAt: o.valideeAt,
    };
  }
}
