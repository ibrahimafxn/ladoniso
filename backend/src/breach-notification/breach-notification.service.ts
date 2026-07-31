import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import {
  BreachIncident,
  BreachIncidentDocument,
} from './breach-incident.schema';
import { DeclareBreachDto } from './dto/declare-breach.dto';
import { ClotureBreachDto } from './dto/cloture-breach.dto';
import { AdminAuditService } from '../admin/admin-audit.service';
import { MailService } from '../mail/mail.service';
import { Role } from '../common/enums/roles.enum';

const DEADLINE_HOURS = 72;
const SYSTEM_ACTOR = {
  actorEmail: 'system@doniso.ci',
  actorId: 'system-breach-cron',
  actorRoles: ['SYSTEM'],
};

export interface BreachCaller {
  userId: string;
  email: string;
  roles: string[];
  ecoleId: string | null;
}

/**
 * Notification de violation de données — comble le manque relevé par
 * l'audit de sécurité interne (AUDIT-INTERNE-2026-001, point 6) : aucun
 * mécanisme technique de notification sous 72h (loi 2013-450) n'existait
 * dans le code. `ecoleId` est dérivé du JWT de l'appelant, jamais du corps
 * de la requête (cf. angle mort connu du TenantGuard sur les routes par
 * identifiant de ressource).
 */
@Injectable()
export class BreachNotificationService {
  private readonly logger = new Logger(BreachNotificationService.name);
  private readonly notifyEmail: string;

  constructor(
    @InjectModel(BreachIncident.name)
    private readonly model: Model<BreachIncidentDocument>,
    private readonly adminAudit: AdminAuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {
    this.notifyEmail = this.config.get<string>('DPO_EMAIL', 'dpo@doniso.ci');
  }

  async declarer(dto: DeclareBreachDto, caller: BreachCaller) {
    const declareLe = new Date();
    const echeanceArtci = new Date(
      declareLe.getTime() + DEADLINE_HOURS * 3_600_000,
    );

    const incident = await this.model.create({
      ecoleId: caller.ecoleId,
      description: dto.description,
      gravite: dto.gravite,
      categoriesDonnees: dto.categoriesDonnees ?? [],
      personnesAffecteesEstimation: dto.personnesAffecteesEstimation ?? null,
      declarePar: caller.email,
      declareParId: caller.userId,
      declareLe,
      echeanceArtci,
      statut: 'OUVERTE',
    });

    await this.adminAudit.log({
      actorEmail: caller.email,
      actorId: caller.userId,
      actorRoles: caller.roles,
      action: 'SECURITY.BREACH_DECLARED',
      targetId: incident._id.toString(),
      targetLabel: dto.description.slice(0, 80),
      metadata: {
        gravite: dto.gravite,
        ecoleId: caller.ecoleId,
        echeanceArtci,
      },
    });

    await this.mail.sendBreachAlert({
      to: this.notifyEmail,
      kind: 'DECLARATION',
      incidentId: incident._id.toString(),
      description: incident.description,
      gravite: incident.gravite,
      echeanceArtci,
    });

    this.logger.warn(
      `Violation de données déclarée par ${caller.email} — échéance ARTCI ${echeanceArtci.toISOString()}`,
    );

    return incident.toObject();
  }

  async lister(caller: BreachCaller) {
    const filter = caller.roles.includes(Role.SUPER_ADMIN)
      ? {}
      : { ecoleId: caller.ecoleId };
    return this.model.find(filter).sort({ declareLe: -1 }).lean().exec();
  }

  async notifierArtci(id: string, caller: BreachCaller) {
    const incident = await this.findAccessible(id, caller);
    incident.artciNotifieeLe = new Date();
    if (incident.statut === 'OUVERTE') incident.statut = 'ARTCI_NOTIFIEE';
    await incident.save();

    await this.adminAudit.log({
      actorEmail: caller.email,
      actorId: caller.userId,
      actorRoles: caller.roles,
      action: 'SECURITY.BREACH_ARTCI_NOTIFIED',
      targetId: id,
    });
    return incident.toObject();
  }

  async notifierPersonnes(id: string, caller: BreachCaller) {
    const incident = await this.findAccessible(id, caller);
    incident.personnesNotifieesLe = new Date();
    if (incident.statut === 'OUVERTE') incident.statut = 'PERSONNES_NOTIFIEES';
    await incident.save();

    await this.adminAudit.log({
      actorEmail: caller.email,
      actorId: caller.userId,
      actorRoles: caller.roles,
      action: 'SECURITY.BREACH_SUBJECTS_NOTIFIED',
      targetId: id,
    });
    return incident.toObject();
  }

  async cloturer(id: string, dto: ClotureBreachDto, caller: BreachCaller) {
    const incident = await this.findAccessible(id, caller);
    incident.statut = 'CLOTUREE';
    incident.clotureeLe = new Date();
    incident.mesuresCorrectives = dto.mesuresCorrectives;
    await incident.save();

    await this.adminAudit.log({
      actorEmail: caller.email,
      actorId: caller.userId,
      actorRoles: caller.roles,
      action: 'SECURITY.BREACH_CLOSED',
      targetId: id,
      metadata: { mesuresCorrectives: dto.mesuresCorrectives },
    });
    return incident.toObject();
  }

  /**
   * Escalade horaire : alerte si l'échéance ARTCI (72h) est dépassée sans
   * notification effective — la seule garantie technique du délai légal.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async checkOverdueDeadlines(): Promise<void> {
    const overdue = await this.model
      .find({
        statut: { $ne: 'CLOTUREE' },
        artciNotifieeLe: null,
        echeanceArtci: { $lt: new Date() },
        alerteRetardEnvoyee: { $ne: true },
      })
      .exec();

    for (const incident of overdue) {
      await this.mail.sendBreachAlert({
        to: this.notifyEmail,
        kind: 'ECHEANCE_DEPASSEE',
        incidentId: incident._id.toString(),
        description: incident.description,
        gravite: incident.gravite,
        echeanceArtci: incident.echeanceArtci,
      });
      incident.alerteRetardEnvoyee = true;
      await incident.save();

      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'SECURITY.BREACH_DEADLINE_EXCEEDED',
        targetId: incident._id.toString(),
      });
      this.logger.error(
        `Échéance ARTCI dépassée sans notification pour l'incident ${incident._id.toString()}`,
      );
    }
  }

  private async findAccessible(id: string, caller: BreachCaller) {
    const incident = await this.model.findById(id).exec();
    if (!incident) throw new NotFoundException('Incident introuvable');

    const isSuperAdmin = caller.roles.includes(Role.SUPER_ADMIN);
    if (
      !isSuperAdmin &&
      incident.ecoleId &&
      incident.ecoleId !== caller.ecoleId
    ) {
      throw new ForbiddenException(
        'Cet incident ne relève pas de votre établissement',
      );
    }
    return incident;
  }
}
