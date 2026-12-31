import { LogsRollupService, RollupJour } from './logs-rollup.service';

function jour(j: string, partiel: Partial<RollupJour> = {}): RollupJour {
  return {
    jour: j,
    evenements: 0,
    echecs: 0,
    connexions: 0,
    connexionsEchouees: 0,
    parHeure: new Array<number>(24).fill(0),
    actions: [],
    modules: [],
    echecsParAction: [],
    utilisateurs: [],
    ...partiel,
  };
}

function utilisateur(
  userId: string,
  evenements: number,
  connexions: number,
  derniereActivite: string,
  roles: string[] = ['ENSEIGNANT'],
) {
  return {
    userId,
    userEmail: `${userId}@doniso.ci`,
    roles,
    evenements,
    connexions,
    derniereActivite: new Date(derniereActivite),
  };
}

const PERIODE = { from: null, to: null };

describe('LogsRollupService.fusionner', () => {
  it('somme les totaux et conserve une ligne par jour', () => {
    const stats = LogsRollupService.fusionner(
      [
        jour('2026-08-17', {
          evenements: 40,
          echecs: 2,
          connexions: 6,
          connexionsEchouees: 1,
        }),
        jour('2026-08-18', {
          evenements: 60,
          echecs: 3,
          connexions: 9,
          connexionsEchouees: 0,
        }),
      ],
      PERIODE,
    );

    expect(stats.totaux.evenements).toBe(100);
    expect(stats.totaux.echecs).toBe(5);
    expect(stats.totaux.connexions).toBe(15);
    expect(stats.totaux.connexionsEchouees).toBe(1);
    expect(stats.connexionsParJour).toEqual([
      { jour: '2026-08-17', reussies: 6, echouees: 1 },
      { jour: '2026-08-18', reussies: 9, echouees: 0 },
    ]);
  });

  it('compte les utilisateurs DISTINCTS sur la période, pas la somme des jours', () => {
    const stats = LogsRollupService.fusionner(
      [
        jour('2026-08-17', {
          utilisateurs: [
            utilisateur('u1', 10, 1, '2026-08-17T08:00:00.000Z'),
            utilisateur('u2', 5, 1, '2026-08-17T09:00:00.000Z'),
          ],
        }),
        jour('2026-08-18', {
          utilisateurs: [
            utilisateur('u1', 7, 2, '2026-08-18T14:00:00.000Z'),
            utilisateur('u3', 3, 1, '2026-08-18T10:00:00.000Z'),
          ],
        }),
      ],
      PERIODE,
    );

    // u1 apparaît les deux jours : 3 personnes distinctes, pas 4.
    expect(stats.totaux.utilisateursActifs).toBe(3);

    const u1 = stats.utilisateurs.find((u) => u.userId === 'u1')!;
    expect(u1.evenements).toBe(17);
    expect(u1.connexions).toBe(3);
    // La dernière activité est la plus récente des deux jours.
    expect(u1.derniereActivite).toBe('2026-08-18T14:00:00.000Z');
  });

  it('classe les utilisateurs sur le cumul, pas sur leur meilleur jour', () => {
    const stats = LogsRollupService.fusionner(
      [
        jour('2026-08-17', {
          utilisateurs: [
            utilisateur('regulier', 6, 1, '2026-08-17T08:00:00.000Z'),
            utilisateur('ponctuel', 9, 1, '2026-08-17T08:00:00.000Z'),
          ],
        }),
        jour('2026-08-18', {
          utilisateurs: [
            utilisateur('regulier', 6, 1, '2026-08-18T08:00:00.000Z'),
          ],
        }),
      ],
      PERIODE,
    );

    // `ponctuel` domine le 17 (9 > 6) mais `regulier` cumule 12 sur la période.
    expect(stats.utilisateurs.map((u) => u.userId)).toEqual([
      'regulier',
      'ponctuel',
    ]);
  });

  it('additionne la répartition horaire et n’expose que les heures fréquentées', () => {
    const h1 = new Array<number>(24).fill(0);
    h1[7] = 3;
    h1[12] = 1;
    const h2 = new Array<number>(24).fill(0);
    h2[7] = 2;

    const stats = LogsRollupService.fusionner(
      [
        jour('2026-08-17', { parHeure: h1 }),
        jour('2026-08-18', { parHeure: h2 }),
      ],
      PERIODE,
    );

    expect(stats.connexionsParHeure).toEqual([
      { heure: 7, count: 5 },
      { heure: 12, count: 1 },
    ]);
  });

  it('recompose la répartition CRUD depuis les actions cumulées', () => {
    const stats = LogsRollupService.fusionner(
      [
        // Un pré-agrégat figé porte toujours ses compteurs de connexion en
        // cohérence avec ses actions : la dérivation a lieu une seule fois,
        // au figeage (`mettreEnForme`), et n'est pas refaite à la fusion.
        jour('2026-08-17', {
          connexions: 5,
          actions: [
            { cle: 'READ', count: 100 },
            { cle: 'CREATE_ELEVE', count: 3 },
            { cle: 'DELETE_ELEVE', count: 1 },
            { cle: 'LOGIN', count: 5 },
          ],
        }),
        jour('2026-08-18', {
          connexionsEchouees: 2,
          actions: [
            { cle: 'READ', count: 50 },
            { cle: 'UPDATE_ELEVE', count: 4 },
            { cle: 'LOGIN_FAILED', count: 2 },
          ],
        }),
      ],
      PERIODE,
    );

    expect(stats.crud).toEqual({
      lecture: 150,
      creation: 3,
      modification: 4,
      suppression: 1,
      autre: 7,
    });
    expect(stats.totaux.connexions).toBe(5);
    expect(stats.totaux.connexionsEchouees).toBe(2);
    expect(stats.actions[0]).toEqual({ action: 'READ', count: 150 });
  });

  it('classe modules et échecs sur le cumul de la période', () => {
    const stats = LogsRollupService.fusionner(
      [
        jour('2026-08-17', {
          modules: [
            { cle: 'eleves', count: 10 },
            { cle: 'bulletins', count: 40 },
          ],
          echecsParAction: [{ cle: 'UPDATE_ELEVE', count: 1 }],
        }),
        jour('2026-08-18', {
          modules: [{ cle: 'eleves', count: 50 }],
          echecsParAction: [
            { cle: 'UPDATE_ELEVE', count: 2 },
            { cle: 'DELETE_ELEVE', count: 1 },
          ],
        }),
      ],
      PERIODE,
    );

    expect(stats.modules).toEqual([
      { module: 'eleves', count: 60 },
      { module: 'bulletins', count: 40 },
    ]);
    expect(stats.echecs).toEqual([
      { action: 'UPDATE_ELEVE', count: 3 },
      { action: 'DELETE_ELEVE', count: 1 },
    ]);
  });

  it('rend une structure vide et cohérente sans aucun pré-agrégat', () => {
    const stats = LogsRollupService.fusionner([], {
      from: '2026-08-01T00:00:00.000Z',
      to: null,
    });

    expect(stats.periode.from).toBe('2026-08-01T00:00:00.000Z');
    expect(stats.totaux).toEqual({
      evenements: 0,
      utilisateursActifs: 0,
      connexions: 0,
      connexionsEchouees: 0,
      echecs: 0,
    });
    expect(stats.connexionsParJour).toEqual([]);
    expect(stats.connexionsParHeure).toEqual([]);
    expect(stats.crud).toEqual({
      creation: 0,
      lecture: 0,
      modification: 0,
      suppression: 0,
      autre: 0,
    });
  });

  it('conserve tous les acteurs au-delà du premier groupe de 25', () => {
    const utilisateurs = Array.from({ length: 40 }, (_, i) =>
      utilisateur(`u${i}`, 100 - i, 1, '2026-08-18T08:00:00.000Z'),
    );
    const stats = LogsRollupService.fusionner(
      [jour('2026-08-18', { utilisateurs })],
      PERIODE,
    );

    expect(stats.utilisateurs).toHaveLength(40);
    // Le décompte de personnes distinctes reste exhaustif, lui.
    expect(stats.totaux.utilisateursActifs).toBe(40);
    expect(stats.utilisateurs[0].userId).toBe('u0');
  });
});

describe('LogsRollupService.jourDe', () => {
  it('rend la date au format YYYY-MM-DD', () => {
    expect(LogsRollupService.jourDe(new Date('2026-08-18T23:30:00.000Z'))).toBe(
      '2026-08-18',
    );
  });
});
