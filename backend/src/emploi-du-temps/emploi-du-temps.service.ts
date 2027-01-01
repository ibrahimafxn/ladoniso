import { parentLinkFilter } from '../eleves/student-scope';
import { schoolUpdates } from '../common/school-updates';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';
import { EmploiDuTemps, EmploiDuTempsDocument } from './emploi-du-temps.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { Role } from '../common/enums/roles.enum';

/** Identité minimale de l'appelant pour les contrôles d'accès. */
export interface RequestUser {
  userId: string;
  roles: string[];
}

export type EmploiDuTempsCategory =
  'langues' | 'mathsSciences' | 'autres' | 'inconnu';

export interface ConformiteDomain {
  label: string;
  minutes: number;
  ratio: number;
  target: number;
  compliant: boolean;
}

export interface ConformiteRapport {
  sectionId: string;
  semaine: string | null;
  totalMinutes: number;
  domaines: Record<EmploiDuTempsCategory, ConformiteDomain>;
  dicteeSessions: number;
  lectureSessions: number;
  warnings: string[];
}

const HEURE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export class CreateCreneauDto {
  @IsOptional()
  @IsMongoId()
  ecoleId?: string;

  @IsMongoId()
  sectionId: string;

  @IsInt()
  @Min(0)
  @Max(4)
  jour: number;

  @Matches(HEURE_RE)
  heureDebut: string;

  @Matches(HEURE_RE)
  heureFin: string;

  @IsString()
  @IsNotEmpty()
  matiere: string;

  @IsOptional()
  @IsMongoId()
  enseignantId?: string | null;

  @IsOptional()
  @IsString()
  salle?: string | null;

  @IsOptional()
  @IsString()
  semaine?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  semainesAnnulees?: string[];

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Matches(HEX_COLOR_RE)
  couleur?: string;
}

@Injectable()
export class EmploiDuTempsService {
  constructor(
    @InjectModel(EmploiDuTemps.name)
    private model: Model<EmploiDuTempsDocument>,
    private sectionAccess: SectionAccessService,
    @InjectModel(User.name) private userModel?: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel?: Model<EleveDocument>,
  ) {}

  /** Convertit un identifiant d'enseignant en ObjectId, ou null si vide/invalide. */
  private async resolveEnseignantObjectId(
    value: unknown,
    ecoleId: string,
  ): Promise<Types.ObjectId | null> {
    if (typeof value !== 'string' || !isValidObjectId(value)) return null;

    const enseignantId = new Types.ObjectId(value);
    if (!this.userModel) return enseignantId;

    const user = await this.userModel
      .findOne({
        _id: enseignantId,
        ecoleId,
        roles: { $in: [Role.ENSEIGNANT, Role.ATSEM] },
      })
      .select('_id')
      .lean()
      .exec();

    if (!user) {
      throw new BadRequestException(
        "L'enseignant affecté n'appartient pas à cet établissement.",
      );
    }

    return enseignantId;
  }

