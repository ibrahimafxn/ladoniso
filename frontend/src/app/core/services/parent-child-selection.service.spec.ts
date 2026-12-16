import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { Eleve } from './eleves-api.service';
import { ParentChildSelectionService } from './parent-child-selection.service';
import { ParentDossierAccessService } from './parent-dossier-access.service';
import { DossiersApiService } from './dossiers-api.service';

describe('Changement de famille', () => {
  let userId: string;
  const dossiers = jest.fn();
  beforeEach(() => {
    userId = 'p1';
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ userId, ecoleId: 's', roles: ['PARENT'] }) },
        },
        { provide: DossiersApiService, useValue: { mesDossiersFamille: dossiers } },
      ],
    });
  });

  it('valide le lien et la préférence sur la liste du compte courant', () => {
    const service = TestBed.inject(ParentChildSelectionService);
    const children = [{ _id: 'a' }, { _id: 'b' }] as Eleve[];
    service.remember('b');
    expect(service.resolve(children, 'x')).toBe('b');
    expect(service.resolve(children, 'a')).toBe('a');
    expect(service.resolve(children.slice(0, 1))).toBe('a');
    userId = 'p2';
    expect(service.resolve(children)).toBe('a');
    expect(service.resolve([])).toBe('');
  });

  it('une réponse tardive ne verrouille pas le dossier de la famille suivante', () => {
    const old = new Subject<unknown[]>();
    dossiers.mockReturnValueOnce(old).mockReturnValueOnce(of([]));
    const service = TestBed.inject(ParentDossierAccessService);
    service.refresh().subscribe();
    userId = 'p2';
    service.refresh().subscribe();
    old.next([{ id: 'd1', statut: 'REFUSE', inscrit: false }]);
    expect(service.navigationBloquee()).toBe(false);
    expect(service.dossierTerminalId()).toBeNull();
  });
});
