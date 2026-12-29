import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CompetenceRef, CompetenceRefDocument } from './competence-ref.schema';
import { CreateCompetenceRefDto } from './dto/create-competence-ref.dto';
import { UpdateCompetenceRefDto } from './dto/update-competence-ref.dto';
import { AcquisService } from '../acquis/acquis.service';
import { ApplyReferentielDto } from './dto/apply-referentiel.dto';
import { UploadService } from '../upload/upload.service';
import { assertOwnedByEcole } from '../common/tenant-scope';
import {
  School,
  SchoolDocument,
  TypeEtablissement,
} from '../schools/school.schema';
import {
  EleveAccessService,
  ScopedCaller,
} from '../eleves/eleve-access.service';
import { v4 as uuidv4 } from 'uuid';

type Cycle = 'maternelle' | 'primaire' | 'college' | 'lycee';

const CYCLES_PAR_TYPE: Record<TypeEtablissement, Cycle[]> = {
  prescolaire: ['maternelle'],
  maternelle: ['maternelle'],
  maternelle_primaire: ['maternelle', 'primaire'],
  primaire: ['primaire'],
  college: ['college'],
  lycee: ['lycee'],
  mixte: ['maternelle', 'primaire', 'college', 'lycee'],
  fondamental: [],
  secondaire_general: [],
  secondaire_technique: [],
  formation_professionnelle: [],
};

@Injectable()
export class ReferentielService {
  constructor(
    @InjectModel(CompetenceRef.name)
    private model: Model<CompetenceRefDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private acquisService: AcquisService,
    private uploadService: UploadService,
    private eleveAccess: EleveAccessService,
  ) {}

  findByEcole(ecoleId: string, niveau?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (niveau) filter.niveau = niveau;
    return this.model
      .find(filter)
      .sort({ niveau: 1, domaine: 1, ordre: 1 })
      .lean()
      .exec();
  }

  async create(dto: CreateCompetenceRefDto) {
    return this.model.create({
      ecoleId: new Types.ObjectId(dto.ecoleId),
      niveau: dto.niveau,
      domaine: dto.domaine,
      libelle: dto.libelle,
      ordre: dto.ordre ?? 0,
    });
  }

  async update(id: string, dto: UpdateCompetenceRefDto, ecoleId: string) {
    await assertOwnedByEcole(this.model, id, ecoleId, 'Compétence');

    const patch: Record<string, unknown> = { ...dto };
    // Une compétence ne migre pas d'école.
    delete patch.ecoleId;

    const doc = await this.model
      .findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' })
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Compétence introuvable');
    return doc;
  }

  async remove(id: string, ecoleId: string) {
    await assertOwnedByEcole(this.model, id, ecoleId, 'Compétence');

    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Compétence introuvable');

    const usages = await this.acquisService.countByCompetenceLibelle(
      doc.ecoleId.toString(),
      doc.libelle,
    );
    if (usages > 0) {
      throw new ConflictException(
        `Impossible de supprimer : cette compétence est utilisée dans ${usages} acquis d'élève(s).`,
      );
    }

    await this.model.findByIdAndDelete(id).exec();
    return { deleted: true };
  }

  async seed(ecoleId: string) {
    const existing = await this.model.countDocuments({
      ecoleId: new Types.ObjectId(ecoleId),
    });
    if (existing > 0) return { skipped: true, count: existing };
    const cycles = await this._cyclesForEcole(ecoleId);
    return this._insertMenaCI(ecoleId, cycles);
  }

  /** Réinitialise et réinsère le référentiel officiel MENA CI (ADMIN seulement) */
  async resetAndSeedMenaCI(ecoleId: string) {
    await this.model.deleteMany({ ecoleId: new Types.ObjectId(ecoleId) });
    const cycles = await this._cyclesForEcole(ecoleId);
    return this._insertMenaCI(ecoleId, cycles);
  }

  /** Cycles pertinents selon le typeEtablissement de l'école. */
  private async _cyclesForEcole(ecoleId: string): Promise<Cycle[]> {
    const school = await this.schoolModel.findById(ecoleId).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return CYCLES_PAR_TYPE[school.typeEtablissement] ?? ['maternelle'];
  }

