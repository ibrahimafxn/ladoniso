import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SuiviDossierComponent } from './suivi-dossier.component';
import { InscriptionsPubliquesApiService } from '../../core/services/inscriptions-publiques-api.service';

describe('SuiviDossierComponent', () => {
  const api = { suivi: jest.fn(), deposerPiece: jest.fn() };
  const activatedRoute = {
    snapshot: {
      paramMap: { get: () => 'ladoniso' },
      // Vide par défaut : l'écran est aussi atteint sans préremplissage, par
      // une famille sans compte qui saisit son numéro à la main.
      queryParamMap: { get: () => null },
    },
  };

  function creer() {
    const fixture = TestBed.createComponent(SuiviDossierComponent);
    return { fixture, comp: fixture.componentInstance };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [SuiviDossierComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: InscriptionsPubliquesApiService, useValue: api },
      ],
    }).compileComponents();
  });

  it('exige le numéro ET la date de naissance avant de chercher', () => {
    const { comp } = creer();

    expect(comp.peutChercher()).toBe(false);

    comp.numeroDossier.set('INS-2026-00001');
    expect(comp.peutChercher()).toBe(false);

    comp.dateNaissance.set('2023-04-12');
    expect(comp.peutChercher()).toBe(true);
  });

  it('n’appelle pas le serveur si un champ manque', () => {
    const { comp } = creer();

    comp.numeroDossier.set('INS-2026-00001');
    comp.chercher();

    expect(api.suivi).not.toHaveBeenCalled();
  });

  it('traduit le code interne en état compréhensible par la famille', () => {
    api.suivi.mockReturnValue(
      of({
        numeroDossier: 'INS-2026-00001',
        statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        motifDecision: null,
      }),
    );
    const { comp } = creer();

    comp.numeroDossier.set('INS-2026-00001');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();

    // Le code brut ne dit rien à un parent : on lui dit ce qui se passe et
    // ce qu'il lui reste à faire.
    expect(comp.etat()!.titre).toBe('Dossier accepté');
    expect(comp.etat()!.explication).toContain('règlement des frais');
    expect(comp.etat()!.ton).toBe('action');
  });

  it('affiche le motif transmis par l’école', () => {
    api.suivi.mockReturnValue(
      of({
        numeroDossier: 'INS-2026-00001',
        statut: 'PIECES_MANQUANTES',
        motifDecision: 'Extrait de naissance manquant',
      }),
    );
    const { fixture, comp } = creer();

    comp.numeroDossier.set('INS-2026-00001');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Extrait de naissance manquant');
  });

  it('reste compréhensible face à un statut inconnu', () => {
    api.suivi.mockReturnValue(
      of({ numeroDossier: 'X', statut: 'ETAT_FUTUR', motifDecision: null }),
    );
    const { comp } = creer();

    comp.numeroDossier.set('X');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();

    // Un état ajouté plus tard côté serveur ne doit pas produire une page
    // vide chez le parent.
    expect(comp.etat()!.explication).toContain('école');
  });

  it('ne révèle pas si le numéro existe quand la recherche échoue', () => {
    api.suivi.mockReturnValue(
      throwError(() => ({
        error: {
          message: 'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
        },
      })),
    );
    const { comp } = creer();

    comp.numeroDossier.set('INS-2026-99999');
    comp.dateNaissance.set('2000-01-01');
    comp.chercher();

    expect(comp.erreur()).toBe(
      'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
    );
    expect(comp.resultat()).toBeNull();
  });

  it('efface l’avancement précédent quand une nouvelle recherche échoue', () => {
    const { comp } = creer();
    api.suivi.mockReturnValue(
      of({ numeroDossier: 'INS-2026-00001', statut: 'SOUMIS', motifDecision: null }),
    );
    comp.numeroDossier.set('INS-2026-00001');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();
    expect(comp.resultat()).not.toBeNull();

    // Afficher le dossier précédent alors que la recherche vient d'échouer
    // ferait croire au parent que sa saisie a été prise en compte.
    api.suivi.mockReturnValue(throwError(() => ({ error: { message: 'Aucun dossier' } })));
    comp.numeroDossier.set('INS-2026-99999');
    comp.chercher();
    expect(comp.resultat()).toBeNull();
  });

  // ── Pièces justificatives ──────────────────────────────────────────

  const PIECES = [
    {
      id: 'p1',
      libelle: "Extrait d'acte de naissance",
      obligatoire: true,
      statut: 'ATTENDUE',
      motifRefus: 'Document illisible',
      deposes: 0,
      attendus: 1,
    },
    {
      id: 'p2',
      libelle: "Photo d'identité",
      obligatoire: true,
      statut: 'VALIDEE',
      motifRefus: null,
      deposes: 4,
      attendus: 4,
    },
  ];

  function avecPieces() {
    api.suivi.mockReturnValue(
      of({
        numeroDossier: 'INS-2026-00001',
        statut: 'PIECES_MANQUANTES',
        motifDecision: null,
        pieces: PIECES,
      }),
    );
    const { fixture, comp } = creer();
    comp.numeroDossier.set('INS-2026-00001');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();
    return { fixture, comp };
  }

  it('traduit l’état des pièces en langage famille', () => {
    const { comp } = avecPieces();

    // La première pièce est ATTENDUE avec un motif de refus : ce n'est plus
    // un premier dépôt mais un redépôt demandé à la famille.
    expect(comp.etatPiece(comp.pieces()[0]).texte).toBe('À redéposer');
    expect(comp.etatPiece(comp.pieces()[1]).texte).toBe('Validée');
    expect(comp.aDesPiecesAFournir()).toBe(true);
  });

  it('reste lisible face à un état de pièce inconnu', () => {
    const { comp } = avecPieces();
    expect(comp.etatPiece({ ...PIECES[0], statut: 'ETAT_FUTUR' } as never).texte).toBe(
      'ETAT_FUTUR',
    );
  });

  it('affiche le motif de refus, seule chose qui rend l’action réalisable', () => {
    const { fixture } = avecPieces();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Document illisible');
  });

  it('joint le couple numéro + date de naissance au dépôt d’une pièce', () => {
    api.deposerPiece.mockReturnValue(of({ message: 'Bien reçue', piece: { statut: 'DEPOSEE' } }));
    const { comp } = avecPieces();
    const fichier = new File(['x'], 'acte.jpg', { type: 'image/jpeg' });
    const champ = { files: [fichier], value: 'acte.jpg' } as unknown as HTMLInputElement;

    comp.deposer(comp.pieces()[0], { target: champ } as unknown as Event);

    expect(api.deposerPiece).toHaveBeenCalledWith(
      'ladoniso',
      'p1',
      { numeroDossier: 'INS-2026-00001', dateNaissance: '2023-04-12' },
      fichier,
    );
    // Le champ est vidé : sinon redéposer le même fichier après un refus ne
    // déclencherait aucun événement et l'écran paraîtrait cassé.
    expect(champ.value).toBe('');
  });

  it('n’affiche plus le dépôt quand la pièce est déjà reçue et le rouvre après un refus', () => {
    api.suivi.mockReturnValue(
      of({
        numeroDossier: 'INS-2026-00001',
        statut: 'EN_INSTRUCTION',
        motifDecision: null,
        pieces: [
          {
            ...PIECES[0],
            statut: 'DEPOSEE',
            motifRefus: null,
            deposes: 1,
          },
        ],
      }),
    );
    const { fixture, comp } = creer();
    comp.numeroDossier.set('INS-2026-00001');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();
    fixture.detectChanges();

    expect(comp.peutDeposerPiece(comp.pieces()[0])).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'L’envoi est verrouillé pendant la vérification',
    );
    expect(fixture.nativeElement.querySelector('.sui-piece-envoi')).toBeNull();

    const refusee = {
      ...comp.pieces()[0],
      statut: 'ATTENDUE' as const,
      motifRefus: 'Photo illisible',
    };
    expect(comp.peutDeposerPiece(refusee)).toBe(true);
    expect(comp.etatPiece(refusee).texte).toBe('À redéposer');
  });

  it('n’envoie rien quand aucun fichier n’a été choisi', () => {
    const { comp } = avecPieces();
    const champ = { files: [], value: '' } as unknown as HTMLInputElement;

    comp.deposer(comp.pieces()[0], { target: champ } as unknown as Event);

    expect(api.deposerPiece).not.toHaveBeenCalled();
  });

  it('relit l’avancement auprès du serveur après un dépôt réussi', () => {
    api.deposerPiece.mockReturnValue(of({ message: 'Bien reçue', piece: { statut: 'DEPOSEE' } }));
    const { comp } = avecPieces();
    api.suivi.mockClear();

    const fichier = new File(['x'], 'acte.jpg', { type: 'image/jpeg' });
    comp.deposer(comp.pieces()[0], {
      target: { files: [fichier], value: '' } as unknown as HTMLInputElement,
    } as unknown as Event);

    // C'est le serveur qui décide si la quantité attendue est atteinte : on
    // ne le devine pas côté client.
    expect(api.suivi).toHaveBeenCalledTimes(1);
    expect(comp.envoiEnCours()).toBeNull();
  });

  it('affiche l’erreur du serveur sans bloquer les autres pièces', () => {
    api.deposerPiece.mockReturnValue(
      throwError(() => ({ error: { message: 'Format accepté : photo ou PDF.' } })),
    );
    const { comp } = avecPieces();
    const fichier = new File(['x'], 'virus.exe', { type: 'application/x-msdownload' });

    comp.deposer(comp.pieces()[0], {
      target: { files: [fichier], value: '' } as unknown as HTMLInputElement,
    } as unknown as Event);

    expect(comp.erreurPiece()).toBe('Format accepté : photo ou PDF.');
    expect(comp.envoiEnCours()).toBeNull();
  });

  it('ne présente aucune pièce quand le serveur n’en renvoie pas', () => {
    api.suivi.mockReturnValue(of({ numeroDossier: 'X', statut: 'SOUMIS', motifDecision: null }));
    const { comp } = creer();
    comp.numeroDossier.set('X');
    comp.dateNaissance.set('2023-04-12');
    comp.chercher();

    expect(comp.pieces()).toEqual([]);
    expect(comp.aDesPiecesAFournir()).toBe(false);
  });
  /*
   * Arrivée depuis « Mon dossier » : le parent connecté a déjà le numéro et la
   * date sous les yeux. Les lui faire retaper sur un téléphone coûte des
   * abandons — et le dépôt de pièce est justement ce qu'on lui demande.
   */
  it('préremplit et cherche aussitôt quand le couple arrive par l’URL', () => {
    api.suivi.mockReturnValue(
      of({ numeroDossier: 'INS-2026-00042', statut: 'EN_INSTRUCTION', pieces: [] }),
    );
    const parLUrl: Record<string, string> = {
      numeroDossier: 'INS-2026-00042',
      dateNaissance: '2023-04-12',
    };
    activatedRoute.snapshot.queryParamMap.get = ((cle: string) => parLUrl[cle] ?? null) as never;

    try {
      const { comp } = creer();

      expect(comp.numeroDossier()).toBe('INS-2026-00042');
      expect(api.suivi).toHaveBeenCalledWith('ladoniso', 'INS-2026-00042', '2023-04-12');
    } finally {
      activatedRoute.snapshot.queryParamMap.get = (() => null) as never;
    }
  });

  it('préremplit le numéro sans chercher quand la date de naissance reste à saisir', () => {
    const parLUrl: Record<string, string> = {
      numeroDossier: 'INS-2026-00042',
    };
    activatedRoute.snapshot.queryParamMap.get = ((cle: string) => parLUrl[cle] ?? null) as never;

    try {
      const { comp } = creer();

      expect(comp.numeroDossier()).toBe('INS-2026-00042');
      expect(comp.dateNaissance()).toBe('');
      expect(comp.peutChercher()).toBe(false);
      expect(api.suivi).not.toHaveBeenCalled();
    } finally {
      activatedRoute.snapshot.queryParamMap.get = (() => null) as never;
    }
  });
});
