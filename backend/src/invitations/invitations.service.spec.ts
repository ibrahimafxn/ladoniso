import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { InvitationsService } from './invitations.service';
import { ParentInvitation } from './parent-invitation.schema';
import { User } from '../auth/user.schema';
import { School } from '../schools/school.schema';
import { AuthService } from '../auth/auth.service';
import { Role } from '../common/enums/roles.enum';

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
  };

  const mockAuthService = {
    login: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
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
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
  });

  it('crée une invitation avec token et URL valides', async () => {
    const schoolId = new Types.ObjectId().toString();
    mockInvitationModel.findOne.mockResolvedValue(null);
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: schoolId, slug: 'ecole-test', nom: 'École Test' }),
    });
    mockInvitationModel.create.mockResolvedValue({
      _id: new Types.ObjectId(),
      token: 'tok123',
      email: 'parent@example.com',
      status: 'PENDING',
    });

    const res = await service.createInvitation(schoolId, 'parent@example.com', 'Awa', 'Diallo', 'admin@ecole.ci');

    expect(res.invitationUrl).toContain('/invitation/ecole-test?token=');
    expect(res.token).toBeDefined();
    expect(mockInvitationModel.create).toHaveBeenCalled();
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
      exec: jest.fn().mockResolvedValue({ _id: schoolId, slug: 'ecole-a', nom: 'École A' }),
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

    await expect(service.validateToken('expired-tok')).rejects.toThrow(BadRequestException);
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
      exec: jest.fn().mockResolvedValue({ _id: schoolId, slug: 'ecole-a', nom: 'École A' }),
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

    const res = await service.acceptInvitation('valid-tok', 'Awa', 'Diallo', 'parent@example.com', 'SuperSecretPass123');

    expect(res.success).toBe(true);
    expect(res.access_token).toBe('jwt-access');
    expect(fakeInvitation.status).toBe('ACCEPTED');
    expect(fakeInvitation.save).toHaveBeenCalled();
    expect(mockUserModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'parent@example.com',
        roles: [Role.PARENT],
        ecoleId: schoolId.toString(),
      }),
    );
  });

  it('crée ou retourne un code groupe WhatsApp pour l’école', async () => {
    const schoolId = new Types.ObjectId().toString();
    mockSchoolModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: schoolId, slug: 'ladoniso', nom: 'LadoniSô' }),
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
    expect(res.invitationUrl).toContain('/invitation/ladoniso?code=LADONISO-2026');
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
      exec: jest.fn().mockResolvedValue({ _id: schoolId, slug: 'ladoniso', nom: 'LadoniSô' }),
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

    const res = await service.acceptInvitation('LADONISO-2026', 'Moussa', 'Koné', 'parent1@test.com', 'Pass123456');

    expect(res.success).toBe(true);
    expect(fakeGroupInvitation.status).toBe('PENDING'); // reste PENDING pour les autres parents
    expect(fakeGroupInvitation.save).not.toHaveBeenCalled();
  });

  it('révoque une invitation existante', async () => {
    mockInvitationModel.updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });

    await service.revokeInvitation(new Types.ObjectId().toString());
    expect(mockInvitationModel.updateOne).toHaveBeenCalled();
  });
});
