import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import { DossiersService } from './dossiers.service';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { DeposerFratrieDto } from './dto/deposer-fratrie.dto';

interface CompteFamille {
  userId: string;
  ecoleId?: string;
}

type RelationDeclarant = 'pere' | 'mere' | 'tuteur';
type IdentiteDossier = NonNullable<DeposerDossierDto['parents']['tuteur']>;

interface ProfilSource {
  prenom: string | null;
  nom: string | null;
  email: string;
  telephone: string | null;
  qualite: RelationDeclarant | null;
  adresse: string | null;
  situationFamiliale: string | null;
  autoriteParentale: boolean | null;
}

/**
 * Orchestration spécifique au dépôt depuis un COMPTE famille.
 *
 * Responsabilités :
 *  - charger une seule fois le profil courant du parent ;
 *  - compléter uniquement les champs absents du dossier (les corrections
 *    propres à un enfant gardent toujours la priorité) ;
 *  - laisser `DossiersService` enregistrer le dossier et ses responsables chiffrés.
 *
 * Le profil reste donc la source courante, tandis que chaque dossier conserve
 * exactement ce qui a été déclaré au moment de son dépôt.
 */
@Injectable()
export class DossierFamillePrefillService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly crypto: CryptoService,
    private readonly dossiers: DossiersService,
  ) {}

  async deposer(
    slug: string,
    dto: DeposerDossierDto,
    compte: CompteFamille,
    reinscriptionEleveId?: string,
  ) {
    const profil = await this.chargerProfil(compte);
    const enrichi = this.completer(dto, profil);
    return this.dossiers.deposer(slug, enrichi, compte, reinscriptionEleveId);
  }

  async deposerFratrie(
    slug: string,
    dto: DeposerFratrieDto,
    compte: CompteFamille,
  ) {
    // Une seule lecture de profil pour tout le lot : même source, même instant,
    // et aucun N+1 quand une famille inscrit six enfants.
    const profil = await this.chargerProfil(compte);
    const dossiers = dto.dossiers.map((dossier) =>
      this.completer(dossier, profil),
    );
    const enrichi: DeposerFratrieDto = { ...dto, dossiers };
    return this.dossiers.deposerFratrie(slug, enrichi, compte);
  }

  private async chargerProfil(compte: CompteFamille): Promise<ProfilSource> {
    if (!Types.ObjectId.isValid(compte.userId)) {
      throw new NotFoundException('Compte parent introuvable');
    }

    const user = await this.users
      .findById(compte.userId)
      .select('prenom nom email telephone ecoleId profilParent')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('Compte parent introuvable');

    if (compte.ecoleId && user.ecoleId && user.ecoleId !== compte.ecoleId) {
      throw new BadRequestException(
        'Votre profil parent est rattaché à un autre établissement.',
      );
    }

    return {
      prenom: user.prenom ?? null,
      nom: user.nom ?? null,
      email: user.email,
      telephone: user.telephone ?? null,
      qualite: user.profilParent?.qualite ?? null,
      adresse: this.dechiffrerProfil(user.profilParent?.adresseChiffree),
      situationFamiliale: this.dechiffrerProfil(
        user.profilParent?.situationFamilialeChiffree,
      ),
      autoriteParentale: user.profilParent?.autoriteParentale ?? null,
    };
  }

  private completer(
    dto: DeposerDossierDto,
    profil: ProfilSource,
  ): DeposerDossierDto {
    // La relation choisie pour cet enfant prime sur la relation habituelle du
    // profil. C'est indispensable dans une famille recomposée ou une tutelle.
    const relation = dto.qualiteDeclarant ?? profil.qualite;
    if (!relation) {
      throw new BadRequestException(
        'Précisez votre lien avec cet enfant pour rattacher votre compte au dossier.',
      );
    }

    const parents = {
      pere: { ...(dto.parents?.pere ?? {}) },
      mere: { ...(dto.parents?.mere ?? {}) },
      ...(dto.parents?.tuteur ? { tuteur: { ...dto.parents.tuteur } } : {}),
    };
    const cible: IdentiteDossier = { ...(parents[relation] ?? {}) };

    this.remplirSiVide(cible, 'prenom', profil.prenom);
    this.remplirSiVide(cible, 'nom', profil.nom);
    this.remplirSiVide(cible, 'email', profil.email);
    this.remplirSiVide(cible, 'telephone', profil.telephone);
    this.remplirSiVide(cible, 'adresse', profil.adresse);
    this.remplirSiVide(cible, 'situationFamiliale', profil.situationFamiliale);
    if (
      cible.autoriteParentale === undefined &&
      profil.autoriteParentale !== null
    ) {
      cible.autoriteParentale = profil.autoriteParentale;
    }

    parents[relation] = cible;
    return {
      ...dto,
      qualiteDeclarant: relation,
      parents,
    };
  }

  private remplirSiVide<K extends keyof IdentiteDossier>(
    cible: IdentiteDossier,
    cle: K,
    source: IdentiteDossier[K] | null | undefined,
  ): void {
    const actuel = cible[cle];
    const vide =
      actuel === undefined ||
      actuel === null ||
      (typeof actuel === 'string' && actuel.trim() === '');
    if (vide && source !== null && source !== undefined && source !== '') {
      cible[cle] = source;
    }
  }

  private dechiffrerProfil(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
      return this.crypto.decrypt(value);
    } catch {
      // Tolérance de migration pour un éventuel profil expérimental ancien en
      // clair. Toute nouvelle écriture passe par le chiffrement AES-GCM.
      return value;
    }
  }
}
