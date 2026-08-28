import {
  calculerEcheancierLadoniso,
  construireGrilleLadonisoMajJuin2026,
} from './tarification-ladoniso';
import { FormuleTarifaire, NiveauLadoniso } from './tarification.types';

describe('tarification Ladoniso MAJ juin 2026', () => {
  const grille = construireGrilleLadonisoMajJuin2026('2026-2027');
  const dateInscription = new Date('2026-08-20T10:00:00.000Z');

  const cas: Array<{
    niveauCode: NiveauLadoniso;
    formule: FormuleTarifaire;
    mensuel: number;
    trimestriel: number;
    annuel: number;
  }> = [
    {
      niveauCode: 'NIDO',
      formule: 'BEBE_MOINS_12_MOIS_SANS_CANTINE',
      mensuel: 700_000,
      trimestriel: 685_000,
      annuel: 670_000,
    },
    {
      niveauCode: 'NIDO',
      formule: 'BEBE_12_MOIS_PLUS_AVEC_CANTINE',
      mensuel: 850_000,
      trimestriel: 835_000,
      annuel: 820_000,
    },
    {
      niveauCode: 'PS',
      formule: 'DEMI_JOURNEE_SANS_CANTINE',
      mensuel: 700_000,
      trimestriel: 685_000,
      annuel: 670_000,
    },
    {
      niveauCode: 'GS',
      formule: 'JOURNEE_COMPLETE_CANTINE',
      mensuel: 850_000,
      trimestriel: 835_000,
      annuel: 820_000,
    },
    {
      niveauCode: 'CM2',
      formule: 'DEMI_JOURNEE_SANS_CANTINE',
      mensuel: 800_000,
      trimestriel: 790_000,
      annuel: 770_000,
    },
    {
      niveauCode: 'CM2',
      formule: 'JOURNEE_COMPLETE_CANTINE',
      mensuel: 1_048_000,
      trimestriel: 1_035_000,
      annuel: 1_020_000,
    },
  ];

  it('restitue les totaux de scolarité de la grille sans formule dérivée', () => {
    for (const c of cas) {
      expect(totalScolarite(c.niveauCode, c.formule, 'MENSUEL')).toBe(
        c.mensuel,
      );
      expect(totalScolarite(c.niveauCode, c.formule, 'TRIMESTRIEL')).toBe(
        c.trimestriel,
      );
      expect(totalScolarite(c.niveauCode, c.formule, 'ANNUEL')).toBe(c.annuel);
    }
  });

  it('ne facture juin séparément que dans le plan mensuel', () => {
    const mensuel = calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      niveauCode: 'PS',
      formule: 'DEMI_JOURNEE_SANS_CANTINE',
      planPaiement: 'MENSUEL',
      dateInscription,
    });
    const annuel = calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      niveauCode: 'PS',
      formule: 'DEMI_JOURNEE_SANS_CANTINE',
      planPaiement: 'ANNUEL',
      dateInscription,
    });

    const lignesMensuelles = mensuel.lignes.filter(
      (ligne) => ligne.typeFrais === 'MENSUALITE',
    );

    expect(lignesMensuelles.map((ligne) => ligne.code)).toContain('MOIS_JUIN');
    expect(lignesMensuelles).toHaveLength(9);
    expect(
      annuel.lignes.filter((ligne) => ligne.code === 'MOIS_JUIN'),
    ).toHaveLength(0);
    expect(
      mensuel.lignes.find((ligne) => ligne.code === 'MOIS_JUIN')?.dateEcheance,
    ).toEqual(dateInscription);
  });

  it('aligne les échéances trimestrielles sur le calendrier de la formule', () => {
    const creche = calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      niveauCode: 'NIDO',
      formule: 'BEBE_MOINS_12_MOIS_SANS_CANTINE',
      planPaiement: 'TRIMESTRIEL',
      dateInscription,
    });
    const maternelle = calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      niveauCode: 'PS',
      formule: 'DEMI_JOURNEE_SANS_CANTINE',
      planPaiement: 'TRIMESTRIEL',
      dateInscription,
    });

    expect(
      creche.lignes
        .filter((l) => l.code.startsWith('T'))
        .map((l) => l.dateEcheance?.toISOString().slice(0, 10)),
    ).toEqual(['2026-09-05', '2026-12-05', '2027-03-05']);
    expect(
      maternelle.lignes
        .filter((l) => l.code.startsWith('T'))
        .map((l) => l.dateEcheance?.toISOString().slice(0, 10)),
    ).toEqual(['2026-10-05', '2027-01-05', '2027-04-05']);
  });

  it('applique la remise fratrie par échéance de scolarité, jamais sur les droits d’entrée', () => {
    const echeancier = calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'REINSCRIPTION',
      niveauCode: 'GS',
      formule: 'JOURNEE_COMPLETE_CANTINE',
      planPaiement: 'MENSUEL',
      nombreEnfantsFoyerInscrits: 2,
      dateInscription,
    });

    const droits = echeancier.lignes.find(
      (ligne) => ligne.code === 'DROITS_ENTREE',
    );
    const scolarite = echeancier.lignes.filter(
      (ligne) => ligne.typeFrais === 'MENSUALITE',
    );

    expect(droits?.remises).toEqual([]);
    expect(scolarite).toHaveLength(9);
    expect(
      scolarite.every((ligne) => ligne.remises[0]?.montant === 5_000),
    ).toBe(true);
    expect(echeancier.totalRemises).toBe(45_000);
  });

  it('refuse une année scolaire mal formée ou non consécutive', () => {
    expect(() => construireGrilleLadonisoMajJuin2026('2026')).toThrow(
      'Annee scolaire invalide',
    );
    expect(() => construireGrilleLadonisoMajJuin2026('2026-2029')).toThrow(
      'Annee scolaire invalide',
    );
  });

  function totalScolarite(
    niveauCode: NiveauLadoniso,
    formule: FormuleTarifaire,
    planPaiement: 'MENSUEL' | 'TRIMESTRIEL' | 'ANNUEL',
  ) {
    return calculerEcheancierLadoniso(grille, {
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      niveauCode,
      formule,
      planPaiement,
      dateInscription,
    })
      .lignes.filter((ligne) => ligne.typeFrais === 'MENSUALITE')
      .reduce((sum, ligne) => sum + ligne.montantNet, 0);
  }
});
