import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'node:crypto';
import { hash } from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument, TypeResponsable } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { nomAffichage } from './dossier-eleve.mapper';

const SALT_ROUNDS = 12;

/**
 * Alphabets sans caractère ambigu.
 *
 * Le mot de passe est dicté au téléphone ou recopié d'un bout de papier par
 * une direction d'école : `0`/`O` et `1`/`l`/`I` ne sont pas distinguables à
 * l'oral, et chaque confusion coûte un appel de plus.
 */
const MAJUSCULES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MINUSCULES = 'abcdefghijkmnpqrstuvwxyz';
const CHIFFRES = '23456789';
const LONGUEUR_MOT_DE_PASSE = 12;

export type StatutCompteParent = 'CREE' | 'RATTACHE' | 'IGNORE';

/**
 * Sort de provisionnement d'un responsable, rendu à la direction.
 *
 * Le mot de passe temporaire n'est lisible qu'ICI, une seule fois : il n'est
 * stocké nulle part en clair. Si la direction ferme l'écran sans le noter, la
 * réinitialisation est le seul recours — c'est le prix à payer pour ne pas
 * garder un secret en clair en base.
 */
export interface CompteParentResultat {
  nomComplet: string;
  email: string | null;
  statut: StatutCompteParent;
  motDePasseTemporaire?: string;
  motif?: string;
  aReprendre?: boolean;
}

interface ResponsableSource {
  type?: string;
  userId?: Types.ObjectId | string | null;
  prenom?: string | null;
  nom?: string | null;
  telephone?: string | null;
  email?: string | null;
}

/**
 * Ouverture de l'accès famille au moment de l'inscription.
 *
 * L'inscription créait la fiche élève et l'affectait à une classe, mais
 * n'ouvrait aucun accès : les parents n'existaient qu'en données, dans
 * `responsablesLegaux`. Or tout le cloisonnement famille repose sur
 * `eleve.parentIds`, que rien n'écrivait — une famille admise n'avait donc ni
 * identifiant, ni enfant visible, ni bulletin. Ce service est le chaînon
 * manquant.
 *
 * Il ne lève jamais : une inscription qui a déjà créé l'élève et consommé une
 * place en classe ne doit pas échouer sur un incident de compte. Chaque
 * responsable rend son propre verdict, que la direction lit et corrige.
 */
@Injectable()
export class ComptesParentsService {
  private readonly logger = new Logger(ComptesParentsService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
  ) {}

