import { NotFoundException, BadRequestException } from '@nestjs/common';
import { InscriptionsService } from './inscriptions.service';
import { NiveauSection } from '../sections/section.schema';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();

const baseEleve = {
  _id: ELEVE_ID,
  ecoleId: ECOLE_ID,
  prenom: 'Ami',
  nom: 'Koné',
  actif: true,
};
const baseSection = {
  _id: SECTION_ID,
  ecoleId: ECOLE_ID,
  nom: 'PS A',
  niveau: NiveauSection.PS,
  capacite: 25,
  anneeScol: '2025-2026',
  active: true,
};

const baseSchool = {
  _id: ECOLE_ID,
  slug: 'ladoniso',
  nom: 'Ladonisô Bamako',
};

const cryptoService = {
  encrypt: jest.fn().mockReturnValue('ciphertext'),
  encryptIfPresent: jest.fn((value?: string | null) =>
    value ? `enc:${value}` : null,
  ),
  decrypt: jest.fn().mockReturnValue('{}'),
};

/** Mock du protocole de bascule de configuration des années scolaires. */
function makeSchoolsService(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    assertAnneeCloturable: jest.fn().mockResolvedValue(undefined),
    basculerApresCloture: jest.fn().mockResolvedValue({
      anneeScolaireActive: '2026-2027',
      anneesScolaires: [],
      anneeCloturee: '2025-2026',
      anneeActivee: '2026-2027',
    }),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    create: jest.fn().mockResolvedValue(baseEleve),
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    ...overrides,
  };
}

function makeSectionModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    ...overrides,
  };
}

function makeSchoolModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(baseSchool),
    }),
    ...overrides,
  };
}

function makeReinscriptionModel(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    create: jest.fn().mockResolvedValue({
      _id: new Types.ObjectId(),
      statut: 'soumise',
    }),
    ...overrides,
  };
}

function makeService(
  options: {
    eleveModel?: ReturnType<typeof makeEleveModel>;
    sectionModel?: ReturnType<typeof makeSectionModel>;
    schoolModel?: ReturnType<typeof makeSchoolModel>;
    reinscriptionModel?: ReturnType<typeof makeReinscriptionModel>;
    schoolsService?: ReturnType<typeof makeSchoolsService>;
  } = {},
) {
  return new InscriptionsService(
    (options.eleveModel ?? makeEleveModel()) as never,
    (options.sectionModel ?? makeSectionModel()) as never,
    (options.schoolModel ?? makeSchoolModel()) as never,
    (options.reinscriptionModel ?? makeReinscriptionModel()) as never,
    cryptoService as never,
    (options.schoolsService ?? makeSchoolsService()) as never,
  );
}

