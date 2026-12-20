import { checkStudentScope } from '../eleves/student-scope';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Appreciation, AppreciationDocument } from './appreciation.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';

interface RequestUser {
  userId: string;
  roles: string[];
}

/** Sous-ensemble d'un élève suffisant pour le contrôle de périmètre. */
interface EleveScope {
  ecoleId: Types.ObjectId;
  sectionId?: Types.ObjectId | null;
  parentIds?: Types.ObjectId[];
}

@Injectable()
export class AppreciationsService {
  constructor(
    @InjectModel(Appreciation.name) private model: Model<AppreciationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private sectionAccess: SectionAccessService,
  ) {}

  /**
   * Vérifie que l'appelant est dans le périmètre de l'élève visé :
   *  - bonne école (anti cross-tenant) ;
   *  - PARENT : uniquement ses propres enfants ;
   *  - ENSEIGNANT/ATSEM : uniquement les élèves de leurs sections.
   * Lève `ForbiddenException` sinon.
   */
  private async assertAccesEleve(
    eleve: EleveScope,
    ecoleId: string,
    user: RequestUser,
  ): Promise<void> {
    await checkStudentScope(eleve, user, ecoleId, this.sectionAccess);
  }

  /** Charge le périmètre d'un élève ou lève `NotFoundException`. */
  private async loadEleveScope(eleveId: string): Promise<EleveScope> {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    return eleve as EleveScope;
  }

  async findByEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
    periode?: string,
  ) {
    const eleve = await this.loadEleveScope(eleveId);
    await this.assertAccesEleve(eleve, ecoleId, user);

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    if (periode) filter.periode = periode;
    return this.model.find(filter).sort({ createdAt: -1 }).lean().exec();
  }

  async upsert(
    eleveId: string,
    ecoleId: string,
    periode: string,
    texte: string,
    user: RequestUser,
  ) {
    const eleve = await this.loadEleveScope(eleveId);
    await this.assertAccesEleve(eleve, ecoleId, user);

    return this.model
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId), eleveId: new Types.ObjectId(eleveId), periode },
        {
          $set: {
            eleveId: new Types.ObjectId(eleveId),
            ecoleId: new Types.ObjectId(ecoleId),
            periode,
            texte,
            auteurId: user.userId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  async remove(id: string, ecoleId: string, user: RequestUser) {
    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Appréciation introuvable');
    if (doc.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    // Un enseignant ne peut retirer que ses propres appréciations ;
    // DIRECTEUR/ADMIN peuvent retirer celles de leur établissement.
    const isStaffAdmin =
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN);
    if (!isStaffAdmin && doc.auteurId !== user.userId) {
      throw new ForbiddenException();
    }
    if (!isStaffAdmin) {
      const student = await this.loadEleveScope(doc.eleveId.toString());
      await this.assertAccesEleve(student, ecoleId, user);
    }
    await this.model.deleteOne({
      _id: new Types.ObjectId(id),
      ecoleId: new Types.ObjectId(ecoleId),
    });
    return { deleted: true };
  }
}
