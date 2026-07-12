import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';
import {
  TeacherProfile,
  TeacherProfileDocument,
  NiveauDiplome,
  DIPLOME_RANG,
} from './teacher-profile.schema';
import {
  UpsertTeacherProfileDto,
  DiplomeDto,
} from './dto/upsert-teacher-profile.dto';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';

@Injectable()
export class TeacherProfileService {
  constructor(
    @InjectModel(TeacherProfile.name)
    private readonly profileModel: Model<TeacherProfileDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  /** Diplôme le plus élevé parmi la liste, ou null si aucune. */
  private computeDiplomePrincipal(
    diplomes: DiplomeDto[],
  ): NiveauDiplome | null {
    if (diplomes.length === 0) return null;
    return diplomes.reduce<NiveauDiplome>(
      (best, d) =>
        DIPLOME_RANG[d.niveau] > DIPLOME_RANG[best] ? d.niveau : best,
      diplomes[0].niveau,
    );
  }

  async upsert(
    ecoleId: string,
    dto: UpsertTeacherProfileDto,
  ): Promise<TeacherProfileDocument> {
    if (!isValidObjectId(ecoleId)) {
      throw new ForbiddenException('Aucune école valide associée au compte');
    }

    // L'enseignant ciblé doit exister, porter le rôle ENSEIGNANT et appartenir
    // à l'école de l'appelant — sinon le profil serait orphelin ou cross-tenant.
    const user = await this.userModel
      .findById(dto.enseignantId)
      .select('roles ecoleId')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('Enseignant introuvable');
    if (!user.roles?.includes(Role.ENSEIGNANT)) {
      throw new BadRequestException(
        "L'utilisateur ciblé n'a pas le rôle enseignant",
      );
    }
    if ((user.ecoleId ?? '') !== ecoleId) {
      throw new ForbiddenException(
        "L'enseignant n'appartient pas à votre école",
      );
    }

    const diplomes = dto.diplomes ?? [];
    const profile = await this.profileModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          enseignantId: new Types.ObjectId(dto.enseignantId),
        },
        {
          $set: {
            ecoleId: new Types.ObjectId(ecoleId),
            enseignantId: new Types.ObjectId(dto.enseignantId),
            statutEmploi: dto.statutEmploi,
            diplomes,
            specialisation: dto.specialisation ?? null,
            anneeExperience: dto.anneeExperience ?? null,
            dateEmbauche: dto.dateEmbauche ? new Date(dto.dateEmbauche) : null,
            // Dénormalisation dérivée — jamais fournie par le client.
            diplomePrincipal: this.computeDiplomePrincipal(diplomes),
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    return profile as TeacherProfileDocument;
  }

  async findByEnseignant(
    ecoleId: string,
    enseignantId: string,
  ): Promise<TeacherProfileDocument | null> {
    return this.profileModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        enseignantId: new Types.ObjectId(enseignantId),
      })
      .lean()
      .exec() as unknown as TeacherProfileDocument | null;
  }

  async findAllByEcole(ecoleId: string): Promise<TeacherProfileDocument[]> {
    return this.profileModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec() as unknown as TeacherProfileDocument[];
  }

  async delete(ecoleId: string, enseignantId: string): Promise<void> {
    const res = await this.profileModel.deleteOne({
      ecoleId: new Types.ObjectId(ecoleId),
      enseignantId: new Types.ObjectId(enseignantId),
    });
    if (res.deletedCount === 0)
      throw new NotFoundException('Profil enseignant introuvable');
  }
}