  private async _insertMenaCI(ecoleId: string, cycles: Cycle[]) {
    const oid = new Types.ObjectId(ecoleId);
    const D = {
      social: 'Développement personnel et social',
      langage: 'Communication et Langage',
      maths: 'Éveil mathématique et logique',
      enviro: "Découverte de l'environnement",
      physique: 'Éducation physique et motricité',
      artistique: 'Expression et création artistiques',
    };

    const maternelleCompetences = [
      // ════════════════════════════════════════════════════════════
      // TPS — Toute Petite Section (2–3 ans)
      // ════════════════════════════════════════════════════════════
      // Développement personnel et social
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.social,
        libelle: "Accepte de se séparer de sa famille pour venir à l'école",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.social,
        libelle: 'Participe aux activités du groupe',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.social,
        libelle: "Identifie son prénom quand on l'appelle",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.social,
        libelle: 'Mange et boit seul à la cantine',
        ordre: 4,
      },
      // Communication et Langage
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.langage,
        libelle: 'Comprend et exécute une consigne simple',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.langage,
        libelle: 'Nomme des objets de son environnement immédiat',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.langage,
        libelle: 'Répète des mots et des phrases courtes',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.langage,
        libelle: "Utilise le 'moi' ou son prénom pour se désigner",
        ordre: 4,
      },
      // Éveil mathématique
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.maths,
        libelle: 'Trie des objets selon leur couleur',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.maths,
        libelle: 'Reconnaît les formes : rond et carré',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.maths,
        libelle: 'Distingue grand et petit, beaucoup et peu',
        ordre: 3,
      },
      // Découverte de l'environnement
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.enviro,
        libelle:
          'Nomme les membres de sa famille proche (père, mère, frère, sœur)',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.enviro,
        libelle:
          'Identifie les animaux familiers (poulet, chèvre, chien, chat)',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.enviro,
        libelle: 'Reconnaît les principales parties du corps',
        ordre: 3,
      },
      // Éducation physique
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.physique,
        libelle: 'Court, saute et monte les escaliers avec aide',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.physique,
        libelle: 'Tient un crayon et trace des traits libres',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.physique,
        libelle: 'Coordonne ses gestes simples (verser, transférer, empiler)',
        ordre: 3,
      },
      // Expression artistique
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.artistique,
        libelle: 'Explore les matières (peinture, sable, eau, argile)',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.artistique,
        libelle: 'Fredonne des comptines simples',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'TPS',
        domaine: D.artistique,
        libelle: 'Joue à faire semblant (jeu symbolique)',
        ordre: 3,
      },

      // ════════════════════════════════════════════════════════════
      // PS — Petite Section (3–4 ans)
      // ════════════════════════════════════════════════════════════
      // Développement personnel et social
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.social,
        libelle: 'Exprime ses besoins et ses émotions avec des mots',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.social,
        libelle: 'Respecte son tour dans les jeux et les activités',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.social,
        libelle: 'Nomme ses camarades de classe',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.social,
        libelle:
          "Utilise les formules de politesse (bonjour, merci, s'il te plaît)",
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.social,
        libelle: 'Range le matériel après usage',
        ordre: 5,
      },
      // Communication et Langage
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.langage,
        libelle: "S'exprime en phrases courtes (3 à 5 mots)",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.langage,
        libelle: "Comprend une histoire courte racontée par l'enseignant",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.langage,
        libelle: 'Récite une comptine complète',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.langage,
        libelle: 'Pose des questions simples (Qui ? Quoi ? Où ?)',
        ordre: 4,
      },
      // Éveil mathématique
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.maths,
        libelle: "Compte jusqu'à 5 en montrant les objets",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.maths,
        libelle: 'Compare deux quantités : plus, moins, autant',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.maths,
        libelle: 'Reconnaît cercle, carré, triangle et rectangle',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.maths,
        libelle:
          'Réalise des suites rythmiques simples (rouge-bleu-rouge-bleu)',
        ordre: 4,
      },
      // Découverte de l'environnement
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.enviro,
        libelle: 'Distingue la saison sèche et la saison des pluies',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.enviro,
        libelle:
          'Nomme les végétaux courants (bananier, manguier, palmier, kolatier)',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.enviro,
        libelle:
          "Identifie les animaux sauvages d'Afrique de l'Ouest (éléphant, lion, singe)",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.enviro,
        libelle:
          'Nomme des métiers courants (médecin, enseignant, commerçant, agriculteur)',
        ordre: 4,
      },
      // Éducation physique
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.physique,
        libelle: 'Lance et attrape un ballon à courte distance',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.physique,
        libelle: 'Tient des ciseaux et découpe suivant un tracé droit',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.physique,
        libelle: 'Dessine un bonhomme reconnaissable (tête, corps, membres)',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.physique,
        libelle: "Respecte les règles d'un jeu collectif simple",
        ordre: 4,
      },
      // Expression artistique
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.artistique,
        libelle: "Chante en groupe avec l'enseignant",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.artistique,
        libelle: "Crée librement avec de la pâte à modeler ou de l'argile",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.artistique,
        libelle: 'Joue un personnage simple dans une courte saynète',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'PS',
        domaine: D.artistique,
        libelle: 'Participe à une danse collective simple',
        ordre: 4,
      },

      // ════════════════════════════════════════════════════════════
      // MS — Moyenne Section (4–5 ans)
      // ════════════════════════════════════════════════════════════
      // Développement personnel et social
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.social,
        libelle: 'Exprime et tente de gérer ses émotions avec les mots',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.social,
        libelle: 'Résout un désaccord avec un camarade par la parole',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.social,
        libelle: 'Respecte les règles de vie de la classe',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.social,
        libelle: 'Prend soin du matériel collectif',
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.social,
        libelle: 'Distingue les comportements acceptables et inacceptables',
        ordre: 5,
      },
      // Communication et Langage
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.langage,
        libelle:
          'Raconte un événement vécu ou une histoire en plusieurs phrases',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.langage,
        libelle: 'Décrit une image en détail',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.langage,
        libelle: "Comprend et reformule un texte lu par l'enseignant",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.langage,
        libelle: "Distingue les sons d'un mot (rime, syllabe)",
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.langage,
        libelle: 'Reconnaît son prénom écrit',
        ordre: 5,
      },
      // Éveil mathématique
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.maths,
        libelle: "Compte jusqu'à 10 et au-delà",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.maths,
        libelle: 'Écrit les chiffres de 1 à 5',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.maths,
        libelle: 'Compare et classe par taille, poids et contenance',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.maths,
        libelle: "Résout des situations simples d'ajout et de retrait",
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.maths,
        libelle:
          "Se repère dans l'espace (avant, arrière, dessus, dessous, à côté)",
        ordre: 5,
      },
      // Découverte de l'environnement
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.enviro,
        libelle:
          "Décrit le cycle de la vie d'un être vivant (plante ou animal local)",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.enviro,
        libelle: 'Distingue les matières solides et liquides dans la nature',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.enviro,
        libelle: "Connaît le rôle de l'eau et de l'hygiène pour la santé",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.enviro,
        libelle:
          "Situe sa localité et son pays (Côte d'Ivoire) sur une carte simple",
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.enviro,
        libelle:
          "Adopte des gestes respectueux de l'environnement (ne pas jeter les déchets)",
        ordre: 5,
      },
      // Éducation physique
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.physique,
        libelle:
          'Réalise des enchaînements de mouvements (sauter, rouler, ramper)',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.physique,
        libelle: "Coopère dans un jeu d'équipe simple",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.physique,
        libelle: 'Découpe en suivant un tracé courbe',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.physique,
        libelle:
          'Reproduit un modèle graphique simple (formes, lignes brisées)',
        ordre: 4,
      },
      // Expression artistique
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.artistique,
        libelle: 'Réalise un dessin avec une intention expressive',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.artistique,
        libelle: 'Interprète un rôle dans un jeu dramatique',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.artistique,
        libelle: 'Compose une image en choisissant couleurs et formes',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'MS',
        domaine: D.artistique,
        libelle:
          'Joue des instruments à percussion traditionnels (djembé, balafon)',
        ordre: 4,
      },

      // ════════════════════════════════════════════════════════════
      // GS — Grande Section (5–6 ans) — préparation au CP
      // ════════════════════════════════════════════════════════════
      // Développement personnel et social
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.social,
        libelle: "S'auto-évalue dans son travail (réussi / à améliorer)",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.social,
        libelle: 'Accepte les différences entre les élèves',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.social,
        libelle:
          'Assume des responsabilités dans la classe (délégué, responsable)',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.social,
        libelle: "Connaît quelques droits et devoirs de l'enfant",
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.social,
        libelle: "Fait preuve d'empathie envers ses camarades",
        ordre: 5,
      },
      // Communication et Langage
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle: 'Produit un récit structuré (début, milieu, fin)',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle: "Reconnaît les lettres de l'alphabet en majuscule",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle:
          'Associe des lettres à leurs sons (correspondance grapho-phonémique)',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle: 'Distingue les mots dans une phrase écrite',
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle: 'Répond correctement à des questions sur un texte lu',
        ordre: 5,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.langage,
        libelle: 'Reconnaît et écrit son prénom en lettres capitales',
        ordre: 6,
      },
      // Éveil mathématique
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: "Compte jusqu'à 20 et reconnaît les chiffres de 1 à 20",
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: "Décompose les nombres jusqu'à 10",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: "Résout des problèmes simples d'addition et de soustraction",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: 'Écrit les chiffres de 1 à 10 correctement',
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: "Utilise : avant, après, hier, aujourd'hui, demain",
        ordre: 5,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.maths,
        libelle: 'Mesure et compare avec des unités non standards',
        ordre: 6,
      },
      // Découverte de l'environnement
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.enviro,
        libelle:
          'Explique les phénomènes naturels courants (pluie, vent, soleil, harmattan)',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.enviro,
        libelle:
          "Nomme des ressources naturelles de la Côte d'Ivoire (cacao, café, hévéa, bois)",
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.enviro,
        libelle:
          'Connaît et respecte les symboles nationaux (drapeau CI, hymne Abidjanaise)',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.enviro,
        libelle:
          'Comprend une chaîne alimentaire simple (plante → herbivore → carnivore)',
        ordre: 4,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.enviro,
        libelle: 'Décrit les grandes étapes de sa propre croissance',
        ordre: 5,
      },
      // Éducation physique
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.physique,
        libelle: 'Enchaîne des mouvements sur un parcours complexe',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.physique,
        libelle:
          'Participe à une activité sportive collective (football, course)',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.physique,
        libelle:
          'Maîtrise le graphisme pré-cursif (lignes, ronds, boucles, ponts)',
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.physique,
        libelle:
          "Tient correctement un crayon et trace les lettres capitales d'imprimerie",
        ordre: 4,
      },
      // Expression artistique
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.artistique,
        libelle:
          'Réalise une œuvre plastique personnelle et explique ses choix',
        ordre: 1,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.artistique,
        libelle:
          'Présente un spectacle devant un public (chanson, danse, théâtre)',
        ordre: 2,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.artistique,
        libelle:
          "Connaît et chante des chants ivoiriens (L'Abidjanaise, comptines locales)",
        ordre: 3,
      },
      {
        ecoleId: oid,
        niveau: 'GS',
        domaine: D.artistique,
        libelle:
          'Reproduit des motifs artistiques traditionnels (pagnes, masques, poterie)',
        ordre: 4,
      },
    ];

    const primaireCompetences = cycles.includes('primaire')
      ? this._buildPrimaireCompetences(oid)
      : [];
    const collegeCompetences = cycles.includes('college')
      ? this._buildCollegeCompetences(oid)
      : [];
    const lyceeCompetences = cycles.includes('lycee')
      ? this._buildLyceeCompetences(oid)
      : [];

    const competences = [
      ...(cycles.includes('maternelle') ? maternelleCompetences : []),
      ...primaireCompetences,
      ...collegeCompetences,
      ...lyceeCompetences,
    ];

    if (competences.length === 0) {
      return { inserted: 0, source: 'MENA-CI', cycles };
    }

    const result = await this.model.insertMany(competences, { ordered: false });
    return { inserted: result.length, source: 'MENA-CI', cycles };
  }

  /** Compétences baseline pour le primaire (CP1 → CM2), MENA CI. */
  private _buildPrimaireCompetences(oid: Types.ObjectId) {
    const niveaux: Array<'CP1' | 'CP2' | 'CE1' | 'CE2' | 'CM1' | 'CM2'> = [
      'CP1',
      'CP2',
      'CE1',
      'CE2',
      'CM1',
      'CM2',
    ];
    const matieres: Array<{ domaine: string; libs: string[] }> = [
      {
        domaine: 'Français',
        libs: [
          'Lit avec aisance un texte adapté à son niveau',
          'Écrit lisiblement et orthographie les mots courants',
          'Rédige une phrase simple, puis un court texte cohérent',
          'Comprend un texte lu et répond à des questions',
          "S'exprime à l'oral devant la classe (présentation, récit)",
        ],
      },
      {
        domaine: 'Mathématiques',
        libs: [
          'Maîtrise les nombres et la numération de son niveau',
          'Effectue les quatre opérations (selon le niveau)',
          'Résout un problème en plusieurs étapes',
          'Reconnaît et trace les figures géométriques de base',
          'Utilise les unités de mesure (longueur, masse, temps, monnaie)',
        ],
      },
      {
        domaine: 'Histoire et géographie',
        libs: [
          "Situe les grands repères du temps et de l'espace ivoiriens",
          "Décrit la géographie de la Côte d'Ivoire (relief, climat, peuples)",
          "Identifie les symboles de la République de Côte d'Ivoire",
        ],
      },
      {
        domaine: 'Sciences et technologie',
        libs: [
          'Observe et décrit un phénomène naturel ou technique',
          'Classe les êtres vivants et les objets selon des critères',
          "Adopte des gestes d'hygiène et de sécurité au quotidien",
        ],
      },
      {
        domaine: "Éducation aux droits de l'Homme et à la citoyenneté (EDHC)",
        libs: [
          "Connaît les droits et devoirs de l'enfant",
          'Respecte les règles de vie commune et la diversité',
        ],
      },
      {
        domaine: "Activités d'expression et de création (AEC)",
        libs: [
          'Réalise une production artistique (dessin, chant, danse)',
          'Présente une œuvre devant un public',
        ],
      },
      {
        domaine: 'Éducation physique et sportive (EPS)',
        libs: [
          'Participe activement aux activités physiques collectives',
          'Coordonne ses gestes (courir, sauter, lancer, attraper)',
        ],
      },
      {
        domaine: 'Anglais',
        libs: ['Comprend et utilise des expressions courantes en anglais'],
      },
    ];

    const out: Array<{
      ecoleId: Types.ObjectId;
      niveau: string;
      domaine: string;
      libelle: string;
      ordre: number;
    }> = [];
    for (const niveau of niveaux) {
      for (const m of matieres) {
        m.libs.forEach((libelle, i) => {
          out.push({
            ecoleId: oid,
            niveau,
            domaine: m.domaine,
            libelle,
            ordre: i + 1,
          });
        });
      }
    }
    return out;
  }

  /** Compétences baseline pour le collège (6e → 3e), MENA CI. */
  private _buildCollegeCompetences(oid: Types.ObjectId) {
    const niveaux: Array<'6e' | '5e' | '4e' | '3e'> = ['6e', '5e', '4e', '3e'];
    const matieres: Array<{ domaine: string; libs: string[] }> = [
      {
        domaine: 'Français',
        libs: [
          'Lit et comprend un texte littéraire ou documentaire',
          'Rédige un texte structuré (récit, description, argumentation)',
          "Maîtrise la grammaire, la conjugaison et l'orthographe du niveau",
          "S'exprime à l'oral de façon claire et argumentée",
        ],
      },
      {
        domaine: 'Mathématiques',
        libs: [
          'Maîtrise les nombres, le calcul et la proportionnalité',
          'Résout des problèmes algébriques et géométriques',
          'Utilise un raisonnement logique et démontre une propriété',
        ],
      },
      {
        domaine: 'Anglais (LV1)',
        libs: [
          'Communique oralement dans des situations courantes',
          'Comprend un texte écrit en anglais et y répond',
        ],
      },
      {
        domaine: 'Histoire-Géographie',
        libs: [
          'Maîtrise les grandes périodes historiques et les repères géographiques',
          'Analyse une source historique ou un document cartographique',
        ],
      },
      {
        domaine: 'Sciences de la vie et de la Terre (SVT)',
        libs: [
          'Explique le fonctionnement du corps humain et du vivant',
          "Conduit une démarche d'investigation scientifique",
        ],
      },
      {
        domaine: 'Physique-Chimie',
        libs: [
          'Décrit et analyse un phénomène physique ou chimique',
          'Réalise une expérience et interprète les résultats',
        ],
      },
      {
        domaine: 'EDHC',
        libs: [
          'Connaît la Constitution ivoirienne et les institutions',
          'Agit en citoyen responsable au sein de son établissement',
        ],
      },
      {
        domaine: 'Éducation physique et sportive',
        libs: [
          'Pratique différents sports collectifs et individuels',
          "Respecte les règles, l'arbitrage et le fair-play",
        ],
      },
    ];

    const lv2Niveaux: Array<'4e' | '3e'> = ['4e', '3e'];

    const out: Array<{
      ecoleId: Types.ObjectId;
      niveau: string;
      domaine: string;
      libelle: string;
      ordre: number;
    }> = [];
    for (const niveau of niveaux) {
      for (const m of matieres) {
        m.libs.forEach((libelle, i) => {
          out.push({
            ecoleId: oid,
            niveau,
            domaine: m.domaine,
            libelle,
            ordre: i + 1,
          });
        });
      }
    }
    // LV2 introduite en 4e
    for (const niveau of lv2Niveaux) {
      out.push({
        ecoleId: oid,
        niveau,
        domaine: 'Langue Vivante 2 (Espagnol / Allemand)',
        libelle: 'Communique oralement dans des situations courantes',
        ordre: 1,
      });
      out.push({
        ecoleId: oid,
        niveau,
        domaine: 'Langue Vivante 2 (Espagnol / Allemand)',
        libelle: 'Comprend un texte écrit simple en LV2',
        ordre: 2,
      });
    }
    return out;
  }

  /** Compétences baseline pour le lycée (2nde → Tle, tronc commun), MENA CI. */
  private _buildLyceeCompetences(oid: Types.ObjectId) {
    const niveaux: Array<'2nde' | '1ere' | 'Tle'> = ['2nde', '1ere', 'Tle'];
    const matieres: Array<{ domaine: string; libs: string[] }> = [
      {
        domaine: 'Français / Philosophie',
        libs: [
          'Analyse un texte littéraire ou philosophique',
          'Construit une dissertation argumentée et structurée',
          "Maîtrise l'expression écrite et orale en contexte formel",
        ],
      },
      {
        domaine: 'Mathématiques',
        libs: [
          "Maîtrise les fonctions, l'algèbre et la géométrie analytique",
          'Mobilise les outils statistiques et probabilistes',
          'Démontre rigoureusement un résultat mathématique',
        ],
      },
      {
        domaine: 'Anglais (LV1)',
        libs: [
          "Communique avec aisance à l'oral et à l'écrit",
          "Comprend un document complexe et l'analyse",
        ],
      },
      {
        domaine: 'Histoire-Géographie',
        libs: [
          'Analyse les grands enjeux du monde contemporain',
          'Utilise des documents historiques et cartographiques variés',
        ],
      },
      {
        domaine: 'Sciences de la vie et de la Terre (SVT)',
        libs: [
          'Explique les mécanismes biologiques et géologiques avancés',
          'Mène une démarche scientifique expérimentale',
        ],
      },
      {
        domaine: 'Physique-Chimie',
        libs: [
          'Modélise un phénomène physique ou chimique',
          'Conduit une démarche expérimentale rigoureuse',
        ],
      },
      {
        domaine: 'EDHC',
        libs: [
          'Maîtrise les principes de la République et de la démocratie',
          "S'engage de manière responsable dans la cité",
        ],
      },
      {
        domaine: 'Éducation physique et sportive',
        libs: ['Pratique des activités sportives variées avec progrès'],
      },
    ];

    const out: Array<{
      ecoleId: Types.ObjectId;
      niveau: string;
      domaine: string;
      libelle: string;
      ordre: number;
    }> = [];
    for (const niveau of niveaux) {
      for (const m of matieres) {
        m.libs.forEach((libelle, i) => {
          out.push({
            ecoleId: oid,
            niveau,
            domaine: m.domaine,
            libelle,
            ordre: i + 1,
          });
        });
      }
    }
    return out;
  }

  /** Répare les acquis à domaine null en les reliant aux domaines du référentiel */
  async repairAcquisDomaines(ecoleId: string) {
    const refs = await this.model
      .find({ ecoleId: new Types.ObjectId(ecoleId), domaine: { $ne: null } })
      .lean()
      .exec();
    const entries = refs
      .filter((r) => r.domaine)
      .map((r) => ({ libelle: r.libelle, domaine: r.domaine }));
    return this.acquisService.repairDomaines(ecoleId, entries);
  }

  async addPhoto(
    id: string,
    buffer: Buffer,
    mimeType: string,
    ecoleId: string,
  ): Promise<string[]> {
    await assertOwnedByEcole(this.model, id, ecoleId, 'Compétence');

    const doc = await this.model.findById(id).exec();
    if (!doc) throw new NotFoundException('Compétence introuvable');
    const ext = mimeType.split('/')[1] ?? 'jpg';
    const objectPath = `competences/${id}/${uuidv4()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, buffer, mimeType);
    doc.photos = [...(doc.photos ?? []), objectPath];
    await doc.save();
    return doc.photos;
  }

  async removePhoto(
    id: string,
    minioPath: string,
    ecoleId: string,
  ): Promise<string[]> {
    await assertOwnedByEcole(this.model, id, ecoleId, 'Compétence');

    const doc = await this.model.findById(id).exec();
    if (!doc) throw new NotFoundException('Compétence introuvable');

    // `deletePhoto` était appelé AVANT toute vérification d'appartenance : le
    // chemin venant de la query, on pouvait effacer n'importe quel objet du
    // bucket (photo d'élève, portfolio…), y compris d'une autre école.
    if (!(doc.photos ?? []).includes(minioPath)) {
      throw new NotFoundException('Photo introuvable pour cette compétence');
    }

    await this.uploadService.deletePhoto(minioPath);
    doc.photos = (doc.photos ?? []).filter((p) => p !== minioPath);
    await doc.save();
    return doc.photos;
  }

  async getPhotoUrl(
    id: string,
    minioPath: string,
    ecoleId: string,
  ): Promise<string> {
    await assertOwnedByEcole(this.model, id, ecoleId, 'Compétence');

    // Le chemin MinIO était signé TEL QUEL depuis la query, sans jamais
    // consulter la compétence `:id` : n'importe quel compte authentifié
    // obtenait une URL signée vers n'importe quel objet du bucket. On n'accepte
    // donc que les chemins réellement rattachés à cette compétence.
    const doc = await this.model.findById(id).select('photos').lean().exec();
    if (!doc?.photos?.includes(minioPath)) {
      throw new NotFoundException('Photo introuvable pour cette compétence');
    }

    return this.uploadService.getSignedUrl(minioPath);
  }

  async apply(
    dto: ApplyReferentielDto,
    saisiPar: string,
    caller: ScopedCaller,
  ) {
    // TenantGuard ne vérifie que dto.ecoleId — sans ce contrôle, un
    // ENSEIGNANT authentifié dans son école pouvait écrire des acquis pour
    // n'importe quel eleveId de cette école, y compris hors de ses sections.
    await this.eleveAccess.assertCanAccessEleve(
      dto.eleveId,
      caller,
      dto.ecoleId,
    );

    const competences = await this.model
      .find({ ecoleId: new Types.ObjectId(dto.ecoleId), niveau: dto.niveau })
      .lean()
      .exec();

    if (competences.length === 0) {
      return {
        inserted: 0,
        message: 'Aucune compétence dans le référentiel pour ce niveau.',
      };
    }

    const result = await this.acquisService.applyFromReferentiel(
      dto.ecoleId,
      dto.eleveId,
      competences.map((c) => ({ libelle: c.libelle, domaine: c.domaine })),
      dto.periode,
      saisiPar,
    );

    return { inserted: result.upsertedCount, total: competences.length };
  }
}
