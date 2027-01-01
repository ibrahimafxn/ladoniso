import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { of, Subject, throwError } from 'rxjs';
import { JournalComponent } from './journal.component';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { LogsApiService, StatsUsage } from '../../core/services/logs-api.service';

const ECOLE_ID = 'ecole-1';

function stats(partial: Partial<StatsUsage> = {}): StatsUsage {
  return {
    periode: { from: null, to: null },
    totaux: {
      evenements: 0,
      utilisateursActifs: 0,
      connexions: 0,
      connexionsEchouees: 0,
      echecs: 0,
    },
    connexionsParJour: [],
    connexionsParHeure: [],
    utilisateurs: [],
    crud: {
      creation: 0,
      lecture: 0,
      modification: 0,
      suppression: 0,
      autre: 0,
    },
    actions: [],
    modules: [],
    echecs: [],
    ...partial,
  };
}

describe('JournalComponent — tableau de bord d’usage', () => {
  let component: JournalComponent;
  let api: {
    getAll: jest.Mock;
    exportSchool: jest.Mock;
    getStats: jest.Mock;
  };

  beforeEach(async () => {
    api = {
      exportSchool: jest.fn(),
      getAll: jest.fn().mockReturnValue(of({ items: [], total: 0, page: 1, limit: 50, pages: 1 })),
      getStats: jest.fn().mockReturnValue(of(stats())),
    };

    await TestBed.configureTestingModule({
      imports: [JournalComponent],
      providers: [
        { provide: LogsApiService, useValue: api },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleId: ECOLE_ID }) },
        },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
        { provide: Location, useValue: { back: () => {} } },
      ],
    }).compileComponents();

    component = TestBed.createComponent(JournalComponent).componentInstance;
  });

  describe('période par défaut', () => {
    it('cadre les 30 derniers jours et interroge journal + statistiques', () => {
      component.ngOnInit();

      expect(component.from()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(component.to()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const debut = new Date(component.from()).getTime();
      const fin = new Date(component.to()).getTime();
      expect(Math.round((fin - debut) / 86_400_000)).toBe(29);
      expect(api.getAll).toHaveBeenCalled();
      expect(api.getStats).toHaveBeenCalled();
    });

    it('rend la borne de fin inclusive', () => {
      component.ngOnInit();
      const { to } = api.getStats.mock.calls[0][1];
      // Une borne brute exclurait toute la journée sélectionnée : les actions
      // du jour même n'apparaîtraient jamais.
      expect(to).toBe(`${component.to()}T23:59:59.999Z`);
    });
  });

  describe('connexions par jour', () => {
    it('empile réussies et refusées sur une échelle unique', () => {
      api.getStats.mockReturnValue(
        of(
          stats({
            connexionsParJour: [
              { jour: '2026-08-17', reussies: 8, echouees: 2 },
              { jour: '2026-08-18', reussies: 5, echouees: 0 },
            ],
          }),
        ),
      );
      component.loadStats();

      const barres = component.barresJour();
      expect(barres.map((b) => b.label)).toEqual(['17/08', '18/08']);
      // Le maximum (10 tentatives) cale l'échelle des deux séries.
      expect(barres[0].hReussies).toBe(80);
      expect(barres[0].hEchouees).toBe(20);
      expect(barres[1].hReussies).toBe(50);
      expect(barres[1].hEchouees).toBe(0);
    });
  });

  describe('répartition horaire', () => {
    it('rend les 24 créneaux, y compris les heures creuses', () => {
      api.getStats.mockReturnValue(
        of(
          stats({
            connexionsParHeure: [
              { heure: 7, count: 4 },
              { heure: 12, count: 8 },
            ],
          }),
        ),
      );
      component.loadStats();

      const barres = component.barresHeure();
      expect(barres).toHaveLength(24);
      expect(barres[0]).toEqual({ heure: 0, count: 0, hauteur: 0 });
      expect(barres[7]).toEqual({ heure: 7, count: 4, hauteur: 50 });
      expect(component.heurePointe()?.heure).toBe(12);
    });

    it('ne désigne aucun pic quand personne ne s’est connecté', () => {
      component.loadStats();
      expect(component.heurePointe()).toBeNull();
    });
  });

  describe('taux d’échec de connexion', () => {
    it('rapporte les refus au total des tentatives', () => {
      api.getStats.mockReturnValue(
        of(
          stats({
            totaux: {
              evenements: 100,
              utilisateursActifs: 4,
              connexions: 8,
              connexionsEchouees: 2,
              echecs: 2,
            },
          }),
        ),
      );
      component.loadStats();
      expect(component.tauxEchecConnexion()).toBe(20);
    });

    it('vaut 0 sans aucune tentative (pas de division par zéro)', () => {
      component.loadStats();
      expect(component.tauxEchecConnexion()).toBe(0);
    });
  });

  describe('répartition CRUD', () => {
    it('convertit les volumes en pourcentages du total', () => {
      api.getStats.mockReturnValue(
        of(
          stats({
            crud: {
              lecture: 50,
              creation: 25,
              modification: 15,
              suppression: 10,
              autre: 0,
            },
          }),
        ),
      );
      component.loadStats();

      expect(component.totalCrud()).toBe(100);
      expect(component.crudPourcent('lecture')).toBe(50);
      expect(component.crudPourcent('suppression')).toBe(10);
      expect(component.crudValeur('autre')).toBe(0);
    });
  });

  describe('filtres du journal', () => {
    it('transmet catégorie et résultat, et convertit le succès en booléen', () => {
      component.categorie.set('consultation');
      component.succes.set('false');
      component.load();

      expect(api.getAll).toHaveBeenLastCalledWith(
        ECOLE_ID,
        expect.objectContaining({ categorie: 'consultation', success: false }),
      );
    });

    it('omet le filtre de résultat quand aucun n’est choisi', () => {
      component.load();
      expect(api.getAll.mock.calls[0][1].success).toBeUndefined();
    });

    it('bascule sur le journal filtré au clic sur un utilisateur', () => {
      component.voirUtilisateur('u-42');
      expect(component.onglet()).toBe('journal');
      expect(api.getAll).toHaveBeenLastCalledWith(
        ECOLE_ID,
        expect.objectContaining({ userId: 'u-42', page: 1 }),
      );
    });

    it('revient à tous les acteurs sans perdre le filtre d’action', () => {
      component.action.set('UPDATE_UTILISATEUR');
      component.voirUtilisateur('u-42');
      component.goPage(2);
      component.voirUtilisateur('');
      expect(api.getAll.mock.calls.at(-1)![1]).toMatchObject({
        action: 'UPDATE_UTILISATEUR',
        page: 1,
        userId: undefined,
      });
    });

    it('conserve le filtre utilisateur en changeant de page', () => {
      component.voirUtilisateur('u-42');
      component.goPage(2);
      expect(api.getAll).toHaveBeenLastCalledWith(
        ECOLE_ID,
        expect.objectContaining({ userId: 'u-42', page: 2 }),
      );
    });

    it('lève le filtre utilisateur à la réinitialisation', () => {
      component.voirUtilisateur('u-42');
      component.resetFilters();
      expect(api.getAll.mock.calls.at(-1)![1].userId).toBeUndefined();
    });
  });

  describe('libellés', () => {
    it('distingue une connexion refusée d’une connexion réussie', () => {
      expect(component.badgeClass('LOGIN')).toBe('badge-login');
      expect(component.badgeClass('LOGIN_FAILED')).toBe('badge-denied');
      expect(component.badgeClass('LOGOUT')).toBe('badge-logout');
      expect(component.badgeClass('DELETE_GALERIE')).toBe('badge-delete');
      expect(component.label('LOGIN_FAILED')).toBe('Connexion refusée');
      expect(component.label('READ')).toBe('Consultation');
    });
  });
  it('exporte les filtres actifs sans pagination et permet de corriger un dépassement', () => {
    api.exportSchool.mockReturnValue(throwError(() => ({ status: 413 })));
    component.from.set('2026-09-10');
    component.to.set('2026-09-10');
    component.action.set('LOGIN_FAILED');
    component.userId.set('u1');
    component.categorie.set('standard');
    component.succes.set('false');
    component.goPage(2);
    component.total.set(75);
    component.exportCsv();
    const { page, limit, ...filters } = api.getAll.mock.calls[0][1];
    expect(page).toBe(2);
    expect(limit).toBe(50);
    expect(filters.success).toBe(false);
    expect(api.exportSchool).toHaveBeenCalledWith(ECOLE_ID, filters);
    expect(component.exportError()).toBe('journal.exportLimit');
    expect(component.exporting()).toBe(false);
  });

  it('annule un export en cours au changement de filtre', () => {
    const pending = new Subject<Blob>();
    api.exportSchool.mockReturnValue(pending);
    component.total.set(1);
    component.exportCsv();
    component.exportCsv();
    expect(api.exportSchool).toHaveBeenCalledTimes(1);
    component.resetFilters();
    expect(pending.observed).toBe(false);
    expect(component.exporting()).toBe(false);
  });

  it('bloque une période inversée et affiche les heures UTC', () => {
    component.from.set('2026-09-11');
    component.to.set('2026-09-10');
    component.applyFilters(true);
    expect(component.invalidPeriod()).toBe(true);
    expect(api.getAll).not.toHaveBeenCalled();
    expect(api.getStats).not.toHaveBeenCalled();
    expect(component.formatDate('2026-09-11T01:15:00+02:00')).toContain('23:15:00');
  });
});
