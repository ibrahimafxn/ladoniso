import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { ConsentsComponent } from './consentements.component';
import { ConsentsApiService } from '../../core/services/consentements-api.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { RgpdApiService } from '../../core/services/rgpd-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

describe('ConsentsComponent', () => {
  const enfant = {
    _id: 'e1',
    prenom: 'Awa',
    nom: 'Coulibaly',
    genre: 'Fille',
  };

  const registre = [
    {
      type: 'DROIT_IMAGE',
      libelle: "Droit à l'image",
      statut: 'ACCORDE',
      actif: true,
      documentVersion: null,
      dateSignature: '2026-06-01T00:00:00.000Z',
      dateRetrait: null,
      motifRetrait: null,
      signataireNom: 'Mariam Traoré',
      parametres: null,
      historique: [
        { action: 'ACCORD', le: '2026-06-01', par: 'dir', documentVersion: null, motif: null },
      ],
    },
    {
      type: 'ACTIVITES_SORTIES',
      libelle: 'Activités et sorties',
      statut: 'NON_RENSEIGNE',
      actif: false,
      documentVersion: null,
      dateSignature: null,
      dateRetrait: null,
      motifRetrait: null,
      signataireNom: null,
      parametres: null,
      historique: [],
    },
    {
      type: 'REGLEMENT_INTERIEUR',
      libelle: 'Acceptation du règlement intérieur',
      statut: 'RETIRE',
      actif: false,
      documentVersion: 'juin 2026',
      dateSignature: '2026-06-01T00:00:00.000Z',
      dateRetrait: '2026-07-15T00:00:00.000Z',
      motifRetrait: null,
      signataireNom: null,
      parametres: null,
      historique: [
        {
          action: 'ACCORD',
          le: '2026-06-01',
          par: 'dir',
          documentVersion: 'juin 2026',
          motif: null,
        },
        {
          action: 'RETRAIT',
          le: '2026-07-15',
          par: 'dir',
          documentVersion: 'juin 2026',
          motif: null,
        },
      ],
    },
  ];

  const api = {
    getByEleve: jest.fn(),
    registreParEleve: jest.fn(),
    enregistrer: jest.fn(),
    retirer: jest.fn(),
  };
  const eleves = { getEleves: jest.fn() };
  const rgpd = { exportPortabilitePdf: jest.fn() };
  const auth = { currentUser: jest.fn() };

  function creer() {
    const fixture = TestBed.createComponent(ConsentsComponent);
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    auth.currentUser.mockReturnValue({ ecoleId: 'ecole1', roles: ['DIRECTEUR'] });
    eleves.getEleves.mockReturnValue(of([enfant]));
    api.getByEleve.mockReturnValue(
      of({ accord: true, dateSignature: '2026-06-01', dateRetrait: null }),
    );
    api.registreParEleve.mockReturnValue(of(registre));

    await TestBed.configureTestingModule({
      imports: [ConsentsComponent],
      providers: [
        provideRouter([]),
        { provide: ConsentsApiService, useValue: api },
        { provide: ElevesApiService, useValue: eleves },
        { provide: RgpdApiService, useValue: rgpd },
        { provide: AuthService, useValue: auth },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    }).compileComponents();
  });

  it('ne charge les sept autorisations qu’à l’ouverture d’un enfant', () => {
    const { comp } = creer();

    // Cet écran liste tous les élèves : charger sept lignes par enfant
    // d'emblée multiplierait les requêtes sans que personne ne les lise.
    expect(api.registreParEleve).not.toHaveBeenCalled();

    comp.basculerDetail('e1');
    expect(api.registreParEleve).toHaveBeenCalledWith('e1');
    expect(comp.detail()).toHaveLength(3);
  });

  it('referme le détail au second clic sans rappeler le serveur', () => {
    const { comp } = creer();

    comp.basculerDetail('e1');
    comp.basculerDetail('e1');

    expect(comp.detailOuvert()).toBeNull();
    expect(comp.detail()).toEqual([]);
    expect(api.registreParEleve).toHaveBeenCalledTimes(1);
  });

  it('distingue le refus, le retrait et l’absence de réponse', () => {
    const { comp } = creer();

    expect(comp.etat('ACCORDE').texte).toBe('Accordé');
    expect(comp.etat('REFUSE').texte).toBe('Refusé');
    expect(comp.etat('RETIRE').texte).toBe('Retiré');
    // Ne jamais afficher « non renseigné » comme un refus : ce serait
    // prêter au parent une décision qu'il n'a pas prise.
    expect(comp.etat('NON_RENSEIGNE').texte).toBe('Non renseigné');
    expect(comp.etat('NON_RENSEIGNE').ton).not.toBe(comp.etat('REFUSE').ton);
  });

  it('reste lisible face à un statut inconnu', () => {
    const { comp } = creer();
    expect(comp.etat('ETAT_FUTUR').texte).toBe('ETAT_FUTUR');
  });

  it('n’autorise l’action qu’à la direction', () => {
    auth.currentUser.mockReturnValue({ ecoleId: 'ecole1', roles: ['PARENT'] });
    const { comp } = creer();
    expect(comp.peutAgir()).toBe(false);

    auth.currentUser.mockReturnValue({ ecoleId: 'ecole1', roles: ['ADMIN'] });
    expect(creer().comp.peutAgir()).toBe(true);
  });

  it('enregistre un refus explicite, distinct d’une absence de réponse', () => {
    api.enregistrer.mockReturnValue(of({}));
    const { comp } = creer();
    comp.basculerDetail('e1');

    comp.accorder('e1', 'ACTIVITES_SORTIES', false);

    expect(api.enregistrer).toHaveBeenCalledWith({
      eleveId: 'e1',
      type: 'ACTIVITES_SORTIES',
      accord: false,
    });
    // On relit l'état plutôt que de le deviner.
    expect(api.registreParEleve).toHaveBeenCalledTimes(2);
  });

  it('retire une seule autorisation et relit l’état', () => {
    api.retirer.mockReturnValue(of({ message: 'Droit à l’image retiré.' }));
    const { comp } = creer();
    comp.basculerDetail('e1');

    comp.retirer('e1', 'DROIT_IMAGE');

    expect(api.retirer).toHaveBeenCalledWith('e1', 'DROIT_IMAGE');
    expect(comp.messageDetail()).toBe('Droit à l’image retiré.');
    expect(comp.actionEnCours()).toBeNull();
  });

  it('relaie le refus du serveur au lieu d’un message générique', () => {
    api.retirer.mockReturnValue(
      throwError(() => ({
        error: { message: 'Aucun consentement actif à retirer.' },
      })),
    );
    const { comp } = creer();
    comp.basculerDetail('e1');

    comp.retirer('e1', 'SOINS_URGENCE');

    expect(comp.messageDetail()).toBe('Aucun consentement actif à retirer.');
    expect(comp.actionEnCours()).toBeNull();
  });

  it('signale un échec de chargement sans laisser la liste dans un état trompeur', () => {
    api.registreParEleve.mockReturnValue(throwError(() => ({ error: {} })));
    const { comp } = creer();

    comp.basculerDetail('e1');

    expect(comp.detail()).toEqual([]);
    expect(comp.detailChargement()).toBe(false);
    expect(comp.messageDetail()).toContain('n’ont pas pu être chargés');
  });
  it('actualise le résumé de la fiche après retrait et affiche les décisions', () => {
    api.retirer.mockReturnValue(of({message:'Retiré'}));
    const { comp, fixture } = creer();
    comp.basculerDetail('e1');
    api.registreParEleve.mockReturnValueOnce(of([{...registre[0],actif:false,statut:'RETIRE',
      dateRetrait:'2026-07-16', historique:[...registre[0].historique,{action:'RETRAIT',le:'2026-07-16'}]}]));
    comp.retirer('e1','DROIT_IMAGE');
    fixture.detectChanges();
    expect(comp.rows()[0].consent?.dateRetrait).toBe('2026-07-16');
    expect(fixture.nativeElement.querySelectorAll('details li')).toHaveLength(2);
  });

  it('ignore le retour tardif du registre précédent', () => {
    const premier = new Subject<typeof registre>();
    api.registreParEleve.mockReturnValueOnce(premier).mockReturnValueOnce(of([registre[1]]));
    const {comp} = creer();
    comp.basculerDetail('e1');
    comp.basculerDetail('e2');
    premier.next(registre);
    expect(comp.detail()).toEqual([registre[1]]);
  });
});