describe('InscriptionsService', () => {
  describe('inscrire', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const sectionModel = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService({ sectionModel });
      await expect(
        service.inscrire({
          eleveId: ELEVE_ID.toHexString(),
          sectionId: SECTION_ID.toHexString(),
          anneeScol: '2025-2026',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève NotFoundException si section inexistante', async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEleve),
        }),
      });
      const service = makeService({ eleveModel });
      await expect(
        service.inscrire({
          eleveId: ELEVE_ID.toHexString(),
          sectionId: SECTION_ID.toHexString(),
          anneeScol: '2025-2026',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève BadRequestException si annéeScol ne correspond pas', async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEleve),
        }),
      });
      const sectionModel = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService({ eleveModel, sectionModel });
      await expect(
        service.inscrire({
          eleveId: ELEVE_ID.toHexString(),
          sectionId: SECTION_ID.toHexString(),
          anneeScol: '2024-2025',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lève BadRequestException si section pleine', async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEleve),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(25) }), // capacite = 25
      });
      const sectionModel = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService({ eleveModel, sectionModel });
      await expect(
        service.inscrire({
          eleveId: ELEVE_ID.toHexString(),
          sectionId: SECTION_ID.toHexString(),
          anneeScol: '2025-2026',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("affecte l'élève à la section", async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEleve),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(10) }),
      });
      const sectionModel = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService({ eleveModel, sectionModel });
      const result = await service.inscrire({
        eleveId: ELEVE_ID.toHexString(),
        sectionId: SECTION_ID.toHexString(),
        anneeScol: '2025-2026',
      });
      expect(eleveModel.findByIdAndUpdate).toHaveBeenCalled();
      expect(result.message).toContain('PS A');
    });
  });

  describe('changerSection', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeService();
      await expect(
        service.changerSection(
          ELEVE_ID.toHexString(),
          SECTION_ID.toHexString(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it("met à jour la section de l'élève", async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEleve),
        }),
      });
      const sectionModel = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService({ eleveModel, sectionModel });
      const result = await service.changerSection(
        ELEVE_ID.toHexString(),
        SECTION_ID.toHexString(),
      );
      expect(eleveModel.findByIdAndUpdate).toHaveBeenCalled();
      expect(result.message).toContain('PS A');
    });
  });

  describe('clotureAnnee', () => {
    it("refuse la clôture si l'année n'est pas clôturable (validation AVANT toute écriture)", async () => {
      const schoolsService = makeSchoolsService({
        assertAnneeCloturable: jest
          .fn()
          .mockRejectedValue(
            new BadRequestException('Seule l’année active peut être clôturée.'),
          ),
      });
      const eleveModel = makeEleveModel();
      const sectionModel = makeSectionModel();
      const service = makeService({ eleveModel, sectionModel, schoolsService });
      await expect(
        service.clotureAnnee(ECOLE_ID.toHexString(), {
          anneeScol: '2020-2021',
        }),
      ).rejects.toThrow(BadRequestException);
      // Aucune donnée métier ne doit avoir été touchée.
      expect(eleveModel.updateMany).not.toHaveBeenCalled();
      expect(sectionModel.updateMany).not.toHaveBeenCalled();
    });

    it('désaffecte les élèves, archive les sections et bascule la configuration', async () => {
      const sections = [baseSection];
      const eleveModel = makeEleveModel({
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 8 }),
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(sections),
        }),
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      });
      const schoolsService = makeSchoolsService();
      const service = makeService({ eleveModel, sectionModel, schoolsService });
      const result = await service.clotureAnnee(ECOLE_ID.toHexString(), {
        anneeScol: '2025-2026',
      });
      expect(sectionModel.updateMany).toHaveBeenCalled();
      // Le cloisonnement s'applique aussi à la désaffectation des élèves.
      expect(eleveModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: expect.anything() }),
        { $unset: { sectionId: '' } },
      );
      expect(schoolsService.basculerApresCloture).toHaveBeenCalledWith(
        ECOLE_ID.toHexString(),
        '2025-2026',
      );
      expect(result.sectionsArchivees).toBe(1);
      expect(result.elevesDesaffectes).toBe(8);
      expect(result.anneeActivee).toBe('2026-2027');
    });

    it("clôture une année sans section (école qui n'a pas créé ses classes)", async () => {
      const eleveModel = makeEleveModel();
      const service = makeService({ eleveModel });
      const result = await service.clotureAnnee(ECOLE_ID.toHexString(), {
        anneeScol: '2025-2026',
      });
      expect(result.sectionsArchivees).toBe(0);
      expect(result.elevesDesaffectes).toBe(0);
      expect(eleveModel.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('réinscriptions — instruction administrative', () => {
    const REINSCRIPTION_ID = new Types.ObjectId();
    const baseReinscription = {
      _id: REINSCRIPTION_ID,
      ecoleId: ECOLE_ID,
      anneeScol: '2026-2027',
      parcours: 'maternelle-elementaire',
      niveauDemande: 'PS',
      enfantNomComplet: 'Ami Koné',
      parentContactNom: 'Awa Koné',
      parentContactTelephone: '0700000001',
      parentContactEmail: null,
      donneesChiffrees: 'ciphertext',
      statut: 'soumise',
      valideeAt: null,
      valideePar: null,
    };
    const sectionCible = {
      ...baseSection,
      anneeScol: '2026-2027',
    };

    function makeReinscriptionModelAvecDossier(
      dossier: Record<string, unknown> = baseReinscription,
    ) {
      return makeReinscriptionModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(dossier),
        }),
        findByIdAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });
    }

    it('valider — cloisonnement : dossier introuvable hors de son école', async () => {
      const reinscriptionModel = makeReinscriptionModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null), // autre école → aucun match
        }),
      });
      const service = makeService({ reinscriptionModel });
      await expect(
        service.validerReinscription(
          new Types.ObjectId().toHexString(),
          REINSCRIPTION_ID.toHexString(),
          'directeur@ladoniso.ci',
        ),
      ).rejects.toThrow(NotFoundException);
      // La recherche du dossier doit TOUJOURS être filtrée par ecoleId.
      expect(reinscriptionModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: expect.anything() }),
      );
    });

    it('valider — refuse un dossier déjà traité', async () => {
      const reinscriptionModel = makeReinscriptionModelAvecDossier({
        ...baseReinscription,
        statut: 'validee',
      });
      const service = makeService({ reinscriptionModel });
      await expect(
        service.validerReinscription(
          ECOLE_ID.toHexString(),
          REINSCRIPTION_ID.toHexString(),
          'directeur@ladoniso.ci',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("valider — affecte automatiquement l'élève (correspondance de nom + niveau demandé)", async () => {
      const reinscriptionModel = makeReinscriptionModelAvecDossier();
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([baseEleve]),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(3) }),
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([sectionCible]),
        }),
      });
      const service = makeService({
        reinscriptionModel,
        eleveModel,
        sectionModel,
      });
      const result = await service.validerReinscription(
        ECOLE_ID.toHexString(),
        REINSCRIPTION_ID.toHexString(),
        'directeur@ladoniso.ci',
      );
      // Affectation automatique de l'élève à la classe cible.
      expect(eleveModel.findByIdAndUpdate).toHaveBeenCalledWith(ELEVE_ID, {
        sectionId: SECTION_ID,
        actif: true,
      });
      // Traçabilité de la décision sur le dossier.
      expect(reinscriptionModel.findByIdAndUpdate).toHaveBeenCalledWith(
        REINSCRIPTION_ID,
        expect.objectContaining({
          statut: 'validee',
          valideePar: 'directeur@ladoniso.ci',
          eleveId: ELEVE_ID,
          sectionAffecteeId: SECTION_ID,
        }),
      );
      expect(result.sectionNom).toBe('PS A');
    });

    it('valider — exige une résolution manuelle en cas d’homonymes', async () => {
      const homonyme = { ...baseEleve, _id: new Types.ObjectId() };
      const reinscriptionModel = makeReinscriptionModelAvecDossier();
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([baseEleve, homonyme]),
        }),
      });
      const service = makeService({ reinscriptionModel, eleveModel });
      await expect(
        service.validerReinscription(
          ECOLE_ID.toHexString(),
          REINSCRIPTION_ID.toHexString(),
          'directeur@ladoniso.ci',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("valider — crée et affecte l'élève si aucune fiche existante ne correspond", async () => {
      cryptoService.decrypt.mockReturnValueOnce(
        JSON.stringify({
          parcours: 'maternelle-elementaire',
          niveauDemande: 'PS',
          formuleHoraire: 'journee_complete_cantine',
          enfant: {
            nomComplet: 'Ibrahima Coulibaly',
            dateNaissance: '2023-04-12',
            genre: 'Garçon',
            lieuNaissance: 'Bamako',
            nationalite: 'Malienne',
          },
          parents: {
            pere: {
              nomComplet: 'Adama Coulibaly',
              telephone: '+22370000001',
              email: 'pere@example.com',
            },
            mere: {
              nomComplet: 'Mariam Traoré',
              telephone: '+22370000002',
              email: 'mere@example.com',
            },
          },
          personnesAutorisees: [
            {
              nomComplet: 'Aminata Diarra',
              lien: 'Tante',
              telephone: '+22370000003',
            },
          ],
          medical: {
            allergies: 'Arachide',
            asthme: true,
            eczema: false,
            traitementsEnCours: 'Ventoline',
            medecinTraitant: {
              nomComplet: 'Dr Konaté',
              telephone: '+22370000004',
            },
            vaccinationsAJour: true,
            autorisationUrgenceDoliprane: true,
          },
          autorisations: {
            droitImage: true,
            initiationIslamique: false,
            activitesSorties: true,
            retraitParPersonnesAutorisees: true,
            reglementInterieurAccepte: true,
          },
        }),
      );
      const nouvelEleveId = new Types.ObjectId();
      const reinscriptionModel = makeReinscriptionModelAvecDossier({
        ...baseReinscription,
        enfantNomComplet: 'Ibrahima Coulibaly',
      });
      const eleveModel = makeEleveModel({
        create: jest.fn().mockResolvedValue({
          _id: nouvelEleveId,
          prenom: 'Ibrahima',
          nom: 'Coulibaly',
          sectionId: SECTION_ID,
        }),
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([]),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(3) }),
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([sectionCible]),
        }),
      });
      const service = makeService({
        reinscriptionModel,
        eleveModel,
        sectionModel,
      });

      const result = await service.validerReinscription(
        ECOLE_ID.toHexString(),
        REINSCRIPTION_ID.toHexString(),
        'directeur@ladoniso.ci',
      );

      expect(eleveModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ECOLE_ID,
          prenom: 'Ibrahima',
          nom: 'Coulibaly',
          sectionId: SECTION_ID,
          actif: true,
          inscritCantine: true,
          nationalite: 'Malienne',
          responsablesLegaux: [
            expect.objectContaining({
              type: 'pere',
              prenom: 'Adama',
              nom: 'Coulibaly',
              telephone: '+22370000001',
            }),
            expect.objectContaining({
              type: 'mere',
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: '+22370000002',
            }),
          ],
          personnesAutorisees: [
            expect.objectContaining({
              prenom: 'Aminata',
              nom: 'Diarra',
              lienAvecEnfant: 'Tante',
              telephone: '+22370000003',
            }),
          ],
          sante: expect.objectContaining({
            allergies: 'enc:Arachide',
            pathologies: 'enc:Asthme',
            traitements: 'enc:Ventoline',
            medecinContact: 'enc:Dr Konaté · +22370000004',
          }),
          consentementImage: expect.objectContaining({
            accord: true,
            dateRetrait: null,
          }),
        }),
      );
      expect(reinscriptionModel.findByIdAndUpdate).toHaveBeenCalledWith(
        REINSCRIPTION_ID,
        expect.objectContaining({
          statut: 'validee',
          eleveId: nouvelEleveId,
          sectionAffecteeId: SECTION_ID,
        }),
      );
      expect(result.eleveId).toBe(nouvelEleveId.toString());
    });

    it('valider — refuse une classe complète et suggère un choix manuel', async () => {
      const reinscriptionModel = makeReinscriptionModelAvecDossier();
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([baseEleve]),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(25) }), // pleine
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([sectionCible]),
        }),
      });
      const service = makeService({
        reinscriptionModel,
        eleveModel,
        sectionModel,
      });
      await expect(
        service.validerReinscription(
          ECOLE_ID.toHexString(),
          REINSCRIPTION_ID.toHexString(),
          'directeur@ladoniso.ci',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeter — trace la décision et le motif', async () => {
      const reinscriptionModel = makeReinscriptionModelAvecDossier();
      const service = makeService({ reinscriptionModel });
      await service.rejeterReinscription(
        ECOLE_ID.toHexString(),
        REINSCRIPTION_ID.toHexString(),
        'directeur@ladoniso.ci',
        'Dossier incomplet',
      );
      expect(reinscriptionModel.findByIdAndUpdate).toHaveBeenCalledWith(
        REINSCRIPTION_ID,
        expect.objectContaining({
          statut: 'rejetee',
          valideePar: 'directeur@ladoniso.ci',
          motifRejet: 'Dossier incomplet',
        }),
      );
    });
  });

  describe('deposerReinscription', () => {
    it('refuse un dossier crèche si la date de naissance ne correspond pas au niveau demandé', async () => {
      const service = makeService();

      await expect(
        service.deposerReinscription('ladoniso', {
          parcours: 'creche',
          niveauDemande: 'NIDO',
          formuleHoraire: 'journee_complete_sans_cantine_bebe',
          enfant: {
            nomComplet: 'Moussa Traoré',
            dateNaissance: '2024-01-15',
            genre: 'Garçon',
            lieuNaissance: 'Bamako',
            nationalite: 'Malienne',
          },
          parents: {
            pere: { nomComplet: 'Issa Traoré', telephone: '0700000000' },
            mere: { nomComplet: 'Awa Traoré', telephone: '0700000001' },
          },
          urgences: [],
          personnesAutorisees: [],
          medical: {
            vaccinationsAJour: true,
            autorisationUrgenceDoliprane: true,
          },
          autorisations: { reglementInterieurAccepte: true },
          financier: {
            responsableNom: 'Awa Traoré',
            modePaiement: 'mensuel',
            engagementAccepte: true,
          },
        } as never),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepte un dossier crèche cohérent', async () => {
      const reinscriptionModel = makeReinscriptionModel();
      const service = makeService({ reinscriptionModel });

      const result = await service.deposerReinscription('ladoniso', {
        parcours: 'creche',
        niveauDemande: 'TPS',
        formuleHoraire: 'journee_complete_sans_cantine_bebe',
        enfant: {
          nomComplet: 'Moussa Traoré',
          dateNaissance: '2024-03-20',
          genre: 'Garçon',
          lieuNaissance: 'Bamako',
          nationalite: 'Malienne',
        },
        parents: {
          pere: { nomComplet: 'Issa Traoré', telephone: '0700000000' },
          mere: { nomComplet: 'Awa Traoré', telephone: '0700000001' },
        },
        urgences: [],
        personnesAutorisees: [],
        medical: {
          vaccinationsAJour: true,
          autorisationUrgenceDoliprane: true,
        },
        autorisations: {
          reglementInterieurAccepte: true,
        },
        financier: {
          responsableNom: 'Awa Traoré',
          modePaiement: 'mensuel',
          engagementAccepte: true,
        },
      } as never);

      expect(reinscriptionModel.create).toHaveBeenCalled();
      expect(cryptoService.encrypt).toHaveBeenCalled();
      expect(result.statut).toBe('soumise');
    });

    it('résout le formulaire public avec le slug unique ladoniso', async () => {
      const schoolModel = makeSchoolModel({
        findOne: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue({ ...baseSchool, slug: 'ladoniso' }),
        }),
      });
      const reinscriptionModel = makeReinscriptionModel();
      const service = makeService({ schoolModel, reinscriptionModel });

      await service.deposerReinscription('ladoniso', {
        parcours: 'creche',
        niveauDemande: 'TPS',
        formuleHoraire: 'journee_complete_sans_cantine_bebe',
        enfant: {
          nomComplet: 'Moussa Traoré',
          dateNaissance: '2024-03-20',
          genre: 'Garçon',
          lieuNaissance: 'Bamako',
          nationalite: 'Malienne',
        },
        parents: {
          pere: { nomComplet: 'Issa Traoré', telephone: '0700000000' },
          mere: { nomComplet: 'Awa Traoré', telephone: '0700000001' },
        },
        urgences: [],
        personnesAutorisees: [],
        medical: {
          vaccinationsAJour: true,
          autorisationUrgenceDoliprane: true,
        },
        autorisations: {
          reglementInterieurAccepte: true,
        },
        financier: {
          responsableNom: 'Awa Traoré',
          modePaiement: 'mensuel',
          engagementAccepte: true,
        },
      } as never);

      expect(schoolModel.findOne).toHaveBeenCalledWith({
        slug: 'ladoniso',
      });
      expect(reinscriptionModel.create).toHaveBeenCalled();
    });

    it('accepte un dossier crèche redoublant avec une marge sur la date de naissance', async () => {
      const reinscriptionModel = makeReinscriptionModel();
      const service = makeService({ reinscriptionModel });

      const result = await service.deposerReinscription('ladoniso', {
        parcours: 'creche',
        redoublant: true,
        niveauDemande: 'TPS',
        formuleHoraire: 'journee_complete_sans_cantine_bebe',
        enfant: {
          nomComplet: 'Moussa Traoré',
          dateNaissance: '2023-05-20',
          genre: 'Garçon',
          lieuNaissance: 'Bamako',
          nationalite: 'Malienne',
        },
        parents: {
          pere: { nomComplet: 'Issa Traoré', telephone: '0700000000' },
          mere: { nomComplet: 'Awa Traoré', telephone: '0700000001' },
        },
        urgences: [],
        personnesAutorisees: [],
        medical: {
          vaccinationsAJour: true,
          autorisationUrgenceDoliprane: true,
        },
        autorisations: {
          reglementInterieurAccepte: true,
        },
        financier: {
          responsableNom: 'Awa Traoré',
          modePaiement: 'mensuel',
          engagementAccepte: true,
        },
      } as never);

      expect(reinscriptionModel.create).toHaveBeenCalled();
      expect(result.statut).toBe('soumise');
    });
  });
});
