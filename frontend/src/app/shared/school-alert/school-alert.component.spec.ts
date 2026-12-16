import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SchoolAlertComponent } from './school-alert.component';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('SchoolAlertComponent', () => {
  let fixture: ComponentFixture<SchoolAlertComponent>;
  let http: HttpTestingController;
  const confirm = jest.fn();
  const report = { kind: 'bulletin', payload: { eleveId: 'id', periode: '2026-2027' } };
  const attendance = {
    kind: 'appel',
    payload: { sectionId: 'class', date: '2026-12-14', session: 'matin' },
  };

  beforeEach(() => {
    confirm.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [SchoolAlertComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmService, useValue: { confirm } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });
    fixture = TestBed.createComponent(SchoolAlertComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('subject', 'Classe PS');
    fixture.componentRef.setInput('request', report);
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('ne transmet rien si la direction annule ou change de contexte', async () => {
    confirm.mockResolvedValueOnce(false);
    await fixture.componentInstance.send();
    const pending = fixture.componentInstance.send();
    fixture.componentRef.setInput('request', attendance);
    await pending;
    http.expectNone(() => true);
  });

  it.each([report, attendance])(
    'confirme puis traite une seule demande pour $kind',
    async (request) => {
      fixture.componentRef.setInput('request', request);
      const pending = fixture.componentInstance.send();
      await fixture.componentInstance.send();
      expect(confirm).toHaveBeenCalledTimes(1);
      const req = http.expectOne((r) => r.url.endsWith('/notifications/' + request.kind));
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(request.payload);
      req.flush({ processed: true });
      await pending;
      expect(fixture.componentInstance.done()).toBe(true);
      await fixture.componentInstance.send();
      expect(confirm).toHaveBeenCalledTimes(1);
      fixture.componentRef.setInput('request', request.kind === 'bulletin' ? attendance : report);
      expect(fixture.componentInstance.done()).toBe(false);
    },
  );

  it('signale un appel complété entre-temps sans afficher de faux succès', async () => {
    fixture.componentRef.setInput('request', attendance);
    const pending = fixture.componentInstance.send();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/notifications/appel'))
      .flush({}, { status: 409, statusText: 'Conflict' });
    await pending;
    fixture.detectChanges();
    expect(fixture.componentInstance.done()).toBe(false);
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain(
      'déjà complet',
    );
  });
});
