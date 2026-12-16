jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

const mockSendMail = jest.fn().mockResolvedValue({});
const mockCreateTransport = jest
  .fn()
  .mockReturnValue({ sendMail: mockSendMail });
const createTransportMock = nodemailer.createTransport as jest.MockedFunction<
  typeof nodemailer.createTransport
>;
createTransportMock.mockImplementation(mockCreateTransport);

const configService: ConfigService = {
  get: jest.fn((key: string, defaultValue: unknown) => {
    const values: Record<string, unknown> = {
      SMTP_FROM: 'DONISO <noreply@doniso.ci>',
      APP_URL: 'https://doniso.test',
      SMTP_HOST: 'smtp.test.ci',
      SMTP_PORT: 587,
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
    };
    return values[key] ?? defaultValue;
  }),
} as never;

let service: MailService;

beforeEach(() => {
  jest.clearAllMocks();
  service = new MailService(configService);
});

describe('MailService', () => {
  it('instancie le transporteur SMTP avec la config', () => {
    expect(createTransportMock).toHaveBeenCalledWith({
      host: 'smtp.test.ci',
      port: 587,
      secure: false,
      auth: { user: 'user', pass: 'pass' },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
  });

  it('envoie une invitation de configuration avec le bon type d’établissement', async () => {
    await service.sendSetupInvitation({
      to: 'admin@example.ci',
      nomEcole: 'École Demo',
      setupToken: 'token-123',
      typeEtablissement: 'maternelle_primaire',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.from).toBe('DONISO <noreply@doniso.ci>');
    expect(mail.to).toBe('admin@example.ci');
    expect(mail.subject as string).toContain('École Demo');
    expect(mail.html as string).toContain('maternelle et primaire');
    expect(mail.html as string).toContain('setup-compte?token=token-123');
  });

  it('envoie un email de bienvenue avec le lien de connexion', async () => {
    await service.sendWelcome({
      to: 'user@example.ci',
      prenom: 'Fatou',
      nomEcole: 'Collège Test',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('Collège Test');
    expect(mail.html as string).toContain('Bonjour Fatou');
    expect(mail.html as string).toContain('https://doniso.test/connexion');
  });

  it("envoie l'invitation parent avec le lien public de création de compte", async () => {
    await service.sendParentInvitation({
      to: 'parent@example.ci',
      nomEcole: 'École Demo',
      invitationUrl: 'https://app.doniso.ci/invitation/ecole-demo?token=tok',
      firstName: 'Awa',
      lastName: 'Diallo',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.to).toBe('parent@example.ci');
    expect(mail.subject as string).toContain('École Demo');
    expect(mail.html as string).toContain('Créer mon espace parent');
    expect(mail.html as string).toContain(
      'https://app.doniso.ci/invitation/ecole-demo?token=tok',
    );
  });

  it('envoie une confirmation de paiement avec la date formattée FR-CI', async () => {
    const dateFin = new Date('2026-06-30T00:00:00Z');
    const dateFinStr = dateFin.toLocaleDateString('fr-CI');

    await service.sendPaiementConfirme({
      to: 'finance@example.ci',
      nomEcole: 'Lycée Demo',
      plan: 'Pro',
      montant: 150000,
      dateFin,
      numeroFacture: 'FAC-2026-001',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('DONISO Pro');
    expect(mail.html as string).toContain('Lycée Demo');
    expect(mail.html as string).toContain(dateFinStr);
    expect(mail.html as string).toContain('FAC-2026-001');
  });

  it('envoie un email de suspension d’abonnement', async () => {
    await service.sendAbonnementSuspendu({
      to: 'suspendu@example.ci',
      nomEcole: 'École Suspendue',
      plan: 'Standard',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('Accès DONISO suspendu');
    expect(mail.html as string).toContain('École Suspendue');
    expect(mail.html as string).toContain('DONISO Standard');
  });

  it('envoie une alerte d’expiration d’abonnement avec pluriel correct', async () => {
    await service.sendExpirationAbonnement({
      to: 'alerte@example.ci',
      nomEcole: 'École Alerte',
      joursRestants: 2,
      plan: 'Premium',
      dateFin: new Date('2026-07-15T00:00:00Z'),
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('expire dans 2 jours');
    expect(mail.html as string).toContain('2&nbsp;jours');
  });

  it('envoie un avertissement d’expiration où sendMail peut échouer sans lancer', async () => {
    mockSendMail.mockRejectedValueOnce(new Error('SMTP failed'));
    const errorSpy = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation();

    await expect(
      service.sendExpirationWarning({
        to: 'warn@example.ci',
        nomEcole: 'École Avertissement',
        joursRestants: 1,
      }),
    ).resolves.toBeUndefined();

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Échec email expiration à warn@example.ci:'),
    );
  });

  // ── Emails de changement d'état du dossier ─────────────────────────

  it('envoie un email de dossier en instruction', async () => {
    await service.sendDossierEnInstruction({
      to: 'parent@example.ci',
      enfant: 'Awa Diallo',
      numeroDossier: 'INS-2026-00042',
      nomEcole: 'LadoniS\u00f4',
      slug: 'ladoniso',
      logoUrl: null,
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('INS-2026-00042');
    expect(mail.html as string).toContain('Awa Diallo');
    expect(mail.html as string).toContain('en cours');
    expect(mail.html as string).toContain('suivi-dossier/ladoniso');
    expect(mail.html as string).not.toContain('assets/icons/doniso-logo.jpg');
    expect(mail.html as string).toContain('LadoniSô');
    expect(mail.from).toEqual({
      name: 'LadoniSô',
      address: 'noreply@doniso.ci',
    });
  });

  it('utilise le logo configuré de l’école dans ses courriels', async () => {
    await service.sendDossierEnInstruction({
      to: 'parent@example.ci',
      enfant: 'Awa',
      numeroDossier: 'INS-42',
      nomEcole: 'École A',
      slug: 'ecole-a',
      logoUrl: 'https://cdn.test/ecole-a.webp',
    });
    const mail = mockSendMail.mock.calls[0][0];
    expect(mail.html).toContain('https://cdn.test/ecole-a.webp');
    expect(mail.html).not.toContain('assets/icons/doniso-logo.jpg');
  });

  it('envoie un email de liste d\u2019attente avec motif', async () => {
    await service.sendDossierListeAttente({
      to: 'parent@example.ci',
      enfant: 'Moussa Kon\u00e9',
      numeroDossier: 'INS-2026-00043',
      nomEcole: 'LadoniS\u00f4',
      slug: 'ladoniso',
      motif: 'Section compl\u00e8te, d\u00e9sistement possible.',
      logoUrl: null,
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('INS-2026-00043');
    expect(mail.html as string).toContain('liste');
    expect(mail.html as string).toContain('Section compl');
    expect(mail.html as string).toContain('suivi-dossier/ladoniso');
  });

  it('envoie un email d\u2019annulation avec motif', async () => {
    await service.sendDossierAnnule({
      to: 'parent@example.ci',
      enfant: 'Awa Diallo',
      numeroDossier: 'INS-2026-00042',
      nomEcole: 'LadoniS\u00f4',
      motif: 'Famille a d\u00e9m\u00e9nag\u00e9.',
      logoUrl: null,
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject).toContain('INS-2026-00042');
    expect(mail.html as string).toContain('annul');
    expect(mail.html as string).toContain('Famille a d');
    // Pas de bouton de suivi : l'annulation est terminale.
    expect(mail.html as string).not.toContain('suivi-dossier');
  });

  it('envoie un email d\u2019annulation sans motif', async () => {
    await service.sendDossierAnnule({
      to: 'parent@example.ci',
      enfant: 'Awa Diallo',
      numeroDossier: 'INS-2026-00042',
      nomEcole: 'LadoniS\u00f4',
      motif: null,
      logoUrl: null,
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const html = (mockSendMail.mock.calls[0][0] as Record<string, unknown>)
      .html as string;
    expect(html).not.toContain('Motif');
  });

  it('envoie un email d\u2019inscription confirm\u00e9e avec section', async () => {
    await service.sendDossierInscrit({
      to: 'parent@example.ci',
      enfant: 'Awa Diallo',
      numeroDossier: 'INS-2026-00042',
      nomEcole: 'LadoniS\u00f4',
      slug: 'ladoniso',
      sectionNom: 'Moyenne Section A',
      logoUrl: null,
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0] as Record<string, unknown>;
    expect(mail.subject as string).toContain('Awa Diallo');
    expect(mail.subject as string).toContain('LadoniS');
    expect(mail.html as string).toContain('Moyenne Section A');
    expect(mail.html as string).toContain('confirm');
    // Bouton espace parent, pas suivi de dossier.
    expect(mail.html as string).toContain('audience=family');
  });

  describe('lien envoy\u00e9 aux familles', () => {
    function serviceAvecAppUrl(appUrl: unknown): MailService {
      const config = {
        get: jest.fn((key: string, defaultValue: unknown) => {
          const values: Record<string, unknown> = {
            SMTP_FROM: 'DONISO <noreply@doniso.ci>',
            APP_URL: appUrl,
            SMTP_HOST: 'smtp.test.ci',
            SMTP_PORT: 587,
            SMTP_USER: 'user',
            SMTP_PASS: 'pass',
          };
          return values[key] ?? defaultValue;
        }),
      } as never;
      return new MailService(config);
    }

    const dossier = {
      to: 'famille@example.ci',
      enfant: 'Awa Diallo',
      numeroDossier: 'INS-2026-00042',
      nomEcole: 'LadoniSô',
      slug: 'ladoniso',
      logoUrl: null,
    };

    it("pointe sur l'adresse publique quand elle est configurée", async () => {
      await serviceAvecAppUrl('https://doniso.test/').sendDossierAccepte(
        dossier,
      );

      const html = mockSendMail.mock.calls[0][0].html as string;
      expect(html).toContain(
        'https://doniso.test/suivi-dossier/ladoniso?numeroDossier=INS-2026-00042',
      );
      expect(html).not.toContain('localhost');
    });

    it('préremplit seulement le numéro de dossier dans le lien de suivi', async () => {
      await serviceAvecAppUrl(
        'https://doniso.test',
      ).sendDossierPiecesManquantes({
        ...dossier,
        manquantes: ['Carnet de vaccination'],
        motif: null,
      });

      const html = mockSendMail.mock.calls[0][0].html as string;
      expect(html).toContain('numeroDossier=INS-2026-00042');
      expect(html).not.toContain('dateNaissance=');
    });

    it('refuse l’envoi en production plutôt qu’un lien localhost', async () => {
      const avant = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        // Un courriel parti ne se rattrape pas : mieux vaut un échec tracé
        // sur le dossier qu'un lien mort diffusé à toutes les familles.
        await expect(
          serviceAvecAppUrl(undefined).sendDossierAccepte(dossier),
        ).rejects.toThrow(/APP_URL/);
        expect(mockSendMail).not.toHaveBeenCalled();
      } finally {
        process.env.NODE_ENV = avant;
      }
    });

    it('refuse aussi une APP_URL restée sur localhost', async () => {
      const avant = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        await expect(
          serviceAvecAppUrl('http://localhost:4200').sendDossierAccepte(
            dossier,
          ),
        ).rejects.toThrow(/APP_URL/);
      } finally {
        process.env.NODE_ENV = avant;
      }
    });

    it('laisse travailler en local hors production', async () => {
      await expect(
        serviceAvecAppUrl(undefined).sendDossierAccepte(dossier),
      ).resolves.toBeUndefined();
      expect(mockSendMail).toHaveBeenCalledTimes(1);
    });
  });
});

describe('MailService — disponibilité production', () => {
  it('laisse démarrer le serveur si le SMTP ne répond pas, sans envoyer de message', async () => {
    const verify = jest.fn().mockRejectedValue(new Error('SMTP indisponible'));
    mockCreateTransport.mockReturnValueOnce({
      sendMail: mockSendMail,
      verify,
    } as never);
    const config = {
      get: (name: string, fallback?: unknown) =>
        name === 'NODE_ENV' ? 'production' : configService.get(name, fallback),
    };
    const mail = new MailService(config as never);
    await expect(mail.onModuleInit()).resolves.toBeUndefined();
    expect(mail.deliveryStatus().available).toBe(false);
    expect(mockSendMail).not.toHaveBeenCalled();
  });
});

describe('MailService — erreur SMTP et rétablissement', () => {
  it('respecte un contrôle strict explicitement demandé', async () => {
    mockCreateTransport.mockReturnValueOnce({
      sendMail: mockSendMail,
      verify: jest.fn().mockRejectedValue({ code: 'EAUTH', responseCode: 525 }),
    } as never);
    const mail = new MailService({
      get: (name: string, fallback?: unknown) =>
        name === 'NODE_ENV'
          ? 'production'
          : name === 'SMTP_REQUIRE_ON_STARTUP'
            ? 'true'
            : configService.get(name, fallback),
    } as never);
    await expect(mail.onModuleInit()).rejects.toThrow(
      'SMTP_REQUIRE_ON_STARTUP=true',
    );
    expect(mail.deliveryStatus().error).toBe('BREVO_IP_NON_AUTORISEE');
  });
  it('signale un envoi refusé puis reconnaît le rétablissement sans redémarrage', async () => {
    mockSendMail.mockRejectedValueOnce({ code: 'EAUTH', responseCode: 535 });
    const message = {
      to: 'parent@example.invalid',
      nomEcole: 'École',
      invitationUrl: 'https://doniso.test/link',
    };
    await expect(service.sendParentInvitation(message)).rejects.toThrow(
      'Courriel non envoyé',
    );
    expect(service.deliveryStatus().available).toBe(false);
    mockSendMail.mockResolvedValueOnce({});
    await service.sendParentInvitation(message);
    expect(service.deliveryStatus().available).toBe(true);
    expect(service.deliveryStatus().error).toBeNull();
  });
});

describe('Courriels de campagne', () => {
  it('garde le bon destinataire et n’impose aucune création de compte en réinscription', async () => {
    await service.sendCampaignInvitation({
      to: 'parent@example.invalid',
      nomEcole: 'École <script>',
      anneeScol: '2027-2028',
      typesDemande: ['REINSCRIPTION'],
      accessUrl: 'https://doniso.test/login/ecole',
      familyUrl: 'https://doniso.test/login/ecole',
      accountExists: true,
    });
    const message = mockSendMail.mock.calls[0][0];
    expect(message.to).toBe('parent@example.invalid');
    expect(message.subject).toBe('Réinscriptions 2027-2028 — École <script>');
    expect(message.html).not.toContain('<script>');
    expect(message.html).not.toContain('Créer mon espace parent');
    expect(message.html).toContain('Vos identifiants restent inchangés');
  });
});

describe('Identité de l’école dans les invitations familles', () => {
  it.each(['invitation', 'campagne'])(
    'affiche le nom et le logo de l’école : %s',
    async (type) => {
      const commun = {
        to: 'parent@test.ci',
        nomEcole: 'École <A>',
        logoUrl: 'https://cdn.test/a.png',
      };
      if (type === 'invitation') {
        await service.sendParentInvitation({
          ...commun,
          invitationUrl: 'https://app.test/invitation',
        });
      } else {
        await service.sendCampaignInvitation({
          ...commun,
          anneeScol: '2027-2028',
          typesDemande: ['INSCRIPTION'],
          accessUrl: 'https://app.test/acces',
          familyUrl: 'https://app.test/login',
          accountExists: false,
        });
      }
      const mail = mockSendMail.mock.calls[0][0];
      expect(mail.from).toEqual({
        name: 'École <A>',
        address: 'noreply@doniso.ci',
      });
      expect(mail.html).toContain('https://cdn.test/a.png');
      expect(mail.html).toContain('École &lt;A&gt;');
      expect(mail.html).not.toContain('DONISO');
      expect(mail.html).not.toContain('doniso-logo');
      expect(mail.subject).not.toContain('DONISO');
    },
  );
});
