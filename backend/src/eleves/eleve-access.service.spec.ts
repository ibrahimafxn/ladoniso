import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { EleveAccessService } from './eleve-access.service';
import { Role } from '../common/enums/roles.enum';

/**
 * SEC — Cloisonnement des routes indexées par un identifiant d'élève
 * (`/eleves/:id/export`, `/eleves/:id/famille`, …).
 *
 * Le TenantGuard ne sait vérifier qu'un `ecoleId` explicitement présent dans
 * la requête. Sur ces routes la clé est `:id` : le guard n'a rien à comparer
 * et les laisse toutes passer. Avant correctif, un PARENT authentifié muni du
 * seul ObjectId d'un élève d'une AUTRE école pouvait télécharger son dossier
 * (données de santé déchiffrées) ou lire ses responsables légaux.
 */

const ECOLE_A = new Types.ObjectId();
const ECOLE_B = new Types.ObjectId();
const SECTION_A = new Types.ObjectId();

const PARENT_A = new Types.ObjectId();
const PARENT_ETRANGER = new Types.ObjectId();
const ENSEIGNANT_A = new Types.ObjectId();

/** Élève de l'école A, rattaché au PARENT_A, en section SECTION_A. */
const eleveEcoleA = {
  ecoleId: ECOLE_A,
  sectionId: SECTION_A,
  parentIds: [PARENT_A],
};

/** Élève de l'école B — cible des tentatives cross-tenant. */
const eleveEcoleB = {
  ecoleId: ECOLE_B,
  sectionId: new Types.ObjectId(),
  parentIds: [new Types.ObjectId()],
};

function buildService(
  eleve: Record<string, unknown> | null,
  sectionIdsForUser: string[] | null = null,
) {
  const eleveModel = {
    findById: jest.fn().mockReturnValue({
      select: () => ({
        lean: () => ({ exec: () => Promise.resolve(eleve) }),
      }),
    }),
  };
  const sectionAccess = {
    getSectionIdsForUser: jest.fn().mockResolvedValue(sectionIdsForUser),
  };
  return new EleveAccessService(eleveModel as never, sectionAccess as never);
}

describe('EleveAccessService — cloisonnement par élève', () => {
  it("REFUSE à un PARENT l'accès à un élève d'une AUTRE école", async () => {
    const service = buildService(eleveEcoleB);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: PARENT_A.toString(), roles: [Role.PARENT] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it("REFUSE à un PARENT l'accès à un élève de SA propre école qui n'est pas son enfant", async () => {
    const service = buildService(eleveEcoleA);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: PARENT_ETRANGER.toString(), roles: [Role.PARENT] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('fait primer la révocation sur un ancien rattachement encore présent', async () => {
    const service = buildService({ ...eleveEcoleA, parentIdsRevoques: [PARENT_A] });
    await expect(service.assertCanAccessEleve(
      new Types.ObjectId().toString(),
      { userId: PARENT_A.toString(), roles: [Role.PARENT] },
      ECOLE_A.toString(),
    )).rejects.toThrow(ForbiddenException);
  });

  it('AUTORISE un PARENT sur son propre enfant', async () => {
    const service = buildService(eleveEcoleA);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: PARENT_A.toString(), roles: [Role.PARENT] },
        ECOLE_A.toString(),
      ),
    ).resolves.toBeUndefined();
  });

  it("REFUSE à un DIRECTEUR l'accès à un élève d'une AUTRE école", async () => {
    const service = buildService(eleveEcoleB);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: new Types.ObjectId().toString(), roles: [Role.DIRECTEUR] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('REFUSE à un ENSEIGNANT un élève hors de ses sections', async () => {
    // L'enseignant n'a QUE la section X ; l'élève est en SECTION_A.
    const service = buildService(eleveEcoleA, [
      new Types.ObjectId().toString(),
    ]);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: ENSEIGNANT_A.toString(), roles: [Role.ENSEIGNANT] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('AUTORISE un ENSEIGNANT sur un élève de sa section', async () => {
    const service = buildService(eleveEcoleA, [SECTION_A.toString()]);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: ENSEIGNANT_A.toString(), roles: [Role.ENSEIGNANT] },
        ECOLE_A.toString(),
      ),
    ).resolves.toBeUndefined();
  });

  it('lève NotFoundException sur un élève inexistant', async () => {
    const service = buildService(null);

    await expect(
      service.assertCanAccessEleve(
        new Types.ObjectId().toString(),
        { userId: PARENT_A.toString(), roles: [Role.PARENT] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('lève NotFoundException sur un identifiant non-ObjectId (pas de crash Mongo)', async () => {
    const service = buildService(eleveEcoleA);

    await expect(
      service.assertCanAccessEleve(
        'pas-un-objectid',
        { userId: PARENT_A.toString(), roles: [Role.PARENT] },
        ECOLE_A.toString(),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  /**
   * FAIL-CLOSED sur l'école manquante.
   *
   * `assertScopedAccess` court-circuitait la vérification d'école quand
   * `ecoleId` était vide. Pour un rôle NI parent NI enseignant (SURVEILLANT,
   * ADMIN), les deux autres contrôles sont inertes : l'accès à un élève d'une
   * autre école passait alors sans aucune barrière. On refuse désormais.
   */
  it("REFUSE (fail-closed) un SURVEILLANT sans ecoleId sur un élève d'une autre école", async () => {
    const service = buildService(eleveEcoleB, null);

    await expect(
      service.assertScopedAccess(
        eleveEcoleB as never,
        { userId: new Types.ObjectId().toString(), roles: [Role.SURVEILLANT] },
        '',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('REFUSE (fail-closed) un ecoleId undefined', async () => {
    const service = buildService(eleveEcoleA, null);

    await expect(
      service.assertScopedAccess(
        eleveEcoleA as never,
        { userId: new Types.ObjectId().toString(), roles: [Role.ADMIN] },
        undefined,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
