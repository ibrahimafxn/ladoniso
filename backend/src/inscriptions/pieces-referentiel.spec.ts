import {
  clePiece,
  construirePiecesAttendues,
  normaliserReferentiel,
  referentielDeCampagne,
  referentielParDefaut,
} from './pieces-referentiel';

describe('Référentiel des pièces justificatives', () => {
  describe('référentiel par défaut', () => {
    it('exige acte de naissance, 4 photos, dossier et certificat scolaires en première inscription élémentaire', () => {
      const referentiel = referentielParDefaut('INSCRIPTION', 'ELEMENTAIRE');
      const codes = referentiel.map((p) => p.code);

      expect(codes).toEqual(
        expect.arrayContaining([
          'EXTRAIT_NAISSANCE',
          'PHOTO_IDENTITE',
          'DOSSIER_SCOLAIRE',
          'CERTIFICAT_SCOLARITE',
        ]),
      );
      expect(
        referentiel.find((p) => p.code === 'PHOTO_IDENTITE')?.quantite,
      ).toBe(4);
    });

    it('ne demande que 2 photos et le carnet de santé en réinscription', () => {
      const referentiel = referentielParDefaut('REINSCRIPTION', 'MATERNELLE');
      const codes = referentiel.map((p) => p.code);

      expect(codes).toContain('CARNET_SANTE');
      expect(
        referentiel.find((p) => p.code === 'PHOTO_IDENTITE')?.quantite,
      ).toBe(2);
      // L'école détient déjà le dossier scolaire de son propre élève.
      expect(codes).not.toContain('DOSSIER_SCOLAIRE');
      expect(codes).not.toContain('CERTIFICAT_SCOLARITE');
    });

    it('ne réclame aucune pièce scolaire à la crèche', () => {
      const codes = referentielParDefaut('INSCRIPTION', 'CRECHE').map(
        (p) => p.code,
      );
      // Un enfant qui entre au NIDO n'a jamais été scolarisé.
      expect(codes).not.toContain('CERTIFICAT_SCOLARITE');
      expect(codes).not.toContain('DOSSIER_SCOLAIRE');
    });

    it('n’impose pas les pièces scolaires en maternelle', () => {
      const referentiel = referentielParDefaut('INSCRIPTION', 'MATERNELLE');
      const certificat = referentiel.find(
        (p) => p.code === 'CERTIFICAT_SCOLARITE',
      );

      // La pièce reste proposée — certaines familles arrivent d'une autre
      // école — mais l'exiger d'un enfant entrant en Petite Section rendrait
      // la complétude définitivement inatteignable.
      expect(certificat).toBeDefined();
      expect(certificat?.obligatoire).toBe(false);
    });
  });

  describe('normalisation du référentiel de campagne', () => {
    it('accepte la forme courte et la considère obligatoire en un exemplaire', () => {
      expect(normaliserReferentiel(['PHOTO_IDENTITE'])).toEqual([
        { code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 1 },
      ]);
    });

    it('respecte quantité et caractère facultatif de la forme riche', () => {
      expect(
        normaliserReferentiel([
          { code: 'PHOTO_IDENTITE', quantite: 4 },
          { code: 'ATTESTATION_ASSURANCE', obligatoire: false },
        ]),
      ).toEqual([
        { code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 4 },
        { code: 'ATTESTATION_ASSURANCE', obligatoire: false, quantite: 1 },
      ]);
    });

    it('ignore un code inconnu sans jeter le reste de la configuration', () => {
      // Une coquille en configuration ne doit pas fermer le portail.
      const normalise = normaliserReferentiel([
        'CODE_QUI_NEXISTE_PAS',
        'CARNET_SANTE',
      ]);
      expect(normalise).toEqual([
        { code: 'CARNET_SANTE', obligatoire: true, quantite: 1 },
      ]);
    });

    it('retombe sur null quand rien d’exploitable n’est fourni', () => {
      expect(normaliserReferentiel(undefined)).toBeNull();
      expect(normaliserReferentiel([])).toBeNull();
      expect(normaliserReferentiel(['INCONNU'])).toBeNull();
      expect(normaliserReferentiel('PHOTO_IDENTITE')).toBeNull();
    });

    it('corrige une quantité absurde plutôt que de créer une pièce ingénérable', () => {
      expect(
        normaliserReferentiel([{ code: 'PHOTO_IDENTITE', quantite: 0 }]),
      ).toEqual([{ code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 1 }]);
      expect(
        normaliserReferentiel([{ code: 'PHOTO_IDENTITE', quantite: -3 }]),
      ).toEqual([{ code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 1 }]);
    });

    it('extrait le référentiel du bon couple type × catégorie', () => {
      const campagne = {
        INSCRIPTION: { CRECHE: ['CARNET_SANTE'] },
        REINSCRIPTION: { CRECHE: ['PHOTO_IDENTITE'] },
      };
      expect(referentielDeCampagne(campagne, 'INSCRIPTION', 'CRECHE')).toEqual([
        { code: 'CARNET_SANTE', obligatoire: true, quantite: 1 },
      ]);
      // Couple non configuré : l'appelant retombera sur le défaut.
      expect(
        referentielDeCampagne(campagne, 'INSCRIPTION', 'ELEMENTAIRE'),
      ).toBeNull();
      expect(referentielDeCampagne(null, 'INSCRIPTION', 'CRECHE')).toBeNull();
    });
  });

  describe('construction des pièces attendues', () => {
    it('crée une pièce d’identité par personne habilitée, nommée', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'MATERNELLE',
        referentiel: [
          {
            code: 'PIECE_ID_PERSONNE_HABILITEE',
            obligatoire: true,
            quantite: 1,
          },
        ],
        personnesAutorisees: [
          { nomComplet: 'Awa Traoré' },
          { nomComplet: 'Sekou Camara' },
          { nomComplet: 'Fatou Diallo' },
        ],
      });

      expect(pieces).toHaveLength(3);
      expect(pieces.map((p) => p.rattacheA.libelle)).toEqual([
        'Awa Traoré',
        'Sekou Camara',
        'Fatou Diallo',
      ]);
      expect(pieces.map((p) => p.rattacheA.index)).toEqual([0, 1, 2]);
      expect(
        pieces.every((p) => p.rattacheA.type === 'PERSONNE_AUTORISEE'),
      ).toBe(true);
    });

    it('crée une pièce d’identité par responsable déclaré', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'CRECHE',
        referentiel: [
          { code: 'PIECE_ID_PARENT', obligatoire: true, quantite: 1 },
        ],
        responsables: [
          { nomComplet: 'Ibrahim Koné' },
          { nomComplet: 'Aminata Koné' },
        ],
      });

      expect(pieces).toHaveLength(2);
      expect(pieces[0].rattacheA.type).toBe('RESPONSABLE');
    });

    it('ne réclame la pièce de personne d’aucune personne quand il n’y en a pas', () => {
      // Sinon le dossier resterait définitivement incomplet, faute d'une
      // personne à qui réclamer quoi que ce soit.
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'CRECHE',
        referentiel: [
          {
            code: 'PIECE_ID_PERSONNE_HABILITEE',
            obligatoire: true,
            quantite: 1,
          },
        ],
        personnesAutorisees: [],
      });
      expect(pieces).toEqual([]);
    });

    it('écarte une personne déclarée sans nom', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'CRECHE',
        referentiel: [
          { code: 'PIECE_ID_PARENT', obligatoire: true, quantite: 1 },
        ],
        responsables: [{ nomComplet: '  ' }, { nomComplet: 'Ibrahim Koné' }],
      });
      expect(pieces).toHaveLength(1);
      expect(pieces[0].rattacheA.libelle).toBe('Ibrahim Koné');
    });

    it('marque l’extrait de naissance comme reportable, pas la pièce d’identité', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'ELEMENTAIRE',
        responsables: [{ nomComplet: 'Ibrahim Koné' }],
      });

      const naissance = pieces.find((p) => p.code === 'EXTRAIT_NAISSANCE');
      const identite = pieces.find((p) => p.code === 'PIECE_ID_PARENT');
      expect(naissance?.reportableAnneeSuivante).toBe(true);
      // Une pièce d'identité expire : la reporter reviendrait à valider un
      // document périmé.
      expect(identite?.reportableAnneeSuivante).toBe(false);
    });

    it('donne à chaque pièce un libellé lisible par une famille', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'REINSCRIPTION',
        categorie: 'MATERNELLE',
      });
      for (const piece of pieces) {
        expect(piece.libelle).toBeTruthy();
        expect(piece.libelle).not.toBe(piece.code);
      }
    });

    it('utilise le référentiel de campagne quand il est fourni', () => {
      const pieces = construirePiecesAttendues({
        typeDemande: 'INSCRIPTION',
        categorie: 'ELEMENTAIRE',
        referentiel: [
          { code: 'ATTESTATION_ASSURANCE', obligatoire: true, quantite: 1 },
        ],
      });
      expect(pieces.map((p) => p.code)).toEqual(['ATTESTATION_ASSURANCE']);
    });
  });

  describe('clé d’identité d’une pièce', () => {
    it('distingue deux pièces du même code rattachées à des personnes différentes', () => {
      const a = clePiece({
        code: 'PIECE_ID_PERSONNE_HABILITEE',
        rattacheA: { type: 'PERSONNE_AUTORISEE', index: 0 },
      });
      const b = clePiece({
        code: 'PIECE_ID_PERSONNE_HABILITEE',
        rattacheA: { type: 'PERSONNE_AUTORISEE', index: 1 },
      });
      expect(a).not.toBe(b);
    });

    it('reste stable pour une pièce rattachée au dossier', () => {
      expect(clePiece({ code: 'CARNET_SANTE' })).toBe('CARNET_SANTE:DOSSIER');
      expect(
        clePiece({
          code: 'CARNET_SANTE',
          rattacheA: { type: 'DOSSIER', index: null },
        }),
      ).toBe('CARNET_SANTE:DOSSIER');
    });
  });
});