  private async assertParentSectionAllowed(
    user: RequestUser,
    ecoleId: string,
    sectionId: string,
  ): Promise<void> {
    const isParentOnly =
      user.roles.includes(Role.PARENT) &&
      !user.roles.some((role) =>
        [Role.SUPER_ADMIN, Role.DIRECTEUR, Role.ADMIN].includes(role as Role),
      );
    if (!isParentOnly) return;

    if (
      !this.eleveModel ||
      !isValidObjectId(user.userId) ||
      !isValidObjectId(ecoleId) ||
      !isValidObjectId(sectionId)
    ) {
      throw new ForbiddenException(
        'Accès refusé : section hors de votre périmètre familial',
      );
    }

    const ownedChild = await this.eleveModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
        ...parentLinkFilter(new Types.ObjectId(user.userId)),
        actif: true,
      })
      .select('_id')
      .lean()
      .exec();

    if (!ownedChild) {
      throw new ForbiddenException(
        'Accès refusé : section hors de votre périmètre familial',
      );
    }
  }

  /** Renvoie la chaîne nettoyée, ou null si vide/non-chaîne. */
  private toNullableString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  /**
   * Charge un créneau en vérifiant qu'il appartient bien à `ecoleId`.
   * Même politique fail-closed que `assertOwnedByEcole` (voir
   * `common/tenant-scope.ts`), mais renvoie aussi `sectionId` : les appelants
   * en ont besoin pour le cloisonnement par section ENSEIGNANT/ATSEM.
   */
  private async findCreneauOwned(id: string, ecoleId: string) {
    if (!ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Créneau introuvable');
    }
    const doc = await this.model
      .findById(id)
      .select('ecoleId sectionId')
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Créneau introuvable');
    if (doc.ecoleId.toString() !== ecoleId.toString()) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    return doc;
  }

  /**
   * Créneaux d'une section.
   *  - `semaine` fourni  → modèle récurrent + séances propres à cette semaine ;
   *  - `semaine` absent  → uniquement le modèle récurrent.
   */
  async findBySection(
    ecoleId: string,
    sectionId: string,
    user: RequestUser,
    semaine?: string,
  ) {
    // ENSEIGNANT/ATSEM : ne peut consulter que l'emploi du temps de ses
    // propres sections, sinon un enseignant pouvait lire celui de n'importe
    // quelle classe de l'école via un simple `?sectionId=`.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
    );
    await this.assertParentSectionAllowed(user, ecoleId, sectionId);

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      sectionId: new Types.ObjectId(sectionId),
    };
    if (semaine) {
      filter.$or = [{ semaine: null }, { semaine }];
    } else {
      filter.semaine = null;
    }
    return this.model
      .find(filter)
      .sort({ jour: 1, heureDebut: 1 })
      .lean()
      .exec();
  }

  async create(dto: CreateCreneauDto & { ecoleId: string }, user: RequestUser) {
    // ENSEIGNANT/ATSEM : ne peut créer un créneau que sur l'une de ses
    // propres sections (sinon il pouvait planifier n'importe quelle classe).
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      dto.ecoleId,
      dto.sectionId,
    );

    const created = await this.model.create({
      ecoleId: new Types.ObjectId(dto.ecoleId),
      sectionId: new Types.ObjectId(dto.sectionId),
      jour: dto.jour,
      heureDebut: dto.heureDebut,
      heureFin: dto.heureFin,
      matiere: dto.matiere,
      enseignantId: await this.resolveEnseignantObjectId(
        dto.enseignantId,
        dto.ecoleId,
      ),
      salle: this.toNullableString(dto.salle),
      semaine: this.toNullableString(dto.semaine),
      semainesAnnulees: Array.isArray(dto.semainesAnnulees)
        ? dto.semainesAnnulees
        : [],
      description: dto.description ?? null,
      couleur: dto.couleur ?? '#1565c0',
    });
    schoolUpdates.next({ ecoleId: dto.ecoleId, sectionId: dto.sectionId });
    return created;
  }

  private durationMinutes(heureDebut: string, heureFin: string): number {
    const [h1, m1] = heureDebut.split(':').map(Number);
    const [h2, m2] = heureFin.split(':').map(Number);
    return Math.max(0, h2 * 60 + m2 - (h1 * 60 + m1));
  }

  private normalizeMatiere(matiere: string): string {
    return matiere
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private getCategory(matiere: string): EmploiDuTempsCategory {
    const normalized = this.normalizeMatiere(matiere);
    if (
      /^(dict(e|ée)|lecture|animation lecture)/i.test(normalized) ||
      normalized.includes('lecture')
    ) {
      return 'langues';
    }
    if (
      normalized.includes('francais') ||
      normalized.includes('langage') ||
      normalized.includes('anglais')
    ) {
      return 'langues';
    }
    if (
      normalized.includes('mathematique') ||
      normalized.includes('math') ||
      normalized.includes('science') ||
      normalized.includes('technologie') ||
      normalized.includes('tice') ||
      normalized.includes('snte')
    ) {
      return 'mathsSciences';
    }
    if (
      normalized.includes('histoire') ||
      normalized.includes('geographie') ||
      normalized.includes('hg') ||
      normalized.includes('edhc') ||
      normalized.includes('eps') ||
      normalized.includes('arts') ||
      normalized.includes('aec') ||
      normalized.includes('vie')
    ) {
      return 'autres';
    }
    return 'inconnu';
  }

  async getConformiteBySection(
    ecoleId: string,
    sectionId: string,
    user: RequestUser,
    semaine?: string,
  ) {
    const creneaux = await this.findBySection(
      ecoleId,
      sectionId,
      user,
      semaine,
    );
    const totals: Record<EmploiDuTempsCategory, number> = {
      langues: 0,
      mathsSciences: 0,
      autres: 0,
      inconnu: 0,
    };

    let dicteeSessions = 0;
    let lectureSessions = 0;
    let totalMinutes = 0;

    for (const c of creneaux) {
      if (semaine && c.semaine == null && c.semainesAnnulees?.includes(semaine)) continue;
      const minutes = this.durationMinutes(c.heureDebut, c.heureFin);
      totalMinutes += minutes;
      const category = this.getCategory(c.matiere);
      totals[category] += minutes;

      const normalized = this.normalizeMatiere(c.matiere);
      if (normalized.includes('dictee') || normalized.includes('dict')) {
        dicteeSessions += 1;
      }
      if (
        normalized.includes('lecture') ||
        normalized.includes('animation lecture')
      ) {
        lectureSessions += 1;
      }
    }

    const targets: Record<EmploiDuTempsCategory, number> = {
      langues: 0.45,
      mathsSciences: 0.35,
      autres: 0.2,
      inconnu: 0,
    };

    const domains = Object.fromEntries(
      (Object.keys(totals) as EmploiDuTempsCategory[]).map((key) => {
        const minutes = totals[key];
        const ratio = totalMinutes ? minutes / totalMinutes : 0;
        return [
          key,
          {
            label:
              key === 'langues'
                ? 'Langues'
                : key === 'mathsSciences'
                  ? 'Maths + Sciences'
                  : key === 'autres'
                    ? 'Univers social / Autres'
                    : 'Non classé',
            minutes,
            ratio,
            target: targets[key],
            compliant:
              key === 'inconnu' ? true : Math.abs(ratio - targets[key]) <= 0.1,
          } as ConformiteDomain,
        ];
      }),
    ) as Record<EmploiDuTempsCategory, ConformiteDomain>;

    const warnings: string[] = [];
    if (totalMinutes === 0) {
      warnings.push('Aucun créneau enregistré pour cette semaine.');
    }
    if (dicteeSessions === 0) {
      warnings.push('Aucune séance de dictée détectée.');
    }
    if (lectureSessions === 0) {
      warnings.push('Aucune animation lecture détectée.');
    }

    return {
      sectionId,
      semaine: semaine ?? null,
      totalMinutes,
      domaines: domains,
      dicteeSessions,
      lectureSessions,
      warnings,
    };
  }

  async update(
    id: string,
    dto: Partial<CreateCreneauDto>,
    ecoleId: string,
    user: RequestUser,
  ) {
    // La route est indexée par `:id` : le TenantGuard n'y voit aucun `ecoleId`
    // et laisse tout passer. Sans ce contrôle, un enseignant modifiait les
    // créneaux de n'importe quel établissement.
    const existing = await this.findCreneauOwned(id, ecoleId);

    // ENSEIGNANT/ATSEM : ne peut corriger que les créneaux de ses propres
    // sections (le créneau ne change jamais de section via cette route :
    // `sectionId` est ignoré du patch ci-dessous).
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      existing.sectionId.toString(),
    );

    // Normaliser : '' / valeur invalide → null (sinon CastError ou créneau orphelin).
    const patch: Record<string, unknown> = { ...dto };
    if ('enseignantId' in patch) {
      patch.enseignantId = await this.resolveEnseignantObjectId(
        patch.enseignantId,
        ecoleId,
      );
    }
    if ('salle' in patch) patch.salle = this.toNullableString(patch.salle);
    if ('semaine' in patch)
      patch.semaine = this.toNullableString(patch.semaine);

    // Un créneau ne change jamais d'école ni de section via cette route :
    // ignorer ces champs du body évite de le faire migrer hors du périmètre
    // vérifié ci-dessus.
    delete patch.ecoleId;
    delete patch.sectionId;

    const updated = await this.model
      .findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' })
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Créneau introuvable');
    schoolUpdates.next({ ecoleId, sectionId: String(existing.sectionId) });
    return updated;
  }

  async remove(id: string, ecoleId: string, user: RequestUser) {
    const existing = await this.findCreneauOwned(id, ecoleId);

    // ENSEIGNANT/ATSEM : ne peut supprimer que les créneaux de ses propres
    // sections.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      existing.sectionId.toString(),
    );

    await this.model.deleteOne({ _id: new Types.ObjectId(id) });
    schoolUpdates.next({ ecoleId, sectionId: String(existing.sectionId) });
    return { deleted: true };
  }
}
