import { Location } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { of, throwError } from 'rxjs';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { WhatsappComponent } from './whatsapp.component';

describe('WhatsappComponent', () => {
  const http = { get: jest.fn() };
  const schoolsApi = { getMonEcole: jest.fn() };
  const toast = { success: jest.fn(), error: jest.fn() };

  function creer(pays: string) {
    schoolsApi.getMonEcole.mockReturnValue(
      of({
        pays,
        whatsappNumero: pays === 'Mali' ? '+223 76 00 00 00' : '+225 07 00 00 00 00',
      }),
    );
    http.get.mockReturnValue(of([]));

    TestBed.configureTestingModule({
      imports: [WhatsappComponent],
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: SchoolsApiService, useValue: schoolsApi },
        { provide: ToastService, useValue: toast },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        { provide: Location, useValue: { back: jest.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(WhatsappComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.resetTestingModule();
  });

  it('utilise +223 pour un numéro local dans une école malienne', () => {
    const component = creer('Mali');

    expect(component.paysEcole()).toBe('Mali');
    expect(component.numeroWhatsApp('76 12 34 56')).toBe('22376123456');
    expect(component.waLink('76 12 34 56', '')).toBe('https://wa.me/22376123456');
  });

  it('utilise +225 pour un numéro local dans une école ivoirienne', () => {
    const component = creer("Côte d'Ivoire");

    expect(component.paysEcole()).toBe("Côte d'Ivoire");
    expect(component.numeroWhatsApp('07 07 07 07 07')).toBe('2250707070707');
    expect(component.waLink('07 07 07 07 07', '')).toBe('https://wa.me/2250707070707');
  });

  it('ne transforme pas un numéro ivoirien local en numéro malien par heuristique', () => {
    const component = creer('Mali');

    expect(component.numeroWhatsApp('07 07 07 07 07')).toBeNull();
  });

  it('conserve un numéro international explicite pour un parent expatrié', () => {
    const component = creer('Mali');

    expect(component.numeroWhatsApp('+33 6 12 34 56 78')).toBe('33612345678');
  });

  it('encode le message dans le lien WhatsApp', () => {
    const component = creer('Mali');

    expect(component.waLink('76 12 34 56', 'Bonjour famille !')).toBe(
      'https://wa.me/22376123456?text=Bonjour%20famille%20!',
    );
  });
  it('utilise le préfixe API une seule fois et distingue une panne d’une liste vide', () => {
    const component = creer('ML');
    expect(http.get).toHaveBeenCalledWith(`${environment.apiUrl}/parents/par-section`);
    expect(component.loadError()).toBe(false);
    http.get.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.loadContacts();
    expect(component.loadError()).toBe(true);
    component.loadContacts();
    expect(component.loadError()).toBe(false);
    expect(component.numeroWhatsApp('76 12 34 56')).toBe('22376123456');
  });
});
