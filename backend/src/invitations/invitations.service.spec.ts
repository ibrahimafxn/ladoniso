import { UploadService } from '../upload/upload.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvitationsService } from './invitations.service';
import { ParentInvitation } from './parent-invitation.schema';
import { User } from '../auth/user.schema';
import { School } from '../schools/school.schema';
import { CampagneInscription } from '../inscriptions/campagne-inscription.schema';
import { AuthService } from '../auth/auth.service';
import { Role } from '../common/enums/roles.enum';
import { MailService } from '../mail/mail.service';
import { CryptoService } from '../crypto/crypto.service';

describe('InvitationsService', () => {
  let service: InvitationsService;

  const mockInvitationModel = {
    findOne: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
    find: jest.fn(),
  };

  const mockUserModel = {
    findOne: jest.fn(),
    create: jest.fn(),
  };

  const mockSchoolModel = {
    findById: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
  };

  /** Campagne ouverte de l'école : elle donne l'année du message et du code. */
  const mockCampagneModel = {
    findOne: jest.fn(),
  };

  /** APP_URL vue par le service ; surchargée dans les tests de lien public. */
  let appUrl: string | undefined;
  const mockConfig = {
    get: jest.fn((cle: string) => (cle === 'APP_URL' ? appUrl : undefined)),
  };

  const mockAuthService = {
    login: jest.fn(),
  };

  const mockMailService = {
    sendParentInvitation: jest.fn(),
    sendCampaignInvitation: jest.fn(),
    deliveryStatus: jest
      .fn()
      .mockReturnValue({ available: true, error: null, checkedAt: null }),
  };

  const mockCryptoService = {
    encryptIfPresent: jest.fn((value?: string | null) =>
      value ? `encrypted:${value}` : null,
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    appUrl = 'https://app.doniso.ci';
    mockSchoolModel.exists.mockResolvedValue(null);
    mockMailService.sendParentInvitation.mockResolvedValue(undefined);
    mockCampagneModel.findOne.mockReturnValue({
      sort: () => ({
        lean: () => ({ exec: async () => ({ anneeScol: '2026-2027' }) }),
      }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: UploadService,
          useValue: {
            getSignedUrl: jest.fn(
              async (path: string) => `https://cdn.test/${path}`,
            ),
          },
        },
        InvitationsService,
        {
          provide: getModelToken(ParentInvitation.name),
          useValue: mockInvitationModel,
        },
        {
          provide: getModelToken(User.name),
          useValue: mockUserModel,
        },
        {
          provide: getModelToken(School.name),
          useValue: mockSchoolModel,
        },
        {
          provide: getModelToken(CampagneInscription.name),
          useValue: mockCampagneModel,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: ConfigService,
          useValue: mockConfig,
        },
        {
          provide: MailService,
          useValue: mockMailService,
        },
        {
          provide: CryptoService,
          useValue: mockCryptoService,
        },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
  });

  it('crée une invitation avec token et URL valides', async () => {
    const schoolId = new Types.ObjectId().toString();
    mockInvitationModel.findOne.mockResolvedValue(null);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ecole-test',
        nom: 'École Test',
        logoMinioPath: 'ecoles/test/logo.png',
      }),
    });
    mockInvitationModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'tok123',
      email: 'parent@example.com',
      status: 'PENDING',
    });
    mockMailService.sendParentInvitation.mockResolvedValue(undefined);

    const res = await service.createInvitation(
      schoolId,
      'parent@example.com',
      'Awa',
      'Diallo',
      'admin@ecole.ci',
    );

    expect(res.invitationUrl).toContain('/invitation/ecole-test?token=');
    expect(res.token).toBeDefined();
    expect(res.emailSent).toBe(true);
    expect(mockInvitationModel.create).toHaveBeenCalled();
    expect(mockMailService.sendParentInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'parent@example.com',
        nomEcole: 'École Test',
        logoUrl: 'https://cdn.test/ecoles/test/logo.png',
        invitationUrl: res.invitationUrl,
      }),
    );
  });

  it("trace l'échec d'envoi e-mail sans perdre le lien d'invitation", async () => {
    const schoolId = new Types.ObjectId().toString();
    mockInvitationModel.findOne.mockResolvedValue(null);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ecole-test',
        nom: 'École Test',
      }),
    });
    mockInvitationModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'tok123',
      email: 'parent@example.com',
      status: 'PENDING',
    });
    mockMailService.sendParentInvitation.mockRejectedValue(
      new Error('SMTP down'),
    );

    const res = await service.createInvitation(schoolId, 'parent@example.com');

    expect(res.emailSent).toBe(false);
    expect(res.invitationUrl).toContain('/invitation/ecole-test?token=');
  });

  it('valide un token actif et retourne l’école associée', async () => {
    const schoolId = new Types.ObjectId();
    const fakeInvitation = {
      _id: new Types.ObjectId(),
      token: 'valid-tok',
      schoolId,
      email: 'parent@example.com',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 100000),
      save: jest.fn(),
    };
    mockInvitationModel.findOne.mockResolvedValue(fakeInvitation);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ecole-a',
        nom: 'École A',
        pays: 'ML',
      }),
    });

    const res = await service.validateToken('valid-tok');

    expect(res.invitation.email).toBe('parent@example.com');
    expect(res.schoolSlug).toBe('ecole-a');
    expect(res.schoolName).toBe('École A');
  });

  it('rejette un token expiré', async () => {
    const fakeInvitation = {
      token: 'expired-tok',
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 100000),
      save: jest.fn(),
    };
    mockInvitationModel.findOne.mockResolvedValue(fakeInvitation);

    await expect(service.validateToken('expired-tok')).rejects.toThrow(
      BadRequestException,
    );
    expect(fakeInvitation.status).toBe('EXPIRED');
    expect(fakeInvitation.save).toHaveBeenCalled();
  });

  it('accepte une invitation, crée le compte PARENT et génère la session', async () => {
    const schoolId = new Types.ObjectId();
    const fakeInvitation = {
      _id: new Types.ObjectId(),
      token: 'valid-tok',
      schoolId,
      email: 'parent@example.com',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 100000),
      save: jest.fn(),
    };
    mockInvitationModel.findOne.mockResolvedValue(fakeInvitation);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ _id: schoolId, slug: 'ecole-a', nom: 'École A' }),
    });
    mockUserModel.findOne.mockResolvedValue(null);
    mockUserModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      email: 'parent@example.com',
      roles: [Role.PARENT],
    });
    mockAuthService.login.mockResolvedValue({
      access_token: 'jwt-access',
      refresh_token: 'jwt-refresh',
      expires_in: 3600,
    });

    const res = await service.acceptInvitation(
      'valid-tok',
      undefined,
      'Awa',
      'Diallo',
      'parent@example.com',
      '+223 76 00 00 00',
      'SuperSecretPass123',
      {
        qualite: 'mere',
        telephone: '+223 76 00 00 00',
        autoriteParentale: true,
      },
    );

    expect(res.success).toBe(true);
    expect(res.access_token).toBe('jwt-access');
    expect(fakeInvitation.status).toBe('ACCEPTED');
    expect(fakeInvitation.save).toHaveBeenCalled();
    expect(mockUserModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'parent@example.com',
        telephone: '+22376000000',
        roles: [Role.PARENT],
        ecoleId: schoolId.toString(),
      }),
    );
  });

  it("refuse un indicatif incohérent avec le pays de l'école", async () => {
    const schoolId = new Types.ObjectId();
    mockInvitationModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'valid-tok',
      schoolId,
      email: 'parent@example.com',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 100000),
      save: jest.fn(),
    });
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ladoniso',
        nom: 'Ladoniso',
        pays: 'ML',
      }),
    });

    await expect(
      service.acceptInvitation(
        'valid-tok',
        undefined,
        'Awa',
        'Diallo',
        'parent@example.com',
        '+225 07 00 00 00 00',
        'SuperSecretPass123',
        {
          qualite: 'mere',
          telephone: '+225 07 00 00 00 00',
          autoriteParentale: true,
        },
      ),
    ).rejects.toThrow('indicatif +223');

    expect(mockUserModel.create).not.toHaveBeenCalled();
  });

  it('refuse la création du compte parent sans indicatif téléphonique', async () => {
    const schoolId = new Types.ObjectId();
    mockInvitationModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'valid-tok',
      schoolId,
      email: 'parent@example.com',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 100000),
      save: jest.fn(),
    });
    mockSchoolModel.findById.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ _id: schoolId, slug: 'ecole-a', nom: 'École A' }),
    });

    await expect(
      service.acceptInvitation(
        'valid-tok',
        undefined,
        'Awa',
        'Diallo',
        'parent@example.com',
        '0700000000',
        'SuperSecretPass123',
        {
          qualite: 'mere',
          telephone: '0700000000',
          autoriteParentale: true,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockUserModel.create).not.toHaveBeenCalled();
  });

  it('crée ou retourne un code groupe WhatsApp pour l’école', async () => {
    const schoolId = new Types.ObjectId().toString();
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ladoniso',
        nom: 'LadoniSô',
      }),
    });
    mockInvitationModel.findOne.mockResolvedValue(null);
    mockInvitationModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'tok-grp',
      code: 'LADONISO-2026',
      isGroupCode: true,
      status: 'PENDING',
    });

    const res = await service.getOrCreateGroupCode(schoolId);

    expect(res.code).toBe('LADONISO-2026');
    expect(res.invitationUrl).toContain(
      '/invitation/ladoniso?code=LADONISO-2026',
    );
    expect(res.whatsappMessage).toContain('LADONISO-2026');
  });

  it('ne révoque pas un code groupe après inscription d’un premier parent (réutilisable)', async () => {
    const schoolId = new Types.ObjectId();
    const fakeGroupInvitation = {
      _id: new Types.ObjectId(),
      token: 'tok-grp',
      code: 'LADONISO-2026',
      isGroupCode: true,
      schoolId,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 1000000),
      save: jest.fn(),
    };
    mockInvitationModel.findOne.mockResolvedValue(fakeGroupInvitation);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ladoniso',
        nom: 'LadoniSô',
      }),
    });
    mockUserModel.findOne.mockResolvedValue(null);
    mockUserModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      email: 'parent1@test.com',
      roles: [Role.PARENT],
    });
    mockAuthService.login.mockResolvedValue({
      access_token: 'jwt-parent1',
      refresh_token: 'jwt-refresh-1',
    });

    const res = await service.acceptInvitation(
      'LADONISO-2026',
      undefined,
      'Moussa',
      'Koné',
      'parent1@test.com',
      '+223 76 00 00 00',
      'Pass123456',
      {
        qualite: 'pere',
        telephone: '+223 76 00 00 00',
        autoriteParentale: true,
      },
    );

    expect(res.success).toBe(true);
    expect(mockUserModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        profilParent: expect.objectContaining({ qualite: 'pere' }),
        mustChangePassword: false,
      }),
    );
    expect(fakeGroupInvitation.status).toBe('PENDING'); // reste PENDING pour les autres parents
    expect(fakeGroupInvitation.save).not.toHaveBeenCalled();
  });

  it("refuse de réécrire un compte existant plutôt que d'en changer le mot de passe", async () => {
    const schoolId = new Types.ObjectId();
    mockInvitationModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'tok',
      code: 'LADONISO-2026',
      schoolId,
      isGroupCode: true,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      save: jest.fn(),
    });
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ladoniso',
        nom: 'LadoniSô',
      }),
    });
    // La directrice a déjà un compte : le code de groupe circule sur WhatsApp,
    // n'importe qui pourrait saisir son adresse pour s'approprier le compte.
    const compteDirection = {
      _id: new Types.ObjectId(),
      email: 'directrice@ladoniso.ci',
      passwordHash: 'hash-origine',
      roles: [Role.DIRECTEUR],
      ecoleId: schoolId.toString(),
      save: jest.fn(),
    };
    mockUserModel.findOne.mockResolvedValue(compteDirection);

    await expect(
      service.acceptInvitation(
        'LADONISO-2026',
        undefined,
        'Faux',
        'Parent',
        'directrice@ladoniso.ci',
        '+225 07 00 00 00 00',
        'MotDePasse123',
        {
          qualite: 'pere',
          telephone: '+225 07 00 00 00 00',
          autoriteParentale: true,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(compteDirection.passwordHash).toBe('hash-origine');
    expect(compteDirection.save).not.toHaveBeenCalled();
    expect(mockUserModel.create).not.toHaveBeenCalled();
    expect(mockAuthService.login).not.toHaveBeenCalled();
  });

  it("valide un code WhatsApp seulement dans l'école portée par le slug", async () => {
    const schoolId = new Types.ObjectId();
    const invitation = {
      _id: new Types.ObjectId(),
      token: 'tok',
      code: 'RENTREE-2026',
      schoolId,
      isGroupCode: true,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      save: jest.fn(),
    };
    mockSchoolModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: schoolId,
        slug: 'ecole-a',
        nom: 'École A',
      }),
    });
    mockInvitationModel.findOne.mockResolvedValue(invitation);

    const res = await service.validateToken('RENTREE-2026', 'ecole-a');

    expect(mockInvitationModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ schoolId }),
    );
    expect(res.schoolSlug).toBe('ecole-a');
    expect(res.isGroupCode).toBe(true);
  });

  it('révoque une invitation existante', async () => {
    mockInvitationModel.updateOne.mockResolvedValue({
      matchedCount: 1,
      modifiedCount: 1,
    });

    await service.revokeInvitation(
      new Types.ObjectId().toString(),
      undefined,
      true,
    );
    expect(mockInvitationModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: expect.any(Types.ObjectId) }),
      { status: 'REVOKED' },
    );
  });

  it('refuse de révoquer sans école pour un appelant non super-admin', async () => {
    await expect(
      service.revokeInvitation(new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(mockInvitationModel.updateOne).not.toHaveBeenCalled();
  });

  it("scope la révocation non super-admin à l'école de l'appelant", async () => {
    const invitationId = new Types.ObjectId().toString();
    const schoolId = new Types.ObjectId().toString();
    mockInvitationModel.updateOne.mockResolvedValue({
      matchedCount: 1,
      modifiedCount: 1,
    });

    await service.revokeInvitation(invitationId, schoolId);

    expect(mockInvitationModel.updateOne).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(invitationId),
        schoolId: new Types.ObjectId(schoolId),
      },
      { status: 'REVOKED' },
    );
  });
  // ── Lien public transmis aux familles ────────────────────────────────
  // Le message part sur un groupe WhatsApp de parents : une fois envoyé, un
  // lien faux n'est plus rattrapable. D'où deux garanties testées ici — la
  // base d'URL vient de la configuration, et l'école a toujours un slug.
  describe('lien transmis aux familles', () => {
    const ecoleSansSlug = (schoolId: string) => {
      const doc = {
        _id: schoolId,
        slug: null as string | null,
        nom: 'Les Collinettes',
        save: jest.fn(),
      };
      mockSchoolModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(doc),
      });
      return doc;
    };

    it("reprend APP_URL et jamais l'hôte local", async () => {
      const schoolId = new Types.ObjectId().toString();
      mockInvitationModel.findOne.mockResolvedValue(null);
      mockSchoolModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: schoolId,
          slug: 'ladoniso',
          nom: 'LadoniSô',
        }),
      });
      mockInvitationModel.create.mockResolvedValue({
        _id: new Types.ObjectId(),
        token: 'tok',
        status: 'PENDING',
      });

      const res = await service.createInvitation(schoolId, 'parent@test.com');

      expect(res.invitationUrl).toBe(
        `https://app.doniso.ci/invitation/ladoniso?token=${res.token}`,
      );
      expect(res.invitationUrl).not.toContain('localhost');
    });

    it('tolère une barre finale sur APP_URL', async () => {
      appUrl = 'https://app.doniso.ci/';
      const schoolId = new Types.ObjectId().toString();
      mockInvitationModel.findOne.mockResolvedValue(null);
      mockSchoolModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: schoolId,
          slug: 'ladoniso',
          nom: 'LadoniSô',
        }),
      });
      mockInvitationModel.create.mockResolvedValue({
        _id: new Types.ObjectId(),
        token: 'tok',
        status: 'PENDING',
      });

      const res = await service.createInvitation(schoolId, 'parent@test.com');

      expect(res.invitationUrl).toBe(
        `https://app.doniso.ci/invitation/ladoniso?token=${res.token}`,
      );
    });

    it("refuse d'émettre un lien local en production plutôt que de le diffuser", async () => {
      const envOrigine = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      appUrl = undefined;
      const schoolId = new Types.ObjectId().toString();
      mockInvitationModel.findOne.mockResolvedValue(null);

      try {
        await expect(
          service.getOrCreateGroupCode(schoolId),
        ).rejects.toBeInstanceOf(ServiceUnavailableException);
      } finally {
        process.env.NODE_ENV = envOrigine;
      }
    });

    it('reprend l’année de la campagne ouverte, jamais une année écrite en dur', async () => {
      /*
       * Le message et le code portaient « 2026 » en dur : exacts le jour où
       * ils ont été écrits, faux dès la campagne suivante — et faux sans la
       * moindre erreur, dans un message envoyé à toutes les familles.
       */
      mockCampagneModel.findOne.mockReturnValue({
        sort: () => ({
          lean: () => ({ exec: async () => ({ anneeScol: '2031-2032' }) }),
        }),
      });
      const schoolId = new Types.ObjectId().toString();
      mockInvitationModel.findOne.mockResolvedValue(null);
      mockSchoolModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: schoolId,
          slug: 'ladoniso',
          nom: 'LadoniSô',
        }),
      });
      mockInvitationModel.create.mockImplementation(
        (doc: { code?: string; token: string }) => ({
          ...doc,
          _id: new Types.ObjectId(),
        }),
      );

      const res = await service.getOrCreateGroupCode(schoolId);

      expect(res.code).toBe('LADONISO-2031');
      expect(res.whatsappMessage).toContain('Accès famille 2031-2032');
    });

    it("crée et enregistre le slug d'une école qui n'en a pas encore", async () => {
      const schoolId = new Types.ObjectId().toString();
      const school = ecoleSansSlug(schoolId);
      mockInvitationModel.findOne.mockResolvedValue(null);
      mockInvitationModel.create.mockImplementation(
        (doc: { code?: string; token: string }) => ({
          ...doc,
          _id: new Types.ObjectId(),
        }),
      );

      const res = await service.getOrCreateGroupCode(schoolId);

      expect(school.slug).toBe('les-collinettes');
      expect(school.save).toHaveBeenCalled();
      expect(res.invitationUrl).toBe(
        'https://app.doniso.ci/invitation/les-collinettes?code=LESCOLLINETTES-2026',
      );
      // Sans rattrapage, l'ObjectId servait de segment : /login/:slug ne sait
      // pas le résoudre après l'acceptation de l'invitation.
      expect(res.invitationUrl).not.toContain(schoolId);
    });
  });
  describe('diffusion des campagnes', () => {
    const schoolId = new Types.ObjectId().toString();
    const school = {
      _id: new Types.ObjectId(schoolId),
      slug: 'ecole-a',
      nom: 'École A',
      logoMinioPath: 'ecoles/a/logo.png',
      statut: 'active',
    };
    function campagne(types: string[], extra = {}) {
      mockSchoolModel.findById.mockReturnValue({ exec: async () => school });
      mockCampagneModel.findOne.mockReturnValue({
        sort: () => ({
          lean: () => ({
            exec: async () => ({
              anneeScol: '2027-2028',
              ouverte: true,
              typesDemandeOuverts: types,
              ...extra,
            }),
          }),
        }),
      });
      mockMailService.sendCampaignInvitation.mockResolvedValue(undefined);
    }
    it('ne fabrique aucun code de création de compte pour une réinscription seule', async () => {
      campagne(['REINSCRIPTION']);
      const message = await service.campaignCommunication(schoolId);
      expect(message.registrationUrl).toBeNull();
      expect(message.whatsappMessage).toContain('Réinscriptions 2027-2028');
      expect(message.whatsappMessage).toContain(
        'Ne créez pas de nouveau compte',
      );
      expect(mockInvitationModel.create).not.toHaveBeenCalled();
    });
    it('annonce seulement les premières inscriptions et propose les deux accès parent', async () => {
      campagne(['INSCRIPTION']);
      mockInvitationModel.findOne.mockResolvedValue({
        code: 'A-2027',
        token: 'fixture',
      });
      const message = await service.campaignCommunication(schoolId);
      expect(message.typesDemande).toEqual(['INSCRIPTION']);
      expect(message.whatsappMessage).toContain('Sans compte parent');
      expect(message.whatsappMessage).not.toContain('Pour réinscrire');
    });
    it('annonce les deux démarches seulement quand elles sont ouvertes', async () => {
      campagne(['INSCRIPTION', 'REINSCRIPTION']);
      mockInvitationModel.findOne.mockResolvedValue({
        code: 'A-2027',
        token: 'fixture',
      });
      const message = await service.campaignCommunication(schoolId);
      expect(message.whatsappMessage).toContain(
        'Inscriptions et réinscriptions',
      );
      expect(message.whatsappMessage).toContain('Pour réinscrire');
    });
    it('refuse un type fermé ou une diffusion hors période', async () => {
      campagne(['REINSCRIPTION']);
      await expect(
        service.campaignCommunication(schoolId, 'INSCRIPTION'),
      ).rejects.toThrow(BadRequestException);
      campagne(['INSCRIPTION'], { dateFermeture: new Date(0) });
      await expect(service.campaignCommunication(schoolId)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockMailService.sendCampaignInvitation).not.toHaveBeenCalled();
    });
    it('envoie une connexion existante au bon parent sans régénérer ses identifiants', async () => {
      campagne(['REINSCRIPTION']);
      mockUserModel.findOne.mockResolvedValue({
        ecoleId: schoolId,
        roles: [Role.PARENT],
      });
      const result = await service.sendCampaignEmail(
        schoolId,
        'PARENT@example.invalid',
      );
      expect(result.emailSent).toBe(true);
      expect(result.accountExists).toBe(true);
      expect(mockMailService.sendCampaignInvitation).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'parent@example.invalid',
          logoUrl: 'https://cdn.test/ecoles/a/logo.png',
          accessUrl: expect.stringContaining(
            'https://app.doniso.ci/login/ecole-a?audience=family',
          ),
        }),
      );
      expect(mockInvitationModel.create).not.toHaveBeenCalled();
      expect(mockUserModel.create).not.toHaveBeenCalled();
    });
    it('ne transmet aucun lien à un compte d’une autre école ni à un compte personnel', async () => {
      campagne(['INSCRIPTION', 'REINSCRIPTION']);
      mockUserModel.findOne.mockResolvedValue({
        ecoleId: new Types.ObjectId().toString(),
        roles: [Role.PARENT],
      });
      await expect(
        service.sendCampaignEmail(schoolId, 'parent@example.invalid'),
      ).rejects.toThrow(BadRequestException);
      mockUserModel.findOne.mockResolvedValue({
        ecoleId: schoolId,
        roles: [Role.ADMIN],
      });
      await expect(
        service.sendCampaignEmail(schoolId, 'admin@example.invalid'),
      ).rejects.toThrow(BadRequestException);
      expect(mockMailService.sendCampaignInvitation).not.toHaveBeenCalled();
    });
    it('refuse une réinscription sans compte et conserve un statut honnête après échec SMTP', async () => {
      campagne(['REINSCRIPTION']);
      mockUserModel.findOne.mockResolvedValue(null);
      await expect(
        service.sendCampaignEmail(schoolId, 'new@example.invalid'),
      ).rejects.toThrow(BadRequestException);
      mockUserModel.findOne.mockResolvedValue({
        ecoleId: schoolId,
        roles: [Role.PARENT],
      });
      mockMailService.sendCampaignInvitation.mockRejectedValueOnce(
        new Error('SMTP'),
      );
      expect(
        (await service.sendCampaignEmail(schoolId, 'parent@example.invalid'))
          .emailSent,
      ).toBe(false);
    });
    it('crée une invitation nominative pour une nouvelle famille et ne double pas l’email', async () => {
      campagne(['INSCRIPTION']);
      mockUserModel.findOne.mockResolvedValue(null);
      mockInvitationModel.findOne.mockResolvedValue(null);
      mockInvitationModel.create.mockImplementation(async (document) => ({
        ...document,
        _id: new Types.ObjectId(),
      }));
      const result = await service.sendCampaignEmail(
        schoolId,
        'new@example.invalid',
      );
      expect(result.accountExists).toBe(false);
      expect(result.accessUrl).toContain('?token=');
      expect(mockMailService.sendCampaignInvitation).toHaveBeenCalledTimes(1);
      expect(mockMailService.sendParentInvitation).not.toHaveBeenCalled();
    });
  });
  it('réserve une invitation individuelle à son destinataire', async () => {
    const verification = jest
      .spyOn(service, 'validateToken')
      .mockResolvedValueOnce({
        invitation: {
          email: 'destinataire@example.ml',
          schoolId: new Types.ObjectId(),
        },
        schoolSlug: 'ecole-a',
        schoolName: 'École A',
        schoolCountry: 'Mali',
        isGroupCode: false,
      } as never);
    try {
      await expect(
        service.acceptInvitation(
          'token',
          'ecole-a',
          'Autre',
          'Parent',
          'autre@example.ml',
          '+22376000000',
          'Secret12345',
          {} as never,
        ),
      ).rejects.toThrow('réservée');
      expect(mockUserModel.create).not.toHaveBeenCalled();
    } finally {
      verification.mockRestore();
    }
  });
});
