import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { AcquisService } from '../acquis/acquis.service';
import { EvaluationsService } from '../evaluations/evaluations.service';
import { ObservationsService } from './observations.service';

interface RequestUser {
  userId: string;
  email?: string;
  prenom?: string | null;
  nom?: string | null;
  roles: string[];
}

/**
 * Agrégation du carnet numérique (V2-22-02). Assemble le dossier longitudinal
 * d'un élève à partir des briques existantes :
 *  - registre compétences (préscolaire) : AcquisService
 *  - registre notes (primaire→Tle)      : EvaluationsService
 *  - observations validées              : ObservationsService
 *
 * L'accès est asserté par les sous-services (école/parent/section) : le premier
 * appel qui échoue (observations) rejette avant toute exposition de données.
 */
@Injectable()
export class CarnetService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    private readonly acquis: AcquisService,
    private readonly evaluations: EvaluationsService,
    private readonly observations: ObservationsService,
  ) {}

  async getDossier(eleveId: string, ecoleId: string, user: RequestUser) {
    // 1. Observations : asserte l'accès (école/parent/section) et filtre la
    //    visibilité parent. Toute violation rejette ici, avant agrégation.
    const observations = await this.observations.findByEleve(
      eleveId,
      ecoleId,
      user,
    );

    // 2. Identité + cycle courant
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('prenom nom sectionId')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const section = eleve.sectionId
      ? await this.sectionModel
          .findById(eleve.sectionId)
          .select('niveau anneeScol')
          .lean()
          .exec()
      : null;
    const niveauActuel = section?.niveau;
    const cycleActuel: CycleScolaire | null = niveauActuel
      ? (NIVEAU_TO_CYCLE[niveauActuel] ?? null)
      : null;

    // 3. Registres (chaque sous-service ré-asserte l'accès — inoffensif)
    const [acquisList, bulletins] = await Promise.all([
      this.acquis.findByEleve(eleveId, ecoleId, user),
      this.evaluations.listBulletins(eleveId, ecoleId, user),
    ]);

    return {
      eleve: {
        id: eleveId,
        prenom: eleve.prenom,
        nom: eleve.nom,
        cycleActuel,
      },
      parcours: section
        ? [
            {
              anneeScol: section.anneeScol ?? null,
              niveau: niveauActuel ?? null,
              cycle: cycleActuel,
              sectionId: eleve.sectionId?.toString() ?? null,
            },
          ]
        : [],
      registreCompetences: this.groupCompetences(acquisList),
      registreNotes: {
        bulletins: bulletins.map((b) => ({
          anneeScol: b.anneeScol,
          trimestre: b.trimestre,
          moyenneGenerale: b.moyenneGenerale,
          details: b.details ?? [],
          rang: b.rang,
          effectifClasse: b.effectifClasse,
        })),
      },
      observations,
      generatedAt: new Date().toISOString(),
    };
  }

  /** Regroupe les acquis par période → domaine → compétences. */
  private groupCompetences(
    acquisList: Array<{
      competence: string;
      domaine: string | null;
      niveau: string;
      periode: string;
    }>,
  ) {
    const parPeriode = new Map<
      string,
      Map<string, Array<{ libelle: string; niveau: string }>>
    >();
    for (const a of acquisList) {
      const domaine = a.domaine ?? 'Général';
      if (!parPeriode.has(a.periode)) parPeriode.set(a.periode, new Map());
      const domaines = parPeriode.get(a.periode)!;
      if (!domaines.has(domaine)) domaines.set(domaine, []);
      domaines.get(domaine)!.push({ libelle: a.competence, niveau: a.niveau });
    }
    return {
      periodes: [...parPeriode.entries()]
        .sort((x, y) => y[0].localeCompare(x[0]))
        .map(([periode, domaines]) => ({
          periode,
          domaines: [...domaines.entries()].map(([domaine, competences]) => ({
            domaine,
            competences,
          })),
        })),
    };
  }
}
