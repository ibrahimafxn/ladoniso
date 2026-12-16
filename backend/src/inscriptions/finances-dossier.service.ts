import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from './campagne-inscription.schema';
import type {
  CategorieScolarite,
  DossierScolarite,
  TypeDemande,
} from './dossier-scolarite.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { FraisService } from '../frais/frais.service';
import {
  FormuleTarifaire,
  MoyenPaiementFinancier,
  NiveauLadoniso,
  NIVEAUX_LADONISO,
  PlanPaiement,
} from '../frais/tarification.types';

type Dossier = DossierScolarite & { _id: Types.ObjectId };

@Injectable()
export class FinancesDossierService {
  private readonly logger = new Logger(FinancesDossierService.name);
  constructor(
    @InjectModel(Frais.name) private readonly fraisModel: Model<FraisDocument>,
    @InjectModel(CampagneInscription.name)
    private readonly campagneModel: Model<CampagneInscriptionDocument>,
    private readonly fraisService: FraisService,
  ) {}
  private fraisInscription(
    dossier: Dossier,
    eleveId: Types.ObjectId,
    montantDu: number,
    montantPaye = 0,
  ) {
    return {
      ...this.filtreInscription(dossier, eleveId),
      dossierId: dossier._id,
      libelle:
        dossier.typeDemande === 'INSCRIPTION'
          ? 'Frais de première inscription'
          : 'Frais de réinscription',
      montantDu,
      montantPaye,
      statut:
        montantPaye >= montantDu ? 'SOLDE' : montantPaye ? 'PARTIEL' : 'IMPAYE',
    } as const;
  }

  private filtreInscription(dossier: Dossier, eleveId: Types.ObjectId) {
    return {
      ecoleId: dossier.ecoleId,
      eleveId,
      anneeScol: dossier.anneeScol,
      type: 'INSCRIPTION' as const,
    };
  }

  /** La ligne et son reçu sont écrits ensemble. Une ligne antérieure incomplète peut être réparée. */
  private async ouvrirFraisInscription(
    dossier: Dossier,
    eleveId: Types.ObjectId,
    acteur: string,
  ) {
    const versement = dossier.financier?.premierVersement;
    const verse = versement?.montant ?? 0;
    const montantDu = (await this.montantAttendu(dossier)) ?? verse;
    await this.fraisModel.db.transaction(async (session) => {
      await this.retirerFraisProvisoire(dossier, session);
      const existant = await this.fraisModel
        .findOne(this.filtreInscription(dossier, eleveId))
        .session(session)
        .exec();
      if (
        existant &&
        (existant.source === 'DOSSIER_ACCEPTATION' ||
          existant.engagementId ||
          !existant.dossierId?.equals(dossier._id))
      ) {
        throw new ConflictException(
          'Ligne de frais existante à rapprocher par la direction.',
        );
      }
      if (!existant && !montantDu && !verse) return;
      if (verse > (existant?.montantDu ?? montantDu))
        throw new ConflictException(
          'Versement supérieur aux droits à rapprocher.',
        );
      const frais =
        existant ??
        (
          await this.fraisModel.create(
            [this.fraisInscription(dossier, eleveId, montantDu, verse)],
            { session },
          )
        )[0];
      if (!versement || !verse) return;
      if (frais.montantPaye < verse)
        throw new ConflictException('Versement non imputé aux frais.');
      await this.fraisService.enregistrerPaiementInterne(
        frais,
        verse,
        this.moyenPaiementDepuisVersement(versement.moyen) ?? 'ESPECES',
        this.referencePremierVersement(dossier._id, versement.reference),
        versement.encaissePar ?? acteur,
        session,
      );
    });
  }

