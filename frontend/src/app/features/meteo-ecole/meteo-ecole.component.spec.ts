import { TestBed } from '@angular/core/testing';
import { MeteoEcoleComponent } from './meteo-ecole.component';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { VueEnsemble } from '../../core/services/dashboard-api.service';

/**
 * `Intl.DateTimeFormat.formatRange` insère des espaces fines insécables
 * (U+2009) autour du tiret demi-cadratin — un détail d'ICU qui peut varier
 * selon la version de Node/du moteur sans être un bug. On normalise tous les
 * espaces Unicode en espace classique avant de comparer.
 */
function normalizeSpaces(s: string | undefined): string | undefined {
  return s?.replace(/[\s\u2009\u202f]+/g, ' ');
}

/** Fixture minimale — seuls les champs lus par `meteo()` sont renseignés. */
function buildVueEnsemble(overrides: Partial<VueEnsemble> = {}): VueEnsemble {
  return {
    compteurs: { elevesActifs: 10, messagesNonLus: 0 },
    presencesAujourdhui: {
      date: '2026-07-26',
      present: 8,
      absent: 2,
      justifie: 0,
      cantine: 0,
      total: 10,
      tauxPresence: 80,
      jourFerme: false,
    },
    acquis: { periode: '2025-S2', total: 0, parNiveau: {}, tauxAcquis: 0 },
    presences7jours: [
      {
        date: '2026-07-25',
        present: 8,
        absent: 2,
        justifie: 0,
        cantine: 0,
        total: 10,
        tauxPresence: 80,
        jourFerme: false,
      },
    ],
    elevesParSection: [],
    elevesArchives: 0,
    prochainsEvenements: [],
    inscriptionsRecentes: [],
    pointageJour: { nbPointes: 0, nbPresents: 0, nbPartis: 0 },
    alertesSecurite: { avecAllergie: 0, avecTraitement: 0, sansSortieAutorisee: 0 },
    elevesSansClasse: 0,
    reinscriptionsEnAttente: 0,
    ...overrides,
  };
}

