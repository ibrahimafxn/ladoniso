import { AdminAuditService } from '../admin/admin-audit.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';
import { Role } from '../common/enums/roles.enum';

describe('InvitationsController', () => {
  let controller: InvitationsController;

  const mockInvitationsService = {
    createInvitation: jest.fn(),
    campaignCommunication: jest.fn(),
    sendCampaignEmail: jest.fn(),
    validateToken: jest.fn(),
    acceptInvitation: jest.fn(),
    revokeInvitation: jest.fn(),
    listInvitations: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [InvitationsController],
      providers: [
        {
          provide: AdminAuditService,
          useValue: { log: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: InvitationsService,
          useValue: mockInvitationsService,
        },
      ],
    }).compile();

    controller = module.get<InvitationsController>(InvitationsController);
  });

  it('POST /create crée une invitation pour l’école de l’administrateur', async () => {
    mockInvitationsService.createInvitation.mockResolvedValue({
      invitation: {
        _id: 'inv1',
        email: 'parent@example.com',
        status: 'PENDING',
      },
      token: 'tok-abc',
      invitationUrl: 'http://localhost:4200/invitation/ecole-a?token=tok-abc',
      emailSent: true,
    });

    const req: any = {
      user: {
        ecoleId: 'ecole-1',
        roles: [Role.DIRECTEUR],
        email: 'dir@ecole.ci',
      },
    };
    const res = await controller.createInvitation(
      {
        schoolId: 'ecole-1',
        email: 'parent@example.com',
        firstName: 'Awa',
        lastName: 'Diallo',
      },
      req,
    );

    expect(res.success).toBe(true);
    expect(res.invitationUrl).toBe(
      'http://localhost:4200/invitation/ecole-a?token=tok-abc',
    );
    expect(res.emailSent).toBe(true);
    expect(mockInvitationsService.createInvitation).toHaveBeenCalledWith(
      'ecole-1',
      'parent@example.com',
      'Awa',
      'Diallo',
      'dir@ecole.ci',
    );
  });

  it("POST /create refuse un directeur qui cible l'école d'un autre tenant", async () => {
    const req: any = {
      user: {
        ecoleId: 'ecole-1',
        roles: [Role.DIRECTEUR],
        email: 'dir@ecole.ci',
      },
    };

    await expect(
      controller.createInvitation(
        {
          schoolId: 'ecole-2',
          email: 'parent@example.com',
        },
        req,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(mockInvitationsService.createInvitation).not.toHaveBeenCalled();
  });

  it('POST /validate valide le token et renvoie les métadonnées', async () => {
    mockInvitationsService.validateToken.mockResolvedValue({
      invitation: {
        email: 'parent@example.com',
        schoolId: 'ecole-1',
        firstName: 'Awa',
        lastName: 'Diallo',
      },
      schoolSlug: 'ecole-a',
      schoolName: 'École A',
    });

    const res = await controller.validateToken({ token: 'tok-abc' });

    expect(res.email).toBe('parent@example.com');
    expect(res.schoolSlug).toBe('ecole-a');
    expect(res.schoolName).toBe('École A');
  });

  it('POST /accept transmet au service', async () => {
    mockInvitationsService.acceptInvitation.mockResolvedValue({
      success: true,
      message: 'Compte créé',
      access_token: 'jwt',
    });

    const res = await controller.acceptInvitation({
      token: 'tok-abc',
      schoolSlug: 'ecole-a',
      firstName: 'Awa',
      lastName: 'Diallo',
      email: 'parent@example.com',
      telephone: '+225 07 00 00 00 00',
      password: 'password123',
      parentProfile: {
        qualite: 'mere',
        telephone: '+225 07 00 00 00 00',
        autoriteParentale: true,
      },
    });

    expect(res.success).toBe(true);
    expect(mockInvitationsService.acceptInvitation).toHaveBeenCalledWith(
      'tok-abc',
      'ecole-a',
      'Awa',
      'Diallo',
      'parent@example.com',
      '+225 07 00 00 00 00',
      'password123',
      {
        qualite: 'mere',
        telephone: '+225 07 00 00 00 00',
        autoriteParentale: true,
      },
    );
  });

  it('GET /school/:ecoleId liste les invitations de l’école', async () => {
    mockInvitationsService.listInvitations.mockResolvedValue([
      {
        _id: 'inv1',
        email: 'parent@example.com',
        firstName: 'Awa',
        lastName: 'Diallo',
        status: 'PENDING',
        createdAt: new Date(),
        expiresAt: new Date(),
        createdBy: 'dir@ecole.ci',
      },
    ]);

    const req: any = { user: { ecoleId: 'ecole-1', roles: [Role.DIRECTEUR] } };
    const res = await controller.listInvitations('ecole-1', undefined, req);

    expect(res.success).toBe(true);
    expect(res.count).toBe(1);
    expect(res.invitations[0].email).toBe('parent@example.com');
  });
  it('refuse la diffusion et les emails visant une autre école', async () => {
    const req = {
      user: { ecoleId: 'ecole-1', roles: [Role.DIRECTEUR] },
      headers: {},
    } as never;
    expect(() => controller.campaignCommunication('ecole-2', {}, req)).toThrow(
      ForbiddenException,
    );
    await expect(
      controller.sendCampaignEmail(
        'ecole-2',
        { email: 'parent@example.invalid' },
        req,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(mockInvitationsService.sendCampaignEmail).not.toHaveBeenCalled();
  });
  it('annonce exactement le résultat du fournisseur email', async () => {
    mockInvitationsService.sendCampaignEmail.mockResolvedValueOnce({
      emailSent: false,
      accessUrl: 'https://app.example.invalid/login/ecole-1',
      anneeScol: '2027-2028',
      accountExists: true,
    });
    const req = {
      user: {
        userId: 'direction',
        ecoleId: 'ecole-1',
        email: 'direction@example.invalid',
        roles: [Role.DIRECTEUR],
      },
      headers: {},
    } as never;
    const result = await controller.sendCampaignEmail(
      'ecole-1',
      { email: 'parent@example.invalid', typeDemande: 'REINSCRIPTION' },
      req,
    );
    expect(result.emailSent).toBe(false);
    expect(mockInvitationsService.sendCampaignEmail).toHaveBeenCalledWith(
      'ecole-1',
      'parent@example.invalid',
      'REINSCRIPTION',
      undefined,
      undefined,
      'direction@example.invalid',
    );
  });
});
