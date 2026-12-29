import { NIVEAU_TO_CYCLE } from '../sections/section.schema';
import { niveauVersSection } from '../sections/niveau-section';
import { categorieNiveau, NIVEAUX_INSCRIPTION } from '../common/niveaux-scolaires';
import { BadRequestException } from '@nestjs/common';
import { NIVEAUX_TARIFAIRES } from './tarification.types';
import {
  CategorieTarifaire,
  FormuleTarifaire,
  LigneEcheancierCalculee,
  NiveauTarifaire,
  PlanPaiement,
  RemiseTarifaireCalculee,
  TypeDemandeFinancier,
} from './tarification.types';

export interface GrilleTarifaireLike {
  droitsEntree: Array<{
    categorie: CategorieTarifaire;
    niveauCode: string | null;
    typeDemande: TypeDemandeFinancier;
    montant: number;
    libelle: string;
  }>;
  scolarites: Array<{
    niveauCode?: string | null;
    juinInscription?: boolean;
    categorie: CategorieTarifaire;
    formule: FormuleTarifaire;
    calendrier: 'SEPTEMBRE_JUIN' | 'OCTOBRE_JUIN';
    modes: Array<{
      planPaiement: PlanPaiement;
      echeances: Array<{
        code: string;
        libelle: string;
        montant: number;
        dateLimite: string;
        periodeDebut?: string | null;
        periodeFin?: string | null;
      }>;
    }>;
  }>;
  regles?: {
    remiseFratrie?: {
      active?: boolean;
      seuilEnfants?: number;
      montantParPlan?: Partial<Record<PlanPaiement, number>>;
    };
  };
}

export interface GenererEcheancierParams {
  anneeScol: string;
  typeDemande: TypeDemandeFinancier;
  niveauCode: string;
  formule: FormuleTarifaire;
  planPaiement: PlanPaiement;
  nombreEnfantsFoyerInscrits?: number;
  dateInscription?: Date;
}

export interface EcheancierCalcule {
  categorie: CategorieTarifaire;
  lignes: LigneEcheancierCalculee[];
  totalBrut: number;
  totalRemises: number;
  totalNet: number;
}

export function construireGrilleLadonisoMajJuin2026(anneeScol: string) {
  const start = anneeDebut(anneeScol);
  return {
    devise: 'XOF',
    droitsEntree: [
      ...droitsCreche('NIDO', 80_000, 100_000),
      ...droitsCreche('NIDO_PLUS', 80_000, 100_000),
      ...droitsCreche('TPS', 100_000, 120_000),
      ...droitsCategorie('MATERNELLE', null, 100_000, 120_000),
      ...droitsCategorie('ELEMENTAIRE', null, 180_000, 200_000),
    ],
    scolarites: [
      scolarite('CRECHE', 'BEBE_MOINS_12_MOIS_SANS_CANTINE', 'SEPTEMBRE_JUIN', {
        mensuel: 70_000,
        juin: 70_000,
        trimestres: [275_000, 205_000, 205_000],
        annuel: 670_000,
      }),
      scolarite('CRECHE', 'BEBE_12_MOIS_PLUS_AVEC_CANTINE', 'SEPTEMBRE_JUIN', {
        mensuel: 85_000,
        juin: 85_000,
        trimestres: [335_000, 250_000, 250_000],
        annuel: 820_000,
      }),
      scolarite('MATERNELLE', 'DEMI_JOURNEE_SANS_CANTINE', 'OCTOBRE_JUIN', {
        mensuel: 78_000,
        juin: 76_000,
        trimestres: [230_000, 230_000, 225_000],
        annuel: 670_000,
      }),
      scolarite('MATERNELLE', 'JOURNEE_COMPLETE_CANTINE', 'OCTOBRE_JUIN', {
        mensuel: 95_000,
        juin: 90_000,
        trimestres: [280_000, 280_000, 275_000],
        annuel: 820_000,
      }),
      scolarite('ELEMENTAIRE', 'DEMI_JOURNEE_SANS_CANTINE', 'OCTOBRE_JUIN', {
        mensuel: 89_000,
        juin: 88_000,
        trimestres: [265_000, 265_000, 260_000],
        annuel: 770_000,
      }),
      scolarite('ELEMENTAIRE', 'JOURNEE_COMPLETE_CANTINE', 'OCTOBRE_JUIN', {
        mensuel: 117_000,
        juin: 112_000,
        trimestres: [345_000, 345_000, 345_000],
        annuel: 1_020_000,
      }),
    ],
    regles: {
      remiseFratrie: {
        active: true,
        seuilEnfants: 2,
        montantParPlan: {
          MENSUEL: 5_000,
          TRIMESTRIEL: 10_000,
          ANNUEL: 20_000,
        },
      },
      penaliteRetard: {
        active: true,
        montant: 5_000,
        heureLimite: '17:30',
        toleranceMinutes: 20,
      },
      droitsEntreeNonRemboursables: true,
      scolariteDueMemeAbsence: true,
    },
    sourceDocument: {
      nom: 'GRILLE TARRIFAIRE CRECHE-MATERNELLE-ELEMENTAIRE LADONISO.docx (3).pdf',
      version: `Ladoniso MAJ juin 2026 (${anneeScol})`,
      dateMaj: new Date(Date.UTC(start, 5, 1)),
    },
  };

  function scolarite(
    categorie: CategorieTarifaire,
    formule: FormuleTarifaire,
    calendrier: 'SEPTEMBRE_JUIN' | 'OCTOBRE_JUIN',
    montants: {
      mensuel: number;
      juin: number;
      trimestres: [number, number, number];
      annuel: number;
    },
  ) {
    return {
      categorie,
      formule,
      calendrier,
      modes: [
        {
          planPaiement: 'MENSUEL' as const,
          echeances: echeancesMensuelles(start, calendrier, montants),
        },
        {
          planPaiement: 'TRIMESTRIEL' as const,
          echeances: echeancesTrimestrielles(start, calendrier, montants),
        },
        {
          planPaiement: 'ANNUEL' as const,
          echeances: [
            {
              code: 'ANNUEL',
              libelle: 'Scolarite annuelle',
              montant: montants.annuel,
              dateLimite: dateIso(
                start,
                calendrier === 'SEPTEMBRE_JUIN' ? 9 : 10,
                5,
              ),
              periodeDebut: dateIso(
                start,
                calendrier === 'SEPTEMBRE_JUIN' ? 9 : 10,
                1,
              ),
              periodeFin: dateIso(start + 1, 6, 30),
            },
          ],
        },
      ],
    };
  }
}

