import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from './dossier-scolarite.schema';
import { chiffrerDossier } from './dossier-chiffrement';
import { DossiersService } from './dossiers.service';
import { PiecesService } from './pieces.service';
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
 *  - laisser `DossiersService` appliquer toutes les règles métier du dépôt ;
 *  - figer ensuite le snapshot complet et chiffré des responsables.
 *
 * Le profil reste donc la source courante, tandis que chaque dossier conserve
 * exactement ce qui a été déclaré au moment de son dépôt.
 */
@Injectable()
export class DossierFamillePrefillService {
  private readonly logger = new Logger(DossierFamillePrefillService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(DossierScolarite.name)
    private readonly dossiersModel: Model<DossierScolariteDocument>,
    private readonly crypto: CryptoService,
    private readonly dossiers: DossiersService,
    private readonly pieces: PiecesService,
  ) {}

  async deposer(
    slug: string,
    dto: DeposerDossierDto,
    compte: CompteFamille,
    reinscriptionEleveId?: string,
  ) {
    const profil = await this.chargerProfil(compte);
    const enrichi = this.completer(dto, profil);
    const reponse = await this.dossiers.deposer(
      slug,
      enrichi,
      compte,
      reinscriptionEleveId,
    );
    if (!reponse.rejoue)
      await this.figerResponsables(reponse.id, compte, enrichi);
    return reponse;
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
    const reponse = await this.dossiers.deposerFratrie(slug, enrichi, compte);

    for (let index = 0; index < reponse.dossiers.length; index += 1) {
      if (!reponse.dossiers[index].rejoue)
        await this.figerResponsables(
          reponse.dossiers[index].id,
          compte,
          dossiers[index],
        );
    }
    return reponse;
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
    if (!relation) return dto;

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

  /**
   * `DossiersService` accepte historiquement père + mère. Cette étape garde la
   * compatibilité de ce cœur métier tout en enrichissant le snapshot connecté
   * avec adresse, situation familiale, autorité parentale et tuteur éventuel.
   * Elle est idempotente : un rejeu du dépôt réécrit exactement le même état.
   */
  private async figerResponsables(
    dossierId: string,
    compte: CompteFamille,
    dto: DeposerDossierDto,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(dossierId)) {
      throw new NotFoundException('Dossier créé introuvable');
    }
    if (!compte.ecoleId || !Types.ObjectId.isValid(compte.ecoleId)) {
      throw new BadRequestException('Établissement du compte parent invalide');
    }

    const responsables = (['pere', 'mere', 'tuteur'] as const)
      .map((type) => {
        const personne = dto.parents?.[type];
        const prenom = personne?.prenom?.trim();
        const nom = personne?.nom?.trim();
        if (!prenom && !nom) return null;
        return {
          type,
          prenom: prenom || 'Non renseigné',
          nom: nom || 'Non renseigné',
          telephone: personne?.telephone?.trim() || null,
          email: personne?.email?.trim() || null,
          adresse: personne?.adresse?.trim() || null,
          situationFamiliale: personne?.situationFamiliale?.trim() || null,
          autoriteParentale: personne?.autoriteParentale ?? true,
        };
      })
      .filter((responsable): responsable is NonNullable<typeof responsable> =>
        Boolean(responsable),
      );

    const chiffre = chiffrerDossier({ responsables }, this.crypto);
    const id = new Types.ObjectId(dossierId);
    const ecoleId = new Types.ObjectId(compte.ecoleId);
    const resultat = await this.dossiersModel
      .updateOne(
        { _id: id, ecoleId, comptesFamille: new Types.ObjectId(compte.userId) },
        { $set: { responsables: chiffre.responsables } },
      )
      .exec();

    if (resultat.matchedCount !== 1) {
      throw new NotFoundException('Dossier créé introuvable');
    }

    // Un tuteur ajouté par le profil peut créer une nouvelle pièce d'identité
    // obligatoire. On réutilise le synchroniseur canonique plutôt que de
    // dupliquer les règles de pièces ici.
    try {
      const dossier = await this.dossiersModel
        .findOne({ _id: id, ecoleId })
        .select(
          '_id ecoleId anneeScol campagneId typeDemande categorie eleveId responsables personnesAutorisees',
        )
        .lean()
        .exec();
      if (dossier) {
        await this.pieces.synchroniserPieces({
          _id: dossier._id,
          ecoleId: dossier.ecoleId,
          anneeScol: dossier.anneeScol,
          campagneId: dossier.campagneId,
          typeDemande: dossier.typeDemande,
          categorie: dossier.categorie,
          eleveId: dossier.eleveId,
          responsables: dossier.responsables,
          personnesAutorisees: dossier.personnesAutorisees,
        });
      }
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Dossier ${dossierId} : snapshot parent enregistré mais pièces non resynchronisées — ${message}`,
      );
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
