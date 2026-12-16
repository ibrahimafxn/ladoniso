import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from './notification-rules.service';

type Publication =
  | {
      type: NotificationBusinessEventType.JOURNAL_VIE_PUBLIE;
      sectionId: string;
    }
  | { type: NotificationBusinessEventType.DEVOIR_AJOUTE; eleveId: string };

@Injectable()
export class FamilyPublicationsService {
  private readonly logger = new Logger(FamilyPublicationsService.name);

  constructor(
    @InjectModel(Eleve.name) private readonly eleves: Model<EleveDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly rules: NotificationRulesService,
  ) {}

  async notify(
    ecoleId: string,
    publicationId: string,
    publication: Publication,
  ): Promise<void> {
    try {
      const parents = await this.parentIds(ecoleId, publication);
      if (!parents.length) return;
      await this.rules.dispatch({
        ecoleId,
        eventId: publicationId,
        type: publication.type,
        ressourceId: publicationId,
        recipients: { parents },
      });
    } catch {
      // La publication est déjà enregistrée. Ne pas inciter à la publier à nouveau.
      this.logger.warn(`Échec de notification pour ${publication.type}`);
    }
  }

  async parentIds(
    ecoleId: string,
    target: { sectionId: string } | { eleveId: string },
  ): Promise<string[]> {
    const scope =
      'sectionId' in target
        ? { sectionId: new Types.ObjectId(target.sectionId) }
        : { _id: new Types.ObjectId(target.eleveId) };
    const pupils = await this.eleves
      .find({ ecoleId: new Types.ObjectId(ecoleId), actif: true, ...scope })
      .select('parentIds +parentIdsRevoques')
      .lean()
      .exec();

    // Une révocation s'applique à l'enfant concerné, y compris dans une fratrie.
    const linked = new Set<string>();
    for (const pupil of pupils) {
      const revoked = new Set((pupil.parentIdsRevoques ?? []).map(String));
      for (const id of pupil.parentIds ?? []) {
        if (!revoked.has(String(id))) linked.add(String(id));
      }
    }
    if (!linked.size) return [];
    const parents = await this.users
      .find({ ecoleId, roles: Role.PARENT, _id: { $in: [...linked] } })
      .select('_id')
      .lean()
      .exec();
    return parents.map((parent) => String(parent._id));
  }
}