export function calculerEcheancierLadoniso(
  grille: GrilleTarifaireLike,
  params: GenererEcheancierParams,
): EcheancierCalcule {
  const categorie = categorieDepuisNiveau(params.niveauCode);
  validerFormulePourCategorie(categorie, params.formule);

  const droit = trouverDroitEntree(
    grille,
    categorie,
    params.niveauCode,
    params.typeDemande,
  );
  const scolarite =
    grille.scolarites.find(
      (s) =>
        s.categorie === categorie &&
        s.formule === params.formule &&
        s.niveauCode === params.niveauCode,
    ) ??
    grille.scolarites.find(
      (s) =>
        s.categorie === categorie &&
        s.formule === params.formule &&
        !s.niveauCode,
    );
  if (!scolarite) {
    throw new Error(
      `Aucune scolarite configuree pour ${categorie}/${params.formule}`,
    );
  }
  const mode = scolarite.modes.find(
    (m) => m.planPaiement === params.planPaiement,
  );
  if (!mode) {
    throw new Error(
      `Aucun echeancier ${params.planPaiement} pour ${categorie}/${params.formule}`,
    );
  }

  const lignes: LigneEcheancierCalculee[] = [
    {
      code: 'DROITS_ENTREE',
      typeFrais: 'INSCRIPTION',
      libelle: droit.libelle,
      montantBrut: droit.montant,
      remises: [],
      montantNet: droit.montant,
      dateEcheance: params.dateInscription ?? null,
      periodeDebut: null,
      periodeFin: null,
    },
    ...mode.echeances.map((echeance) => {
      const remises = remisesPourEcheance(grille, params.planPaiement, params)
        .map((r) => ({ ...r, montant: Math.min(r.montant, echeance.montant) }))
        .filter((r) => r.montant > 0);
      const totalRemise = remises.reduce((sum, r) => sum + r.montant, 0);
      const dateEcheance =
        echeance.code === 'MOIS_JUIN' && scolarite.juinInscription !== false
          ? (params.dateInscription ?? parseDate(echeance.dateLimite))
          : parseDate(echeance.dateLimite);
      return {
        code: echeance.code,
        typeFrais: 'MENSUALITE' as const,
        libelle: echeance.libelle,
        montantBrut: echeance.montant,
        remises,
        montantNet: Math.max(0, echeance.montant - totalRemise),
        dateEcheance,
        periodeDebut: parseDate(echeance.periodeDebut),
        periodeFin: parseDate(echeance.periodeFin),
      };
    }),
  ];

  const totalBrut = lignes.reduce((sum, l) => sum + l.montantBrut, 0);
  const totalRemises = lignes.reduce(
    (sum, l) => sum + l.remises.reduce((s, r) => s + r.montant, 0),
    0,
  );
  return {
    categorie,
    lignes,
    totalBrut,
    totalRemises,
    totalNet: lignes.reduce((sum, l) => sum + l.montantNet, 0),
  };
}

