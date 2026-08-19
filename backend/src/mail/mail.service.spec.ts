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
      SMTP_FROM: 'Donisô <noreply@doniso.ci>',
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
    expect(mail.from).toBe('Donisô <noreply@doniso.ci>');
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
    expect(mail.subject).toContain('Donisô Pro');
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
    expect(mail.subject).toContain('Accès Donisô suspendu');
    expect(mail.html as string).toContain('École Suspendue');
    expect(mail.html as string).toContain('Donisô Standard');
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

  describe('lien envoyé aux familles', () => {
    function serviceAvecAppUrl(appUrl: unknown): MailService {
      const config = {
        get: jest.fn((key: string, defaultValue: unknown) => {
          const values: Record<string, unknown> = {
            SMTP_FROM: 'Donisô <noreply@doniso.ci>',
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
      expect(html).toContain('https://doniso.test/suivi-dossier/ladoniso');
      expect(html).not.toContain('localhost');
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
