import { Types } from 'mongoose';
import { NiveauMaitrise } from '../acquis/acquis.schema';
import { TypeEvaluation, Trimestre } from '../evaluations/evaluation.schema';
import { Role } from '../common/enums/roles.enum';
import { StatutPresence } from '../presences/presence.schema';
import {
  SourceDiagnosticPedagogique,
  StatutGuidePedagogique,
  StatutRecommandationParentale,
} from './aide-maison.schema';
import { AideMaisonService } from './aide-maison.service';
import { ObjectifAssistantIa } from './dto/assistant-ia.dto';

function chain<T>(value: T) {
  const api = {
    select: jest.fn(() => api),
    sort: jest.fn(() => api),
    populate: jest.fn(() => api),
    lean: jest.fn(() => api),
    exec: jest.fn().mockResolvedValue(value),
  };
  return api;
}

describe('AideMaisonService', () => {
  it.each([
    { publish: false, alreadyPublished: false, expected: 0 },
    { publish: true, alreadyPublished: false, expected: 1 },
    { publish: true, alreadyPublished: true, expected: 0 },
  ])(
    'alerte uniquement à la première publication de l’activité %o',
    async ({ publish, alreadyPublished, expected }) => {
      const id = new Types.ObjectId();
      const eleveId = new Types.ObjectId();
      const ecoleId = new Types.ObjectId().toString();
      const guideId = new Types.ObjectId();
      const publications = { notify: jest.fn() };
      const service = new AideMaisonService(
        {
          findOne: () =>
            chain({ _id: guideId, statut: StatutGuidePedagogique.VALIDE }),
        } as never,
        {
          findOne: () =>
            chain({
              eleveId,
              guideId,
              publieLe: alreadyPublished ? new Date() : null,
            }),
          findByIdAndUpdate: () => chain({ _id: id }),
        } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        publications as never,
      );
      await service.validateRecommendation(
        String(id),
        ecoleId,
        String(new Types.ObjectId()),
        publish,
      );
      expect(publications.notify).toHaveBeenCalledTimes(expected);
      if (expected)
        expect(publications.notify).toHaveBeenCalledWith(ecoleId, String(id), {
          type: 'DEVOIR_AJOUTE',
          eleveId: String(eleveId),
        });
    },
  );

  const ecoleId = new Types.ObjectId();
  const eleveId = new Types.ObjectId();
  const userId = new Types.ObjectId();

  it('génère des recommandations candidates à partir des acquis et évaluations faibles', async () => {
    const guide = {
      _id: new Types.ObjectId(),
      ecoleId,
      titre: 'Renforcer la lecture',
      statut: StatutGuidePedagogique.VALIDE,
    };
    const eleveModel = {
      findById: jest.fn().mockReturnValue(
        chain({
          _id: eleveId,
          ecoleId,
          sectionId: new Types.ObjectId(),
          parentIds: [],
        }),
      ),
    };
    const acquisModel = {
      find: jest.fn().mockReturnValue(
        chain([
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            competence: 'Reconnaître les syllabes simples',
            domaine: 'Langage',
            niveau: NiveauMaitrise.EN_COURS,
            periode: '2026-S1',
            saisiPar: userId.toString(),
          },
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            competence: 'Lire des mots fréquents',
            domaine: 'Langage',
            niveau: NiveauMaitrise.NON_EVALUE,
            periode: '2026-S1',
            saisiPar: userId.toString(),
          },
        ]),
      ),
    };
    const evalModel = {
      find: jest.fn().mockReturnValue(
        chain([
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            sectionId: new Types.ObjectId(),
            matiere: 'Mathématiques',
            type: TypeEvaluation.DEVOIR,
            note: 7,
            bareme: 20,
            coefficient: 1,
            trimestre: Trimestre.T1,
            anneeScol: '2025-2026',
            dateEval: new Date(),
            saisiPar: userId,
          },
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            sectionId: new Types.ObjectId(),
            matiere: 'Mathématiques',
            type: TypeEvaluation.INTERROGATION,
            note: 8,
            bareme: 20,
            coefficient: 1,
            trimestre: Trimestre.T1,
            anneeScol: '2025-2026',
            dateEval: new Date(),
            saisiPar: userId,
          },
        ]),
      ),
    };
    const guideModel = {
      findOne: jest.fn().mockReturnValue(chain(guide)),
    };
    const recoModel = {
      findOneAndUpdate: jest.fn().mockImplementation((identity, update) =>
        chain({
          _id: new Types.ObjectId(),
          ...update.$setOnInsert,
          ...update.$set,
        }),
      ),
    };
    const feedbackModel = {};
    const presenceModel = {
      find: jest.fn().mockReturnValue(chain([])),
    };
    const sectionModel = {
      findById: jest.fn().mockReturnValue(chain(null)),
    };
    const sectionAccess = {
      getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    };
    const aiPrompt = {
      buildParentSupportPrompt: jest.fn(),
    };
    const iaGateway = {
      generateStructuredJson: jest.fn(),
      isExternalEnabled: jest.fn(),
    };
    const service = new AideMaisonService(
      guideModel as never,
      recoModel as never,
      feedbackModel as never,
      acquisModel as never,
      evalModel as never,
      eleveModel as never,
      presenceModel as never,
      sectionModel as never,
      sectionAccess as never,
      aiPrompt as never,
      iaGateway as never,
      { notify: jest.fn() } as never,
    );

    const result = await service.runDiagnosticsForEleve(
      eleveId.toString(),
      ecoleId.toString(),
      { userId: userId.toString(), roles: [Role.ENSEIGNANT] },
    );

    expect(result.total).toBe(2);
    expect(recoModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(recoModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        source: SourceDiagnosticPedagogique.ACQUIS,
        domaine: 'Langage',
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ guideId: guide._id }),
      }),
      expect.any(Object),
    );
    expect(recoModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        source: SourceDiagnosticPedagogique.EVALUATION,
        matiere: 'Mathématiques',
      }),
      expect.objectContaining({
        $setOnInsert: expect.objectContaining({
          statut: StatutRecommandationParentale.CANDIDATE,
        }),
      }),
      expect.any(Object),
    );
  });

  it('prépare un profil élève IA structuré sans données sensibles directes', async () => {
    const sectionId = new Types.ObjectId();
    const camaradeId = new Types.ObjectId();
    const evaluations = [
      {
        _id: new Types.ObjectId(),
        ecoleId,
        eleveId,
        sectionId,
        matiere: 'Mathématiques',
        type: TypeEvaluation.DEVOIR,
        note: 8,
        bareme: 20,
        coefficient: 1,
        trimestre: Trimestre.T1,
        anneeScol: '2025-2026',
        dateEval: new Date('2026-01-10T00:00:00.000Z'),
        saisiPar: userId,
      },
      {
        _id: new Types.ObjectId(),
        ecoleId,
        eleveId,
        sectionId,
        matiere: 'Mathématiques',
        type: TypeEvaluation.COMPOSITION,
        note: 11,
        bareme: 20,
        coefficient: 2,
        trimestre: Trimestre.T2,
        anneeScol: '2025-2026',
        dateEval: new Date('2026-03-10T00:00:00.000Z'),
        saisiPar: userId,
      },
      {
        _id: new Types.ObjectId(),
        ecoleId,
        eleveId,
        sectionId,
        matiere: 'Français',
        type: TypeEvaluation.DEVOIR,
        note: 16,
        bareme: 20,
        coefficient: 1,
        trimestre: Trimestre.T2,
        anneeScol: '2025-2026',
        dateEval: new Date('2026-03-12T00:00:00.000Z'),
        saisiPar: userId,
      },
    ];
    const classementRows = [
      ...evaluations.filter((item) => item.trimestre === Trimestre.T2),
      {
        _id: new Types.ObjectId(),
        ecoleId,
        eleveId: camaradeId,
        sectionId,
        matiere: 'Mathématiques',
        type: TypeEvaluation.COMPOSITION,
        note: 18,
        bareme: 20,
        coefficient: 2,
        trimestre: Trimestre.T2,
        anneeScol: '2025-2026',
        dateEval: new Date('2026-03-10T00:00:00.000Z'),
        saisiPar: userId,
      },
      {
        _id: new Types.ObjectId(),
        ecoleId,
        eleveId: camaradeId,
        sectionId,
        matiere: 'Français',
        type: TypeEvaluation.DEVOIR,
        note: 17,
        bareme: 20,
        coefficient: 1,
        trimestre: Trimestre.T2,
        anneeScol: '2025-2026',
        dateEval: new Date('2026-03-12T00:00:00.000Z'),
        saisiPar: userId,
      },
    ];
    const eleveModel = {
      findById: jest.fn().mockReturnValue(
        chain({
          _id: eleveId,
          ecoleId,
          sectionId,
          parentIds: [userId],
        }),
      ),
      findOne: jest.fn().mockReturnValue(
        chain({
          _id: eleveId,
          ecoleId,
          prenom: 'Awa',
          nom: 'Kouadio',
          genre: 'Fille',
          dateNaissance: new Date('2016-09-01T00:00:00.000Z'),
          sectionId,
        }),
      ),
    };
    const acquisModel = {
      find: jest.fn().mockReturnValue(
        chain([
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            domaine: 'Lecture',
            competence: 'Lire un texte court',
            niveau: NiveauMaitrise.EN_COURS,
          },
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            domaine: 'Lecture',
            competence: 'Comprendre une consigne',
            niveau: NiveauMaitrise.ACQUIS,
          },
        ]),
      ),
    };
    const evalModel = {
      find: jest.fn().mockImplementation((filter) => {
        if (filter.eleveId?.toString() === eleveId.toString()) {
          return chain(evaluations);
        }
        return chain(classementRows);
      }),
    };
    const presenceModel = {
      find: jest.fn().mockReturnValue(
        chain([
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            date: new Date('2026-03-01T00:00:00.000Z'),
            statut: StatutPresence.PRESENT,
          },
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            date: new Date('2026-03-02T00:00:00.000Z'),
            statut: StatutPresence.ABSENT,
          },
          {
            _id: new Types.ObjectId(),
            ecoleId,
            eleveId,
            date: new Date('2026-03-03T00:00:00.000Z'),
            statut: StatutPresence.PRESENT,
          },
        ]),
      ),
    };
    const sectionModel = {
      findById: jest.fn().mockReturnValue(
        chain({
          _id: sectionId,
          nom: 'CM1 A',
          niveau: 'CM1',
          anneeScol: '2025-2026',
        }),
      ),
    };
    const aiPrompt = {
      buildParentSupportPrompt: jest.fn().mockReturnValue({
        system: 'system',
        user: '{}',
        responseSchema: {},
      }),
    };
    const iaGateway = {
      generateStructuredJson: jest
        .fn()
        .mockImplementation((_prompt, fallback) =>
          Promise.resolve({
            provider: 'fallback',
            configured: false,
            externalCall: false,
            content: fallback,
          }),
        ),
      isExternalEnabled: jest.fn().mockReturnValue(false),
    };
    const service = new AideMaisonService(
      {} as never,
      {} as never,
      {} as never,
      acquisModel as never,
      evalModel as never,
      eleveModel as never,
      presenceModel as never,
      sectionModel as never,
      { getSectionIdsForUser: jest.fn().mockResolvedValue(null) } as never,
      aiPrompt as never,
      iaGateway as never,
      { notify: jest.fn() } as never,
    );

    const profil = await service.buildProfilEleveIa(
      eleveId.toString(),
      ecoleId.toString(),
      { userId: userId.toString(), roles: [Role.PARENT] },
    );

    expect(profil.version).toBe('profil-eleve-ia.v1');
    expect(profil.dataPolicy).toMatchObject({
      minimisation: true,
      santeIncluse: false,
      financesIncluses: false,
      donneesDirectesIa: false,
    });
    expect(profil.identite).toMatchObject({
      eleveId: eleveId.toString(),
      prenom: 'Awa',
      initiales: 'AK',
    });
    expect(profil.notes.moyenneGenerale).toBe(11.5);
    expect(profil.notes.parMatiere).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ matiere: 'Mathématiques', moyenne: 10 }),
        expect.objectContaining({ matiere: 'Français', moyenne: 16 }),
      ]),
    );
    expect(profil.notes.classementClasse).toMatchObject({
      rang: 2,
      effectifClasse: 2,
      trimestre: Trimestre.T2,
    });
    expect(profil.assiduite).toMatchObject({
      totalSessions: 3,
      absences: 1,
      retards: 0,
      tauxAbsence: 33.33,
      tauxRetard: 0,
    });
    expect(profil.diagnostic.alertes.map((alerte) => alerte.code)).toEqual(
      expect.arrayContaining(['ABSENCES_REPETEES']),
    );

    const assistant = await service.genererConseilIaParent(
      eleveId.toString(),
      ecoleId.toString(),
      {
        userId: userId.toString(),
        roles: [Role.PARENT],
        objectif: ObjectifAssistantIa.PLAN_ETUDE,
        question: 'Comment aider Awa pendant les vacances ?',
      },
    );

    expect(aiPrompt.buildParentSupportPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ version: 'profil-eleve-ia.v1' }),
      expect.objectContaining({ objectif: ObjectifAssistantIa.PLAN_ETUDE }),
    );
    expect(iaGateway.generateStructuredJson).toHaveBeenCalled();
    expect(assistant).toMatchObject({
      objectif: ObjectifAssistantIa.PLAN_ETUDE,
      provider: 'fallback',
      externalCall: false,
      dataPolicy: {
        minimisation: true,
        profilBackendControle: true,
        appelExterneAutorise: false,
      },
    });
    expect(assistant.reponse).toMatchObject({
      conseilsParent: expect.any(Array),
      planEtude7Jours: expect.any(Array),
      prochainsPas: expect.any(Array),
      preuvesUtilisees: expect.any(Array),
      messageParentPret: expect.any(String),
      brouillonGuide: expect.objectContaining({
        titre: expect.any(String),
        activites: expect.any(Array),
      }),
    });
  });
});