  async ouvrirFraisAAcceptation(dossier: Dossier): Promise<boolean> {
    try {
      const eleveId = dossier.eleveId ?? dossier.eleveReinscriptionId;
      if (!eleveId) return false;
      if (
        await this.fraisModel
          .exists(this.filtreInscription(dossier, eleveId))
          .exec()
      )
        return true;
      const montantDu = await this.montantAttendu(dossier);
      if (!montantDu) return false;
      await this.fraisModel.create({
        ...this.fraisInscription(dossier, eleveId, montantDu),
        source: 'DOSSIER_ACCEPTATION',
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `Dossier ${dossier._id} : frais provisoires non ouverts — ${String(error)}`,
      );
      return false;
    }
  }

  retirerFraisProvisoire(dossier: Dossier, session?: ClientSession) {
    return this.fraisModel
      .deleteMany(
        {
          ecoleId: dossier.ecoleId,
          dossierId: dossier._id,
          anneeScol: dossier.anneeScol,
          type: 'INSCRIPTION',
          source: 'DOSSIER_ACCEPTATION',
          montantPaye: 0,
          verrouPaiementId: null,
        },
        { session },
      )
      .exec();
  }

  async dossierAPaiementInscription(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    financier?: {
      premierVersement?: {
        montant?: number | null;
      } | null;
    } | null;
    justificatifsVersement?: unknown[] | null;
  }): Promise<boolean> {
    const versement = dossier.financier?.premierVersement;
    if (typeof versement?.montant === 'number' && versement.montant > 0) {
      return true;
    }
    if ((dossier.justificatifsVersement?.length ?? 0) > 0) return true;

    const fraisPaye = await this.fraisModel
      .exists({
        ecoleId: dossier.ecoleId,
        dossierId: dossier._id,
        type: 'INSCRIPTION',
        montantPaye: { $gt: 0 },
      })
      .exec();
    return !!fraisPaye;
  }

  private parametresEngagement(dossier: Dossier, niveauRetenu: string) {
    const planPaiement = this.planPaiementDepuisDossier(
      dossier.financier?.modePaiement,
    );
    if (!planPaiement)
      throw new BadRequestException(
        'Le mode de paiement de l’engagement financier est invalide.',
      );
    const niveauCode = this.niveauTarifaire(niveauRetenu);
    const categorie = this.categorieTarifaireDepuisNiveau(niveauCode);
    const formule = this.formuleTarifaireDepuisDossier(
      categorie,
      dossier.formuleHoraire,
    );
    if (!formule)
      throw new BadRequestException(
        `La formule "${dossier.formuleHoraire}" n'est pas tarifée pour ${categorie}. Corrigez la formule avant l'inscription.`,
      );
    return { planPaiement, niveauCode, formule };
  }

  async assertConfigurationFinanciere(dossier: Dossier, niveauRetenu: string) {
    const engagement = dossier.financier?.engagementAccepte;
    if (engagement) this.parametresEngagement(dossier, niveauRetenu);
    const tarif = await this.tarifDossier({
      ...dossier,
      niveauDemande: niveauRetenu,
    });
    if (engagement && !tarif.grillePubliee)
      throw new BadRequestException({
        code: 'GRILLE_TARIFAIRE_MANQUANTE',
        message: `Aucune grille tarifaire publiée pour ${dossier.anneeScol} au niveau ${niveauRetenu}. Publiez la grille avant d'inscrire.`,
      });
    const montant = dossier.financier?.premierVersement?.montant ?? 0;
    if (tarif.montant !== 0 && montant <= 0)
      throw new BadRequestException({
        code: 'PREMIER_VERSEMENT_REQUIS',
        message:
          'Validez un premier versement des frais d’inscription, même partiel, avant d’inscrire cet enfant.',
      });
    if (!engagement && tarif.montant !== null && montant > tarif.montant)
      throw new BadRequestException(
        'Le versement dépasse les droits du niveau choisi. Vérifiez le montant avant d’inscrire.',
      );
  }

  async synchroniserFinances(
    dossier: Dossier,
    eleveId: Types.ObjectId,
    acteur: string,
  ) {
    if (!dossier.financier?.engagementAccepte)
      return this.ouvrirFraisInscription(dossier, eleveId, acteur);
    await this.retirerFraisProvisoire(dossier);
    // Une ligne déjà payée ou verrouillée ne doit pas devenir une deuxième créance.
    if (
      await this.fraisModel
        .exists({
          ...this.filtreInscription(dossier, eleveId),
          engagementId: null,
        })
        .exec()
    )
      throw new ConflictException(
        'Frais existants à rapprocher avant de générer l’engagement.',
      );
    const versement = dossier.financier.premierVersement;
    const mode = this.moyenPaiementDepuisVersement(versement?.moyen);
    const ecoleId = String(dossier.ecoleId);
    const engagement = await this.fraisService.genererEngagementFinancier(
      ecoleId,
      acteur,
      {
        ...this.parametresEngagement(dossier, dossier.niveauDemande),
        eleveId: String(eleveId),
        anneeScol: dossier.anneeScol,
        typeDemande: dossier.typeDemande,
        dossierId: String(dossier._id),
        moyenPaiementPrefere: mode,
      },
    );
    if (!engagement?._id) throw new Error('Engagement financier non généré.');
    if (versement?.montant)
      await this.fraisService.imputerPremierVersementEngagement(
        ecoleId,
        acteur,
        String(engagement._id),
        versement.montant,
        mode ?? 'ESPECES',
        this.referencePremierVersement(dossier._id, versement.reference),
      );
  }

