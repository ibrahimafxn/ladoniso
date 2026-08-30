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
    const actuel = await this.get(userId);
    const $set: Record<string, unknown> = {};

    if (dto.telephone !== undefined) $set.telephone = dto.telephone;
    if (dto.qualite !== undefined) $set['profilParent.qualite'] = dto.qualite;
    if (dto.autoriteParentale !== undefined) {
      $set['profilParent.autoriteParentale'] = dto.autoriteParentale;
    }
    if (dto.adresse !== undefined) {
      $set['profilParent.adresseChiffree'] = this.crypto.encryptIfPresent(
        dto.adresse,
      );
    }
    if (dto.situationFamiliale !== undefined) {
      $set['profilParent.situationFamilialeChiffree'] =
        this.crypto.encryptIfPresent(dto.situationFamiliale);
    }

    // Les comptes historiques n'ont pas encore de sous-document : dès la
    // première modification on pose explicitement la version du contrat.
    if (Object.keys($set).length > 0) {
      $set['profilParent.schemaVersion'] = 1;
      await this.userModel
        .updateOne({ _id: new Types.ObjectId(actuel.userId) }, { $set })
        .exec();
    }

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
