import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { RegistreConsentementsService } from './registre-consentements.service';
import {
  consentementActif,
  statutConsentement,
  TYPES_CONSENTEMENT,
} from './consentement.schema';

const ECOLE_ID = new Types.ObjectId();
const AUTRE_ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();

function execOf<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}
function chainOf<T>(value: T) {
  return {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

/** Double de document Mongoose : `save()` fige l'état réellement persisté. */
function consentementDoc(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    _id: new Types.ObjectId(),
    ecoleId: ECOLE_ID,
    eleveId: ELEVE_ID,
    type: 'DROIT_IMAGE',
    accord: true,
    documentCode: null,
    documentVersion: null,
    dateSignature: new Date('2026-06-01'),
    dateRetrait: null,
    motifRetrait: null,
    parametres: null,
    historique: [] as unknown[],
    ...overrides,
  };
  doc.save = jest.fn().mockResolvedValue(doc);
  return doc as Record<string, unknown> & {
    save: jest.Mock;
    historique: Array<Record<string, unknown>>;
    dateRetrait: Date | null;
  };
}

function makeConsentementModel(overrides: Record<string, unknown> = {}) {
  return {
    findOneAndUpdate: jest.fn().mockReturnValue(execOf(consentementDoc())),
    findOne: jest.fn().mockReturnValue({
      ...chainOf(null),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue(chainOf([])),
    ...overrides,
  };
}

function makeDocumentModel(overrides: Record<string, unknown> = {}) {
  return {
    findOne: jest.fn().mockReturnValue(chainOf(null)),
    findOneAndUpdate: jest
      .fn()
      .mockReturnValue(chainOf({ version: 'juin 2026', dateMAJ: new Date() })),
    updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 0 })),
    find: jest.fn().mockReturnValue(chainOf([])),
    ...overrides,
  };
}

function makeEleveModel(overrides: Record<string, unknown> = {}) {
  return {
    findOne: jest.fn().mockReturnValue(chainOf({ _id: ELEVE_ID })),
    findOneAndUpdate: jest.fn().mockReturnValue(execOf(null)),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    updateOne: jest.fn().mockReturnValue(execOf({ modifiedCount: 1 })),
    ...overrides,
  };
}

function makeUpload(overrides: Record<string, unknown> = {}) {
  return { deletePhoto: jest.fn().mockResolvedValue(undefined), ...overrides };
}

function makeService(o: Record<string, unknown> = {}) {
  return new RegistreConsentementsService(
    (o.consentementModel ?? makeConsentementModel()) as never,
    (o.documentModel ?? makeDocumentModel()) as never,
    (o.eleveModel ?? makeEleveModel()) as never,
    (o.upload ?? makeUpload()) as never,
  );
}