  private referencePremierVersement(
    dossierId: Types.ObjectId,
    reference: string | null | undefined,
  ): string {
    const suffixe = reference?.trim();
    return suffixe
      ? `PV-DOSSIER-${dossierId.toString()} / ${suffixe}`
      : `PV-DOSSIER-${dossierId.toString()}`;
  }

  private planPaiementDepuisDossier(
    modePaiement: 'mensuel' | 'trimestriel' | 'annuel' | null | undefined,
  ): PlanPaiement | null {
    const map: Record<string, PlanPaiement> = {
      mensuel: 'MENSUEL',
      trimestriel: 'TRIMESTRIEL',
      annuel: 'ANNUEL',
    };
    return modePaiement ? (map[modePaiement] ?? null) : null;
  }

  private moyenPaiementDepuisVersement(
    moyen:
      | 'especes'
      | 'mobile_money'
      | 'virement'
      | 'cheque'
      | null
      | undefined,
  ): MoyenPaiementFinancier | undefined {
    const map: Record<string, MoyenPaiementFinancier> = {
      especes: 'ESPECES',
      mobile_money: 'MOBILE_MONEY',
      virement: 'VIREMENT',
      cheque: 'CHEQUE',
    };
    return moyen ? map[moyen] : undefined;
  }

  private niveauTarifaire(niveau: string): NiveauLadoniso {
    if ((NIVEAUX_LADONISO as readonly string[]).includes(niveau)) {
      return niveau as NiveauLadoniso;
    }
    throw new BadRequestException(`Niveau non tarifable : ${niveau}`);
  }

  private categorieTarifaireDepuisNiveau(
    niveau: NiveauLadoniso,
  ): CategorieScolarite {
    if (['NIDO', 'NIDO_PLUS', 'TPS'].includes(niveau)) return 'CRECHE';
    if (['PS', 'MS', 'GS'].includes(niveau)) return 'MATERNELLE';
    return 'ELEMENTAIRE';
  }

  private formuleTarifaireDepuisDossier(
    categorie: CategorieScolarite,
    formuleHoraire: string,
  ): FormuleTarifaire | null {
    if (categorie === 'CRECHE') {
      if (formuleHoraire === 'journee_complete_sans_cantine_bebe') {
        return 'BEBE_MOINS_12_MOIS_SANS_CANTINE';
      }
      if (formuleHoraire === 'journee_complete_cantine') {
        return 'BEBE_12_MOIS_PLUS_AVEC_CANTINE';
      }
      return null;
    }
    if (formuleHoraire === 'demi_journee_sans_cantine') {
      return 'DEMI_JOURNEE_SANS_CANTINE';
    }
    if (formuleHoraire === 'journee_complete_cantine') {
      return 'JOURNEE_COMPLETE_CANTINE';
    }
    return null;
  }

  /** Priorité à la grille publiée du niveau, puis au montant de la campagne. */
  async montantAttendu(
    dossier: Parameters<FinancesDossierService['tarifDossier']>[0],
  ): Promise<number | null> {
    return (await this.tarifDossier(dossier)).montant;
  }

  async tarifDossier(dossier: {
    campagneId?: Types.ObjectId | null;
    ecoleId: Types.ObjectId;
    anneeScol: string;
    typeDemande: TypeDemande;
    niveauDemande?: string;
  }) {
    if (dossier.niveauDemande) {
      const grille = await this.fraisService.getDroitEntreeAttendu(
        dossier.ecoleId.toString(),
        dossier.anneeScol,
        dossier.niveauDemande,
        dossier.typeDemande,
      );
      if (grille) return { montant: grille.montant, grillePubliee: true };
    }
    const campagne = await this.campagneModel
      .findOne(
        dossier.campagneId
          ? { _id: dossier.campagneId, ecoleId: dossier.ecoleId }
          : { ecoleId: dossier.ecoleId, anneeScol: dossier.anneeScol },
      )
      .select('fraisInscription')
      .lean()
      .exec();
    const montant = campagne?.fraisInscription?.[dossier.typeDemande];
    return {
      montant: typeof montant === 'number' && montant > 0 ? montant : null,
      grillePubliee: false,
    };
  }
}
