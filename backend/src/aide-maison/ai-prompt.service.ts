import { Injectable } from '@nestjs/common';
import { ObjectifAssistantIa } from './dto/assistant-ia.dto';

export interface AssistantIaInput {
  objectif: ObjectifAssistantIa;
  question?: string | null;
}

export interface AssistantIaPrompt {
  system: string;
  user: string;
  responseSchema: Record<string, unknown>;
}

interface ObjectiveGuidance {
  audience: string;
  prioriteSortie: string[];
  recommandationsAttendues: string[];
}

@Injectable()
export class AiPromptService {
  buildParentSupportPrompt(
    profilEleveIa: Record<string, unknown>,
    input: AssistantIaInput,
  ): AssistantIaPrompt {
    const responseSchema = {
      resume: 'string',
      forces: ['string'],
      pointsAttention: ['string'],
      conseilsParent: [
        {
          titre: 'string',
          action: 'string',
          dureeMinutes: 'number',
          frequence: 'string',
          materiel: ['string'],
        },
      ],
      planEtude7Jours: [
        {
          jour: 'string',
          activite: 'string',
          dureeMinutes: 'number',
        },
      ],
      alertes: [
        {
          niveau: 'info | attention',
          message: 'string',
          actionRecommandee: 'string',
        },
      ],
      prochainsPas: [
        {
          acteur: 'enseignant | direction | parent',
          action: 'string',
          echeance: 'string',
          critereReussite: 'string',
        },
      ],
      preuvesUtilisees: ['string'],
      messageParentPret: 'string',
      brouillonGuide: {
        titre: 'string',
        objectifParent: 'string',
        dureeMinutes: 'number',
        materiel: ['string'],
        activites: [
          {
            titre: 'string',
            consigne: 'string',
            dureeMinutes: 'number',
          },
        ],
      },
      limites: ['string'],
    };

    return {
      system: [
        'Tu es un conseiller educatif professionnel pour DONISO.',
        this.roleInstruction(input.objectif),
        'Tu utilises uniquement le profil eleve IA fourni par le backend DONISO.',
        'Tu fondes tes priorites sur profilEleveIa.diagnostic.prioritesPedagogiques (croisement notes + competences non acquises) et tu nommes la competence visee quand elle est disponible.',
        'Tu adaptes la prudence du ton au niveau profilEleveIa.fiabilite: si la fiabilite est faible, tu restes general et tu recommandes une revue enseignant.',
        'Tu ne poses jamais de diagnostic medical, social ou psychologique.',
        "Tu n'accuses jamais l'enfant, le parent ou l'enseignant.",
        'Tu proposes des actions simples, courtes, realistes, compatibles mobile et faible connectivite.',
        "Tu recommandes une revue humaine par la direction ou l'enseignant quand les donnees sont insuffisantes ou sensibles.",
        'Tu reponds uniquement en JSON valide conforme au schema demande.',
      ].join(' '),
      user: JSON.stringify({
        objectif: input.objectif,
        cible: this.objectiveGuidance(input.objectif).audience,
        questionParent: input.question ?? null,
        questionUtilisateur: input.question ?? null,
        contraintes: {
          ton: 'simple, encourageant, factuel, non stigmatisant',
          langue: 'fr-FR',
          format: 'JSON strict',
          pasDeDonneesInventees: true,
          pasDeDecisionAutomatiqueDefavorable: true,
          preuvesDepuisProfil: true,
          maximumPointsAttention: 4,
          maximumActions: 3,
          prochainsPasObligatoires: true,
          preuvesUtiliseesObligatoires: true,
          messageParentPretCourt: true,
          brouillonGuideCourt: true,
          actionToujoursCourteEtMesurable: true,
        },
        consignesObjectif: this.objectiveGuidance(input.objectif),
        profilEleveIa,
        schemaSortie: responseSchema,
      }),
      responseSchema,
    };
  }

  private roleInstruction(objectif: ObjectifAssistantIa): string {
    if (objectif === ObjectifAssistantIa.RESUME_ENSEIGNANT) {
      return "Tu aides un enseignant a comprendre rapidement les difficultes d'un eleve et a preparer une action pedagogique.";
    }
    if (objectif === ObjectifAssistantIa.PRIORITES_DIRECTION) {
      return 'Tu aides une direction scolaire a prioriser les validations, suivis et actions de prevention.';
    }
    return 'Tu aides un parent a encadrer son enfant a la maison ou pendant les vacances.';
  }

  private objectiveGuidance(objectif: ObjectifAssistantIa): ObjectiveGuidance {
    if (objectif === ObjectifAssistantIa.RESUME_ENSEIGNANT) {
      return {
        audience: 'enseignant',
        prioriteSortie: [
          "resumer les faits observables sur l'eleve",
          'identifier les 1 a 3 competences ou matieres a reprendre',
          'proposer des actions classe simples et un guide maison candidat si pertinent',
        ],
        recommandationsAttendues: [
          'une action de remediation en classe',
          'une observation a suivre sur 2 semaines',
          'une proposition de guide maison a soumettre a la direction',
        ],
      };
    }
    if (objectif === ObjectifAssistantIa.PRIORITES_DIRECTION) {
      return {
        audience: 'direction',
        prioriteSortie: [
          'prioriser validation, publication ou refus des recommandations',
          'signaler les risques de suivi pedagogique, assiduite ou communication famille',
          'proposer une decision humaine traçable',
        ],
        recommandationsAttendues: [
          'valider ou faire corriger le guide avant publication',
          'demander un retour enseignant si les donnees sont insuffisantes',
          'suivre les retours parents difficile/utile apres publication',
        ],
      };
    }
    if (objectif === ObjectifAssistantIa.ANALYSE_BULLETIN) {
      return {
        audience: 'parent ou equipe pedagogique',
        prioriteSortie: [
          'expliquer les tendances du bulletin avec des mots simples',
          'distinguer forces, fragilites et signaux a surveiller',
          'proposer une action concrete par matiere fragile',
        ],
        recommandationsAttendues: [
          'une explication non culpabilisante',
          'une action maison de 10 a 20 minutes',
          'une question a poser a l’enseignant si besoin',
        ],
      };
    }
    if (objectif === ObjectifAssistantIa.PLAN_ETUDE) {
      return {
        audience: 'parent et eleve',
        prioriteSortie: [
          'organiser 7 jours de petites seances',
          'alterner revision, pratique et encouragement',
          'prevoir du materiel simple disponible a la maison',
        ],
        recommandationsAttendues: [
          'seances de 10 a 20 minutes',
          'une activite mesurable par jour',
          'une journee de revision legere en fin de plan',
        ],
      };
    }
    return {
      audience: 'parent',
      prioriteSortie: [
        'donner une aide claire a faire a la maison',
        'prioriser les competences les plus fragiles',
        'rester compatible avec un smartphone et peu de temps disponible',
      ],
      recommandationsAttendues: [
        'une activite courte',
        'une frequence realiste',
        'un materiel simple',
      ],
    };
  }
}
