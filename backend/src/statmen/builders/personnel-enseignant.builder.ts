import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../../auth/user.schema';
import { Section, SectionDocument } from '../../sections/section.schema';
import {
  TeacherProfile,
  TeacherProfileDocument,
} from '../../teacher-profile/teacher-profile.schema';
import { Role } from '../../common/enums/roles.enum';

export interface LignePersonnel {
  nom: string;
  prenom: string;
  email: string;
  classesAssignees: string[];
  statutEmploi: string;
  diplomePrincipal: string | null;
  anneeExperience: number | null;
}

export interface PersonnelEnseignant {
  lignes: LignePersonnel[];
  totalEnseignants: number;
  avecProfil: number;
  sansProfil: number;
}

@Injectable()
export class PersonnelEnseignantBuilder {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(TeacherProfile.name)
    private profileModel: Model<TeacherProfileDocument>,
  ) {}

  async build(
    ecoleId: string,
    anneeScol: string,
  ): Promise<PersonnelEnseignant> {
    const enseignants = await this.userModel
      .find({ ecoleId, roles: Role.ENSEIGNANT })
      .select('nom prenom email _id')
      .lean()
      .exec();

    const sections = await this.sectionModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), anneeScol, active: true })
      .select('nom enseignantId')
      .lean()
      .exec();

    // Map enseignantId → noms des classes
    const classeMap = new Map<string, string[]>();
    for (const s of sections) {
      if (!s.enseignantId) continue;
      const key = s.enseignantId.toString();
      if (!classeMap.has(key)) classeMap.set(key, []);
      classeMap.get(key)!.push(s.nom);
    }

    const profiles = await this.profileModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec();
    const profileMap = new Map(
      profiles.map((p) => [p.enseignantId.toString(), p]),
    );

    const lignes: LignePersonnel[] = enseignants.map((u) => {
      const id = u._id.toString();
      const profile = profileMap.get(id);
      return {
        nom: u.nom ?? '',
        prenom: u.prenom ?? '',
        email: u.email,
        classesAssignees: classeMap.get(id) ?? [],
        statutEmploi: profile?.statutEmploi ?? 'non renseigné',
        diplomePrincipal: profile?.diplomePrincipal ?? null,
        anneeExperience: profile?.anneeExperience ?? null,
      };
    });

    return {
      lignes,
      totalEnseignants: lignes.length,
      avecProfil: lignes.filter((l) => l.statutEmploi !== 'non renseigné')
        .length,
      sansProfil: lignes.filter((l) => l.statutEmploi === 'non renseigné')
        .length,
    };
  }
}
