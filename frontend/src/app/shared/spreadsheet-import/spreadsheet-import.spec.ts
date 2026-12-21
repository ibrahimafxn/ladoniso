import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { TokenStorageService } from '../../core/auth/token-storage.service';
import { TranslationService } from '../../core/services/translation.service';
import { SpreadsheetResult } from '../../core/services/spreadsheet-import-api';
import { SpreadsheetImport } from './spreadsheet-import';

type Row = { valide: boolean };
type Result = SpreadsheetResult<Row>;

class ImportTest extends SpreadsheetImport<Row, Result> {
  protected readonly prefix = 'importEleves' as const;
  readonly api = { analyser: jest.fn(), telechargerTemplate: jest.fn() };
}

describe('Import Excel', () => {
  const fichier = new File(['test'], 'liste.xlsx');
  const apercu: Result = {
    total: 26, valides: 25, enErreur: 1, committed: false, importes: 0,
    lignes: Array.from({ length: 26 }, (_, i) => ({ valide: i !== 25 })),
  };
  let view: ImportTest;
  let analyse: Subject<Result>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Location, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: TokenStorageService, useValue: {} },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    });
    view = TestBed.runInInjectionContext(() => new ImportTest());
    analyse = new Subject<Result>();
    view.api.analyser.mockReturnValueOnce(analyse);
    view.onFichierChoisi({ target: { files: [fichier] } } as unknown as Event);
  });

  it('conserve le fichier analysé et refuse les doubles envois', () => {
    const commit = new Subject<Result>();
    view.api.analyser.mockReturnValueOnce(commit);
    view.confirmer();
    view.analyser();
    view.analyser();
    view.recommencer();
    view.onFichierChoisi({ target: { files: [new File([], 'autre.xlsx')] } } as unknown as Event);
    analyse.next(apercu);
    analyse.complete();
    view.confirmer();
    view.confirmer();
    commit.next({ ...apercu, committed: true, importes: 25 });
    commit.complete();
    view.confirmer();
    expect(view.api.analyser.mock.calls).toEqual([[fichier, false], [fichier, true]]);
    expect(view.etape()).toBe('termine');
  });

  it('filtre avant pagination et revient à la première page', () => {
    view.analyser();
    analyse.next(apercu);
    analyse.complete();
    expect(view.lignesPage()).toEqual([{ valide: false }]);
    view.filtrer(false);
    expect(view.lignesPage()).toHaveLength(25);
    view.page.set(2);
    expect(view.lignesPage()).toHaveLength(1);
    view.filtrer(true);
    expect(view.page()).toBe(1);
    view.recommencer();
    expect(view.lignesPage()).toEqual([]);
    expect(view.fichier()).toBeNull();
  });

  it('bloque une confirmation sans ligne valide', () => {
    view.analyser();
    analyse.next({ ...apercu, total: 1, valides: 0, lignes: [{ valide: false }] });
    analyse.complete();
    view.confirmer();
    expect(view.api.analyser).toHaveBeenCalledTimes(1);
  });

  it('libère la sélection et affiche les erreurs de validation', () => {
    view.analyser();
    analyse.error({ error: { message: ['Nom', 'Classe'] } });
    expect(view.loading()).toBe(false);
    expect(view.error()).toBe('Nom · Classe');
    expect(view.etape()).toBe('choix');
  });
});
