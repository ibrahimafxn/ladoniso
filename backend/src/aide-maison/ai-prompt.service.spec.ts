import { AiPromptService } from './ai-prompt.service';
import { ObjectifAssistantIa } from './dto/assistant-ia.dto';

describe('AiPromptService', () => {
  it('construit un prompt JSON strict à partir du profil élève IA', () => {
    const service = new AiPromptService();

    const prompt = service.buildParentSupportPrompt(
      {
        version: 'profil-eleve-ia.v1',
        identite: { prenom: 'Awa', initiales: 'AK' },
        notes: { moyenneGenerale: 11.5 },
        diagnostic: { matieresFragiles: ['Mathématiques'] },
      },
      {
        objectif: ObjectifAssistantIa.AIDE_PARENT,
        question: 'Que faire a la maison ?',
      },
    );

    expect(prompt.system).toContain('conseiller educatif professionnel');
    expect(prompt.system).toContain('JSON valide');
    expect(JSON.parse(prompt.user)).toMatchObject({
      objectif: ObjectifAssistantIa.AIDE_PARENT,
      questionParent: 'Que faire a la maison ?',
      contraintes: {
        pasDeDonneesInventees: true,
        pasDeDecisionAutomatiqueDefavorable: true,
      },
    });
    expect(prompt.responseSchema).toHaveProperty('conseilsParent');
    expect(prompt.responseSchema).toHaveProperty('prochainsPas');
    expect(prompt.responseSchema).toHaveProperty('messageParentPret');
    expect(prompt.responseSchema).toHaveProperty('brouillonGuide');
  });

  it('adapte les consignes IA aux objectifs staff', () => {
    const service = new AiPromptService();

    const prompt = service.buildParentSupportPrompt(
      {
        version: 'profil-eleve-ia.v1',
        identite: { prenom: 'Koffi' },
        notes: { moyenneGenerale: 9.5 },
        diagnostic: { matieresFragiles: ['Lecture'] },
      },
      {
        objectif: ObjectifAssistantIa.PRIORITES_DIRECTION,
        question:
          'Recommandations Doniso existantes: candidate: Lecture (80/100).',
      },
    );

    const user = JSON.parse(prompt.user) as {
      cible: string;
      consignesObjectif: { recommandationsAttendues: string[] };
      contraintes: { maximumActions: number };
    };

    expect(prompt.system).toContain('direction scolaire');
    expect(user.cible).toBe('direction');
    expect(user.consignesObjectif.recommandationsAttendues.join(' ')).toContain(
      'valider',
    );
    expect(user.contraintes.maximumActions).toBe(3);
    expect(user.contraintes).toMatchObject({
      prochainsPasObligatoires: true,
      preuvesUtiliseesObligatoires: true,
      brouillonGuideCourt: true,
    });
  });
});