export function calculerDroitEntreeLadoniso(
  grille: GrilleTarifaireLike,
  params: { typeDemande: TypeDemandeFinancier; niveauCode: string },
): { categorie: CategorieTarifaire; montant: number; libelle: string } {
  const categorie = categorieDepuisNiveau(params.niveauCode);
  const droit = trouverDroitEntree(
    grille,
    categorie,
    params.niveauCode,
    params.typeDemande,
  );
  return { categorie, montant: droit.montant, libelle: droit.libelle };
}

export function niveauTarifaire(code: string): NiveauTarifaire {
  const niveau = code === 'NIDO+' ? 'NIDO_PLUS' : code;
  const valeur = NIVEAUX_TARIFAIRES.find((n) => n === niveau);
  if (!valeur) throw new BadRequestException(`Niveau non tarifable : ${code}`);
  return valeur;
}

export function categorieDepuisNiveau(niveau: string): CategorieTarifaire {
  const code = niveauTarifaire(niveau);
  const historique = NIVEAUX_INSCRIPTION.find(n => n === code);
  if (historique) return categorieNiveau(historique);
  return ({
    maternelle: 'MATERNELLE', primaire: 'ELEMENTAIRE', college: 'COLLEGE', lycee: 'LYCEE',
  } as const)[NIVEAU_TO_CYCLE[niveauVersSection(code)]];
}

function droitsCreche(
  niveauCode: NiveauTarifaire,
  reinscription: number,
  inscription: number,
) {
  return droitsCategorie('CRECHE', niveauCode, reinscription, inscription);
}

function droitsCategorie(
  categorie: CategorieTarifaire,
  niveauCode: string | null,
  reinscription: number,
  inscription: number,
) {
  const niveau = niveauCode ? `${niveauCode} ` : '';
  return [
    {
      categorie,
      niveauCode,
      typeDemande: 'REINSCRIPTION' as const,
      montant: reinscription,
      libelle:
        `Frais de reinscription ${niveau}${categorie.toLowerCase()}`.trim(),
    },
    {
      categorie,
      niveauCode,
      typeDemande: 'INSCRIPTION' as const,
      montant: inscription,
      libelle:
        `Frais de premiere inscription ${niveau}${categorie.toLowerCase()}`.trim(),
    },
  ];
}

function echeancesMensuelles(
  start: number,
  calendrier: 'SEPTEMBRE_JUIN' | 'OCTOBRE_JUIN',
  montants: { mensuel: number; juin: number },
) {
  const premierMois = calendrier === 'SEPTEMBRE_JUIN' ? 9 : 10;
  const mois = moisEntre(start, premierMois, 5);
  return [
    {
      code: 'MOIS_JUIN',
      libelle: 'Mois de juin a payer a l inscription',
      montant: montants.juin,
      dateLimite: dateIso(start, premierMois, 5),
      periodeDebut: dateIso(start + 1, 6, 1),
      periodeFin: dateIso(start + 1, 6, 30),
    },
    ...mois.map((m) => ({
      code: `M${String(m.mois).padStart(2, '0')}`,
      libelle: `Mensualite ${nomMois(m.mois)}`,
      montant: montants.mensuel,
      dateLimite: dateIso(m.annee, m.mois, 5),
      periodeDebut: dateIso(m.annee, m.mois, 1),
      periodeFin: dateIso(m.annee, m.mois, dernierJour(m.annee, m.mois)),
    })),
  ];
}

function echeancesTrimestrielles(
  start: number,
  calendrier: 'SEPTEMBRE_JUIN' | 'OCTOBRE_JUIN',
  montants: { trimestres: [number, number, number] },
) {
  // SEPTEMBRE_JUIN : 05/09, 05/12, 05/03
  // OCTOBRE_JUIN   : 05/10, 05/01, 05/04
  const debut = calendrier === 'SEPTEMBRE_JUIN' ? 9 : 10;
  const echeances = [
    ajouterMois(start, debut, 0),
    ajouterMois(start, debut, 3),
    ajouterMois(start, debut, 6),
  ];
  const fins = [
    ajouterMois(start, debut, 2),
    ajouterMois(start, debut, 5),
    { annee: start + 1, mois: 6 },
  ];

  return echeances.map((echeance, index) => ({
    code: `T${index + 1}`,
    libelle: `Trimestre ${index + 1}`,
    montant: montants.trimestres[index],
    dateLimite: dateIso(echeance.annee, echeance.mois, 5),
    periodeDebut: dateIso(echeance.annee, echeance.mois, 1),
    periodeFin: dateIso(
      fins[index].annee,
      fins[index].mois,
      dernierJour(fins[index].annee, fins[index].mois),
    ),
  }));
}

