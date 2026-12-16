import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { ClientSession, Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { rolesNonAttribuables } from '../common/roles-policy';
import { CryptoService } from '../crypto/crypto.service';
import {
  Eleve,
  EleveDocument,
  ResponsableLegalSubdoc,
  TypeResponsable,
} from '../eleves/eleve.schema';
import { FicheResponsableDto } from '../eleves/dto/mettre-a-jour-fiche.dto';
import { ResponsableLegalDto } from './dto/responsable-legal.dto';

type Fiche = Pick<Eleve, 'ecoleId' | 'parentIds' | 'responsablesLegaux'> & {
  _id: Types.ObjectId;
  parentIdsRevoques?: Types.ObjectId[];
};
type Saisie = (FicheResponsableDto | ResponsableLegalDto) & {
  id?: string | null;
  _id?: string;
  userId?: string | null;
};
type Coordonnees = Partial<
  Pick<
    ResponsableLegalSubdoc,
    'nom' | 'prenom' | 'telephone' | 'adresse' | 'situationFamiliale'
  >
>;
const conflit = () =>
  new ConflictException(
    'Le responsable ou son compte a changé. Rechargez la fiche avant de réessayer.',
  );

@Injectable()
export class ResponsablesLiesService {
  constructor(
    @InjectModel(Eleve.name) private readonly eleves: Model<EleveDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly crypto: CryptoService,
  ) {}

  private texte(valeur?: string | null) {
    // Les anciennes éditions de la fiche ont pu conserver du texte en clair.
    return valeur && /^[a-f0-9]{24}:[a-f0-9]{32}:/i.test(valeur)
      ? this.crypto.decrypt(valeur)
      : (valeur ?? null);
  }

  private actif(fiche: Fiche, uid?: Types.ObjectId | null) {
    return (
      !!uid &&
      !!fiche.ecoleId &&
      fiche.parentIds?.some((id) => uid.equals(id)) &&
      !fiche.parentIdsRevoques?.some((id) => uid.equals(id))
    );
  }

  private async comptes(fiche: Fiche, session?: ClientSession) {
    const ids = (fiche.responsablesLegaux ?? [])
      .map((r) => r.userId)
      .filter((id) => this.actif(fiche, id));
    if (!ids.length) return new Map<string, User>();
    const comptes = await this.users
      .find(
        {
          _id: { $in: ids },
          ecoleId: String(fiche.ecoleId),
          roles: Role.PARENT,
        },
        'nom prenom email telephone profilParent roles',
        { session },
      )
      .lean()
      .exec();
    return new Map<string, User>(
      comptes
        .filter((u) => !rolesNonAttribuables(u.roles, false).length)
        .map((u) => [String(u._id), u]),
    );
  }

  private vue(r: ResponsableLegalSubdoc, compte?: User) {
    const donnees = {
      ...r,
      nom: compte?.nom || r.nom,
      prenom: compte?.prenom || r.prenom,
      telephone: compte?.telephone ?? r.telephone,
      adresse: this.texte(compte?.profilParent?.adresseChiffree) ?? r.adresse,
      situationFamiliale:
        this.texte(compte?.profilParent?.situationFamilialeChiffree) ??
        this.texte(r.situationFamiliale),
    };
    // La version porte sur les valeurs du formulaire, pas les connexions au compte.
    const versionCompte = compte
      ? createHash('sha256')
          .update(
            JSON.stringify([
              r.userId,
              compte.email,
              donnees.nom,
              donnees.prenom,
              donnees.telephone,
              donnees.adresse,
              donnees.situationFamiliale,
              r.email,
              r.type,
              r.autoriteParentale,
            ]),
          )
          .digest('hex')
      : undefined;
    return { ...donnees, emailConnexion: compte?.email, versionCompte };
  }

  async lire(fiche: Fiche, direction: boolean) {
    const comptes = direction ? await this.comptes(fiche) : undefined;
    return (fiche.responsablesLegaux ?? []).map((r) =>
      this.vue(r, comptes?.get(String(r.userId))),
    );
  }

  preparer(
    fiche: Fiche,
    lignes: Saisie[],
    depuisFiche = false,
  ): ResponsableLegalSubdoc[] {
    const precedents = fiche.responsablesLegaux ?? [];
    const vus = new Set<ResponsableLegalSubdoc>();
    const resultat = lignes.map((r) => {
      if (!r.nom.trim() || !r.prenom.trim())
        throw new BadRequestException(
          'Le nom et le prénom du responsable sont obligatoires.',
        );
      const id = r.id ?? r._id;
      // Seul le lien déjà enregistré sur CETTE ligne est recevable.
      const ancien = precedents.find((a) =>
        id
          ? a._id?.toString() === id
          : !a._id && !!r.userId && a.userId?.toString() === r.userId,
      );
      if (ancien) {
        if (vus.has(ancien) || (r.userId && String(ancien.userId) !== r.userId))
          throw conflit();
        vus.add(ancien);
      }
      if ((r.versionCompte || (id && r.userId)) && !ancien?.userId)
        throw conflit();
      return {
        _id: ancien?._id,
        userId: ancien?.userId ?? null,
        type: r.type as TypeResponsable,
        prenom: r.prenom.trim(),
        nom: r.nom.trim(),
        telephone: r.telephone?.trim() || null,
        email: r.email?.trim() || null,
        adresse: r.adresse?.trim() || null,
        situationFamiliale: this.crypto.encryptIfPresent(
          r.situationFamiliale?.trim() || null,
        ),
        autoriteParentale:
          r.autoriteParentale ?? ancien?.autoriteParentale ?? depuisFiche,
      };
    });
    if (
      depuisFiche &&
      precedents.some((r) => this.actif(fiche, r.userId) && !vus.has(r))
    ) {
      throw new ConflictException(
        'Retirez le compte lié depuis la rubrique Responsables légaux de la fiche élève.',
      );
    }
    return resultat;
  }

  async synchroniser(
    fiche: Fiche,
    responsables: ResponsableLegalSubdoc[],
    lignes: Saisie[],
    session: ClientSession,
  ) {
    const comptes = await this.comptes(fiche, session);
    for (const [i, r] of responsables.entries()) {
      if (!r.userId) continue;
      const compte = comptes.get(String(r.userId));
      if (!compte) {
        if (lignes[i].versionCompte) throw conflit();
        continue;
      }
      const ancien = fiche.responsablesLegaux.find(
        (a) => a._id?.equals(r._id!) && a.userId?.equals(r.userId!),
      );
      if (!ancien) throw conflit();
      const avant = this.vue(ancien, compte);
      if (
        lignes[i].versionCompte &&
        lignes[i].versionCompte !== avant.versionCompte
      )
        throw conflit();
      const changements: Coordonnees = {};
      const maj: Record<string, unknown> = {};
      for (const cle of ['nom', 'prenom'] as const) {
        if (r[cle] !== avant[cle]) {
          changements[cle] = r[cle];
          maj[cle] = r[cle];
        }
      }
      if (r.telephone !== avant.telephone) {
        changements.telephone = r.telephone;
        maj.telephone = r.telephone;
      }
      const profil = { ...compte.profilParent, schemaVersion: 1 };
      if (r.adresse !== avant.adresse) {
        changements.adresse = r.adresse;
        profil.adresseChiffree = this.crypto.encryptIfPresent(r.adresse);
        maj.profilParent = profil;
      }
      if (this.texte(r.situationFamiliale) !== avant.situationFamiliale) {
        changements.situationFamiliale = r.situationFamiliale;
        profil.situationFamilialeChiffree = r.situationFamiliale;
        maj.profilParent = profil;
      }
      if (!Object.keys(maj).length) continue;
      const ecoleId = String(fiche.ecoleId);
      const result = await this.users
        .updateOne(
          { _id: r.userId, ecoleId, roles: Role.PARENT },
          { $set: maj },
          { session },
        )
        .exec();
      if (!result.matchedCount) throw conflit();
      await this.diffuser(ecoleId, r.userId, changements, session, fiche._id);
    }
  }

  // Les adresses de contact, liens et autorisations restent propres à l'enfant.
  async diffuser(
    ecoleId: string,
    uid: Types.ObjectId,
    champs: Coordonnees,
    session: ClientSession,
    sauf?: Types.ObjectId,
  ) {
    const $set = Object.fromEntries(
      Object.entries(champs).map(([k, v]) => [
        'responsablesLegaux.$[r].' + k,
        v,
      ]),
    );
    if (!Object.keys($set).length) return;
    await this.eleves
      .updateMany(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          parentIds: uid,
          parentIdsRevoques: { $ne: uid },
          'responsablesLegaux.userId': uid,
          ...(sauf ? { _id: { $ne: sauf } } : {}),
        },
        { $set },
        { arrayFilters: [{ 'r.userId': uid }], session },
      )
      .exec();
  }
}
