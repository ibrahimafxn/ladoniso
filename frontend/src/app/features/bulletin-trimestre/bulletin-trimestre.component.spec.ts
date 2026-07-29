import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { BulletinTrimestreComponent } from './bulletin-trimestre.component';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { EvaluationsApiService } from '../../core/services/evaluations-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { TranslationService } from '../../core/services/translation.service';

const PARENT = {
  userId: 'parent-1',
  ecoleId: 'ecole-1',
  email: 'parent@test.ci',
  prenom: 'Awa',
  nom: 'Parent',
  roles: ['PARENT'],
  mfaVerified: true,
  mfaSetupRequired: false,
};

const ENFANT: Eleve = {
  _id: 'child-a',
  ecoleId: 'ecole-1',
  prenom: 'Aminata',
  nom: 'Kone',
  dateNaissance: '2015-01-01',
  genre: 'Fille',
  sectionId: 'section-cm2',
  actif: true,
  inscritCantine: false,
  nationalite: 'CI',
};

const SECTIONS: Section[] = [
  {
    _id: 'section-cm2',
    ecoleId: 'ecole-1',
    nom: 'CM2',
    niveau: 'CM2',
    capacite: 30,
    anneeScol: '2025-2026',
    active: true,
  },
];

describe('BulletinTrimestreComponent — visibilité des sections par rôle', () => {
  let fixture: ComponentFixture<BulletinTrimestreComponent>;

  async function setup(): Promise<BulletinTrimestreComponent> {
    await TestBed.configureTestingModule({
      imports: [BulletinTrimestreComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: jest.fn().mockReturnValue(PARENT),
            hasRole: jest.fn((role: string) => role === 'PARENT'),
          },
        },
        {
          provide: ElevesApiService,
          useValue: { getEleves: jest.fn().mockReturnValue(of([ENFANT])) },
        },
        {
          provide: SectionsApiService,
          useValue: { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) },
        },
        {
          provide: EvaluationsApiService,
          useValue: { getBulletin: jest.fn().mockReturnValue(of(null)) },
        },
        {
          provide: AnneeScolaireActiveService,
          useValue: {
            fallback: jest.fn().mockReturnValue('2025-2026'),
            resolve: jest.fn().mockReturnValue(of('2025-2026')),
          },
        },
        {
          provide: TranslationService,
          useValue: { lang: jest.fn().mockReturnValue('fr'), t: (key: string) => key },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BulletinTrimestreComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it("un PARENT voit la section de son enfant, même si elle n'a pas d'enseignant assigné à son propre compte", async () => {
    const component = await setup();
    const sections = component.visibleSections();
    expect(sections.map((s) => s._id)).toContain('section-cm2');
  });

  it("un PARENT ne voit pas des sections où son enfant n'est pas inscrit", async () => {
    const component = await setup();
    const autreSection: Section = {
      _id: 'section-autre',
      ecoleId: 'ecole-1',
      nom: 'CM1',
      niveau: 'CM1',
      capacite: 30,
      anneeScol: '2025-2026',
      active: true,
    };
    component.sections.set([...SECTIONS, autreSection]);
    const ids = component.visibleSections().map((s) => s._id);
    expect(ids).toContain('section-cm2');
    expect(ids).not.toContain('section-autre');
  });
});
