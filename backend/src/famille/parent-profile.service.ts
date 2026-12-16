import { Role } from '../common/enums/roles.enum';
import { ResponsablesLiesService } from './responsables-lies.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UpdateParentProfileDto } from './dto/parent-profile.dto';

export interface ParentProfileView {
  schemaVersion: 1;
  userId: string;
  prenom: string | null;
  nom: string | null;
  email: string;
  telephone: string | null;
  qualite: 'pere' | 'mere' | 'tuteur' | null;
  adresse: string | null;
  situationFamiliale: string | null;
  autoriteParentale: boolean | null;
}

@Injectable()
export class ParentProfileService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly crypto: CryptoService,
    private readonly liens: ResponsablesLiesService,
  ) {}

  async get(userId: string): Promise<ParentProfileView> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Compte parent introuvable');
    }
    const user = await this.userModel
      .findById(userId)
      .select('_id prenom nom email telephone roles profilParent')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('Compte parent introuvable');

    const profil = user.profilParent;
    return {
      schemaVersion: 1,
      userId: user._id.toString(),
      prenom: user.prenom ?? null,
      nom: user.nom ?? null,
      email: user.email,
      telephone: user.telephone ?? null,
      qualite: profil?.qualite ?? null,
      adresse: this.dechiffrerOptionnel(profil?.adresseChiffree),
      situationFamiliale: this.dechiffrerOptionnel(
        profil?.situationFamilialeChiffree,
      ),
      autoriteParentale: profil?.autoriteParentale ?? null,
    };
  }

  /**
   * Point d'évolution du profil : l'e-mail reste géré par le domaine Auth,
   * tandis que les coordonnées famille peuvent évoluer sans toucher au passé
   * des dossiers déjà déposés.
   */
  async update(
    userId: string,
    dto: UpdateParentProfileDto,
  ): Promise<ParentProfileView> {
    if (!Types.ObjectId.isValid(userId))
      throw new NotFoundException('Compte parent introuvable');
    const situation = this.crypto.encryptIfPresent(dto.situationFamiliale);
    const coordonnees = {
      ...(dto.telephone !== undefined ? { telephone: dto.telephone } : {}),
      ...(dto.adresse !== undefined ? { adresse: dto.adresse } : {}),
      ...(dto.situationFamiliale !== undefined
        ? { situationFamiliale: situation }
        : {}),
    };
    if (
      !Object.keys(coordonnees).length &&
      dto.qualite === undefined &&
      dto.autoriteParentale === undefined
    ) {
      return this.get(userId);
    }
    await this.userModel.db.transaction(async (session) => {
      const compte = await this.userModel
        .findOne({ _id: userId, roles: Role.PARENT }, 'ecoleId profilParent', {
          session,
        })
        .lean()
        .exec();
      if (!compte) throw new NotFoundException('Compte parent introuvable');
      // Un compte historique peut avoir un profil explicitement null.
      const profil = { ...compte.profilParent, schemaVersion: 1 };
      if (dto.qualite !== undefined) profil.qualite = dto.qualite;
      if (dto.autoriteParentale !== undefined)
        profil.autoriteParentale = dto.autoriteParentale;
      if (dto.adresse !== undefined)
        profil.adresseChiffree = this.crypto.encryptIfPresent(dto.adresse);
      if (dto.situationFamiliale !== undefined)
        profil.situationFamilialeChiffree = situation;
      await this.userModel
        .updateOne(
          { _id: compte._id },
          {
            $set: {
              profilParent: profil,
              ...(dto.telephone !== undefined
                ? { telephone: dto.telephone }
                : {}),
            },
          },
          { session },
        )
        .exec();
      if (compte.ecoleId)
        await this.liens.diffuser(
          compte.ecoleId,
          compte._id,
          coordonnees,
          session,
        );
    });
    return this.get(userId);
  }

  private dechiffrerOptionnel(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
      return this.crypto.decrypt(value);
    } catch {
      // Compatibilité défensive avec un éventuel ancien champ en clair : ne
      // jamais faire tomber l'espace famille à cause d'une donnée migratoire.
      return value;
    }
  }
}
