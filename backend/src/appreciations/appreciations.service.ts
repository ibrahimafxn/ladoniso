import { loadStudentScope } from '../eleves/student-scope';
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

import type {
  ScopedCaller as RequestUser,
} from '../eleves/eleve-access.service';

@Injectable()
export class AppreciationsService {
  constructor(
    @InjectModel(Appreciation.name) private model: Model<AppreciationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private sectionAccess: SectionAccessService,
  ) {}

  async findByEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
    periode?: string,
  ) {
    await loadStudentScope(this.eleveModel, this.sectionAccess, eleveId, ecoleId, user);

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
    await loadStudentScope(this.eleveModel, this.sectionAccess, eleveId, ecoleId, user);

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
      await loadStudentScope(this.eleveModel, this.sectionAccess, doc.eleveId.toString(), ecoleId, user);
    }
    await this.model.deleteOne({
      _id: new Types.ObjectId(id),
      ecoleId: new Types.ObjectId(ecoleId),
    });
    return { deleted: true };
  }
}