describe('RegistreConsentementsService', () => {
  beforeEach(() => jest.clearAllMocks());

  // ── Scénario 1 : sept consentements indépendants ───────────────────

  describe('sept consentements indépendants', () => {
    it('couvre les sept types du dossier papier', () => {
      expect([...TYPES_CONSENTEMENT]).toEqual([
        'DROIT_IMAGE',
        'INITIATION_RELIGIEUSE',
        'ACTIVITES_SORTIES',
        'RETRAIT_PAR_TIERS',
        'SOINS_URGENCE',
        'ADMINISTRATION_DOLIPRANE',
        'REGLEMENT_INTERIEUR',
      ]);
    });

    it('rend les sept, y compris ceux jamais renseignés', async () => {
      const consentementModel = makeConsentementModel({
        find: jest.fn().mockReturnValue(
          chainOf([
            {
              type: 'DROIT_IMAGE',
              accord: true,
              dateRetrait: null,
              historique: [],
            },
          ]),
        ),
      });
      const service = makeService({ consentementModel });

      const liste = await service.lister(
        ECOLE_ID.toString(),
        ELEVE_ID.toString(),
      );

      expect(liste).toHaveLength(7);
      // L'absence de réponse est une information : ne rendre que les lignes
      // existantes laisserait croire que les autres n'existent pas.
      expect(liste.find((c) => c.type === 'ACTIVITES_SORTIES')!.statut).toBe(
        'NON_RENSEIGNE',
      );
      expect(liste.find((c) => c.type === 'DROIT_IMAGE')!.statut).toBe(
        'ACCORDE',
      );
    });

    it('écrit un document par couple élève × type', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'ACTIVITES_SORTIES',
        accord: true,
        par: 'directrice@ecole.ml',
      });

      expect(consentementModel.findOneAndUpdate).toHaveBeenCalledWith(
        { ecoleId: ECOLE_ID, eleveId: ELEVE_ID, type: 'ACTIVITES_SORTIES' },
        expect.anything(),
        expect.objectContaining({ upsert: true }),
      );
    });
  });

  // ── Scénario 2 : version du document ───────────────────────────────

  describe('versionnement des documents', () => {
    it('copie la version en vigueur du règlement à la signature', async () => {
      const documentModel = makeDocumentModel({
        findOne: jest.fn().mockReturnValue(chainOf({ version: 'juin 2026' })),
      });
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel, documentModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'REGLEMENT_INTERIEUR',
        accord: true,
        par: 'portail-public',
      });

      const patch = consentementModel.findOneAndUpdate.mock.calls[0][1];
      expect(patch.$set.documentVersion).toBe('juin 2026');
      expect(patch.$set.documentCode).toBe('REGLEMENT_INTERIEUR');
    });

    it('n’attache aucune version aux consentements sans document opposable', async () => {
      const documentModel = makeDocumentModel();
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel, documentModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'DROIT_IMAGE',
        accord: true,
        par: 'directrice@ecole.ml',
      });

      // Inutile d'aller chercher une version pour un type qui n'en a pas.
      expect(documentModel.findOne).not.toHaveBeenCalled();
      expect(
        consentementModel.findOneAndUpdate.mock.calls[0][1].$set
          .documentVersion,
      ).toBeNull();
    });

    it('désactive l’ancienne version sans la supprimer', async () => {
      const documentModel = makeDocumentModel();
      const service = makeService({ documentModel });

      await service.definirDocument(
        ECOLE_ID.toString(),
        'REGLEMENT_INTERIEUR',
        'septembre 2026',
      );

      // Des consentements passés référencent l'ancienne version : la
      // supprimer rendrait leur preuve invérifiable.
      expect(documentModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ actif: true }),
        { $set: { actif: false } },
      );
      expect(documentModel.findOneAndUpdate).toHaveBeenCalled();
    });

    it('refuse un document sans version', async () => {
      const service = makeService();
      await expect(
        service.definirDocument(
          ECOLE_ID.toString(),
          'REGLEMENT_INTERIEUR',
          '  ',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // ── Scénario 3 : retrait indépendant ───────────────────────────────

  describe('retrait indépendant', () => {
    function contexteRetrait(
      doc = consentementDoc(),
      photo = 'ecole/photo.jpg',
    ) {
      const consentementModel = makeConsentementModel({
        findOne: jest.fn().mockReturnValue(execOf(doc)),
      });
      const eleveDoc: Record<string, unknown> = { photoMinioPath: photo };
      eleveDoc.save = jest.fn().mockResolvedValue(eleveDoc);
      const eleveModel = makeEleveModel({
        findOneAndUpdate: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(eleveDoc),
        }),
      });
      const upload = makeUpload();
      return {
        service: makeService({ consentementModel, eleveModel, upload }),
        doc,
        upload,
        eleveModel,
      };
    }

    it('supprime la photo au retrait du droit à l’image', async () => {
      const { service, doc, upload, eleveModel } = contexteRetrait();

      await service.retirer(ECOLE_ID, ELEVE_ID, 'DROIT_IMAGE', {
        par: 'directrice@ecole.ml',
        motif: 'Demande de la famille',
      });

      // Un retrait qui laisserait la photo en place ne serait pas un retrait.
      expect(upload.deletePhoto).toHaveBeenCalledWith('ecole/photo.jpg');
      expect(eleveModel.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: ELEVE_ID, ecoleId: ECOLE_ID },
        { $set: expect.objectContaining({ photoMinioPath: null }) },
        expect.objectContaining({ returnDocument: 'before' }),
      );
      expect(doc.dateRetrait).toBeInstanceOf(Date);
    });

    it('ne touche pas à la photo au retrait d’un autre consentement', async () => {
      const { service, upload } = contexteRetrait(
        consentementDoc({ type: 'ACTIVITES_SORTIES' }),
      );

      await service.retirer(ECOLE_ID, ELEVE_ID, 'ACTIVITES_SORTIES', {
        par: 'directrice@ecole.ml',
      });

      expect(upload.deletePhoto).not.toHaveBeenCalled();
    });

    it('retire le consentement même si le stockage est indisponible', async () => {
      const doc = consentementDoc();
      const consentementModel = makeConsentementModel({
        findOne: jest.fn().mockReturnValue(execOf(doc)),
      });
      const eleveDoc: Record<string, unknown> = {
        photoMinioPath: 'ecole/photo.jpg',
      };
      eleveDoc.save = jest.fn().mockResolvedValue(eleveDoc);
      const service = makeService({
        consentementModel,
        eleveModel: makeEleveModel({
          findOneAndUpdate: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(eleveDoc),
          }),
        }),
        upload: makeUpload({
          deletePhoto: jest.fn().mockRejectedValue(new Error('MinIO down')),
        }),
      });

      // Laisser l'accord en place au motif que MinIO ne répond pas serait le
      // pire des deux mondes.
      await expect(
        service.retirer(ECOLE_ID, ELEVE_ID, 'DROIT_IMAGE', { par: 'd' }),
      ).resolves.toMatchObject({ message: expect.stringContaining('reste à vérifier') });
      expect(doc.dateRetrait).toBeInstanceOf(Date);
    });

    it('refuse de retirer un consentement déjà retiré', async () => {
      const { service } = contexteRetrait(
        consentementDoc({ dateRetrait: new Date('2026-07-01') }),
      );
      await expect(
        service.retirer(ECOLE_ID, ELEVE_ID, 'DROIT_IMAGE', { par: 'd' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuse de retirer un consentement inexistant', async () => {
      const service = makeService();
      await expect(
        service.retirer(ECOLE_ID, ELEVE_ID, 'SOINS_URGENCE', { par: 'd' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // ── Scénario 4 : historique probant ────────────────────────────────

  describe('historique non destructif', () => {
    it('empile un événement à chaque acte, sans écraser', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'DROIT_IMAGE',
        accord: true,
        par: 'directrice@ecole.ml',
      });

      const patch = consentementModel.findOneAndUpdate.mock.calls[0][1];
      expect(patch.$push.historique).toMatchObject({
        action: 'ACCORD',
        par: 'directrice@ecole.ml',
      });
      // `$push`, jamais `$set` : c'est ce qui rend l'historique probant.
      expect(patch.$set.historique).toBeUndefined();
    });

    it('trace le retrait dans l’historique', async () => {
      const doc = consentementDoc();
      const service = makeService({
        consentementModel: makeConsentementModel({
          findOne: jest.fn().mockReturnValue(execOf(doc)),
        }),
      });

      await service.retirer(ECOLE_ID, ELEVE_ID, 'DROIT_IMAGE', {
        par: 'directrice@ecole.ml',
        motif: 'Demande écrite',
      });

      expect(doc.historique).toHaveLength(1);
      expect(doc.historique[0]).toMatchObject({
        action: 'RETRAIT',
        motif: 'Demande écrite',
      });
    });

    it('efface le retrait de l’état courant lors d’un ré-octroi', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'DROIT_IMAGE',
        accord: true,
        par: 'directrice@ecole.ml',
      });

      const patch = consentementModel.findOneAndUpdate.mock.calls[0][1];
      // L'état courant repart de zéro, l'historique garde la trace du retrait.
      expect(patch.$set.dateRetrait).toBeNull();
      expect(patch.$set.motifRetrait).toBeNull();
    });
  });

  // ── Scénario 5 : refus explicite ───────────────────────────────────

  describe('refus explicite distinct de l’absence de réponse', () => {
    it('enregistre le refus comme une décision', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'INITIATION_RELIGIEUSE',
        accord: false,
        par: 'portail-public',
      });

      const patch = consentementModel.findOneAndUpdate.mock.calls[0][1];
      expect(patch.$set.accord).toBe(false);
      expect(patch.$push.historique.action).toBe('REFUS');
    });

    it('distingue REFUSE, RETIRE et NON_RENSEIGNE', () => {
      expect(statutConsentement(null)).toBe('NON_RENSEIGNE');
      expect(statutConsentement({ accord: false, dateRetrait: null })).toBe(
        'REFUSE',
      );
      expect(statutConsentement({ accord: true, dateRetrait: null })).toBe(
        'ACCORDE',
      );
      expect(
        statutConsentement({ accord: true, dateRetrait: new Date() }),
      ).toBe('RETIRE');
    });

    it('ne tient jamais l’absence de réponse pour un accord', () => {
      expect(consentementActif(null)).toBe(false);
      expect(consentementActif({ accord: false, dateRetrait: null })).toBe(
        false,
      );
      expect(consentementActif({ accord: true, dateRetrait: new Date() })).toBe(
        false,
      );
      expect(consentementActif({ accord: true, dateRetrait: null })).toBe(true);
    });
  });

  // ── Scénario 6 : consommation par les autres modules ───────────────

  describe('barrière de publication', () => {
    it('refuse la publication sans consentement enregistré', async () => {
      const service = makeService();
      // Fail-closed : l'absence de réponse n'autorise rien.
      await expect(
        service.assertPublicationImageAutorisee(ECOLE_ID, ELEVE_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuse la publication quand le consentement a été retiré', async () => {
      const service = makeService({
        consentementModel: makeConsentementModel({
          findOne: jest
            .fn()
            .mockReturnValue(
              chainOf({ accord: true, dateRetrait: new Date() }),
            ),
        }),
      });
      await expect(
        service.assertPublicationImageAutorisee(ECOLE_ID, ELEVE_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('autorise la publication quand le consentement est actif', async () => {
      const service = makeService({
        consentementModel: makeConsentementModel({
          findOne: jest
            .fn()
            .mockReturnValue(chainOf({ accord: true, dateRetrait: null })),
        }),
      });
      await expect(
        service.assertPublicationImageAutorisee(ECOLE_ID, ELEVE_ID),
      ).resolves.toBeUndefined();
    });

    it('filtre un lot d’élèves en une seule requête', async () => {
      const autre = new Types.ObjectId();
      const consentementModel = makeConsentementModel({
        find: jest.fn().mockReturnValue(chainOf([{ eleveId: ELEVE_ID }])),
      });
      const service = makeService({ consentementModel });

      const autorises = await service.elevesAvecConsentementActif(
        ECOLE_ID,
        [ELEVE_ID, autre],
        'DROIT_IMAGE',
      );

      expect(autorises.has(ELEVE_ID.toString())).toBe(true);
      expect(autorises.has(autre.toString())).toBe(false);
      // Un album porte sur des dizaines d'enfants : une seule requête.
      expect(consentementModel.find).toHaveBeenCalledTimes(1);
    });

    it('n’interroge pas la base pour un lot vide', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await expect(
        service.elevesAvecConsentementActif(ECOLE_ID, [], 'DROIT_IMAGE'),
      ).resolves.toEqual(new Set());
      expect(consentementModel.find).not.toHaveBeenCalled();
    });
  });

  // ── Cloisonnement ──────────────────────────────────────────────────

  describe('cloisonnement', () => {
    it('refuse d’enregistrer sur un élève d’une autre école', async () => {
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue(chainOf(null)),
      });
      const consentementModel = makeConsentementModel();
      const service = makeService({ eleveModel, consentementModel });

      await expect(
        service.enregistrer({
          ecoleId: AUTRE_ECOLE_ID,
          eleveId: ELEVE_ID,
          type: 'DROIT_IMAGE',
          accord: true,
          par: 'x',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      // Rien n'est écrit avant le contrôle.
      expect(consentementModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('inclut toujours l’école dans le filtre de lecture', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.estActif(ECOLE_ID, ELEVE_ID, 'DROIT_IMAGE');

      expect(consentementModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: ECOLE_ID }),
      );
    });

    it('rejette un identifiant mal formé sans interroger la base', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await expect(
        service.estActif(ECOLE_ID, 'pas-un-objectid', 'DROIT_IMAGE'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(consentementModel.findOne).not.toHaveBeenCalled();
    });
  });

  // ── Projection et instanciation depuis le dossier ──────────────────

  describe('projection sur la fiche élève', () => {
    it('entretient Eleve.consentementImage pour le droit à l’image', async () => {
      const eleveModel = makeEleveModel();
      const service = makeService({ eleveModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'DROIT_IMAGE',
        accord: true,
        par: 'd',
      });

      // Une dizaine de lectures existantes en dépendent (pilotage national,
      // export RGPD, purge, dépôt de photo).
      expect(eleveModel.updateOne).toHaveBeenCalledWith(
        { _id: ELEVE_ID, ecoleId: ECOLE_ID },
        expect.objectContaining({
          $set: expect.objectContaining({
            consentementImage: expect.objectContaining({ accord: true }),
          }),
        }),
      );
    });

    it('ne projette rien pour les six autres types', async () => {
      const eleveModel = makeEleveModel();
      const service = makeService({ eleveModel });

      await service.enregistrer({
        ecoleId: ECOLE_ID,
        eleveId: ELEVE_ID,
        type: 'ACTIVITES_SORTIES',
        accord: true,
        par: 'd',
      });

      // Ces types n'ont aucun équivalent sur la fiche élève — c'est
      // précisément le manque que cette story corrige.
      expect(eleveModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('instanciation depuis un dossier', () => {
    const dossier = {
      _id: new Types.ObjectId(),
      ecoleId: ECOLE_ID,
      autorisations: {
        droitImage: true,
        initiationIslamique: false,
        activitesSorties: true,
        retraitParPersonnesAutorisees: null,
        reglementInterieurAccepte: true,
      },
      medical: { autorisationDoliprane: true, seuilTemperatureDoliprane: 38.5 },
      responsables: [{ nomComplet: 'Mariam Traoré' }],
    };

    it('n’instancie que les autorisations réellement renseignées', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      const resultat = await service.enregistrerDepuisDossier(
        dossier,
        ELEVE_ID,
        'portail-public',
      );

      // `retraitParPersonnesAutorisees` est nul : prêter au parent un refus
      // qu'il n'a pas formulé serait aussi faux que lui prêter un accord.
      expect(resultat.enregistres).toBe(5);
      const types = consentementModel.findOneAndUpdate.mock.calls.map(
        (c) => c[0].type,
      );
      expect(types).not.toContain('RETRAIT_PAR_TIERS');
      expect(types).toContain('ADMINISTRATION_DOLIPRANE');
    });

    it('conserve le refus explicite du dossier', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrerDepuisDossier(
        dossier,
        ELEVE_ID,
        'portail-public',
      );

      const religieux = consentementModel.findOneAndUpdate.mock.calls.find(
        (c) => c[0].type === 'INITIATION_RELIGIEUSE',
      );
      expect(religieux[1].$set.accord).toBe(false);
    });

    it('attache le seuil de fièvre au consentement Doliprane', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrerDepuisDossier(
        dossier,
        ELEVE_ID,
        'portail-public',
      );

      const doliprane = consentementModel.findOneAndUpdate.mock.calls.find(
        (c) => c[0].type === 'ADMINISTRATION_DOLIPRANE',
      );
      // Le seuil vit AVEC la décision qu'il qualifie, pas en constante de code.
      expect(doliprane[1].$set.parametres).toEqual({ seuilTemperature: 38.5 });
    });

    it('retombe sur 38,5 °C quand le dossier ne précise pas de seuil', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      await service.enregistrerDepuisDossier(
        { ...dossier, medical: { autorisationDoliprane: true } },
        ELEVE_ID,
        'portail-public',
      );

      const doliprane = consentementModel.findOneAndUpdate.mock.calls.find(
        (c) => c[0].type === 'ADMINISTRATION_DOLIPRANE',
      );
      expect(doliprane[1].$set.parametres).toEqual({ seuilTemperature: 38.5 });
    });

    it('n’enregistre rien pour un dossier sans autorisation', async () => {
      const consentementModel = makeConsentementModel();
      const service = makeService({ consentementModel });

      const resultat = await service.enregistrerDepuisDossier(
        { ecoleId: ECOLE_ID },
        ELEVE_ID,
        'portail-public',
      );

      expect(resultat.enregistres).toBe(0);
      expect(consentementModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});
