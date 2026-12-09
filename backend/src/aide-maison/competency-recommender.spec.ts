import { NiveauMaitrise } from '../acquis/acquis.schema';
import {
  AcquisLite,
  NoteMatiereLite,
  buildPrioritesPedagogiques,
  competencesPrioritaires,
  computeFiabilite,
  extraireLacunes,
  microActivitesPour,
} from './competency-recommender';

const note = (over: Partial<NoteMatiereLite>): NoteMatiereLite => ({
  matiere: 'Mathématiques',
  moyenne: 8,
  nbNotes: 3,
  notesFaibles: 2,
  tendance: 'baisse',
  ...over,
});

const acq = (over: Partial<AcquisLite>): AcquisLite => ({
  competence: 'Compter jusqu’à 20',
  domaine: 'Mathématiques',
  niveau: NiveauMaitrise.EN_COURS,
  periode: '2025-S2',
  ...over,
});

describe('competency-recommender', () => {
  describe('extraireLacunes', () => {
    it('ne garde que les compétences non acquises', () => {
      const lacunes = extraireLacunes([
        acq({ competence: 'A', niveau: NiveauMaitrise.ACQUIS }),
        acq({ competence: 'B', niveau: NiveauMaitrise.EN_COURS }),
        acq({ competence: 'C', niveau: NiveauMaitrise.NON_EVALUE }),
      ]);
      expect(lacunes.map((l) => l.competence).sort()).toEqual(['B', 'C']);
    });

    it('privilégie une évaluation explicite aux clés historiques et retire une lacune désormais acquise', () => {
      const lacunes = extraireLacunes([
        acq({
          competence: 'Lecture',
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2026-S1',
        }),
        acq({
          competence: 'Lecture',
          niveau: NiveauMaitrise.ACQUIS,
          periode: '2026-2027-T1',
        }),
      ]);
      expect(lacunes).toEqual([]);
    });

    it('déduplique par compétence en gardant la période la plus récente', () => {
      const lacunes = extraireLacunes([
        acq({
          competence: 'X',
          niveau: NiveauMaitrise.NON_EVALUE,
          periode: '2025-S1',
        }),
        acq({
          competence: 'X',
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2025-S2',
        }),
      ]);
      expect(lacunes).toHaveLength(1);
      expect(lacunes[0].niveau).toBe(NiveauMaitrise.EN_COURS);
      expect(lacunes[0].periode).toBe('2025-S2');
    });
  });

  describe('buildPrioritesPedagogiques', () => {
    it('croise lacunes et matières fragiles, trie par score et numérote', () => {
      const priorites = buildPrioritesPedagogiques(
        [
          note({
            matiere: 'Mathématiques',
            moyenne: 7,
            notesFaibles: 3,
            tendance: 'baisse',
          }),
        ],
        [
          acq({
            competence: 'Compter jusqu’à 20',
            niveau: NiveauMaitrise.EN_COURS,
          }),
          acq({
            competence: 'Lire des syllabes',
            domaine: 'Langage',
            niveau: NiveauMaitrise.NON_EVALUE,
          }),
        ],
      );
      expect(priorites.length).toBeGreaterThanOrEqual(3);
      expect(priorites[0].rang).toBe(1);
      // tri décroissant strict sur le score
      for (let i = 1; i < priorites.length; i++) {
        expect(priorites[i - 1].score).toBeGreaterThanOrEqual(
          priorites[i].score,
        );
      }
      expect(priorites.some((p) => p.type === 'competence')).toBe(true);
      expect(priorites.some((p) => p.type === 'matiere')).toBe(true);
    });

    it('renforce une compétence confirmée par une matière fragile (signal croisé)', () => {
      const priorites = buildPrioritesPedagogiques(
        [
          note({
            matiere: 'Mathématiques',
            moyenne: 9,
            notesFaibles: 2,
            tendance: 'stagnation',
          }),
        ],
        [
          acq({
            competence: 'Numération',
            domaine: 'Mathématiques',
            niveau: NiveauMaitrise.EN_COURS,
          }),
        ],
      );
      const comp = priorites.find((p) => p.type === 'competence')!;
      expect(comp.signaux).toContain('confirme_par_notes');
    });

    it('ajoute le signal assiduité quand absences/retards élevés', () => {
      const priorites = buildPrioritesPedagogiques(
        [note({ matiere: 'Lecture', moyenne: 8 })],
        [],
        { tauxAbsence: 18 },
      );
      expect(priorites[0].signaux).toContain('correle_assiduite');
    });

    it('marque la concentration quand un domaine cumule ≥ 3 lacunes', () => {
      const priorites = buildPrioritesPedagogiques(
        [],
        [
          acq({
            competence: 'c1',
            domaine: 'Langage',
            niveau: NiveauMaitrise.EN_COURS,
          }),
          acq({
            competence: 'c2',
            domaine: 'Langage',
            niveau: NiveauMaitrise.EN_COURS,
          }),
          acq({
            competence: 'c3',
            domaine: 'Langage',
            niveau: NiveauMaitrise.NON_EVALUE,
          }),
        ],
      );
      expect(
        priorites.every((p) => p.signaux.includes('concentration_domaine')),
      ).toBe(true);
    });

    it('respecte la limite de cibles', () => {
      const notes = Array.from({ length: 8 }, (_, i) =>
        note({ matiere: `M${i}`, moyenne: 5 }),
      );
      expect(buildPrioritesPedagogiques(notes, [], {}, 3)).toHaveLength(3);
    });
  });

  describe('microActivitesPour', () => {
    it('mappe par mots-clés de domaine (avec accents)', () => {
      expect(microActivitesPour('Mathématiques')[0].titre).toBe(
        'Compter le quotidien',
      );
      expect(microActivitesPour('Langage')[0].titre).toBe('Lecture partagée');
      expect(microActivitesPour('Motricité / graphisme')[0].titre).toBe(
        'Tracés guidés',
      );
    });

    it('retombe sur le catalogue par défaut pour un domaine inconnu', () => {
      const activites = microActivitesPour('Domaine exotique');
      expect(activites).toHaveLength(1);
      expect(activites[0].titre).toBe('Reprise guidée');
    });
  });

  describe('competencesPrioritaires', () => {
    it('place les en_cours avant les non_evalue et limite le nombre', () => {
      const top = competencesPrioritaires(
        [
          acq({ competence: 'NE', niveau: NiveauMaitrise.NON_EVALUE }),
          acq({ competence: 'EC', niveau: NiveauMaitrise.EN_COURS }),
        ],
        1,
      );
      expect(top).toHaveLength(1);
      expect(top[0].competence).toBe('EC');
    });
  });

  describe('computeFiabilite', () => {
    it('faible quand peu de données', () => {
      expect(computeFiabilite(1, 1, 0).niveau).toBe('faible');
    });
    it('élevée quand données suffisantes', () => {
      const f = computeFiabilite(10, 3, 10);
      expect(f.niveau).toBe('elevee');
      expect(f.score).toBe(100);
    });
    it('moyenne en zone intermédiaire', () => {
      // 25 + 20 + 3 = 48 → bande [40,70[
      expect(computeFiabilite(5, 2, 1).niveau).toBe('moyenne');
    });
  });
});
