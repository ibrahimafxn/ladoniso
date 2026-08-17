import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConsentsService } from './consentements.service';

const ECOLE = 'ecole1';
const USER = { userId: 'u1', roles: ['DIRECTEUR'] };

/**
 * `ConsentsService` ne porte plus que la LECTURE de la projection
 * `Eleve.consentementImage` et le contrôle d'accès par élève.
 *
 * L'octroi et le retrait sont passés dans `RegistreConsentementsService` :
 * les conserver ici aurait laissé deux écrivains sur la même donnée, et un
 * retrait effectué par la route historique n'aurait pas été vu des modules
 * qui interrogent le registre avant de publier une photo. Le comportement
 * correspondant est éprouvé dans `registre-consentements.service.spec.ts`.
 */

function makeSectionAccess(refuse = false) {
  return {
    assertScopedAccess: refuse
      ? jest.fn().mockRejectedValue(new ForbiddenException('hors périmètre'))
      : jest.fn().mockResolvedValue(undefined),
  };
}

function makeModel(doc: unknown) {
  const leanExec = jest.fn().mockResolvedValue(doc);
  return {
    findById: jest.fn().mockReturnValue({
      select: () => ({ lean: () => ({ exec: leanExec }) }),
      lean: () => ({ exec: leanExec }),
      exec: jest.fn().mockResolvedValue(doc),
    }),
  };
}

const eleveBase = {
  _id: '1',
  ecoleId: ECOLE,
  sectionId: undefined as unknown,
  parentIds: [] as unknown[],
  consentementImage: null as unknown,
};

describe('ConsentsService', () => {
  describe('getConsentement', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new ConsentsService(
        makeModel(null) as never,
        makeSectionAccess() as never,
      );
      await expect(service.getConsentement('x', ECOLE, USER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retourne null si aucun consentement', async () => {
      const service = new ConsentsService(
        makeModel({ ...eleveBase, consentementImage: null }) as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.getConsentement('1', ECOLE, USER),
      ).resolves.toBeNull();
    });

    it('retourne le consentement existant', async () => {
      const service = new ConsentsService(
        makeModel({
          ...eleveBase,
          consentementImage: {
            accord: true,
            dateSignature: new Date(),
            dateRetrait: null,
          },
        }) as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConsentement('1', ECOLE, USER);
      expect(result?.accord).toBe(true);
    });

    it('refuse un appelant hors de son périmètre d’élèves', async () => {
      const acces = makeSectionAccess(true);
      const service = new ConsentsService(
        makeModel(eleveBase) as never,
        acces as never,
      );
      // Le cloisonnement par école ne suffit pas : un parent ne doit voir
      // que son enfant, un enseignant que ses sections.
      await expect(service.getConsentement('1', ECOLE, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('assertAcces', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new ConsentsService(
        makeModel(null) as never,
        makeSectionAccess() as never,
      );
      await expect(service.assertAcces('x', ECOLE, USER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('délègue la règle de périmètre à EleveAccessService', async () => {
      const acces = makeSectionAccess();
      const service = new ConsentsService(
        makeModel(eleveBase) as never,
        acces as never,
      );

      await service.assertAcces('1', ECOLE, USER);

      // La règle vit à un seul endroit : la réécrire localement l'aurait
      // fait diverger de celle appliquée partout ailleurs.
      expect(acces.assertScopedAccess).toHaveBeenCalledWith(
        expect.objectContaining({ _id: '1' }),
        USER,
        ECOLE,
      );
    });

    it('propage le refus de périmètre', async () => {
      const service = new ConsentsService(
        makeModel(eleveBase) as never,
        makeSectionAccess(true) as never,
      );
      await expect(service.assertAcces('1', ECOLE, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
