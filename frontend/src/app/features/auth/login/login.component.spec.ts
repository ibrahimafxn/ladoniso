import { InscriptionsPubliquesApiService } from '../../../core/services/inscriptions-publiques-api.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { NEVER, of, throwError, Subject } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/auth/auth.service';
import { PwaBrandingService } from '../../../core/services/pwa-branding.service';
import { SchoolsApiService } from '../../../core/services/schools-api.service';
import { UserJourneyService } from '../../../core/services/user-journey.service';
import { TranslationService } from '../../../core/services/translation.service';
import { translationStub } from '../../../../testing/translation-stub';

describe('LoginComponent', () => {
  let authService: { login: jest.Mock; hasRole: jest.Mock; currentUser: jest.Mock };
  let router: Router;
  let activatedRoute: {
    queryParamMap: Subject<ParamMap>;
    paramMap: Subject<ParamMap>;
    snapshot: { queryParamMap: { get: jest.Mock }; paramMap: { get: jest.Mock } };
  };

  beforeEach(async () => {
    authService = {
      login: jest.fn(),
      hasRole: jest.fn().mockReturnValue(false),
      currentUser: jest.fn().mockReturnValue({ roles: ['DIRECTEUR'] }),
    };
    activatedRoute = {
      queryParamMap: new Subject<ParamMap>(),
      paramMap: new Subject<ParamMap>(),
      snapshot: {
        queryParamMap: {
          get: jest.fn().mockReturnValue(null),
        },
        paramMap: {
          get: jest.fn().mockReturnValue(null),
        },
      },
    };
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: LoginComponent },
          { path: 'eleves', component: LoginComponent },
          { path: 'institutionnel', component: LoginComponent },
        ]),
        {
          provide: InscriptionsPubliquesApiService,
          useValue: { campagne: jest.fn().mockReturnValue(NEVER) },
        },
        { provide: AuthService, useValue: authService },
        { provide: TranslationService, useValue: translationStub() },
        { provide: ActivatedRoute, useValue: activatedRoute },
        {
          provide: SchoolsApiService,
          useValue: {
            getPublicLoginBranding: jest.fn().mockReturnValue(of(null)),
            getPublicLoginBrandingBySlug: jest.fn().mockReturnValue(of(null)),
          },
        },
        {
          provide: PwaBrandingService,
          useValue: {
            rememberSchoolContext: jest.fn(),
            applySchoolBranding: jest.fn(),
            isStandaloneApp: jest.fn().mockReturnValue(false),
            hasInstalledPwaForSchool: jest.fn().mockReturnValue(false),
            markPwaInstalledForSchool: jest.fn(),
            isLadonisoSchool: jest.fn().mockReturnValue(false),
            isJinSchool: jest.fn().mockReturnValue(false),
            isHillsViewSchool: jest.fn().mockReturnValue(false),
            logoUrlFor: jest.fn().mockReturnValue(null),
            loginVisualUrlFor: jest.fn().mockReturnValue(null),
            getCachedLoginBranding: jest.fn().mockReturnValue(null),
            cacheLoginBranding: jest.fn(),
          },
        },
        {
          provide: UserJourneyService,
          useValue: {
            homeRouteFor: jest.fn((roles: string[]) =>
              roles.includes('DRH') ? '/institutionnel' : '/dashboard',
            ),
            canonicalHomeRouteFor: jest.fn((user: { roles: string[] }) =>
              user.roles.includes('DRH') ? '/ministere/institutionnel' : '/dashboard',
            ),
          },
        },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
  });

  it('revient à la direction quand le paramètre disparaît sur la même école', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );
    const comp = TestBed.createComponent(LoginComponent).componentInstance;
    activatedRoute.queryParamMap.next(convertToParamMap({ audience: 'family' }));
    expect(comp.audience()).toBe('family');
    comp.password.set('test');
    activatedRoute.queryParamMap.next(convertToParamMap({}));
    expect(comp.audience()).toBe('institution');
    expect(comp.password()).toBe('');
  });

  it('abandonne le lien de retour lors d’un changement volontaire d’espace', () => {
    const nav = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const comp = TestBed.createComponent(LoginComponent).componentInstance;
    activatedRoute.queryParamMap.next(
      convertToParamMap({ audience: 'family', returnUrl: '/mon-dossier' }),
    );
    comp.setAudience('institution');
    expect(nav).toHaveBeenCalledWith([], {
      relativeTo: activatedRoute,
      queryParams: {},
      queryParamsHandling: 'replace',
    });
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('active automatiquement la variante familles via ?audience=family', () => {
    activatedRoute.snapshot.queryParamMap.get.mockReturnValue('family');

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    expect(comp.audience()).toBe('family');
    expect(comp.audienceIsFamily()).toBe(true);
  });

  it("affiche l'invitation d'installation PWA sur le login familles", () => {
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'audience' ? 'family' : null,
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain("Installer l'application DONISO");
    expect(text).toContain("Si le bouton d'installation n'apparaît pas");
    expect(text).toContain('Connexion famille');
    expect(text).not.toContain('Équipe école');
  });

  it("n'affiche pas l'invitation PWA sur le login équipe école", () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Connexion équipe école');
    expect(text).not.toContain('Parents et élèves');
    expect(text).not.toContain("Installer l'application DONISO");
  });

  it("déclenche le prompt d'installation PWA quand le navigateur le permet", async () => {
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'audience' ? 'family' : null,
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );
    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;
    const prompt = jest.fn().mockResolvedValue(undefined);
    const installEvent = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted'; platform: string }>;
    };
    installEvent.prompt = prompt;
    installEvent.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

    window.dispatchEvent(installEvent);

    expect(comp.canInstallPwa()).toBe(true);
    await comp.installPwa();

    expect(prompt).toHaveBeenCalled();
    expect(comp.pwaInstalled()).toBe(true);
  });

  it("retire le bloc d'installation quand le PWA vient d'être installé", () => {
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'audience' ? 'family' : null,
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );
    const pwaBranding = TestBed.inject(PwaBrandingService) as unknown as {
      markPwaInstalledForSchool: jest.Mock;
    };

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain(
      "Installer l'application DONISO",
    );

    window.dispatchEvent(new Event('appinstalled'));
    fixture.detectChanges();

    expect(pwaBranding.markPwaInstalledForSchool).toHaveBeenCalledWith('school-1', null);
    expect((fixture.nativeElement as HTMLElement).textContent ?? '').not.toContain(
      "Installer l'application DONISO",
    );
  });

  it("retire le bloc d'installation quand le parent confirme l'installation manuelle", () => {
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'audience' ? 'family' : null,
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'slug' ? 'ladoniso' : null,
    );
    const pwaBranding = TestBed.inject(PwaBrandingService) as unknown as {
      markPwaInstalledForSchool: jest.Mock;
    };

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain(
      "J'ai installé l'application",
    );

    fixture.componentInstance.confirmPwaInstalled();
    fixture.detectChanges();

    expect(pwaBranding.markPwaInstalledForSchool).toHaveBeenCalledWith(null, 'ladoniso');
    expect((fixture.nativeElement as HTMLElement).textContent ?? '').not.toContain(
      "Installer l'application DONISO",
    );
  });

  it('active le mode login école via :schoolId', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    expect(comp['schoolId']()).toBe('school-1');
    expect(comp.isSchoolLogin()).toBe(true);
  });

  it("ne soumet pas un login école par slug tant que l'école n'est pas résolue", () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'slug' ? 'ladoniso' : null,
    );

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('parent@ladoniso.demo');
    comp.password.set('pass');
    comp.onSubmit();

    expect(authService.login).not.toHaveBeenCalled();
    expect(comp.error()).toBe(
      'Le portail école est encore en préparation. Réessayez dans quelques secondes.',
    );
  });

  it("réutilise l'identifiant école du branding en cache pour le login par slug", () => {
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'audience' ? 'family' : null,
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'slug' ? 'ladoniso' : null,
    );
    const schoolsApi = TestBed.inject(SchoolsApiService) as unknown as {
      getPublicLoginBrandingBySlug: jest.Mock;
    };
    schoolsApi.getPublicLoginBrandingBySlug.mockReturnValue(NEVER);
    const pwaBranding = TestBed.inject(PwaBrandingService) as unknown as {
      getCachedLoginBranding: jest.Mock;
    };
    pwaBranding.getCachedLoginBranding.mockReturnValue({
      _id: 'school-ladoniso',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    });
    authService.login.mockReturnValue(of({}));

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('parent@ladoniso.demo');
    comp.password.set('pass');
    comp.onSubmit();

    expect(authService.login).toHaveBeenCalledWith('parent@ladoniso.demo', 'pass', {
      portal: 'ecole',
      schoolId: 'school-ladoniso',
      audience: 'family',
    });
  });

  it('onSubmit ne fait rien si email ou mot de passe vide', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('');
    comp.password.set('');
    comp.onSubmit();

    expect(authService.login).not.toHaveBeenCalled();
  });

  it('onSubmit appelle login et navigue vers le parcours directeur en cas de succès', async () => {
    authService.login.mockReturnValue(of({}));
    authService.currentUser.mockReturnValue({ roles: ['DIRECTEUR'] });
    const navigateSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('test@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    expect(authService.login).toHaveBeenCalledWith('test@test.com', 'pass', {
      portal: 'ministere',
    });
    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith('/dashboard');
  });

  it('redirige vers la vérification MFA quand le token de login ne l’est pas encore', async () => {
    authService.login.mockReturnValue(of({}));
    authService.currentUser.mockReturnValue({
      roles: ['DIRECTEUR'],
      mfaRequired: true,
      mfaVerified: false,
      mfaSetupRequired: false,
    });
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('direction@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith(['/securite/mfa'], {
      queryParams: { returnUrl: '/dashboard' },
      replaceUrl: true,
    });
  });

  it('redirige vers le changement de mot de passe obligatoire quand mustChangePassword est vrai', async () => {
    authService.login.mockReturnValue(of({}));
    authService.currentUser.mockReturnValue({
      roles: ['ENSEIGNANT'],
      mustChangePassword: true,
      mfaVerified: true,
      mfaSetupRequired: false,
    });
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('enseignant@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith(['/securite/mot-de-passe'], {
      queryParams: { returnUrl: '/dashboard' },
      replaceUrl: true,
    });
  });

  it('chaîne le changement de mot de passe puis le MFA quand les deux sont requis', async () => {
    authService.login.mockReturnValue(of({}));
    authService.currentUser.mockReturnValue({
      roles: ['ENSEIGNANT'],
      mustChangePassword: true,
      mfaRequired: true,
      mfaVerified: false,
      mfaSetupRequired: true,
    });
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('enseignant@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith(['/securite/mot-de-passe'], {
      queryParams: { returnUrl: `/securite/mfa?returnUrl=${encodeURIComponent('/dashboard')}` },
      replaceUrl: true,
    });
  });

  it('redirige une direction centrale vers le portail institutionnel', async () => {
    authService.login.mockReturnValue(of({}));
    authService.currentUser.mockReturnValue({ roles: ['DRH'] });
    const navigateSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('desps@doniso.demo');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    // URL canonique directe (plus de rebond par le filet `**`).
    expect(navigateSpy).toHaveBeenCalledWith('/ministere/institutionnel');
  });

  /**
   * Fidélisation des liens : un parent ouvre une notification push vers un
   * message précis alors qu'il n'est pas connecté. authGuard l'a dérouté vers
   * /login en mémorisant la cible ; après connexion il doit atterrir SUR le
   * message, pas sur un tableau de bord générique.
   */
  it('rejoue le lien profond (returnUrl) après connexion', async () => {
    authService.login.mockReturnValue(of({}));
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((cle: string) =>
      cle === 'returnUrl' ? '/ecole-a/logiciel/messages/42' : null,
    );
    const navigateSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;
    comp.email.set('parent@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith('/ecole-a/logiciel/messages/42');
  });

  it("IGNORE un returnUrl pointant hors du domaine (open redirect) et retombe sur l'accueil", async () => {
    authService.login.mockReturnValue(of({}));
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((cle: string) =>
      cle === 'returnUrl' ? 'https://evil.example/phishing' : null,
    );
    const navigateSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;
    comp.email.set('test@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith('/dashboard');
    expect(navigateSpy).not.toHaveBeenCalledWith('https://evil.example/phishing');
  });

  it('onSubmit envoie le contexte équipe école sur le portail école', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );
    authService.login.mockReturnValue(of({}));

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('direction@test.com');
    comp.password.set('pass');
    comp.setAudience('institution');
    comp.onSubmit();

    expect(authService.login).toHaveBeenCalledWith('direction@test.com', 'pass', {
      portal: 'ecole',
      schoolId: 'school-1',
      audience: 'institution',
    });
  });

  it('onSubmit envoie le contexte famille sur le portail école', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'schoolId' ? 'school-1' : null,
    );
    authService.login.mockReturnValue(of({}));

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    activatedRoute.queryParamMap.next(convertToParamMap({ audience: 'family' }));
    comp.email.set('parent@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    expect(authService.login).toHaveBeenCalledWith('parent@test.com', 'pass', {
      portal: 'ecole',
      schoolId: 'school-1',
      audience: 'family',
    });
  });

  it("onSubmit affiche une erreur en cas d'échec", () => {
    authService.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            statusText: 'Unauthorized',
            error: { message: 'Identifiants invalides' },
          }),
      ),
    );

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('test@test.com');
    comp.password.set('wrong');
    comp.onSubmit();

    expect(comp.error()).toBe('Identifiants invalides. Veuillez réessayer.');
    expect(comp.loading()).toBe(false);
  });

  it('onSubmit affiche une erreur réseau si le backend est inaccessible', () => {
    authService.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 0,
            statusText: 'Unknown Error',
          }),
      ),
    );

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('test@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    expect(comp.error()).toBe(
      "Impossible de joindre le backend. Vérifie la connexion ou l'URL de l'API.",
    );
    expect(comp.loading()).toBe(false);
  });

  it('onSubmit gère aussi les objets erreur non typés', () => {
    authService.login.mockReturnValue(
      throwError(() => ({
        status: 502,
        statusText: 'Bad Gateway',
        message: 'Gateway unavailable',
      })),
    );

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('test@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    expect(comp.error()).toBe('Gateway unavailable');
    expect(comp.loading()).toBe(false);
  });

  it('onSubmit affiche un fallback explicite pour une erreur opaque', () => {
    authService.login.mockReturnValue(throwError(() => ({})));

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.email.set('test@test.com');
    comp.password.set('pass');
    comp.onSubmit();

    expect(comp.error()).toBe('Erreur lors de la connexion: erreur inattendue.');
    expect(comp.loading()).toBe(false);
  });

  it('affiche la campagne du portail famille et la retire au changement d’école', () => {
    const api = TestBed.inject(InscriptionsPubliquesApiService);
    (api.campagne as jest.Mock).mockReturnValueOnce(
      of({
        slug: 'ecole-a',
        anneeScol: '2031-2032',
        typesDemandeOuverts: ['INSCRIPTION'],
        niveauxOuverts: ['CE1'],
      }),
    );
    activatedRoute.snapshot.paramMap.get.mockImplementation((k) =>
      k === 'slug' ? 'ecole-a' : null,
    );
    activatedRoute.snapshot.queryParamMap.get.mockReturnValue('family');
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.campagneInscription()?.anneeScol).toBe('2031-2032');
    activatedRoute.paramMap.next(convertToParamMap({ slug: 'ecole-a' }));
    activatedRoute.paramMap.next(convertToParamMap({ slug: 'ecole-b' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.campagneInscription()).toBeNull();
    expect(api.campagne).toHaveBeenLastCalledWith('ecole-b');
  });

  describe('modale invitation parent', () => {
    it('ouvre et ferme la modale d’invitation', () => {
      const fixture = TestBed.createComponent(LoginComponent);
      const comp = fixture.componentInstance;

      comp.ouvrirModalInvitation();
      expect(comp.invitationModalOuverte()).toBe(true);

      comp.fermerModalInvitation();
      expect(comp.invitationModalOuverte()).toBe(false);
    });

    it('signale une erreur si le champ de code d’invitation est vide', () => {
      const fixture = TestBed.createComponent(LoginComponent);
      const comp = fixture.componentInstance;

      comp.ouvrirModalInvitation();
      comp.invitationCode.set('');
      comp.activerInvitation();

      expect(comp.invitationErreur()).toBe('Veuillez saisir votre code ou lien d’invitation.');
    });

    it('extrait le token et navigue vers /invitation/:slug avec queryParams', () => {
      const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
      activatedRoute.snapshot.paramMap.get.mockImplementation((k: string) =>
        k === 'slug' ? 'ladoniso' : null,
      );

      const fixture = TestBed.createComponent(LoginComponent);
      const comp = fixture.componentInstance;

      comp.ouvrirModalInvitation();
      comp.invitationCode.set('http://localhost:4200/invitation/ladoniso?token=tok-abc-123');
      comp.activerInvitation();

      expect(navigateSpy).toHaveBeenCalledWith(['/invitation', 'ladoniso'], {
        queryParams: { token: 'tok-abc-123' },
      });
      expect(comp.invitationModalOuverte()).toBe(false);
    });

    it('configure returnUrl vers l’inscription lors de la connexion avec compte existant', () => {
      const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
      activatedRoute.snapshot.paramMap.get.mockImplementation((k: string) =>
        k === 'slug' ? 'ladoniso' : null,
      );

      const fixture = TestBed.createComponent(LoginComponent);
      const comp = fixture.componentInstance;

      comp.ouvrirModalInvitation();
      comp.seConnecterPourInscription();

      expect(navigateSpy).toHaveBeenCalledWith([], {
        relativeTo: activatedRoute,
        queryParams: { audience: 'family', returnUrl: '/ladoniso/logiciel/inscription' },
        queryParamsHandling: 'merge',
      });
      expect(comp.invitationModalOuverte()).toBe(false);
    });
  });
});
