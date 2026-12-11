import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'node:crypto';
import { hash } from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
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
}

interface ResponsableSource {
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
  }): Promise<CompteParentResultat[]> {
    const { ecoleId, eleveId, responsables } = params;
    const resultats: CompteParentResultat[] = [];
    const dejaTraitees = new Set<string>();

    for (const responsable of responsables ?? []) {
      const nomComplet = nomAffichage(responsable) || 'Responsable';
      const email = responsable.email?.trim().toLowerCase() || null;

      if (!email) {
        resultats.push({
          nomComplet,
          email: null,
          statut: 'IGNORE',
          motif:
            'Aucune adresse e-mail au dossier : le compte devra être ouvert à la main.',
        });
        continue;
      }

      if (dejaTraitees.has(email)) continue;
      dejaTraitees.add(email);

      try {
        resultats.push(
          await this.provisionnerUn(
            ecoleId,
            eleveId,
            nomComplet,
            email,
            responsable,
          ),
        );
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
  ): Promise<CompteParentResultat> {
    const existant = await this.userModel
      .findOne({ email, ecoleId: ecoleId.toString() })
      .exec();

    if (existant) {
      // L'unicité de l'adresse est GLOBALE, pas par école : une adresse déjà
      // prise ailleurs n'est pas forcément le même être humain, et la
      // rattacher ouvrirait le dossier d'un enfant à un compte d'un autre
      // établissement. On refuse, et on le dit.
      if (existant.ecoleId !== ecoleId.toString()) {
        return {
          nomComplet,
          email,
          statut: 'IGNORE',
          motif:
            'Cette adresse est déjà utilisée par un compte d’un autre établissement.',
        };
      }

      // Deuxième enfant de la même famille, ou parent qui travaille dans
      // l'école : le compte existe, il suffit de le relier.
      //
      // Le rattachement passe AVANT le rôle : c'est lui qui ouvre l'accès à
      // l'enfant, et il ne doit pas être empêché par un incident sur le
      // compte. `updateOne` plutôt que `save()` : un compte hérité auquel il
      // manquerait un champ requis ferait échouer la validation du document
      // entier, pour un simple ajout de rôle.
      const relie = await this.relierAEleve(eleveId, existant._id);
      if (!existant.roles.includes(Role.PARENT)) {
        await this.userModel
          .updateOne(
            { _id: existant._id },
            { $addToSet: { roles: Role.PARENT } },
          )
          .exec();
      }

      return {
        nomComplet,
        email,
        statut: 'RATTACHE',
        ...(relie
          ? {}
          : {
              motif:
                'Compte retrouvé, mais le rattachement à l’élève a échoué : à refaire depuis la fiche élève.',
            }),
      };
    }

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
      });
    } catch (erreur) {
      // Course entre deux inscriptions de fratrie traitées en même temps :
      // l'index unique tranche, et le gagnant devient le compte à relier.
      const rejoue = await this.userModel
        .findOne({ email, ecoleId: ecoleId.toString() })
        .exec();
      if (!rejoue) throw erreur;
      if (rejoue.ecoleId !== ecoleId.toString()) {
        return {
          nomComplet,
          email,
          statut: 'IGNORE',
          motif:
            'Cette adresse est déjà utilisée par un compte d’un autre établissement.',
        };
      }
      await this.relierAEleve(eleveId, rejoue._id);
      return { nomComplet, email, statut: 'RATTACHE' };
    }

    // Le compte EXISTE désormais. Même si le rattachement échoue, il faut
    // rendre le mot de passe : il n'est stocké nulle part en clair, et le
    // taire laisserait un compte ouvert dont personne ne connaît l'accès.
    const relie = await this.relierAEleve(eleveId, cree._id);

    return {
      nomComplet,
      email,
      statut: 'CREE',
      motDePasseTemporaire,
      ...(relie
        ? {}
        : {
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
    eleveId: Types.ObjectId,
    parentId: Types.ObjectId,
  ): Promise<boolean> {
    try {
      await this.eleveModel
        .updateOne({ _id: eleveId }, { $addToSet: { parentIds: parentId } })
        .exec();
      return true;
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
