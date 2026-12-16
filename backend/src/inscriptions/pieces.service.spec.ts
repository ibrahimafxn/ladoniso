import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { PiecesService, TAILLE_MAX_PIECE_OCTETS } from './pieces.service';

const ECOLE_ID = new Types.ObjectId();
const AUTRE_ECOLE_ID = new Types.ObjectId();
const DOSSIER_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const PIECE_ID = new Types.ObjectId();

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

/**
 * Double de document Mongoose : `save()` enregistre l'état, ce qui permet
 * d'assertionner sur ce qui a RÉELLEMENT été persisté plutôt que sur
 * l'argument d'un mock.
 */
function pieceDoc(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    _id: PIECE_ID,
    ecoleId: ECOLE_ID,
    dossierId: DOSSIER_ID,
    eleveId: null,
    anneeScol: '2026-2027',
    code: 'PHOTO_IDENTITE',
    libelle: "Photo d'identité",
    obligatoire: true,
    quantiteAttendue: 1,
    rattacheA: { type: 'DOSSIER', index: null, libelle: null },
    statut: 'ATTENDUE',
    fichiers: [],
    deposeeLe: null,
    valideeLe: null,
    valideePar: null,
    motifRefus: null,
    refuseeLe: null,
    reportableAnneeSuivante: false,
    reporteeDe: null,
    ...overrides,
  };
  doc.save = jest.fn().mockResolvedValue(doc);
  doc.toObject = jest.fn(() => ({ ...doc }));
  return doc as Record<string, unknown> & {
    save: jest.Mock;
    fichiers: Array<Record<string, unknown>>;
    statut: string;
  };
}

function makePieceModel(overrides: Record<string, unknown> = {}) {
  return {
    create: jest.fn((doc) =>
      Promise.resolve({ ...doc, _id: new Types.ObjectId() }),
    ),
    findOne: jest.fn().mockReturnValue({
      ...chainOf(null),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue(chainOf([])),
    ...overrides,
  };
}

function makeDossierModel(overrides: Record<string, unknown> = {}) {
  return {
    findOne: jest.fn().mockReturnValue(chainOf(null)),
    findById: jest.fn().mockReturnValue(execOf(null)),
    find: jest.fn().mockReturnValue(chainOf([])),
    updateOne: jest
      .fn()
      .mockReturnValue(execOf({ matchedCount: 1, modifiedCount: 1 })),
    updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 0 })),
    ...overrides,
  };
}

