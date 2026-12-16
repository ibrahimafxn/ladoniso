import { FraisService } from '../frais/frais.service';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import {
  PieceJustificative,
  PieceJustificativeDocument,
} from '../inscriptions/piece-justificative.schema';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from '../inscriptions/dossier-scolarite.schema';
import { calculerCompletude, ResultatCompletude } from './completude.calcul';
import { ITEMS_PAR_CODE } from './completude-referentiel';

/**
 * Complétude du dossier élève : calcul, persistance et agrégation.
 *
 * Le score est recalculé côté serveur et RANGÉ sur la fiche élève. C'est ce
 * qui permet à la vue école de répondre « 34 dossiers sur 52 sont complets »
 * par une agrégation indexée, au lieu de relire les pièces de chaque enfant.
 */
@Injectable()
export class CompletudeService {
  private readonly logger = new Logger(CompletudeService.name);

  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(PieceJustificative.name)
    private pieceModel: Model<PieceJustificativeDocument>,
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    private readonly frais: FraisService,
  ) {}

  /** Détail complet, pour l'écran du dossier. */
  async pourEleve(
    ecoleIdStr: string,
    eleveId: string,
  ): Promise<ResultatCompletude & { eleveId: string; nomComplet: string }> {
    const { eleve, resultat } = await this.evaluer(ecoleIdStr, eleveId);
    return {
      ...resultat,
      eleveId: eleve._id.toString(),
      nomComplet: `${eleve.prenom} ${eleve.nom}`.trim(),
    };
  }

  /**
   * Complétude d'un dossier PAS ENCORE inscrit.
   *
   * Un seul score suit l'enfant : avant l'admission il se lit sur le dossier,
   * après il se lit sur la fiche. Deux scores auraient divergé, et « ce
   * dossier est-il tenu ? » n'aurait plus eu de réponse unique.
   *
   * Le calcul tourne au stade `DOSSIER` : photo, classe, compte famille,
   * santé détaillée et situation de l'enfant sortent du dénominateur, parce
   * qu'aucun champ du dossier ne peut les recevoir. Les y laisser plafonnait
   * tout dossier parfaitement instruit aux alentours de 68 %, avec dix lignes
   * « à faire » sur lesquelles la direction ne pouvait rien — un score qu'on
   * finit par ignorer. Ils entrent tous d'un coup à l'admission, où la fiche
   * élève leur donne enfin un endroit où vivre.
   */
  async pourDossier(ecoleIdStr: string, dossierId: string) {
    if (!Types.ObjectId.isValid(dossierId)) {
      throw new NotFoundException('Dossier introuvable');
    }
    const dossier = await this.dossierModel
      .findOne({
        _id: new Types.ObjectId(dossierId),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .lean()
      .exec();
    if (!dossier) throw new NotFoundException('Dossier introuvable');

    // Déjà inscrit : la fiche élève est devenue la source de vérité.
    if (dossier.statut === 'INSCRIT' && dossier.eleveId) {
      return this.pourEleve(ecoleIdStr, dossier.eleveId.toString());
    }

    const [pieces, droit] = await Promise.all([
      this.pieceModel
        .find({ dossierId: dossier._id, obligatoire: true })
        .select('libelle statut')
        .lean()
        .exec(),
      dossier.financier?.premierVersement
        ? null
        : this.frais.getDroitEntreeAttendu(
            ecoleIdStr,
            dossier.anneeScol,
            dossier.niveauDemande,
            dossier.typeDemande,
          ),
    ]);

    const a = dossier.autorisations;
    const resultat = calculerCompletude({
      stade: 'DOSSIER',
      niveau: dossier.niveauDemande,
      // Volet financier du dossier : c'est lui qui porte le premier versement
      // tant qu'aucun élève n'existe pour recevoir un échéancier.
      financier: {
        premierVersement: dossier.financier?.premierVersement,
        gratuit: droit?.montant === 0,
      },
      pieces: pieces.map((p) => ({
        libelle: p.libelle,
        validee: p.statut === 'VALIDEE' || p.statut === 'REPORTEE',
      })),
      eleve: {
        // Ce que le dossier porte déjà…
        lieuNaissance: dossier.enfant?.villeNaissance,
        paysNaissance: dossier.enfant?.paysNaissance,
        responsablesLegaux: dossier.responsables,
        contactsUrgence: dossier.contactsUrgence,
        // La direction peut habiliter une personne au retrait depuis l'écran
        // du dossier : sans cette liste, sa saisie ne comptait nulle part.
        personnesAutorisees: dossier.personnesAutorisees,
        creche: dossier.creche,
        autorisations: a,
        sante: {
          vaccinationsAJour: a?.vaccinationsAJour,
          autorisationDoliprane: a?.autorisationDoliprane,
        },
        // Le droit à l'image vit en consentement daté sur la fiche ; sur le
        // dossier, c'est la décision prise à l'entretien qui en tient lieu.
        consentementImage:
          typeof a?.droitImage === 'boolean'
            ? { dateSignature: new Date() }
            : null,
        // …et ce qu'il ne portera jamais : classe, photo, santé détaillée et
        // situation de l'enfant n'existent qu'après l'admission.
      },
    });

    return {
      ...resultat,
      eleveId: null,
      nomComplet:
        `${dossier.enfant?.prenom ?? ''} ${dossier.enfant?.nom ?? ''}`.trim(),
    };
  }

  /**
   * Recalcule et persiste. Appelé après toute écriture qui peut déplacer le
   * score — fiche élève, pièce validée, inscription.
   *
   * Ne lève jamais : un incident de recalcul ne doit pas faire échouer
   * l'opération métier qui vient de réussir. Le score sera rafraîchi à la
   * prochaine écriture, ou par le script de rattrapage.
   */
  async rafraichir(ecoleIdStr: string, eleveId: string): Promise<void> {
    try {
      const { resultat } = await this.evaluer(ecoleIdStr, eleveId);
      await this.eleveModel
        .updateOne(
          { _id: new Types.ObjectId(eleveId) },
          {
            completude: {
              score: resultat.score,
              bloquants: resultat.bloquants,
              calculeLe: resultat.calculeLe,
            },
          },
        )
        .exec();
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Complétude non recalculée pour l'élève ${eleveId} : ${message}`,
      );
    }
  }

  /**
   * Déclare un point « rien à signaler ».
   *
   * Horodaté et signé : « aucune allergie connue » est une affirmation de la
   * direction, pas un vide, et elle doit pouvoir être opposée plus tard.
   */
  async marquerRienASignaler(
    ecoleIdStr: string,
    eleveId: string,
    code: string,
    par: string,
  ): Promise<ResultatCompletude> {
    const item = ITEMS_PAR_CODE.get(code);
    if (!item) {
      throw new BadRequestException(`Point de complétude inconnu : ${code}.`);
    }
    // Une déclaration de vaccination ou un consentement ne se contourne pas
    // par un « rien à signaler » : ils engagent l'école.
    if (!item.rasPossible) {
      throw new BadRequestException(
        `« ${item.libelle} » doit être renseigné, il ne peut pas être déclaré sans objet.`,
      );
    }

    const eleve = await this.chargerPourEcole(ecoleIdStr, eleveId);
    await this.eleveModel
      .updateOne(
        { _id: eleve._id },
        // Retire puis réinsère : redéclarer rafraîchit la date et l'auteur
        // sans jamais créer de doublon.
        { $pull: { riensASignaler: { code } } },
      )
      .exec();
    await this.eleveModel
      .updateOne(
        { _id: eleve._id },
        { $push: { riensASignaler: { code, le: new Date(), par } } },
      )
      .exec();

    await this.rafraichir(ecoleIdStr, eleveId);
    return (await this.evaluer(ecoleIdStr, eleveId)).resultat;
  }

  /** Annule une déclaration « rien à signaler ». */
  async retirerRienASignaler(
    ecoleIdStr: string,
    eleveId: string,
    code: string,
  ): Promise<ResultatCompletude> {
    const eleve = await this.chargerPourEcole(ecoleIdStr, eleveId);
    await this.eleveModel
      .updateOne({ _id: eleve._id }, { $pull: { riensASignaler: { code } } })
      .exec();
    await this.rafraichir(ecoleIdStr, eleveId);
    return (await this.evaluer(ecoleIdStr, eleveId)).resultat;
  }

  /**
   * Vue école : combien de dossiers sont réellement tenus.
   *
   * Lit le score STOCKÉ. Un élève jamais évalué (`completude` nul) est compté
   * comme à compléter, pas ignoré — sinon la moyenne flatterait l'école en
   * omettant précisément les dossiers que personne n'a ouverts.
   */
  async agregatEcole(ecoleIdStr: string) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const eleves = await this.eleveModel
      .find({ ecoleId, actif: true })
      .select('prenom nom sectionId completude')
      .lean()
      .exec();

    const scores = eleves.map((e) => e.completude?.score ?? 0);
    const complets = eleves.filter((e) => (e.completude?.score ?? 0) >= 100);
    const bloques = eleves.filter((e) => (e.completude?.bloquants ?? 1) > 0);

    return {
      total: eleves.length,
      complets: complets.length,
      bloques: bloques.length,
      aCompleter: eleves.length - complets.length,
      moyenne: eleves.length
        ? Math.round(scores.reduce((s, v) => s + v, 0) / eleves.length)
        : 100,
      /** Du plus proche du vert au plus loin : on fait tomber les fruits mûrs. */
      items: eleves
        .filter((e) => (e.completude?.score ?? 0) < 100)
        .map((e) => ({
          eleveId: e._id.toString(),
          nomComplet: `${e.prenom} ${e.nom}`.trim(),
          score: e.completude?.score ?? 0,
          bloquants: e.completude?.bloquants ?? 0,
        }))
        .sort((a, b) => b.score - a.score),
    };
  }

  // ── Internes ─────────────────────────────────────────────────────────

  private async evaluer(ecoleIdStr: string, eleveId: string) {
    const eleve = await this.chargerPourEcole(ecoleIdStr, eleveId);

    const section = eleve.sectionId
      ? await this.sectionModel
          .findById(eleve.sectionId)
          .select('niveau')
          .lean()
          .exec()
      : null;

    // Les pièces sont indexées par élève une fois l'inscription faite ; avant
    // cela elles vivent sur le dossier, et l'élève n'existe pas encore.
    const pieces = await this.pieceModel
      .find({ eleveId: eleve._id, obligatoire: true })
      .select('libelle statut')
      .lean()
      .exec();

    const resultat = calculerCompletude({
      // La fiche existe : tout est réclamable, et tout est saisissable.
      stade: 'ELEVE',
      eleve: eleve as never,
      niveau: section?.niveau ?? null,
      pieces: pieces.map((p) => ({
        libelle: p.libelle,
        validee: p.statut === 'VALIDEE' || p.statut === 'REPORTEE',
      })),
    });

    return { eleve, resultat };
  }

  private async chargerPourEcole(ecoleIdStr: string, eleveId: string) {
    if (!Types.ObjectId.isValid(eleveId)) {
      throw new NotFoundException('Élève introuvable');
    }
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    return eleve;
  }
}
