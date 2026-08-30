import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  DossierAutorisations,
  DossierScolarite,
  DossierScolariteDocument,
  StatutDossier,
} from './dossier-scolarite.schema';
import { MajAutorisationsFamilleDto } from './dto/maj-autorisations-famille.dto';

const STATUTS_MODIFIABLES_FAMILLE: StatutDossier[] = [
  'BROUILLON',
  'SOUMIS',
  'EN_INSTRUCTION',
  'PIECES_MANQUANTES',
];

const SEUIL_TEMPERATURE_DOLIPRANE = 38.5;

const LIBELLES_AUTORISATIONS: Record<keyof MajAutorisationsFamilleDto, string> = {
  vaccinationsAJour: 'vaccinations',
  autorisationDoliprane: 'soins d’urgence',
  droitImage: 'droit à l’image',
  activitesSorties: 'activités et sorties',
  retraitParPersonnesAutorisees: 'retrait par un tiers',
  initiationIslamique: 'initiation islamique',
  reglementInterieurAccepte: 'règlement intérieur',
};

export interface AutorisationsFamilleVue {
  modifiable: boolean;
  autorisations: {
    vaccinationsAJour: boolean | null;
    autorisationDoliprane: boolean | null;
    droitImage: boolean | null;
    activitesSorties: boolean | null;
    retraitParPersonnesAutorisees: boolean | null;
    initiationIslamique: boolean | null;
    reglementInterieurAccepte: boolean | null;
  };
}

type DossierAutorisationsFamilleProjection = {
  _id: Types.ObjectId;
  statut: StatutDossier;
  eleveId?: Types.ObjectId | null;
  autorisations?: DossierAutorisations | null;
};

/**
 * Porte d'entrée dédiée aux déclarations de la famille.
 *
 * On ne réutilise pas l'endpoint d'entretien de la direction : l'entretien
 * atteste un échange en présence de la famille alors que cette route atteste
 * une réponse fournie depuis un compte parent authentifié. Les deux gestes
 * restent donc distincts dans l'historique.
 */
@Injectable()
export class DossierAutorisationsFamilleService {
  constructor(
    @InjectModel(DossierScolarite.name)
    private readonly dossierModel: Model<DossierScolariteDocument>,
  ) {}

  async lire(userId: string, dossierId: string): Promise<AutorisationsFamilleVue> {
    const dossier = await this.charger(userId, dossierId);
    return this.projeter(dossier);
  }

  async mettreAJour(
    userId: string,
    dossierId: string,
    acteur: string,
    dto: MajAutorisationsFamilleDto,
  ): Promise<AutorisationsFamilleVue> {
    const dossier = await this.charger(userId, dossierId);

    if (!this.estModifiable(dossier)) {
      throw new BadRequestException(
        'Ces déclarations ne sont plus modifiables en ligne : la décision de l’école est prise.',
      );
    }

    const set: Record<string, boolean | number | null> = {};
    const modifications: string[] = [];

    for (const [cle, valeur] of Object.entries(dto) as Array<
      [keyof MajAutorisationsFamilleDto, boolean | undefined]
    >) {
      if (typeof valeur !== 'boolean') continue;
      set[`autorisations.${cle}`] = valeur;
      modifications.push(LIBELLES_AUTORISATIONS[cle]);
    }

    if (typeof dto.autorisationDoliprane === 'boolean') {
      set['autorisations.seuilTemperatureDoliprane'] = dto.autorisationDoliprane
        ? SEUIL_TEMPERATURE_DOLIPRANE
        : null;
    }

    if (modifications.length === 0) {
      throw new BadRequestException('Aucune déclaration à enregistrer.');
    }

    const filtreModifiable = {
      _id: dossier._id,
      comptesFamille: new Types.ObjectId(userId),
      eleveId: null,
      statut: { $in: STATUTS_MODIFIABLES_FAMILLE },
    };

    if (dossier.autorisations == null) {
      await this.dossierModel
        .updateOne(filtreModifiable, {
          $set: { autorisations: {} },
        })
        .exec();
    }

    const resultat = await this.dossierModel
      .updateOne(
        filtreModifiable,
        {
          $set: set,
          $push: {
            historique: {
              de: dossier.statut,
              vers: dossier.statut,
              par: acteur,
              motif: `Déclarations famille mises à jour : ${modifications.join(', ')}`,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    if ((resultat.matchedCount ?? 0) !== 1) {
      throw new BadRequestException(
        'Le dossier a changé pendant la modification. Rechargez la page avant de réessayer.',
      );
    }

    return this.lire(userId, dossierId);
  }

  private async charger(
    userId: string,
    dossierId: string,
  ): Promise<DossierAutorisationsFamilleProjection> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(dossierId)) {
      throw new NotFoundException('Dossier introuvable.');
    }

    const dossier = await this.dossierModel
      .findOne({
        _id: new Types.ObjectId(dossierId),
        comptesFamille: new Types.ObjectId(userId),
      })
      .select('autorisations statut eleveId')
      .lean<DossierAutorisationsFamilleProjection>()
      .exec();

    if (!dossier) {
      // Même réponse pour « inexistant » et « appartient à une autre famille ».
      throw new NotFoundException('Dossier introuvable.');
    }
    return dossier;
  }

  private estModifiable(dossier: {
    statut: StatutDossier;
    eleveId?: Types.ObjectId | null;
  }): boolean {
    return !dossier.eleveId && STATUTS_MODIFIABLES_FAMILLE.includes(dossier.statut);
  }

  private projeter(dossier: {
    statut: StatutDossier;
    eleveId?: Types.ObjectId | null;
    autorisations?: DossierAutorisations | null;
  }): AutorisationsFamilleVue {
    const a = dossier.autorisations;
    const reponse = (valeur: unknown): boolean | null =>
      typeof valeur === 'boolean' ? valeur : null;

    return {
      modifiable: this.estModifiable(dossier),
      autorisations: {
        vaccinationsAJour: reponse(a?.vaccinationsAJour),
        autorisationDoliprane: reponse(a?.autorisationDoliprane),
        droitImage: reponse(a?.droitImage),
        activitesSorties: reponse(a?.activitesSorties),
        retraitParPersonnesAutorisees: reponse(a?.retraitParPersonnesAutorisees),
        initiationIslamique: reponse(a?.initiationIslamique),
        reglementInterieurAccepte: reponse(a?.reglementInterieurAccepte),
      },
    };
  }
}
