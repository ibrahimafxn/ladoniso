import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Acquis,
  AcquisDocument,
  NiveauMaitrise,
} from '../acquis/acquis.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { Trimestre } from './evaluation.schema';
import {
  BulletinTrimestriel,
  EvaluationsService,
  RequestUser,
} from './evaluations.service';
import {
  isNiveauPrimaire,
  REFERENTIEL_PRIMAIRE_CI,
  sourceReferentielPrimaire,
  SourceReferentielPrimaire,
} from './referentiel-primaire-ci.const';

export interface LigneAcquisBulletin {
  code: string;
  domaine: string;
  competence: string;
  niveau: NiveauMaitrise;
  commentaire: string | null;
}

export interface DomaineAcquisBulletin {
  domaine: string;
  items: LigneAcquisBulletin[];
  acquis: number;
  enCours: number;
  nonEvalue: number;
  total: number;
}

export interface SyntheseAcquisBulletin {
  acquis: number;
  enCours: number;
  nonEvalue: number;
  evalues: number;
  total: number;
  pourcentageAcquis: number;
}

export interface BulletinCompetences {
  format: 'competences';
  cycle: 'primaire' | 'maternelle';
  niveau: string;
  eleveId: string;
  trimestre: Trimestre;
  anneeScol: string;
  periode: string;
  parDomaine: DomaineAcquisBulletin[];
  synthese: SyntheseAcquisBulletin;
  sourceReferentiel: SourceReferentielPrimaire | null;
}

export interface BulletinNotes extends BulletinTrimestriel {
  format: 'notes';
  cycle: 'primaire' | 'college' | 'lycee';
  niveau: string;
}

export type BulletinScolaire = BulletinCompetences | BulletinNotes;

