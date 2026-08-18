import { Types } from 'mongoose';
import { PoliciesService } from './policies.service';
import { PolicyType } from './policy-document.schema';

const USER_ID = new Types.ObjectId().toString();
const ECOLE_ID = new Types.ObjectId().toString();
const POLICY_ID = new Types.ObjectId();

function makePolicyModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    updateOne: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    ...overrides,
  };
}

function makeAcceptanceModel(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    bulkWrite: jest.fn().mockResolvedValue({}),
    ...overrides,
  };
}

const USER = { userId: USER_ID, ecoleId: ECOLE_ID, roles: ['PARENT'] };

describe('PoliciesService', () => {
  describe('ensureDefaultPolicies (via getRequiredForUser)', () => {
    it('upsert les 3 politiques par défaut (privacy/security/rights)', async () => {
      const policyModel = makePolicyModel();
      const service = new PoliciesService(
        policyModel as never,
        makeAcceptanceModel() as never,
      );
      await service.getRequiredForUser(USER);
      expect(policyModel.updateOne).toHaveBeenCalledTimes(3);
      const types = policyModel.updateOne.mock.calls.map(
        (call) => (call[0] as { type: PolicyType }).type,
      );
      expect(types).toEqual(
        expect.arrayContaining([
          PolicyType.PRIVACY,
          PolicyType.SECURITY,
          PolicyType.RIGHTS,
        ]),
      );
    });
  });

  describe('getRequiredForUser', () => {
    it('retourne allAccepted=true si aucune politique requise', async () => {
      const service = new PoliciesService(
        makePolicyModel() as never,
        makeAcceptanceModel() as never,
      );
      const result = await service.getRequiredForUser(USER);
      expect(result).toEqual({ allAccepted: true, required: [] });
    });

    it('marque une politique comme non acceptée si aucune acceptance ne correspond', async () => {
      const policyModel = makePolicyModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: POLICY_ID,
              type: PolicyType.PRIVACY,
              version: '2026-07',
              title: 'Confidentialité',
              summary: 'sum',
              contentMarkdown: 'md',
              required: true,
              checksum: 'abc',
              effectiveAt: new Date(),
            },
          ]),
        }),
      });
      const service = new PoliciesService(
        policyModel as never,
        makeAcceptanceModel() as never,
      );
      const result = await service.getRequiredForUser(USER);
      expect(result.allAccepted).toBe(false);
      expect(result.required[0].accepted).toBe(false);
    });

    it('marque une politique comme acceptée si version+checksum correspondent', async () => {
      const policyModel = makePolicyModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: POLICY_ID,
              type: PolicyType.PRIVACY,
              version: '2026-07',
              title: 'Confidentialité',
              summary: 'sum',
              contentMarkdown: 'md',
              required: true,
              checksum: 'abc',
              effectiveAt: new Date(),
            },
          ]),
        }),
      });
      const acceptanceModel = makeAcceptanceModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { policyId: POLICY_ID, version: '2026-07', checksum: 'abc' },
            ]),
        }),
      });
      const service = new PoliciesService(
        policyModel as never,
        acceptanceModel as never,
      );
      const result = await service.getRequiredForUser(USER);
      expect(result.allAccepted).toBe(true);
      expect(result.required[0].accepted).toBe(true);
    });

    it('ne considère pas acceptée une politique dont le checksum a changé (nouvelle version)', async () => {
      const policyModel = makePolicyModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: POLICY_ID,
              type: PolicyType.PRIVACY,
              version: '2026-07',
              title: 'Confidentialité',
              summary: 'sum',
              contentMarkdown: 'md modifié',
              required: true,
              checksum: 'nouveau-checksum',
              effectiveAt: new Date(),
            },
          ]),
        }),
      });
      const acceptanceModel = makeAcceptanceModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              policyId: POLICY_ID,
              version: '2026-07',
              checksum: 'ancien-checksum',
            },
          ]),
        }),
      });
      const service = new PoliciesService(
        policyModel as never,
        acceptanceModel as never,
      );
      const result = await service.getRequiredForUser(USER);
      expect(result.allAccepted).toBe(false);
    });

    it('filtre par rôle applicable côté requête (applicableRoles)', async () => {
      const policyModel = makePolicyModel();
      const service = new PoliciesService(
        policyModel as never,
        makeAcceptanceModel() as never,
      );
      await service.getRequiredForUser({ ...USER, roles: ['DIRECTEUR'] });
      expect(policyModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: [
            { applicableRoles: { $size: 0 } },
            { applicableRoles: { $in: ['DIRECTEUR'] } },
          ],
        }),
      );
    });
  });

  describe('acceptRequired', () => {
    function withOnePolicy() {
      return makePolicyModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: POLICY_ID,
              type: PolicyType.PRIVACY,
              version: '2026-07',
              title: 'Confidentialité',
              summary: 'sum',
              contentMarkdown: 'md',
              required: true,
              checksum: 'abc',
              effectiveAt: new Date(),
            },
          ]),
        }),
      });
    }

    it('refuse et liste les politiques manquantes si toutes ne sont pas acceptées', async () => {
      const service = new PoliciesService(
        withOnePolicy() as never,
        makeAcceptanceModel() as never,
      );
      const result = await service.acceptRequired({
        ...USER,
        policyIds: [],
      });
      expect(result.accepted).toBe(false);
      expect(result.missing).toEqual([POLICY_ID.toString()]);
    });

    it('accepte et enregistre via bulkWrite quand toutes les politiques requises sont fournies', async () => {
      const acceptanceModel = makeAcceptanceModel();
      const service = new PoliciesService(
        withOnePolicy() as never,
        acceptanceModel as never,
      );
      const result = await service.acceptRequired({
        ...USER,
        policyIds: [POLICY_ID.toString()],
        ipAddress: '1.2.3.4',
        userAgent: 'jest',
        locale: 'en',
        source: 'mobile',
      });
      expect(result).toEqual({ accepted: true, missing: [] });
      expect(acceptanceModel.bulkWrite).toHaveBeenCalledWith([
        expect.objectContaining({
          updateOne: expect.objectContaining({
            filter: expect.objectContaining({
              policyId: POLICY_ID,
              version: '2026-07',
            }),
            update: expect.objectContaining({
              $setOnInsert: expect.objectContaining({
                ipAddress: '1.2.3.4',
                userAgent: 'jest',
                locale: 'en',
                source: 'mobile',
                rolesAtAcceptance: ['PARENT'],
              }),
            }),
            upsert: true,
          }),
        }),
      ]);
    });

    it('applique les valeurs par défaut locale=fr et source=web', async () => {
      const acceptanceModel = makeAcceptanceModel();
      const service = new PoliciesService(
        withOnePolicy() as never,
        acceptanceModel as never,
      );
      await service.acceptRequired({
        ...USER,
        policyIds: [POLICY_ID.toString()],
      });
      const call = acceptanceModel.bulkWrite.mock.calls[0][0][0] as {
        updateOne: { update: { $setOnInsert: Record<string, unknown> } };
      };
      expect(call.updateOne.update.$setOnInsert.locale).toBe('fr');
      expect(call.updateOne.update.$setOnInsert.source).toBe('web');
      expect(call.updateOne.update.$setOnInsert.ecoleId).toEqual(
        expect.any(Types.ObjectId),
      );
    });

    it('ecoleId reste null si aucune école associée', async () => {
      const acceptanceModel = makeAcceptanceModel();
      const service = new PoliciesService(
        withOnePolicy() as never,
        acceptanceModel as never,
      );
      await service.acceptRequired({
        userId: USER_ID,
        ecoleId: null,
        roles: ['SUPER_ADMIN'],
        policyIds: [POLICY_ID.toString()],
      });
      const call = acceptanceModel.bulkWrite.mock.calls[0][0][0] as {
        updateOne: { update: { $setOnInsert: Record<string, unknown> } };
      };
      expect(call.updateOne.update.$setOnInsert.ecoleId).toBeNull();
    });
  });
});