  /**
   * Ouvre (ou rattache) un compte par responsable porteur d'une adresse, et
   * relie chacun à l'élève.
   *
   * Les responsables partageant la même adresse ne donnent qu'un seul compte :
   * une adresse de foyer saisie deux fois est un cas courant, pas deux
   * parents.
   */
  async provisionnerPourEleve(params: {
    ecoleId: Types.ObjectId;
    eleveId: Types.ObjectId;
    responsables: ResponsableSource[];
    comptesFamille?: Types.ObjectId[];
    dossierId?: string;
  }): Promise<CompteParentResultat[]> {
    const { ecoleId, eleveId, responsables } = params;
    const resultats: CompteParentResultat[] = [];
    if (!responsables.length) return resultats;
    const eleve = await this.eleveModel
      .findOne({ _id: eleveId, ecoleId })
      .select(
        'parentIdsRevoques responsablesLegaux.userId responsablesLegaux.type responsablesLegaux.nom responsablesLegaux.prenom responsablesLegaux.email',
      )
      .lean()
      .exec();
    if (!eleve) throw new Error('Élève introuvable.');
    const revoques = new Set((eleve.parentIdsRevoques ?? []).map(String));
    const dejaTraitees = new Set<string>();
    // Sur les anciens dossiers, le compte déposant peut ne pas avoir de rôle
    // renseigné. Une homonymie signale une ambiguïté, jamais une autorisation.
    const sansRole = (params.comptesFamille ?? []).filter(
      (id) => !responsables.some((r) => String(r.userId) === String(id)),
    );
    const suiveurs = sansRole.length
      ? await this.userModel
          .find({
            _id: { $in: sansRole },
            ecoleId: String(ecoleId),
            roles: Role.PARENT,
          })
          .select('email prenom nom')
          .lean()
          .exec()
      : [];
    const normaliser = (valeur?: string | null) =>
      valeur?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';
    const memeIdentite = (a: ResponsableSource, b: ResponsableSource) =>
      !!normaliser(a.nom) &&
      !!normaliser(a.prenom) &&
      normaliser(a.prenom) === normaliser(b.prenom) &&
      normaliser(a.nom) === normaliser(b.nom);

    // Le titulaire identifié passe avant une adresse de foyer partagée,
    // y compris si le déclarant figure en deuxième position (mère ou tuteur).
    const ordonnes = [...responsables].sort(
      (a, b) => Number(!!b.userId) - Number(!!a.userId),
    );
    for (const source of ordonnes) {
      // La réinscription peut déjà avoir conservé le lien stable sur la fiche élève.
      const lie = eleve.responsablesLegaux?.find(
        (r) =>
          r.userId &&
          r.type === source.type &&
          memeIdentite(r, source) &&
          normaliser(r.email) === normaliser(source.email),
      );
      const responsable =
        !source.userId && lie?.userId
          ? { ...source, userId: lie.userId }
          : source;
      const nomComplet = nomAffichage(responsable) || 'Responsable';
      const email = responsable.email?.trim().toLowerCase() || null;

      if (
        !responsable.userId &&
        !suiveurs.some((u) => normaliser(u.email) === email) &&
        suiveurs.some((u) => memeIdentite(u, responsable))
      ) {
        resultats.push({
          nomComplet,
          email,
          statut: 'IGNORE',
          motif:
            'Un compte famille de même nom suit déjà le dossier. Vérifiez son rôle dans la fiche élève avant de créer un accès.',
        });
        continue;
      }

      if (!email && !responsable.userId) {
        resultats.push({
          nomComplet,
          email: null,
          statut: 'IGNORE',
          motif:
            'Aucune adresse e-mail au dossier : le compte devra être ouvert à la main.',
        });
        continue;
      }

      const cle = responsable.userId ? String(responsable.userId) : email!;
      if (dejaTraitees.has(cle)) continue;
      dejaTraitees.add(cle);
      if (email) dejaTraitees.add(email);

      try {
        const resultat = await this.provisionnerUn(
          ecoleId,
          eleveId,
          nomComplet,
          email ?? '',
          responsable,
          revoques,
          params.dossierId,
        );
        resultats.push(resultat);
        if (resultat.email)
          dejaTraitees.add(resultat.email.trim().toLowerCase());
      } catch (erreur) {
        const message =
          erreur instanceof Error ? erreur.message : String(erreur);
        this.logger.warn(
          `Compte parent non provisionné pour ${email} (élève ${eleveId.toString()}): ${message}`,
        );
        resultats.push({
          nomComplet,
          email,
          statut: 'IGNORE',
          aReprendre: true,
          motif:
            'Le compte n’a pas pu être ouvert. Réessayez depuis la fiche élève.',
        });
      }
    }

    return resultats;
  }

  private async provisionnerUn(
    ecoleId: Types.ObjectId,
    eleveId: Types.ObjectId,
    nomComplet: string,
    email: string,
    responsable: ResponsableSource,
    revoques: Set<string>,
    dossierId?: string,
  ): Promise<CompteParentResultat> {
    const retrouver = () =>
      this.userModel
        .findOne({
          ...(responsable.userId
            ? { _id: new Types.ObjectId(responsable.userId) }
            : { email }),
          ecoleId: ecoleId.toString(),
        })
        .exec();
    const rattacher = async (
      compte: UserDocument,
    ): Promise<CompteParentResultat> => {
      if (compte.ecoleId !== String(ecoleId))
        throw new Error('Établissement incorrect.');
      if (revoques.has(String(compte._id))) {
        return {
          nomComplet,
          email,
          statut: 'IGNORE',
          motif: 'Accès retiré par la direction.',
        };
      }
      if (!(await this.relierAEleve(ecoleId, eleveId, compte._id, responsable)))
        throw new Error('Le rattachement à l’élève a échoué.');
      if (!compte.roles.includes(Role.PARENT)) {
        await this.userModel
          .updateOne(
            { _id: compte._id, ecoleId: String(ecoleId) },
            { $addToSet: { roles: Role.PARENT } },
          )
          .exec();
      }
      return { nomComplet, email: compte.email, statut: 'RATTACHE' };
    };
    const existant = await retrouver();
    if (existant) return rattacher(existant);

    if (responsable.userId)
      throw new Error(
        'Le compte du déclarant est introuvable dans cet établissement.',
      );

    const motDePasseTemporaire = this.genererMotDePasse();
    const passwordHash = await hash(motDePasseTemporaire, SALT_ROUNDS);

    let cree: UserDocument;
    try {
      cree = await this.userModel.create({
        email,
        passwordHash,
        roles: [Role.PARENT],
        ecoleId: ecoleId.toString(),
        prenom: responsable.prenom?.trim() || null,
        nom: responsable.nom?.trim() || null,
        telephone: responsable.telephone ?? null,
        // Mot de passe imposé par l'école, jamais choisi par le parent :
        // il est changé à la première connexion, comme pour tout compte
        // ouvert par un tiers.
        mustChangePassword: true,
        dossierCreationParentId: dossierId,
      });
    } catch (erreur) {
      // Course entre deux inscriptions de fratrie traitées en même temps :
      // l'index unique tranche, et le gagnant devient le compte à relier.
      const rejoue = await retrouver();
      if (!rejoue) throw erreur;
      return rattacher(rejoue);
    }

    // Le compte EXISTE désormais. Même si le rattachement échoue, il faut
    // rendre le mot de passe : il n'est stocké nulle part en clair, et le
    // taire laisserait un compte ouvert dont personne ne connaît l'accès.
    const relie = await this.relierAEleve(
      ecoleId,
      eleveId,
      cree._id,
      responsable,
    );

    return {
      nomComplet,
      email,
      statut: 'CREE',
      motDePasseTemporaire,
      ...(relie
        ? {}
        : {
            aReprendre: true,
            motif:
              'Compte ouvert, mais le rattachement à l’élève a échoué : à refaire depuis la fiche élève.',
          }),
    };
  }