@Injectable()
export class BulletinScolaireService {
  constructor(
    @InjectModel(Eleve.name) private readonly eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name)
    private readonly sectionModel: Model<SectionDocument>,
    @InjectModel(Acquis.name)
    private readonly acquisModel: Model<AcquisDocument>,
    private readonly evaluationsService: EvaluationsService,
  ) {}

  async getBulletinTrimestre(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    withRang: boolean,
    user: RequestUser,
  ): Promise<BulletinScolaire> {
    this.validerParametres(anneeScol, trimestre);
    await this.evaluationsService.assertAccesEleve(eleveId, ecoleId, user);

    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('sectionId')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (!eleve.sectionId) {
      throw new BadRequestException("L'élève n'est affecté à aucune section");
    }

    const section = await this.sectionModel
      .findOne({
        _id: eleve.sectionId,
        ecoleId: new Types.ObjectId(ecoleId),
        anneeScol,
        active: true,
      })
      .select('niveau bulletinNotesPrimaire')
      .lean()
      .exec();
    if (!section) {
      throw new BadRequestException(
        "La section active de l'élève ne correspond pas à l'année scolaire demandée",
      );
    }

    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    if (
      cycle === CycleScolaire.MATERNELLE ||
      (cycle === CycleScolaire.PRIMAIRE &&
        !section.bulletinNotesPrimaire &&
        isNiveauPrimaire(section.niveau))
    ) {
      return this.getBulletinCompetences(
        eleveId,
        ecoleId,
        anneeScol,
        trimestre,
        section.niveau,
        cycle,
      );
    }

    if (
      (cycle === CycleScolaire.PRIMAIRE && (section.bulletinNotesPrimaire || !isNiveauPrimaire(section.niveau))) ||
      cycle === CycleScolaire.COLLEGE ||
      cycle === CycleScolaire.LYCEE
    ) {
      const bulletin = await this.evaluationsService.getBulletinTrimestre(
        eleveId,
        ecoleId,
        anneeScol,
        trimestre,
        withRang,
        user,
      );
      return {
        ...bulletin,
        format: 'notes',
        cycle:
          cycle === CycleScolaire.PRIMAIRE
            ? 'primaire'
            : cycle === CycleScolaire.COLLEGE
              ? 'college'
              : 'lycee',
        niveau: section.niveau,
      };
    }

    throw new BadRequestException('Niveau non pris en charge pour le bulletin');
  }

  private async getBulletinCompetences(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    niveau: string,
    cycle: CycleScolaire.MATERNELLE | CycleScolaire.PRIMAIRE,
  ): Promise<BulletinCompetences> {
    const periode = this.periodeAcquis(anneeScol, trimestre);
    const saisies = await this.acquisModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        periode,
      })
      .select('competence domaine niveau commentaire')
      .lean()
      .exec();

    const domaines = new Map<string, LigneAcquisBulletin[]>();
    const ajouter = (ligne: LigneAcquisBulletin) => {
      const items = domaines.get(ligne.domaine) ?? [];
      items.push(ligne);
      domaines.set(ligne.domaine, items);
    };
    if (cycle === CycleScolaire.MATERNELLE) {
      // En maternelle, le bilan suit les compétences réellement saisies par l'équipe.
      for (const item of saisies) {
        ajouter({
          code: String(item._id),
          domaine: item.domaine?.trim() || 'Autres apprentissages',
          competence: item.competence,
          niveau: item.niveau,
          commentaire: item.commentaire ?? null,
        });
      }
    } else if (isNiveauPrimaire(niveau)) {
      const parLibelle = new Map(
        saisies.map((item) => [this.normaliser(item.competence), item]),
      );
      for (const reference of REFERENTIEL_PRIMAIRE_CI[niveau]) {
        const saisie = [reference.libelle, ...(reference.aliases ?? [])]
          .map((libelle) => parLibelle.get(this.normaliser(libelle)))
          .find(Boolean);
        ajouter({
          code: reference.code,
          domaine: reference.domaine,
          competence: reference.libelle,
          niveau: saisie?.niveau ?? NiveauMaitrise.NON_EVALUE,
          commentaire: saisie?.commentaire ?? null,
        });
      }
    }

    const parDomaine = [...domaines.entries()].map(([domaine, items]) => ({
      domaine,
      items,
      acquis: items.filter((item) => item.niveau === NiveauMaitrise.ACQUIS)
        .length,
      enCours: items.filter((item) => item.niveau === NiveauMaitrise.EN_COURS)
        .length,
      nonEvalue: items.filter(
        (item) => item.niveau === NiveauMaitrise.NON_EVALUE,
      ).length,
      total: items.length,
    }));
    const synthese = parDomaine.reduce<SyntheseAcquisBulletin>(
      (total, domaine) => ({
        acquis: total.acquis + domaine.acquis,
        enCours: total.enCours + domaine.enCours,
        nonEvalue: total.nonEvalue + domaine.nonEvalue,
        evalues: total.evalues + domaine.acquis + domaine.enCours,
        total: total.total + domaine.total,
        pourcentageAcquis: 0,
      }),
      {
        acquis: 0,
        enCours: 0,
        nonEvalue: 0,
        evalues: 0,
        total: 0,
        pourcentageAcquis: 0,
      },
    );
    synthese.pourcentageAcquis = synthese.evalues
      ? Math.round((synthese.acquis / synthese.evalues) * 100)
      : 0;

    return {
      format: 'competences',
      cycle,
      niveau,
      eleveId,
      trimestre,
      anneeScol,
      periode,
      parDomaine,
      synthese,
      sourceReferentiel: isNiveauPrimaire(niveau)
        ? sourceReferentielPrimaire(niveau)
        : null,
    };
  }

  private periodeAcquis(anneeScol: string, trimestre: Trimestre): string {
    return `${anneeScol}-${trimestre}`;
  }

  private validerParametres(anneeScol: string, trimestre: Trimestre): void {
    if (!/^\d{4}-\d{4}$/.test(anneeScol)) {
      throw new BadRequestException(
        "L'année scolaire doit respecter le format AAAA-AAAA",
      );
    }
    const [debut, fin] = anneeScol.split('-').map(Number);
    if (fin !== debut + 1) {
      throw new BadRequestException(
        "L'année scolaire doit couvrir deux années consécutives",
      );
    }
    if (!Object.values(Trimestre).includes(trimestre)) {
      throw new BadRequestException('Trimestre invalide');
    }
  }

  private normaliser(libelle: string): string {
    return libelle
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’']/g, ' ')
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .toLowerCase();
  }
}
