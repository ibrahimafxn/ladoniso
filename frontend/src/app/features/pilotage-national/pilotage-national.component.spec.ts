import { TestBed } from '@angular/core/testing';
import { NEVER } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PilotageNationalApiService } from '../../core/services/pilotage-national-api.service';
import { PilotageNationalComponent } from './pilotage-national.component';

describe('PilotageNationalComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PilotageNationalComponent],
      providers: [
        {
          provide: PilotageNationalApiService,
          useValue: {
            getSynthese: () => NEVER,
            getCarteScolaire: () => NEVER,
            getConformiteArtci: () => NEVER,
          },
        },
        {
          provide: AuthService,
          useValue: {},
        },
      ],
    }).compileComponents();
  });

  it('utilise des boutons locaux pour la navigation ministérielle', () => {
    const fixture = TestBed.createComponent(PilotageNationalComponent);
    fixture.detectChanges();

    const nav: HTMLElement = fixture.nativeElement.querySelector('.section-nav');
    const buttons = nav.querySelectorAll('button');

    expect(buttons).toHaveLength(9);
    expect(nav.querySelectorAll('a[href^="#"]')).toHaveLength(0);
  });

  it('fait défiler la page vers la section demandée', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(PilotageNationalComponent);
    const target = { scrollIntoView: jest.fn() } as unknown as HTMLElement;
    jest.spyOn(document, 'getElementById').mockReturnValue(target);

    fixture.componentInstance.scrollToSection('carte');
    // Le défilement est différé via setTimeout — on vide la file des timers.
    jest.runAllTimers();

    expect(document.getElementById).toHaveBeenCalledWith('carte');
    expect(target.scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });
    jest.useRealTimers();
  });
});