  /**
   * `$addToSet` plutôt qu'un `$push` : réinscrire un enfant, ou inscrire son
   * cadet, ne doit pas empiler deux fois le même parent.
   *
   * Rend `false` au lieu de lever : l'appelant a peut-être déjà créé un
   * compte, et il doit pouvoir en rendre compte — mot de passe compris —
   * plutôt que de voir tout le provisionnement basculer en échec.
   */
  private async relierAEleve(
    ecoleId: Types.ObjectId,
    eleveId: Types.ObjectId,
    parentId: Types.ObjectId,
    responsable: ResponsableSource,
  ): Promise<boolean> {
    const responsableType = responsable.type;
    const identite = {
      type: responsableType as TypeResponsable,
      prenom: responsable.prenom?.trim(),
      nom: responsable.nom?.trim(),
      $or: [{ userId: null }, { userId: parentId }],
    };
    try {
      const resultat = await this.eleveModel
        .updateOne(
          {
            _id: eleveId,
            ecoleId,
            parentIdsRevoques: { $ne: parentId },
            ...(responsableType
              ? { responsablesLegaux: { $elemMatch: identite } }
              : {}),
          },
          {
            $addToSet: { parentIds: parentId },
            ...(responsableType
              ? {
                  $set: {
                    'responsablesLegaux.$[responsable].userId': parentId,
                  },
                }
              : {}),
          },
          responsableType
            ? {
                arrayFilters: [
                  {
                    'responsable.type': responsableType,
                    'responsable.prenom': identite.prenom,
                    'responsable.nom': identite.nom,
                    'responsable.userId': { $in: [null, parentId] },
                  },
                ],
              }
            : {},
        )
        .exec();
      return resultat.matchedCount === 1;
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Parent ${parentId.toString()} non rattaché à l'élève ${eleveId.toString()} : ${message}`,
      );
      return false;
    }
  }

  /**
   * Mot de passe temporaire conforme à la politique (10 caractères minimum,
   * une majuscule, une minuscule, un chiffre).
   *
   * Les trois classes sont placées d'abord puis l'ensemble est mélangé : tirer
   * douze caractères au hasard dans l'union laisserait une petite chance de
   * produire un mot de passe que la politique refuse ensuite.
   */
  private genererMotDePasse(): string {
    const union = MAJUSCULES + MINUSCULES + CHIFFRES;
    const caracteres = [
      this.tirer(MAJUSCULES),
      this.tirer(MINUSCULES),
      this.tirer(CHIFFRES),
    ];
    while (caracteres.length < LONGUEUR_MOT_DE_PASSE) {
      caracteres.push(this.tirer(union));
    }
    // Fisher-Yates, pour que les trois premières positions ne trahissent pas
    // la classe de caractère qu'elles garantissent.
    for (let i = caracteres.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
    }
    return caracteres.join('');
  }

  private tirer(alphabet: string): string {
    return alphabet[randomInt(alphabet.length)];
  }
}
