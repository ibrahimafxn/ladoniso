import {
  scorerEleve,
  SignauxEleve,
  SEUIL_RISQUE_ELEVE,
  SEUIL_RISQUE_SURVEILLE,
} from './ews-scorer';

/** Élève « sain » : assidu, bons résultats, à jour, sans vulnérabilité. */
function signauxSains(): SignauxEleve {
  return {
    eleveId: 'E1',
    nom: 'Élève Modèle',
    cycle: 'college',
    sessionsTotal: 120,
    sessionsAbsent: 2,
    sessionsTotalRecent: 20,
    sessionsAbsentRecent: 0,
    sessionsCantine: 30,
    sessionsCantineRecent: 5,
    nbNotes: 8,
    nbNotesRecent: 2,
    moyenneGenerale: 14,
    moyenneReference: 14,
    moyenneRecente: 14,
    nbFraisImpayes: 0,
    vulnerabilites: [],
    risqueDeclare: 'aucun',
  };
}

describe('scorerEleve (EWS — US-IA-11)', () => {
  it('classe un élève assidu et performant en risque "aucun"', () => {
    const r = scorerEleve(signauxSains());
    expect(r.niveauRisque).toBe('aucun');
    expect(r.score).toBeLessThan(SEUIL_RISQUE_SURVEILLE);
  });

  it('cumule les signaux en un score élevé et explicable', () => {
    const r = scorerEleve({
      ...signauxSains(),
      sessionsAbsent: 48, // 40 % → contribution absence maximale
      moyenneGenerale: 6,
      moyenneRecente: 6,
      nbFraisImpayes: 2,
      vulnerabilites: ['Orphelin partiel'],
    });
    expect(r.niveauRisque).toBe('eleve');
    expect(r.score).toBeGreaterThanOrEqual(SEUIL_RISQUE_ELEVE);
    // Chaque point du score est rattaché à un facteur (explicabilité).
    const somme = r.facteurs.reduce((s, f) => s + f.contribution, 0);
    expect(Math.min(100, somme)).toBe(r.score);
    expect(r.facteurs.map((f) => f.code)).toEqual(
      expect.arrayContaining([
        'ABSENTEISME',
        'NOTES_FAIBLES',
        'IMPAYES',
        'VULNERABILITE',
      ]),
    );
  });

  it('détecte une aggravation récente de l’absentéisme', () => {
    const r = scorerEleve({
      ...signauxSains(),
      sessionsAbsent: 10, // 2 absences avant la fenêtre récente
      sessionsTotalRecent: 20,
      sessionsAbsentRecent: 8, // 40 % récent → hausse marquée
    });
    expect(r.facteurs.map((f) => f.code)).toContain('ABSENTEISME_HAUSSE');
  });

  it('signale une chute des résultats même si la moyenne reste correcte', () => {
    const r = scorerEleve({
      ...signauxSains(),
      moyenneGenerale: 13,
      moyenneReference: 13,
      moyenneRecente: 9, // chute de 4 points
    });
    expect(r.facteurs.map((f) => f.code)).toContain('CHUTE_NOTES');
  });

  it('reste déterministe et borné à 100', () => {
    const signaux: SignauxEleve = {
      ...signauxSains(),
      sessionsAbsent: 120,
      sessionsAbsentRecent: 20,
      moyenneGenerale: 0,
      moyenneRecente: 0,
      nbFraisImpayes: 10,
      vulnerabilites: ['Handicap', 'Déplacé interne', 'Orphelin total'],
    };
    const a = scorerEleve(signaux);
    const b = scorerEleve(signaux);
    expect(a.score).toBe(b.score);
    expect(a.score).toBe(100);
    expect(a.niveauRisque).toBe('eleve');
  });

  it('ignore les signaux notes/présence absents (données insuffisantes)', () => {
    const r = scorerEleve({
      ...signauxSains(),
      sessionsTotal: 0,
      sessionsAbsent: 0,
      sessionsTotalRecent: 0,
      sessionsAbsentRecent: 0,
      sessionsCantine: 0,
      sessionsCantineRecent: 0,
      nbNotes: 0,
      nbNotesRecent: 0,
      moyenneGenerale: null,
      moyenneReference: null,
      moyenneRecente: null,
    });
    expect(r.facteurs.find((f) => f.code === 'ABSENTEISME')).toBeUndefined();
    expect(r.facteurs.find((f) => f.code === 'NOTES_FAIBLES')).toBeUndefined();
    expect(r.score).toBe(0);
    expect(r.niveauRisque).toBe('indetermine');
    expect(r.qualiteDonnees).toBe('insuffisante');
  });

  it('reprend un signalement humain dans le score et le niveau de risque', () => {
    const r = scorerEleve({
      ...signauxSains(),
      risqueDeclare: 'surveille',
    });

    expect(r.niveauRisque).toBe('surveille');
    expect(r.facteurs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'SIGNALEMENT_HUMAIN',
          contribution: 35,
        }),
      ]),
    );
  });

  it('détecte une baisse significative de fréquentation cantine', () => {
    const r = scorerEleve({
      ...signauxSains(),
      sessionsTotal: 120,
      sessionsTotalRecent: 20,
      sessionsCantine: 32,
      sessionsCantineRecent: 2,
    });

    expect(r.facteurs.map((f) => f.code)).toContain('CANTINE_BAISSE');
  });

  it('qualifie de partielles les données sans notes hors maternelle', () => {
    const r = scorerEleve({
      ...signauxSains(),
      nbNotes: 0,
      nbNotesRecent: 0,
      moyenneGenerale: null,
      moyenneReference: null,
      moyenneRecente: null,
    });

    expect(r.qualiteDonnees).toBe('partielle');
    expect(r.donneesManquantes).toContain('évaluations suffisantes');
  });
});
