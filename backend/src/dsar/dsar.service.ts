import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  DemandeDsar,
  DemandeDsarDocument,
  StatutDemandeDsar,
  TypeDemandeDsar,
} from './demande-dsar.schema';

/** Délai légal de traitement d'une demande de droit (jours). */
export const DELAI_LEGAL_JOURS = 30;

export interface CreerDemandeInput {
  ecoleId: string;
  type: TypeDemandeDsar;
  eleveId: string;
  demandeurUserId: string;
  objet?: string;
  detail?: string;
  motif?: string;
}

@Injectable()
export class DsarService {
  constructor(
    @InjectModel(DemandeDsar.name)
    private readonly model: Model<DemandeDsarDocument>,
  ) {}

  /** Enregistre une demande avec son échéance légale (création + 30 j). */
  async creer(input: CreerDemandeInput): Promise<DemandeDsarDocument> {
    const echeanceLegale = new Date();
    echeanceLegale.setDate(echeanceLegale.getDate() + DELAI_LEGAL_JOURS);
    return this.model.create({
      ecoleId: new Types.ObjectId(input.ecoleId),
      type: input.type,
      eleveId: input.eleveId,
      demandeurUserId: input.demandeurUserId,
      objet: input.objet ?? '',
      detail: input.detail ?? '',
      motif: input.motif ?? '',
      echeanceLegale,
    });
  }

  /**
   * File de traitement de l'école : demandes triées par échéance, avec le
   * nombre de jours restants et un drapeau de retard / d'urgence.
   */
  async listeFile(ecoleId: string) {
    const demandes = await this.model
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .sort({ statut: 1, echeanceLegale: 1 })
      .lean<Array<Record<string, unknown>>>()
      .exec();

    const now = Date.now();
    const items = demandes.map((d) => {
      const echeance = new Date(d.echeanceLegale as Date).getTime();
      const joursRestants = Math.ceil((echeance - now) / 86_400_000);
      const enAttente = d.statut === 'EN_ATTENTE';
      return {
        id: String(d._id),
        type: d.type,
        eleveId: d.eleveId,
        objet: d.objet,
        detail: d.detail,
        motif: d.motif,
        statut: d.statut,
        echeanceLegale: d.echeanceLegale,
        joursRestants,
        enRetard: enAttente && joursRestants < 0,
        urgent: enAttente && joursRestants >= 0 && joursRestants <= 7,
        traiteePar: d.traiteePar ?? null,
        traiteeLe: d.traiteeLe ?? null,
        reponse: d.reponse ?? '',
        createdAt: d.createdAt ?? null,
      };
    });

    return {
      meta: {
        format: 'DONISO-DSAR-FILE-v1',
        generatedAt: new Date().toISOString(),
        delaiLegalJours: DELAI_LEGAL_JOURS,
      },
      synthese: {
        total: items.length,
        enAttente: items.filter((i) => i.statut === 'EN_ATTENTE').length,
        enRetard: items.filter((i) => i.enRetard).length,
        urgents: items.filter((i) => i.urgent).length,
      },
      demandes: items,
    };
  }

  /**
   * Traite une demande (clôture / refus). Cloisonné : la demande doit
   * appartenir à l'école courante.
   */
  async traiter(
    id: string,
    ecoleId: string,
    statut: Exclude<StatutDemandeDsar, 'EN_ATTENTE'>,
    reponse: string,
    userId: string,
  ) {
    const demande = await this.model.findOne({
      _id: new Types.ObjectId(id),
      ecoleId: new Types.ObjectId(ecoleId),
    });
    if (!demande) throw new NotFoundException('Demande introuvable');

    demande.statut = statut;
    demande.reponse = reponse ?? '';
    demande.traiteePar = userId;
    demande.traiteeLe = new Date();
    await demande.save();

    return { id, statut: demande.statut, traiteeLe: demande.traiteeLe };
  }
}
