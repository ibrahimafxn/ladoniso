import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SanteService } from './sante.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const VALID_KEY = 'a'.repeat(64);
const ECOLE = 'ecole1';
const USER = { userId: 'u1', roles: ['DIRECTEUR'] };

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

/** SectionAccess factice — `null` = aucune restriction de section. */
function makeSectionAccess() {
  return { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };
}

function makeModel(doc: unknown) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
      exec: jest.fn().mockResolvedValue(doc),
    }),
  };
}

describe('SanteService', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = makeCrypto();
  });

  describe('getSante', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new SanteService(
        makeModel(null) as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(
        service.getSante('nonexistent', ECOLE, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('retourne null si sante est absent', async () => {
      const model = makeModel({ _id: '1', ecoleId: ECOLE, sante: null });
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(service.getSante('1', ECOLE, USER)).resolves.toBeNull();
    });

    it('déchiffre correctement les champs', async () => {
      const allergies = crypto.encrypt('arachides');
      const traitements = crypto.encrypt('ventoline');
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        sante: {
          allergies,
          pathologies: null,
          traitements,
          medecinContact: null,
          updatedAt: new Date(),
        },
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.getSante('1', ECOLE, USER);
      expect(result?.allergies).toBe('arachides');
      expect(result?.traitements).toBe('ventoline');
      expect(result?.pathologies).toBeNull();
    });

    it('refuse la lecture parent si l’élève n’est pas rattaché au parent', async () => {
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        parentIds: ['autre-parent'],
        sante: null,
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      await expect(
        service.getSante('1', ECOLE, { userId: 'parent-1', roles: ['PARENT'] }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('renvoie aussi la demande parent en attente, déchiffrée', async () => {
      const submittedAt = new Date('2026-07-01T10:00:00Z');
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        parentIds: ['parent-1'],
        sante: null,
        santeDemandeParent: {
          allergies: crypto.encrypt('lait'),
          pathologies: crypto.encrypt('asthme'),
          traitements: null,
          medecinContact: null,
          submittedAt,
          statut: 'en_attente',
        },
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      const result = await service.getSante('1', ECOLE, {
        userId: 'parent-1',
        roles: ['PARENT'],
      });

      expect(result?.allergies).toBeNull();
      expect(result?.demandeParent).toMatchObject({
        allergies: 'lait',
        pathologies: 'asthme',
        statut: 'en_attente',
        submittedAt,
      });
    });
  });

  describe('updateSante', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
          exec: jest.fn().mockResolvedValue(null),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(
        service.updateSante('x', { allergies: 'test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('chiffre et sauvegarde les champs', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        sante: null as unknown,
        santeDemandeParent: { statut: 'en_attente' },
        save,
      };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
          exec: jest.fn().mockResolvedValue(eleveDoc),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.updateSante('1', {
        allergies: 'arachides',
        traitements: 'ventoline',
      });

      expect(save).toHaveBeenCalled();
      expect(eleveDoc.santeDemandeParent).toBeNull();
      expect(result.allergies).toBe('arachides');
      expect(result.traitements).toBe('ventoline');
      expect(result.pathologies).toBeNull();
      // Vérifie que les données stockées sont chiffrées
      const stored = eleveDoc.sante as { allergies: string };
      expect(stored.allergies).not.toBe('arachides');
      expect(crypto.decrypt(stored.allergies)).toBe('arachides');
    });

    it('stocke null pour les champs absents', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', sante: null as unknown, save };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
          exec: jest.fn().mockResolvedValue(eleveDoc),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.updateSante('1', {});
      expect(result.allergies).toBeNull();
      expect(result.pathologies).toBeNull();
    });

    it('normalise les espaces et ne chiffre pas les valeurs vides', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', sante: null as unknown, save };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      const result = await service.updateSante('1', {
        allergies: '  arachides  ',
        traitements: '   ',
      });

      expect(result.allergies).toBe('arachides');
      expect(result.traitements).toBeNull();
      const stored = eleveDoc.sante as {
        allergies: string;
        traitements: null;
      };
      expect(crypto.decrypt(stored.allergies)).toBe('arachides');
      expect(stored.traitements).toBeNull();
    });
  });

  describe('proposerCorrectionParent', () => {
    function makeUserModel(directionAdminIds: string[]) {
      return {
        find: jest.fn().mockReturnValue({
          select: () => ({
            lean: () => ({
              exec: jest
                .fn()
                .mockResolvedValue(
                  directionAdminIds.map((id) => ({ _id: id })),
                ),
            }),
          }),
        }),
      };
    }

    function makeNotificationRules() {
      return {
        dispatch: jest.fn().mockResolvedValue({ requested: 1, created: 1 }),
      };
    }

    it('filtre par école, élève et parent avant de stocker la demande chiffrée, et notifie la direction', async () => {
      const ecoleId = new Types.ObjectId().toHexString();
      const eleveId = new Types.ObjectId().toHexString();
      const parentId = new Types.ObjectId().toHexString();
      const directeurId = new Types.ObjectId().toHexString();
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: eleveId,
        prenom: 'Alexis',
        nom: 'Coulibaly',
        santeDemandeParent: null as unknown,
        save,
      };
      const model = {
        findById: jest.fn(),
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      };
      const userModel = makeUserModel([directeurId]);
      const notificationRules = makeNotificationRules();
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
        userModel as never,
        notificationRules as never,
      );

      const result = await service.proposerCorrectionParent(
        eleveId,
        { pathologies: '  Asthme  ', traitements: 'Ventoline' },
        ecoleId,
        parentId,
      );

      expect(model.findOne).toHaveBeenCalledWith({
        _id: expect.any(Types.ObjectId),
        ecoleId: expect.any(Types.ObjectId),
        parentIds: expect.any(Types.ObjectId),
        parentIdsRevoques: { $ne: new Types.ObjectId(parentId) },
      });
      expect(save).toHaveBeenCalled();
      expect(result).toMatchObject({
        allergies: null,
        pathologies: 'Asthme',
        traitements: 'Ventoline',
        medecinContact: null,
        statut: 'en_attente',
      });
      const stored = eleveDoc.santeDemandeParent as {
        pathologies: string;
        traitements: string;
      };
      expect(stored.pathologies).not.toBe('Asthme');
      expect(crypto.decrypt(stored.pathologies)).toBe('Asthme');
      expect(crypto.decrypt(stored.traitements)).toBe('Ventoline');

      // Régression : la direction doit être notifiée de la demande à traiter.
      expect(userModel.find).toHaveBeenCalledWith({
        ecoleId,
        roles: { $in: ['DIRECTEUR', 'ADMIN'] },
      });
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId,
          type: 'VALIDATION_REQUISE',
          recipients: { directionAdmins: [directeurId] },
          ressourceId: eleveId,
        }),
      );
    });

    it('refuse une proposition parent hors périmètre', async () => {
      const model = {
        findById: jest.fn(),
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
        makeUserModel([]) as never,
        makeNotificationRules() as never,
      );

      await expect(
        service.proposerCorrectionParent(
          new Types.ObjectId().toHexString(),
          { allergies: 'lait' },
          new Types.ObjectId().toHexString(),
          new Types.ObjectId().toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('accepterDemandeParent', () => {
    it('transfère la demande chiffrée vers la fiche officielle et efface la demande', async () => {
      const ecoleId = ECOLE;
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        ecoleId,
        sante: null as unknown,
        santeDemandeParent: {
          allergies: crypto.encrypt('Asthme'),
          pathologies: null,
          traitements: crypto.encrypt('Ventoline'),
          medecinContact: null,
        },
        save,
      };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
      );

      const result = await service.accepterDemandeParent('1', ecoleId);

      expect(save).toHaveBeenCalled();
      expect(eleveDoc.santeDemandeParent).toBeNull();
      const stored = eleveDoc.sante as {
        allergies: string;
        traitements: string;
      };
      expect(crypto.decrypt(stored.allergies)).toBe('Asthme');
      expect(crypto.decrypt(stored.traitements)).toBe('Ventoline');
      expect(result.allergies).toBe('Asthme');
      expect(result.traitements).toBe('Ventoline');
      expect(result.demandeParent).toBeNull();
    });

    it('lève NotFoundException si aucune demande en attente', async () => {
      const eleveDoc = { _id: '1', ecoleId: ECOLE, santeDemandeParent: null };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
      );

      await expect(service.accepterDemandeParent('1', ECOLE)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('refuse si l’école ne correspond pas', async () => {
      const eleveDoc = {
        _id: '1',
        ecoleId: 'autre-ecole',
        santeDemandeParent: { allergies: null },
      };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
      );

      await expect(service.accepterDemandeParent('1', ECOLE)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('rejeterDemandeParent', () => {
    it('efface la demande sans toucher à la fiche officielle', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const officialAllergies = crypto.encrypt('Arachides');
      const eleveDoc = {
        _id: '1',
        ecoleId: ECOLE,
        sante: {
          allergies: officialAllergies,
          pathologies: null,
          traitements: null,
          medecinContact: null,
          updatedAt: new Date(),
        },
        santeDemandeParent: { allergies: crypto.encrypt('Autre chose') },
        save,
      };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
      );

      const result = await service.rejeterDemandeParent('1', ECOLE);

      expect(save).toHaveBeenCalled();
      expect(eleveDoc.santeDemandeParent).toBeNull();
      expect(result.allergies).toBe('Arachides');
      expect(result.demandeParent).toBeNull();
    });

    it('lève NotFoundException si aucune demande en attente', async () => {
      const eleveDoc = { _id: '1', ecoleId: ECOLE, santeDemandeParent: null };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
      );

      await expect(service.rejeterDemandeParent('1', ECOLE)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  /**
   * La fiche santé ne se limitait à quatre textes libres que parce que
   * l'écran ne montrait qu'eux : vaccinations, autorisation de soins, mesures
   * et assurance existaient déjà en base, alimentées par l'entretien
   * d'inscription, sans jamais ressortir ni pouvoir être corrigées.
   */
  describe('updateSante — périmètre direction', () => {
    /** Document Mongoose factice : `save()` fige l'état réellement persisté. */
    function docSante(sante: Record<string, unknown> | null) {
      const doc: Record<string, unknown> = {
        _id: '1',
        ecoleId: { toString: () => ECOLE },
        prenom: 'Awa',
        nom: 'Coulibaly',
        sante,
        santeDemandeParent: null,
      };
      doc.save = jest.fn().mockResolvedValue(doc);
      return doc;
    }

    function servicePour(
      doc: Record<string, unknown>,
      completude?: { rafraichir: jest.Mock },
    ) {
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
          exec: jest.fn().mockResolvedValue(doc),
        }),
      };
      return new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
        {} as never,
        {} as never,
        completude as never,
      );
    }

    it('écrit vaccinations, mesures et assurance', async () => {
      const doc = docSante(null);
      const service = servicePour(doc);

      await service.updateSante(
        '1',
        {
          vaccinationsAJour: true,
          autorisationDoliprane: false,
          poids: '14 kg',
          taille: '95 cm',
          numeroAssuranceMaladie: 'AM-42',
        },
        ECOLE,
      );

      const sante = doc.sante as Record<string, unknown>;
      expect(sante.vaccinationsAJour).toBe(true);
      // Un refus est une décision opposable : il s'écrit tel quel.
      expect(sante.autorisationDoliprane).toBe(false);
      expect(sante.poids).toBe('14 kg');
      // Donnée de santé identifiante : chiffrée, comme les textes libres.
      expect(sante.numeroAssuranceMaladie).not.toBe('AM-42');
      expect(
        crypto.decryptIfPresent(sante.numeroAssuranceMaladie as string),
      ).toBe('AM-42');
    });

    /**
     * Le point le plus dangereux de cette route : un enregistrement partiel
     * ne doit jamais effacer ce que personne n'a demandé à modifier. Corriger
     * une allergie ne peut pas faire disparaître un statut vaccinal.
     */
    it('préserve ce que le patch ne mentionne pas', async () => {
      const doc = docSante({
        allergies: null,
        pathologies: null,
        traitements: null,
        medecinContact: null,
        vaccinationsAJour: true,
        autorisationDoliprane: true,
        seuilTemperatureDoliprane: 38.5,
        poids: '14 kg',
        taille: '95 cm',
        numeroAssuranceMaladie: null,
        asthme: null,
        eczema: null,
        dateMesures: null,
      });
      const service = servicePour(doc);

      await service.updateSante('1', { allergies: 'arachide' }, ECOLE);

      const sante = doc.sante as Record<string, unknown>;
      expect(sante.vaccinationsAJour).toBe(true);
      expect(sante.seuilTemperatureDoliprane).toBe(38.5);
      expect(sante.poids).toBe('14 kg');
    });

    /** Une mesure n'a de valeur que datée : le relevé s'horodate au changement. */
    it('date les mesures quand elles changent', async () => {
      const doc = docSante(null);
      const service = servicePour(doc);

      await service.updateSante('1', { poids: '15 kg' }, ECOLE);

      expect((doc.sante as Record<string, unknown>).dateMesures).toBeInstanceOf(
        Date,
      );
    });

    it('ne redate pas des mesures inchangées', async () => {
      const veille = new Date('2026-08-01T00:00:00.000Z');
      const doc = docSante({
        allergies: null,
        pathologies: null,
        traitements: null,
        medecinContact: null,
        poids: '14 kg',
        taille: '95 cm',
        dateMesures: veille,
      });
      const service = servicePour(doc);

      await service.updateSante('1', { allergies: 'arachide' }, ECOLE);

      expect((doc.sante as Record<string, unknown>).dateMesures).toBe(veille);
    });

    /**
     * La moitié du domaine SANTÉ du score se saisit ici. Sans ce
     * rafraîchissement, la fiche se remplissait et le pourcentage restait figé
     * sur l'état d'avant — la direction voyait son travail refusé par un
     * compteur qui n'avait pas été relu.
     */
    it('rafraîchit le score de complétude', async () => {
      const completude = { rafraichir: jest.fn().mockResolvedValue(undefined) };
      const service = servicePour(docSante(null), completude);

      await service.updateSante('1', { allergies: 'arachide' }, ECOLE);

      expect(completude.rafraichir).toHaveBeenCalledWith(ECOLE, '1');
    });
  });
});