describe('MeteoEcoleComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MeteoEcoleComponent],
      providers: [{ provide: TranslationService, useValue: translationStub() }],
    }).compileComponents();
  });

  function createComponent(): MeteoEcoleComponent {
    return TestBed.createComponent(MeteoEcoleComponent).componentInstance;
  }

  it("n'affiche pas de temps pluvieux/orageux quand l'école est fermée aujourd'hui", () => {
    const comp = createComponent();
    comp.data = buildVueEnsemble({
      presencesAujourdhui: {
        date: '2026-07-26',
        present: 0,
        absent: 0,
        justifie: 0,
        cantine: 0,
        total: 0,
        tauxPresence: 0,
        jourFerme: true,
      },
    });

    const meteo = comp.meteo();

    expect(meteo?.temps).toBe('ferme');
    expect(meteo?.titre).toBe('École fermée');
    expect(meteo?.temps).not.toBe('pluie');
    expect(meteo?.temps).not.toBe('orage');
    // Anneau vide : pas de remplissage correspondant à un score caché.
    expect(comp.dashOffset()).toBe(comp.circ);
  });

  it("retombe sur la tendance 7 j. plutôt que sur 0 % pour noter la présence un jour fermé", () => {
    const comp = createComponent();
    comp.data = buildVueEnsemble({
      presencesAujourdhui: {
        date: '2026-07-26',
        present: 0,
        absent: 0,
        justifie: 0,
        cantine: 0,
        total: 0,
        tauxPresence: 0,
        jourFerme: true,
      },
      presences7jours: [
        {
          date: '2026-07-25',
          present: 9,
          absent: 1,
          justifie: 0,
          cantine: 0,
          total: 10,
          tauxPresence: 90,
          jourFerme: false,
        },
      ],
    });

    const meteo = comp.meteo();
    const presencesIndicateur = meteo?.indicateurs.find((i) => i.label === 'Présences');

    expect(presencesIndicateur?.ok).toBe(true);
    expect(presencesIndicateur?.detail).toBe("École fermée aujourd'hui — pas de présence à relever");
    expect(meteo?.score).toBeGreaterThan(0);
  });

  it('calcule un temps normal (non "ferme") un jour ouvré', () => {
    const comp = createComponent();
    comp.data = buildVueEnsemble();

    const meteo = comp.meteo();

    expect(meteo?.temps).not.toBe('ferme');
  });

  it("ne pénalise pas une fermeture prolongée (vacances > 7 j.) où toute la fenêtre 7 j. est aussi fermée", () => {
    const comp = createComponent();
    const joursFermes = Array.from({ length: 7 }, (_, i) => ({
      date: `2026-07-${19 + i}`,
      present: 0,
      absent: 0,
      justifie: 0,
      cantine: 0,
      total: 0,
      tauxPresence: 0,
      jourFerme: true,
    }));
    comp.data = buildVueEnsemble({
      presencesAujourdhui: {
        date: '2026-07-26',
        present: 0,
        absent: 0,
        justifie: 0,
        cantine: 0,
        total: 0,
        tauxPresence: 0,
        jourFerme: true,
      },
      presences7jours: joursFermes,
    });

    const meteo = comp.meteo();
    const tendanceIndicateur = meteo?.indicateurs.find((i) => i.label === 'Tendance 7 j.');

    expect(meteo?.temps).toBe('ferme');
    expect(tendanceIndicateur?.ok).toBe(true);
    expect(tendanceIndicateur?.detail).toBe('Moyenne présences : 100 %');
  });

  describe('nom et dates de la fermeture (`presencesAujourdhui.fermeture`)', () => {
    function fermetureData(fermeture: { libelle: string; dateDebut: string; dateFin: string }) {
      return buildVueEnsemble({
        presencesAujourdhui: {
          date: '2026-07-26',
          present: 0,
          absent: 0,
          justifie: 0,
          cantine: 0,
          total: 0,
          tauxPresence: 0,
          jourFerme: true,
          fermeture,
        },
      });
    }

    it('affiche le libellé en titre et condense « jour–jour mois année » quand la plage tient sur un même mois', () => {
      const comp = createComponent();
      comp.data = fermetureData({
        libelle: 'Vacances de Pâques',
        dateDebut: '2026-07-24T00:00:00.000Z',
        dateFin: '2026-07-31T00:00:00.000Z',
      });

      const meteo = comp.meteo();

      expect(meteo?.titre).toBe('Vacances de Pâques');
      expect(normalizeSpaces(meteo?.soustitre)).toBe('24–31 juillet 2026');
    });

    it("n'affiche la date qu'une fois pour une fermeture d'un seul jour", () => {
      const comp = createComponent();
      comp.data = fermetureData({
        libelle: 'Pont du 15 août',
        dateDebut: '2026-08-15T00:00:00.000Z',
        dateFin: '2026-08-15T00:00:00.000Z',
      });

      const meteo = comp.meteo();

      expect(meteo?.soustitre).toBe('15 août 2026');
    });

    it('précise le mois de début quand la plage chevauche deux mois de la même année', () => {
      const comp = createComponent();
      comp.data = fermetureData({
        libelle: 'Pont de fin juillet',
        dateDebut: '2026-07-28T00:00:00.000Z',
        dateFin: '2026-08-03T00:00:00.000Z',
      });

      const meteo = comp.meteo();

      expect(normalizeSpaces(meteo?.soustitre)).toBe('28 juillet – 3 août 2026');
    });

    it("porte l'année complète sur chaque borne quand la plage chevauche deux années", () => {
      const comp = createComponent();
      comp.data = fermetureData({
        libelle: 'Vacances de Noël',
        dateDebut: '2026-12-28T00:00:00.000Z',
        dateFin: '2027-01-04T00:00:00.000Z',
      });

      const meteo = comp.meteo();

      expect(normalizeSpaces(meteo?.soustitre)).toBe('28 décembre 2026 – 4 janvier 2027');
    });

    it('retombe sur le libellé générique si aucune fermeture détaillée n’est fournie', () => {
      const comp = createComponent();
      comp.data = buildVueEnsemble({
        presencesAujourdhui: {
          date: '2026-07-26',
          present: 0,
          absent: 0,
          justifie: 0,
          cantine: 0,
          total: 0,
          tauxPresence: 0,
          jourFerme: true,
        },
      });

      const meteo = comp.meteo();

      expect(meteo?.titre).toBe('École fermée');
    });

    it("ne casse pas le widget si `Intl.DateTimeFormat.formatRange` est indisponible (navigateurs anciens)", () => {
      // Absent de Safari < 14.1 et de certains WebView Android datés — le
      // parc mobile bas de gamme visé par l'appli peut plausiblement en
      // manquer. Le repli doit rester lisible, jamais planter.
      const original = Intl.DateTimeFormat.prototype.formatRange;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (Intl.DateTimeFormat.prototype as any).formatRange;
      try {
        const comp = createComponent();
        comp.data = fermetureData({
          libelle: 'Vacances de Pâques',
          dateDebut: '2026-07-24T00:00:00.000Z',
          dateFin: '2026-07-31T00:00:00.000Z',
        });

        expect(() => comp.meteo()).not.toThrow();
        expect(normalizeSpaces(comp.meteo()?.soustitre)).toBe(
          '24 juillet 2026 – 31 juillet 2026',
        );
      } finally {
        Intl.DateTimeFormat.prototype.formatRange = original;
      }
    });
  });
});
