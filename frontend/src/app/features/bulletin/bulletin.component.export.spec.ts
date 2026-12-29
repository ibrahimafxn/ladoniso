import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { BulletinComponent } from './bulletin.component';
import { downloadBlob } from '../../shared/utils/download-blob';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { AcquisApiService } from '../../core/services/acquis-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

jest.mock('../../shared/utils/download-blob', () => ({ downloadBlob: jest.fn() }));

describe('Export du bulletin', () => {
  function setup() {
    const exportAcquisPdf = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        BulletinComponent,
        { provide: ElevesApiService, useValue: { exportAcquisPdf } },
        { provide: AuthService, useValue: { currentUser: () => null, hasRole: () => true } },
        { provide: AnneeScolaireActiveService, useValue: { fallback: () => '2026-2027' } },
        ...[ActivatedRoute, SectionsApiService, SchoolsApiService, AcquisApiService,
          PresencesApiService, AppreciationsApiService, TranslationService]
          .map(provide => ({ provide, useValue: {} })),
      ],
    });
    const page = TestBed.inject(BulletinComponent);
    const dialog = document.createElement('dialog');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
    page.eleveId.set('eleve-1');
    page.openExportModal(dialog);
    return { page, dialog, exportAcquisPdf };
  }

  beforeEach(() => { jest.clearAllMocks(); });

  it('conserve le texte sur erreur et ferme seulement après une nouvelle tentative réussie', () => {
    const { page, dialog, exportAcquisPdf } = setup();
    exportAcquisPdf.mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(of(new Blob()));
    page.modalApprec.set('Très bien');
    page.confirmExportPdf(dialog);
    expect(page.exportFailed()).toBe(true);
    expect(dialog.open).toBe(true);
    expect(page.modalApprec()).toBe('Très bien');
    expect(page.exportingPdf()).toBe(false);
    page.confirmExportPdf(dialog);
    expect(exportAcquisPdf).toHaveBeenLastCalledWith('eleve-1', '2026-2027', 'Très bien');
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(page.exportFailed()).toBe(false);
  });

  it('ignore le double clic et annule le téléchargement à la fermeture', () => {
    const { page, dialog, exportAcquisPdf } = setup();
    const response = new Subject<Blob>();
    exportAcquisPdf.mockReturnValue(response);
    page.confirmExportPdf(dialog);
    page.confirmExportPdf(dialog);
    expect(exportAcquisPdf).toHaveBeenCalledTimes(1);
    dialog.close();
    response.next(new Blob());
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(page.exportingPdf()).toBe(false);
  });
});
