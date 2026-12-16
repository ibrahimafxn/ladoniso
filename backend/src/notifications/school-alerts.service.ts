import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Acquis, AcquisDocument } from '../acquis/acquis.schema';
import {
  Appreciation,
  AppreciationDocument,
} from '../appreciations/appreciation.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Presence,
  PresenceDocument,
  SessionPresence,
} from '../presences/presence.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { FamilyPublicationsService } from './family-publications.service';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from './notification-rules.service';

@Injectable()
export class SchoolAlertsService {
  constructor(
    @InjectModel(Eleve.name) private readonly eleves: Model<EleveDocument>,
    @InjectModel(Section.name)
    private readonly sections: Model<SectionDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Presence.name)
    private readonly presences: Model<PresenceDocument>,
    @InjectModel(Acquis.name) private readonly acquis: Model<AcquisDocument>,
    @InjectModel(Appreciation.name)
    private readonly appreciations: Model<AppreciationDocument>,
    private readonly families: FamilyPublicationsService,
    private readonly rules: NotificationRulesService,
  ) {}

  async announceReport(ecoleId: string, eleveId: string, periode: string) {
    const scope = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    const student = await this.eleves
      .findOne({ _id: scope.eleveId, ecoleId: scope.ecoleId, actif: true })
      .select('prenom nom sectionId')
      .lean()
      .exec();
    if (!student?.sectionId) throw new NotFoundException('Élève indisponible');
    const section = await this.sections
      .findOne({
        _id: student.sectionId,
        ecoleId: scope.ecoleId,
        active: true,
        anneeScol: periode,
      })
      .select('niveau')
      .lean()
      .exec();
    if (
      !section ||
      ![CycleScolaire.PRIMAIRE, CycleScolaire.MATERNELLE].includes(
        NIVEAU_TO_CYCLE[section.niveau],
      )
    ) {
      throw new NotFoundException(
        'Bulletin annuel indisponible pour cette classe',
      );
    }

    // La page du bulletin annuel agrège les trois trimestres et les anciennes saisies annuelles.
    const periods = [
      periode,
      ...['T1', 'T2', 'T3'].map((t) => `${periode}-${t}`),
    ];
    const hasSkills = await this.acquis.exists({
      ...scope,
      periode: { $in: periods },
    });
    if (
      !hasSkills &&
      !(await this.appreciations.exists({ ...scope, periode, texte: /\S/ }))
    ) {
      throw new ConflictException('Bulletin sans acquis ni appréciation');
    }
    const parents = await this.families.parentIds(ecoleId, { eleveId });
    if (!parents.length)
      throw new ConflictException('Aucune famille rattachée');
    await this.rules.dispatch({
      ecoleId,
      type: NotificationBusinessEventType.BULLETIN_PUBLIE,
      eventId: `bulletin:${eleveId}:${periode}`,
      recipients: { parents },
      subject: { eleveId, elevePrenom: student.prenom, eleveNom: student.nom },
      message: `Le bulletin de l’année scolaire ${periode} est disponible.`,
    });
    // Ne jamais révéler à la direction les préférences individuelles.
    return { processed: true };
  }

  async remindAttendance(
    ecoleId: string,
    sectionId: string,
    date: string,
    session: SessionPresence,
  ) {
    if (date !== new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException('Seul l’appel du jour peut être relancé');
    }
    const school = new Types.ObjectId(ecoleId);
    const section = await this.sections
      .findOne({
        _id: new Types.ObjectId(sectionId),
        ecoleId: school,
        active: true,
      })
      .select('nom enseignantId')
      .lean()
      .exec();
    if (!section) throw new NotFoundException('Classe introuvable');
    if (
      !section.enseignantId ||
      !(await this.users.exists({
        _id: section.enseignantId,
        ecoleId,
        roles: { $in: [Role.ENSEIGNANT, Role.ATSEM] },
      }))
    )
      throw new ConflictException('Aucun enseignant affecté');

    const ids = await this.eleves.distinct('_id', {
      ecoleId: school,
      sectionId: section._id,
      actif: true,
    });
    if (!ids.length) throw new ConflictException('Classe vide');
    const checked = await this.presences.distinct('eleveId', {
      ecoleId: school,
      eleveId: { $in: ids },
      date: new Date(date),
      session,
    });
    if (checked.length === ids.length)
      throw new ConflictException('Appel déjà complet');
    const period = session === SessionPresence.MATIN ? 'matin' : 'après-midi';
    await this.rules.dispatch({
      ecoleId,
      type: NotificationBusinessEventType.APPEL_NON_FAIT,
      eventId: `appel:${section._id}:${date}:${session}`,
      ressourceId: String(section._id),
      recipients: { enseignants: [String(section.enseignantId)] },
      message: `Merci de compléter l’appel de la classe ${section.nom} (${period}) du ${date.split('-').reverse().join('/')}.`,
    });
    return { processed: true };
  }
}