function ajouterMois(
  annee: number,
  mois: number,
  decalage: number,
): { annee: number; mois: number } {
  const zeroBased = mois - 1 + decalage;
  return {
    annee: annee + Math.floor(zeroBased / 12),
    mois: (zeroBased % 12) + 1,
  };
}

export function droitEntreePourNiveau(
  grille: Pick<GrilleTarifaireLike, 'droitsEntree'>,
  categorie: CategorieTarifaire,
  niveauCode: string | null,
  typeDemande: TypeDemandeFinancier,
) {
  return (
    grille.droitsEntree.find(
      (d) =>
        d.categorie === categorie &&
        d.typeDemande === typeDemande &&
        d.niveauCode === niveauCode,
    ) ??
    grille.droitsEntree.find(
      (d) =>
        d.categorie === categorie &&
        d.typeDemande === typeDemande &&
        !d.niveauCode,
    )
  );
}

function trouverDroitEntree(
  grille: GrilleTarifaireLike,
  categorie: CategorieTarifaire,
  niveauCode: string | null,
  typeDemande: TypeDemandeFinancier,
) {
  const droit = droitEntreePourNiveau(
    grille,
    categorie,
    niveauCode,
    typeDemande,
  );
  if (!droit) {
    throw new Error(
      `Aucun droit d entree configure pour ${categorie}/${niveauCode ?? '*'} ${typeDemande}`,
    );
  }
  return droit;
}

function remisesPourEcheance(
  grille: GrilleTarifaireLike,
  planPaiement: PlanPaiement,
  params: GenererEcheancierParams,
): RemiseTarifaireCalculee[] {
  const config = grille.regles?.remiseFratrie;
  if (!config?.active) return [];
  const seuil = config.seuilEnfants ?? 2;
  if ((params.nombreEnfantsFoyerInscrits ?? 1) < seuil) return [];
  const montant = config.montantParPlan?.[planPaiement] ?? 0;
  if (montant <= 0) return [];
  return [
    {
      type: 'FRATRIE',
      montant,
      justification: `Remise fratrie (${params.nombreEnfantsFoyerInscrits} enfants inscrits)`,
    },
  ];
}

function validerFormulePourCategorie(
  categorie: CategorieTarifaire,
  formule: FormuleTarifaire,
) {
  const autorisees: FormuleTarifaire[] = categorie === 'CRECHE'
    ? ['BEBE_MOINS_12_MOIS_SANS_CANTINE', 'BEBE_12_MOIS_PLUS_AVEC_CANTINE']
    : ['DEMI_JOURNEE_SANS_CANTINE', 'JOURNEE_COMPLETE_CANTINE'];
  if (!autorisees.includes(formule)) {
    throw new Error(`Formule ${formule} non disponible pour ${categorie}`);
  }
}

function moisEntre(start: number, premierMois: number, dernierMois: number) {
  const mois: Array<{ annee: number; mois: number }> = [];
  for (let m = premierMois; m <= 12; m++) mois.push({ annee: start, mois: m });
  for (let m = 1; m <= dernierMois; m++) {
    mois.push({ annee: start + 1, mois: m });
  }
  return mois;
}

function dateIso(annee: number, mois: number, jour: number): string {
  return `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`);
}

function anneeDebut(anneeScol: string): number {
  const match = /^(\d{4})-(\d{4})$/.exec(anneeScol);
  if (!match) {
    throw new Error(`Annee scolaire invalide: ${anneeScol}`);
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || start < 2000 || end !== start + 1) {
    throw new Error(`Annee scolaire invalide: ${anneeScol}`);
  }
  return start;
}

function dernierJour(annee: number, mois: number): number {
  return new Date(Date.UTC(annee, mois, 0)).getUTCDate();
}

function nomMois(mois: number): string {
  const noms: Record<number, string> = {
    1: 'janvier',
    2: 'fevrier',
    3: 'mars',
    4: 'avril',
    5: 'mai',
    9: 'septembre',
    10: 'octobre',
    11: 'novembre',
    12: 'decembre',
  };
  return noms[mois] ?? `mois ${mois}`;
}