function makeUpload(overrides: Record<string, unknown> = {}) {
  return {
    uploadFile: jest.fn().mockResolvedValue('chemin'),
    getSignedUrl: jest.fn().mockResolvedValue('https://minio/signe'),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeService(o: Record<string, unknown> = {}) {
  return new PiecesService(
    (o.pieceModel ?? makePieceModel()) as never,
    (o.dossierModel ?? makeDossierModel()) as never,
    (o.campagneModel ?? {
      findById: jest.fn().mockReturnValue(chainOf(null)),
    }) as never,
    (o.schoolModel ?? {
      findOne: jest.fn().mockReturnValue(chainOf({ _id: ECOLE_ID })),
    }) as never,
    (o.upload ?? makeUpload()) as never,
  );
}

/** Objet appartenant à CE dossier : supprimable lors d'un remplacement. */
const CHEMIN_DU_DOSSIER = `${ECOLE_ID.toString()}/dossiers/${DOSSIER_ID.toString()}/PHOTO_IDENTITE-0-1.jpg`;
/** Objet d'un dossier d'une année précédente : jamais supprimable. */
const CHEMIN_ANNEE_PRECEDENTE = `${ECOLE_ID.toString()}/dossiers/${new Types.ObjectId().toString()}/EXTRAIT_NAISSANCE-0-1.jpg`;

const fichierValide = {
  buffer: Buffer.from('contenu'),
  mimetype: 'image/jpeg',
  originalname: 'photo.jpg',
  size: 7,
};

describe('PiecesService', () => {
  beforeEach(() => jest.clearAllMocks());

  // ── Génération ─────────────────────────────────────────────────────

  describe('génération du référentiel', () => {
    const dossierBase = {
      _id: DOSSIER_ID,
      ecoleId: ECOLE_ID,
      anneeScol: '2026-2027',
      campagneId: null,
      typeDemande: 'INSCRIPTION' as const,
      categorie: 'ELEMENTAIRE' as const,
      eleveId: null,
      responsables: [{ nomComplet: 'Adama Coulibaly' }],
      personnesAutorisees: [],
    };

    it('crée les pièces attendues du dossier', async () => {
      const pieceModel = makePieceModel();
      const service = makeService({ pieceModel });

      const resultat = await service.genererPourDossier(dossierBase);

      expect(resultat.creees).toBeGreaterThan(0);
      const codes = pieceModel.create.mock.calls.map((c) => c[0].code);
      expect(codes).toContain('EXTRAIT_NAISSANCE');
      expect(codes).toContain('PHOTO_IDENTITE');
    });

    it('applique le référentiel de la campagne quand il est configuré', async () => {
      const pieceModel = makePieceModel();
      const campagneModel = {
        findById: jest.fn().mockReturnValue(
          chainOf({
            piecesRequises: {
              INSCRIPTION: { ELEMENTAIRE: ['ATTESTATION_ASSURANCE'] },
            },
          }),
        ),
      };
      const service = makeService({ pieceModel, campagneModel });

      await service.genererPourDossier({
        ...dossierBase,
        campagneId: new Types.ObjectId(),
      });

      expect(pieceModel.create.mock.calls.map((c) => c[0].code)).toEqual([
        'ATTESTATION_ASSURANCE',
      ]);
    });

    it('reporte une pièce pérenne déjà validée les années précédentes', async () => {
      const anterieure = {
        _id: new Types.ObjectId(),
        fichiers: [{ minioPath: 'ecole/x.jpg' }],
        deposeeLe: new Date('2025-09-01'),
      };
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(chainOf(anterieure)),
      });
      const service = makeService({ pieceModel });

      await service.genererPourDossier({
        ...dossierBase,
        typeDemande: 'REINSCRIPTION',
        eleveId: ELEVE_ID,
      });

      const naissance = pieceModel.create.mock.calls
        .map((c) => c[0])
        .find((p) => p.code === 'EXTRAIT_NAISSANCE');
      // L'extrait d'acte de naissance ne se redemande pas chaque année.
      expect(naissance.statut).toBe('REPORTEE');
      expect(naissance.reporteeDe).toBe(anterieure._id);
      expect(naissance.fichiers).toEqual(anterieure.fichiers);
    });

    it('ne reporte rien quand l’élève n’est pas encore rattaché', async () => {
      const pieceModel = makePieceModel({
        findOne: jest
          .fn()
          .mockReturnValue(chainOf({ _id: new Types.ObjectId() })),
      });
      const service = makeService({ pieceModel });

      await service.genererPourDossier({ ...dossierBase, eleveId: null });

      // Sans élève, chercher un antécédent reviendrait à reporter la pièce
      // d'un enfant homonyme.
      expect(pieceModel.findOne).not.toHaveBeenCalled();
      const statuts = pieceModel.create.mock.calls.map((c) => c[0].statut);
      expect(statuts.every((s: string) => s === 'ATTENDUE')).toBe(true);
    });

    it('absorbe silencieusement un doublon : la génération est rejouable', async () => {
      const pieceModel = makePieceModel({
        create: jest.fn().mockRejectedValue(new Error('E11000 duplicate key')),
      });
      const service = makeService({ pieceModel });

      // Cas normal d'un second appel : rien à créer, rien à signaler.
      await expect(service.genererPourDossier(dossierBase)).resolves.toEqual({
        creees: 0,
        echecs: 0,
      });
    });

    it('trace les vrais incidents sans faire échouer le dépôt', async () => {
      const pieceModel = makePieceModel({
        create: jest.fn().mockRejectedValue(new Error('connexion perdue')),
      });
      const service = makeService({ pieceModel });
      const erreur = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      // Une famille qui a rempli tout le formulaire ne doit pas être
      // renvoyée à cause du référentiel — mais un dossier sans pièces ne
      // doit pas non plus passer inaperçu.
      const resultat = await service.genererPourDossier(dossierBase);

      expect(resultat.creees).toBe(0);
      expect(resultat.echecs).toBeGreaterThan(0);
      expect(erreur).toHaveBeenCalled();
      jest.restoreAllMocks();
    });

    it('régénère le référentiel d’un dossier existant, dans son école', async () => {
      const pieceModel = makePieceModel();
      const dossierModel = makeDossierModel({
        findOne: jest.fn().mockReturnValue(
          chainOf({
            _id: DOSSIER_ID,
            numeroDossier: 'INS-2026-00001',
            anneeScol: '2026-2027',
            campagneId: null,
            typeDemande: 'INSCRIPTION',
            categorie: 'CRECHE',
            eleveId: null,
            responsables: [{ nomComplet: 'Adama Coulibaly' }],
            personnesAutorisees: [{ nomComplet: 'Awa Traoré' }],
          }),
        ),
      });
      const service = makeService({ pieceModel, dossierModel });

      const resultat = await service.regenerer(
        ECOLE_ID.toString(),
        DOSSIER_ID.toString(),
      );

      expect(resultat.creees).toBeGreaterThan(0);
      // L'école du JWT fait partie du filtre de chargement.
      expect(dossierModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: ECOLE_ID }),
      );
      // La personne habilitée ajoutée après coup voit sa pièce réclamée.
      expect(pieceModel.create.mock.calls.map((c) => c[0].code)).toContain(
        'PIECE_ID_PERSONNE_HABILITEE',
      );
    });

    it('ne régénère pas le dossier d’une autre école', async () => {
      const service = makeService();

      await expect(
        service.regenerer(AUTRE_ECOLE_ID.toString(), DOSSIER_ID.toString()),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── Dépôt ──────────────────────────────────────────────────────────

  describe('dépôt d’un fichier', () => {
    function serviceAvecPiece(
      piece: ReturnType<typeof pieceDoc>,
      upload = makeUpload(),
    ) {
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(piece)),
        find: jest.fn().mockReturnValue(chainOf([piece])),
      });
      const dossierModel = makeDossierModel();
      return {
        service: makeService({ pieceModel, dossierModel, upload }),
        pieceModel,
        upload,
      };
    }

    it('passe la pièce en DEPOSEE quand la quantité attendue est atteinte', async () => {
      const piece = pieceDoc();
      const { service } = serviceAvecPiece(piece);

      await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      expect(piece.statut).toBe('DEPOSEE');
      expect(piece.fichiers).toHaveLength(1);
    });

    it('reste ATTENDUE tant que les 4 photos ne sont pas là', async () => {
      const piece = pieceDoc({ quantiteAttendue: 4 });
      const { service } = serviceAvecPiece(piece);

      const reponse = await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      expect(piece.statut).toBe('ATTENDUE');
      expect(reponse.message).toContain('1/4');
    });

    it('refuse un dépôt au-delà de la quantité attendue', async () => {
      const piece = pieceDoc({
        quantiteAttendue: 1,
        fichiers: [{ minioPath: 'deja.jpg' }],
        statut: 'DEPOSEE',
      });
      const { service } = serviceAvecPiece(piece);

      await expect(
        service.deposerParDirection(
          ECOLE_ID.toString(),
          PIECE_ID.toString(),
          fichierValide,
          'directrice@ecole.ml',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('remplace les fichiers précédents après un refus', async () => {
      // Sinon la photo refusée resterait comptée dans la quantité attendue
      // et la pièce paraîtrait complète alors qu'elle ne l'est pas.
      const piece = pieceDoc({
        quantiteAttendue: 1,
        statut: 'ATTENDUE',
        motifRefus: 'Photo illisible',
        fichiers: [{ minioPath: CHEMIN_DU_DOSSIER }],
      });
      const upload = makeUpload();
      const { service } = serviceAvecPiece(piece, upload);

      await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      expect(piece.fichiers).toHaveLength(1);
      expect(piece.motifRefus).toBeNull();
      expect(piece.statut).toBe('DEPOSEE');
      expect(upload.deletePhoto).toHaveBeenCalledWith(CHEMIN_DU_DOSSIER);
    });

    it('ne supprime jamais le fichier reporté d’une année précédente', async () => {
      // Une pièce reportée pointe vers l'objet d'un AUTRE dossier, celui de
      // l'an dernier. Le refuser puis en redéposer un aurait effacé
      // l'original, et donc troué l'archive de l'année précédente.
      const piece = pieceDoc({
        statut: 'ATTENDUE',
        motifRefus: 'Document trop ancien',
        reporteeDe: new Types.ObjectId(),
        fichiers: [{ minioPath: CHEMIN_ANNEE_PRECEDENTE }],
      });
      const upload = makeUpload();
      const { service } = serviceAvecPiece(piece, upload);

      await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      expect(upload.deletePhoto).not.toHaveBeenCalled();
      expect(piece.fichiers).toHaveLength(1);
    });

    it('conserve le dépôt même si la suppression de l’ancien fichier échoue', async () => {
      const piece = pieceDoc({
        statut: 'ATTENDUE',
        motifRefus: 'Illisible',
        fichiers: [{ minioPath: CHEMIN_DU_DOSSIER }],
      });
      const upload = makeUpload({
        deletePhoto: jest
          .fn()
          .mockRejectedValue(new Error('MinIO indisponible')),
      });
      const { service } = serviceAvecPiece(piece, upload);

      // Un objet orphelin est sans conséquence ; perdre le dépôt d'une
      // famille n'en est pas une.
      await expect(
        service.deposerParDirection(
          ECOLE_ID.toString(),
          PIECE_ID.toString(),
          fichierValide,
          'directrice@ecole.ml',
        ),
      ).resolves.toBeDefined();
      expect(piece.save).toHaveBeenCalled();
    });

    it('refuse de remplacer une pièce déjà validée par l’école', async () => {
      const piece = pieceDoc({
        statut: 'VALIDEE',
        fichiers: [{ minioPath: 'ok.jpg' }],
      });
      const { service } = serviceAvecPiece(piece);

      await expect(
        service.deposerParDirection(
          ECOLE_ID.toString(),
          PIECE_ID.toString(),
          fichierValide,
          'directrice@ecole.ml',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejette un format non accepté', async () => {
      const piece = pieceDoc();
      const { service, upload } = serviceAvecPiece(piece);

      await expect(
        service.deposerParDirection(
          ECOLE_ID.toString(),
          PIECE_ID.toString(),
          { ...fichierValide, mimetype: 'application/x-msdownload' },
          'directrice@ecole.ml',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(upload.uploadFile).not.toHaveBeenCalled();
    });

    it('accepte le HEIC des iPhone et le PDF', async () => {
      for (const mimetype of ['image/heic', 'application/pdf']) {
        const piece = pieceDoc();
        const { service } = serviceAvecPiece(piece);
        await expect(
          service.deposerParDirection(
            ECOLE_ID.toString(),
            PIECE_ID.toString(),
            { ...fichierValide, mimetype },
            'directrice@ecole.ml',
          ),
        ).resolves.toBeDefined();
      }
    });

    it('rejette un fichier trop volumineux', async () => {
      const piece = pieceDoc();
      const { service, upload } = serviceAvecPiece(piece);

      await expect(
        service.deposerParDirection(
          ECOLE_ID.toString(),
          PIECE_ID.toString(),
          {
            ...fichierValide,
            buffer: Buffer.alloc(TAILLE_MAX_PIECE_OCTETS + 1),
          },
          'directrice@ecole.ml',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(upload.uploadFile).not.toHaveBeenCalled();
    });

    it('préfixe le chemin de stockage par l’école', async () => {
      const piece = pieceDoc();
      const upload = makeUpload();
      const { service } = serviceAvecPiece(piece, upload);

      await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      const chemin = upload.uploadFile.mock.calls[0][0] as string;
      expect(chemin.startsWith(`${ECOLE_ID.toString()}/dossiers/`)).toBe(true);
      expect(chemin).toContain(DOSSIER_ID.toString());
    });

    it('ne divulgue jamais le chemin de stockage dans la réponse', async () => {
      const piece = pieceDoc();
      const { service } = serviceAvecPiece(piece);

      const reponse = await service.deposerParDirection(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        fichierValide,
        'directrice@ecole.ml',
      );

      expect(JSON.stringify(reponse)).not.toContain('minioPath');
    });
  });

  // ── Cloisonnement ──────────────────────────────────────────────────

  describe('cloisonnement', () => {
    it('ne trouve pas une pièce d’une autre école', async () => {
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(null)),
      });
      const service = makeService({ pieceModel });

      await expect(
        service.valider(AUTRE_ECOLE_ID.toString(), PIECE_ID.toString(), 'x'),
      ).rejects.toBeInstanceOf(NotFoundException);

      // L'école du JWT fait partie du FILTRE, elle n'est pas comparée après
      // coup : c'est ce qui rend le contrôle fail-closed.
      expect(pieceModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: AUTRE_ECOLE_ID }),
      );
    });

    it('ne délivre aucune URL signée pour une pièce d’une autre école', async () => {
      const upload = makeUpload();
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(null)),
      });
      const service = makeService({ pieceModel, upload });

      await expect(
        service.urlFichier(AUTRE_ECOLE_ID.toString(), PIECE_ID.toString(), 0),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(upload.getSignedUrl).not.toHaveBeenCalled();
    });

    it('refuse un identifiant de pièce mal formé sans interroger la base', async () => {
      const pieceModel = makePieceModel();
      const service = makeService({ pieceModel });

      await expect(
        service.valider(ECOLE_ID.toString(), 'pas-un-objectid', 'x'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(pieceModel.findOne).not.toHaveBeenCalled();
    });

    it('signe une URL de courte durée pour la bonne école', async () => {
      const upload = makeUpload();
      const piece = pieceDoc({
        fichiers: [{ minioPath: 'ecole/x.jpg', nomOriginal: 'acte.pdf' }],
      });
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(piece)),
      });
      const service = makeService({ pieceModel, upload });

      const reponse = await service.urlFichier(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        0,
      );

      expect(reponse.url).toBe('https://minio/signe');
      expect(reponse.expireDansSecondes).toBeLessThanOrEqual(600);
      expect(upload.getSignedUrl).toHaveBeenCalledWith('ecole/x.jpg', 300);
    });

    it('exige le couple numéro + date de naissance au dépôt public', async () => {
      const service = makeService();

      await expect(
        service.deposerParParent(
          'ladoniso',
          PIECE_ID.toString(),
          { numeroDossier: 'INS-2026-00001' },
          fichierValide,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuse un dépôt sur un dossier clos', async () => {
      const dossierModel = makeDossierModel({
        findOne: jest
          .fn()
          .mockReturnValue(
            chainOf({ _id: DOSSIER_ID, ecoleId: ECOLE_ID, statut: 'REFUSE' }),
          ),
      });
      const pieceModel = makePieceModel();
      const service = makeService({ dossierModel, pieceModel });

      // Accepter des fichiers laisserait croire que la demande est vivante.
      await expect(
        service.deposerParParent(
          'ladoniso',
          PIECE_ID.toString(),
          { numeroDossier: 'INS-2026-00001', dateNaissance: '2023-04-12' },
          fichierValide,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(pieceModel.findOne).not.toHaveBeenCalled();
    });

    it('refuse une pièce qui n’appartient pas au dossier identifié', async () => {
      const dossierModel = makeDossierModel({
        findOne: jest
          .fn()
          .mockReturnValue(chainOf({ _id: DOSSIER_ID, ecoleId: ECOLE_ID })),
      });
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(null)),
      });
      const service = makeService({ dossierModel, pieceModel });

      await expect(
        service.deposerParParent(
          'ladoniso',
          PIECE_ID.toString(),
          { numeroDossier: 'INS-2026-00001', dateNaissance: '2023-04-12' },
          fichierValide,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      // Le dossier fait partie du filtre : connaître un identifiant de pièce
      // ne suffit pas.
      expect(pieceModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ dossierId: DOSSIER_ID, ecoleId: ECOLE_ID }),
      );
    });
  });

  // ── Instruction et complétude ──────────────────────────────────────

  describe('validation et refus', () => {
    function contexte(piece: ReturnType<typeof pieceDoc>, toutes = [piece]) {
      const dossier: Record<string, unknown> = {
        _id: DOSSIER_ID,
        statut: 'PIECES_MANQUANTES',
        historique: [] as unknown[],
      };
      dossier.save = jest.fn().mockResolvedValue(dossier);
      const pieceModel = makePieceModel({
        findOne: jest.fn().mockReturnValue(execOf(piece)),
        find: jest.fn().mockReturnValue(chainOf(toutes)),
      });
      const dossierModel = makeDossierModel({
        findById: jest.fn().mockReturnValue(execOf(dossier)),
      });
      return { service: makeService({ pieceModel, dossierModel }), dossier };
    }

    it('refuse de valider une pièce sans fichier', async () => {
      const piece = pieceDoc({ fichiers: [] });
      const { service } = contexte(piece);

      await expect(
        service.valider(ECOLE_ID.toString(), PIECE_ID.toString(), 'directrice'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('déclare le dossier complet quand toutes les pièces obligatoires sont validées', async () => {
      const piece = pieceDoc({ fichiers: [{ minioPath: 'a.jpg' }] });
      const { service, dossier } = contexte(piece);

      const reponse = await service.valider(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'directrice',
      );

      expect(piece.statut).toBe('VALIDEE');
      expect(reponse.complet).toBe(true);
      // Le dossier ressort de PIECES_MANQUANTES tout seul.
      expect(dossier.statut).toBe('EN_INSTRUCTION');
    });

    it('ignore les pièces facultatives dans le verdict de complétude', async () => {
      const validee = pieceDoc({ fichiers: [{ minioPath: 'a.jpg' }] });
      const facultative = pieceDoc({
        _id: new Types.ObjectId(),
        obligatoire: false,
        statut: 'ATTENDUE',
        libelle: "Attestation d'assurance",
      });
      const { service } = contexte(validee, [validee, facultative]);

      const reponse = await service.valider(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'directrice',
      );

      expect(reponse.complet).toBe(true);
      expect(reponse.manquantes).toEqual([]);
    });

    it('compte une pièce REPORTEE comme fournie', async () => {
      const validee = pieceDoc({ fichiers: [{ minioPath: 'a.jpg' }] });
      const reportee = pieceDoc({
        _id: new Types.ObjectId(),
        statut: 'REPORTEE',
        libelle: "Extrait d'acte de naissance",
      });
      const { service } = contexte(validee, [validee, reportee]);

      const reponse = await service.valider(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'directrice',
      );

      expect(reponse.complet).toBe(true);
    });

    it('exige un motif pour refuser', async () => {
      const piece = pieceDoc();
      const { service } = contexte(piece);

      await expect(
        service.refuser(ECOLE_ID.toString(), PIECE_ID.toString(), '   ', 'd'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('renvoie la pièce refusée à l’état attendu, motif visible', async () => {
      const piece = pieceDoc({
        statut: 'DEPOSEE',
        fichiers: [{ minioPath: 'a.jpg' }],
      });
      const { service } = contexte(piece);

      await service.refuser(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        '  Photo trop sombre  ',
        'directrice',
      );

      // Un refus est une demande de correction, pas un état terminal.
      expect(piece.statut).toBe('ATTENDUE');
      expect(piece.motifRefus).toBe('Photo trop sombre');
    });

    it('bascule le dossier en PIECES_MANQUANTES après un refus', async () => {
      const piece = pieceDoc({
        statut: 'DEPOSEE',
        fichiers: [{ minioPath: 'a.jpg' }],
      });
      const dossier: Record<string, unknown> = {
        _id: DOSSIER_ID,
        statut: 'EN_INSTRUCTION',
        historique: [] as unknown[],
      };
      dossier.save = jest.fn().mockResolvedValue(dossier);
      const dossierModel = makeDossierModel({
        findById: jest.fn().mockReturnValue(execOf(dossier)),
      });
      const service = makeService({
        pieceModel: makePieceModel({
          findOne: jest.fn().mockReturnValue(execOf(piece)),
          find: jest.fn().mockReturnValue(chainOf([piece])),
        }),
        dossierModel,
      });

      await service.refuser(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'Illisible',
        'directrice',
      );

      expect(dossier.statut).toBe('PIECES_MANQUANTES');
      expect(dossierModel.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({ statut: 'EN_INSTRUCTION' }),
        expect.objectContaining({
          $push: {
            historique: expect.objectContaining({ vers: 'PIECES_MANQUANTES' }),
          },
        }),
      );
    });

    it('ne touche pas à un dossier déjà REFUSE', async () => {
      const piece = pieceDoc({
        statut: 'DEPOSEE',
        fichiers: [{ minioPath: 'a.jpg' }],
      });
      const dossier: Record<string, unknown> = {
        _id: DOSSIER_ID,
        statut: 'REFUSE',
        historique: [] as unknown[],
      };
      dossier.save = jest.fn().mockResolvedValue(dossier);
      const service = makeService({
        pieceModel: makePieceModel({
          findOne: jest.fn().mockReturnValue(execOf(piece)),
          find: jest.fn().mockReturnValue(chainOf([piece])),
        }),
        dossierModel: makeDossierModel({
          findById: jest.fn().mockReturnValue(execOf(dossier)),
        }),
      });

      await service.refuser(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'Illisible',
        'directrice',
      );

      // Les transitions automatiques passent par la même table que les
      // décisions humaines : un état terminal le reste.
      expect(dossier.statut).toBe('REFUSE');
      expect(dossier.save).not.toHaveBeenCalled();
    });

    it('nomme la personne concernée dans la liste des pièces manquantes', async () => {
      const piece = pieceDoc({ fichiers: [{ minioPath: 'a.jpg' }] });
      const identite = pieceDoc({
        _id: new Types.ObjectId(),
        code: 'PIECE_ID_PERSONNE_HABILITEE',
        libelle: "Pièce d'identité de la personne habilitée",
        statut: 'ATTENDUE',
        rattacheA: {
          type: 'PERSONNE_AUTORISEE',
          index: 0,
          libelle: 'Awa Traoré',
        },
      });
      const { service } = contexte(piece, [piece, identite]);

      const reponse = await service.valider(
        ECOLE_ID.toString(),
        PIECE_ID.toString(),
        'directrice',
      );

      // « Pièce d'identité » seul ne dit pas qui relancer.
      expect(reponse.manquantes).toEqual([
        "Pièce d'identité de la personne habilitée — Awa Traoré",
      ]);
    });
  });

  // ── Liste de relance ───────────────────────────────────────────────

  describe('liste de relance', () => {
    it('trie du dossier le plus ancien au plus récent et écarte les complets', async () => {
      const vieux = new Types.ObjectId();
      const recent = new Types.ObjectId();
      const complet = new Types.ObjectId();
      const jours = (n: number) => new Date(Date.now() - n * 86_400_000);

      const dossierModel = makeDossierModel({
        find: jest.fn().mockReturnValue(
          chainOf([
            {
              _id: recent,
              numeroDossier: 'INS-2026-00002',
              enfant: { nomComplet: 'Sekou' },
              niveauDemande: 'CP',
              typeDemande: 'INSCRIPTION',
              statut: 'SOUMIS',
              anneeScol: '2026-2027',
              createdAt: jours(2),
            },
            {
              _id: vieux,
              numeroDossier: 'INS-2026-00001',
              enfant: { nomComplet: 'Awa' },
              niveauDemande: 'PS',
              typeDemande: 'INSCRIPTION',
              statut: 'PIECES_MANQUANTES',
              anneeScol: '2026-2027',
              createdAt: jours(21),
            },
            {
              _id: complet,
              numeroDossier: 'INS-2026-00003',
              enfant: { nomComplet: 'Fatou' },
              niveauDemande: 'MS',
              typeDemande: 'INSCRIPTION',
              statut: 'EN_INSTRUCTION',
              anneeScol: '2026-2027',
              createdAt: jours(5),
            },
          ]),
        ),
      });
      const pieceModel = makePieceModel({
        find: jest.fn().mockReturnValue(
          chainOf([
            {
              dossierId: vieux,
              libelle: 'Photo',
              obligatoire: true,
              statut: 'ATTENDUE',
            },
            {
              dossierId: recent,
              libelle: 'Photo',
              obligatoire: true,
              statut: 'DEPOSEE',
            },
            {
              dossierId: complet,
              libelle: 'Photo',
              obligatoire: true,
              statut: 'VALIDEE',
            },
          ]),
        ),
      });
      const service = makeService({ dossierModel, pieceModel });

      const resultat = await service.listeRelance(
        ECOLE_ID.toString(),
        '2026-2027',
      );

      expect(resultat.total).toBe(2);
      expect(resultat.items[0].numeroDossier).toBe('INS-2026-00001');
      expect(resultat.items[0].ancienneteJours).toBeGreaterThanOrEqual(20);
      expect(resultat.items.map((i) => i.numeroDossier)).not.toContain(
        'INS-2026-00003',
      );
    });

    it('ne charge les pièces qu’une fois, quel que soit le nombre de dossiers', async () => {
      const ids = Array.from({ length: 30 }, () => new Types.ObjectId());
      const dossierModel = makeDossierModel({
        find: jest.fn().mockReturnValue(
          chainOf(
            ids.map((id, i) => ({
              _id: id,
              numeroDossier: `INS-2026-${i}`,
              enfant: { nomComplet: `Enfant ${i}` },
              niveauDemande: 'PS',
              typeDemande: 'INSCRIPTION',
              statut: 'SOUMIS',
              anneeScol: '2026-2027',
              createdAt: new Date(),
            })),
          ),
        ),
      });
      const pieceModel = makePieceModel({
        find: jest.fn().mockReturnValue(
          chainOf(
            ids.map((id) => ({
              dossierId: id,
              libelle: 'Photo',
              obligatoire: true,
              statut: 'ATTENDUE',
            })),
          ),
        ),
      });
      const service = makeService({ dossierModel, pieceModel });

      const resultat = await service.listeRelance(ECOLE_ID.toString());

      expect(resultat.total).toBe(30);
      // 500 dossiers ne doivent pas produire 500 allers-retours.
      expect(pieceModel.find).toHaveBeenCalledTimes(1);
    });

    it('ne va pas chercher les pièces quand aucun dossier n’est concerné', async () => {
      const pieceModel = makePieceModel();
      const service = makeService({
        dossierModel: makeDossierModel({
          find: jest.fn().mockReturnValue(chainOf([])),
        }),
        pieceModel,
      });

      await expect(service.listeRelance(ECOLE_ID.toString())).resolves.toEqual({
        total: 0,
        items: [],
      });
      expect(pieceModel.find).not.toHaveBeenCalled();
    });

    it('trace la relance sur les dossiers de l’école seulement', async () => {
      const dossierModel = makeDossierModel({
        updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 2 })),
      });
      const service = makeService({ dossierModel });

      const resultat = await service.marquerRelance(ECOLE_ID.toString(), [
        DOSSIER_ID.toString(),
        new Types.ObjectId().toString(),
      ]);

      expect(resultat.relances).toBe(2);
      expect(dossierModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: ECOLE_ID }),
        expect.anything(),
      );
    });

    it('refuse une relance sans dossier exploitable', async () => {
      const service = makeService();

      await expect(
        service.marquerRelance(ECOLE_ID.toString(), []),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.marquerRelance(ECOLE_ID.toString(), ['pas-un-id']),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // ── Vue famille ────────────────────────────────────────────────────

  describe('vue famille', () => {
    it('n’expose que des libellés et des états, jamais de chemin de stockage', async () => {
      const pieceModel = makePieceModel({
        find: jest.fn().mockReturnValue(
          chainOf([
            {
              _id: PIECE_ID,
              libelle: "Photo d'identité",
              obligatoire: true,
              statut: 'ATTENDUE',
              motifRefus: 'Photo trop sombre',
              quantiteAttendue: 4,
              fichiers: [{ minioPath: 'ecole/secret.jpg' }],
              rattacheA: { type: 'DOSSIER', index: null, libelle: null },
            },
          ]),
        ),
      });
      const service = makeService({ pieceModel });

      const vue = await service.manquantesPourFamille(DOSSIER_ID);

      expect(vue).toEqual([
        {
          id: PIECE_ID.toString(),
          libelle: "Photo d'identité",
          obligatoire: true,
          statut: 'ATTENDUE',
          motifRefus: 'Photo trop sombre',
          deposes: 1,
          attendus: 4,
        },
      ]);
      expect(JSON.stringify(vue)).not.toContain('secret.jpg');
    });
  });
});

/**
 * Rattachement des pièces à l'élève, et réalignement du référentiel.
 *
 * Les pièces naissent AU DÉPÔT, quand le dossier n'a pas encore d'élève, et
 * le référentiel se fige à ce moment-là. Deux corrections ultérieures le
 * rendent faux — l'entourage et la classe demandée — et les deux faussent le
 * pourcentage sans que rien ne le signale.
 */
describe('PiecesService — rattachement et réalignement', () => {
  const dossierBase = {
    _id: DOSSIER_ID,
    ecoleId: ECOLE_ID,
    anneeScol: '2026-2027',
    campagneId: null,
    typeDemande: 'INSCRIPTION' as const,
    categorie: 'MATERNELLE' as const,
    eleveId: null,
  };

  /** Pièce telle que `find().lean()` la rend. */
  function enBase(overrides: Record<string, unknown> = {}) {
    return {
      _id: new Types.ObjectId(),
      code: 'EXTRAIT_NAISSANCE',
      rattacheA: { type: 'DOSSIER', index: null, libelle: null },
      obligatoire: true,
      quantiteAttendue: 1,
      statut: 'ATTENDUE',
      fichiers: [],
      ...overrides,
    };
  }

  /** Modèle dont `find()` rend les pièces déjà en base. */
  function modeleAvec(existantes: Array<Record<string, unknown>>) {
    return makePieceModel({
      find: jest.fn().mockReturnValue(chainOf(existantes)),
      updateOne: jest.fn().mockReturnValue(execOf({ modifiedCount: 1 })),
      updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 1 })),
      deleteMany: jest.fn().mockReturnValue(execOf({ deletedCount: 1 })),
    });
  }

  describe('rattacherAEleve', () => {
    it('rattache à l’élève les pièces encore orphelines', async () => {
      const pieceModel = makePieceModel({
        updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 4 })),
      });
      const service = makeService({ pieceModel });

      const rattachees = await service.rattacherAEleve(DOSSIER_ID, ELEVE_ID);

      expect(rattachees).toBe(4);
      expect(pieceModel.updateMany).toHaveBeenCalledWith(
        { dossierId: DOSSIER_ID, eleveId: null },
        { $set: { eleveId: ELEVE_ID } },
      );
    });

    /**
     * Une pièce déjà rattachée n'est pas retouchée : rejouer l'opération ne
     * doit jamais réécrire un lien correct.
     */
    it('ne vise que les pièces sans élève', async () => {
      const pieceModel = makePieceModel({
        updateMany: jest.fn().mockReturnValue(execOf({ modifiedCount: 0 })),
      });
      const service = makeService({ pieceModel });

      await service.rattacherAEleve(DOSSIER_ID, ELEVE_ID);

      const filtre = pieceModel.updateMany.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(filtre.eleveId).toBeNull();
    });
  });

  describe('synchroniserPieces', () => {
    it('retire la pièce d’une personne qui n’est plus habilitée', async () => {
      const orpheline = enBase({
        code: 'PIECE_ID_PERSONNE_HABILITEE',
        rattacheA: {
          type: 'PERSONNE_AUTORISEE',
          index: 0,
          libelle: 'Awa Diarra',
        },
      });
      const pieceModel = modeleAvec([orpheline]);
      const service = makeService({ pieceModel });

      const bilan = await service.synchroniserPieces({
        ...dossierBase,
        responsables: [],
        personnesAutorisees: [],
      });

      expect(bilan.retirees).toBe(1);
      expect(pieceModel.deleteMany).toHaveBeenCalledWith({
        _id: { $in: [orpheline._id] },
      });
    });

    /**
     * Une liste corrigée ne vaut pas la destruction d'un document déposé par
     * une famille : la pièce en trop se voit, le fichier perdu ne se verrait
     * pas.
     */
    it('ne supprime jamais une pièce porteuse d’un fichier', async () => {
      const deposee = enBase({
        code: 'PIECE_ID_PERSONNE_HABILITEE',
        rattacheA: { type: 'PERSONNE_AUTORISEE', index: 0, libelle: 'Awa' },
        statut: 'DEPOSEE',
        fichiers: [{ minioPath: 'x.jpg' }],
      });
      const pieceModel = modeleAvec([deposee]);
      const service = makeService({ pieceModel });

      const bilan = await service.synchroniserPieces({
        ...dossierBase,
        responsables: [],
        personnesAutorisees: [],
      });

      expect(bilan.retirees).toBe(0);
      expect(pieceModel.deleteMany).not.toHaveBeenCalled();
    });

    /**
     * La dérive la plus grave, parce qu'elle est silencieuse : un dossier
     * corrigé de PS en CP paraissait complet alors que le certificat de
     * scolarité et le dossier scolaire y sont désormais EXIGÉS.
     */
    it('rend obligatoires les pièces que la nouvelle classe exige', async () => {
      const certificat = enBase({
        code: 'CERTIFICAT_SCOLARITE',
        obligatoire: false,
      });
      const pieceModel = modeleAvec([certificat]);
      const service = makeService({ pieceModel });

      const bilan = await service.synchroniserPieces({
        ...dossierBase,
        categorie: 'ELEMENTAIRE',
        responsables: [],
        personnesAutorisees: [],
      });

      expect(bilan.realignees).toBe(1);
      expect(pieceModel.updateOne).toHaveBeenCalledWith(
        { _id: certificat._id },
        { $set: { obligatoire: true, quantiteAttendue: 1 } },
      );
    });

    /** Et le sens inverse : plus rien ne doit bloquer sur une pièce caduque. */
    it('libère les pièces que la nouvelle classe ne réclame plus', async () => {
      const certificat = enBase({
        code: 'CERTIFICAT_SCOLARITE',
        obligatoire: true,
      });
      const pieceModel = modeleAvec([certificat]);
      const service = makeService({ pieceModel });

      await service.synchroniserPieces({
        ...dossierBase,
        categorie: 'MATERNELLE',
        responsables: [],
        personnesAutorisees: [],
      });

      expect(pieceModel.updateOne).toHaveBeenCalledWith(
        { _id: certificat._id },
        { $set: { obligatoire: false, quantiteAttendue: 1 } },
      );
    });

    it('laisse tranquille une pièce déjà conforme', async () => {
      const pieceModel = modeleAvec([enBase()]);
      const service = makeService({ pieceModel });

      const bilan = await service.synchroniserPieces({
        ...dossierBase,
        responsables: [],
        personnesAutorisees: [],
      });

      expect(bilan.realignees).toBe(0);
      expect(pieceModel.updateOne).not.toHaveBeenCalled();
    });

    it('suit le nom d’une personne renommée', async () => {
      const pieceModel = modeleAvec([]);
      const service = makeService({ pieceModel });

      await service.synchroniserPieces({
        ...dossierBase,
        responsables: [],
        personnesAutorisees: [{ nomComplet: 'Awa Diarra' }],
      });

      // Le libellé de la PIÈCE reste figé — c'est l'archive de ce qui a été
      // réclamé ; celui de la PERSONNE suit, il sert à savoir qui rappeler.
      expect(pieceModel.updateMany).toHaveBeenCalledWith(
        {
          dossierId: DOSSIER_ID,
          'rattacheA.type': 'PERSONNE_AUTORISEE',
          'rattacheA.index': 0,
        },
        { $set: { 'rattacheA.libelle': 'Awa Diarra' } },
      );
    });
  });
});
