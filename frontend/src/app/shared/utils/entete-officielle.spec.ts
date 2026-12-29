import { enteteOfficiellePourEcole } from './entete-officielle';

describe('enteteOfficiellePourEcole', () => {
  it("retourne l'en-tête malien pour pays=ML (quelle que soit la casse)", () => {
    for (const pays of ['ML', 'ml', 'MLI', 'Mali', ' MALI ']) {
      const entete = enteteOfficiellePourEcole({ pays });
      expect(entete?.republique).toBe('République du Mali');
      expect(entete?.devise).toBe('Un Peuple — Un But — Une Foi');
      expect(entete?.ministere).toBe("Ministère de l'Éducation Nationale");
    }
  });

  it("retourne null (en-tête i18n ivoirien par défaut) pour la Côte d'Ivoire", () => {
    expect(enteteOfficiellePourEcole({ pays: 'CI' })).toBeNull();
    expect(enteteOfficiellePourEcole({ pays: 'ci', nom: 'EPV Les Collinettes' })).toBeNull();
  });

  it('reste neutre sans contexte', () => {
    expect(enteteOfficiellePourEcole(null)?.republique).toBe('');
    expect(enteteOfficiellePourEcole({})?.republique).toBe('');
  });

  it("repli Ladonisô : en-tête malien même si `pays` n'est pas renseigné en base", () => {
    const parSlug = enteteOfficiellePourEcole({ ecoleSlug: 'ladoniso' });
    const parNom = enteteOfficiellePourEcole({ nom: 'LadoniSô' });
    expect(parSlug?.republique).toBe('République du Mali');
    expect(parNom?.republique).toBe('République du Mali');
  });

  it('le pays explicite prime sur la détection de contexte', () => {
    expect(enteteOfficiellePourEcole({ pays: 'CI', ecoleSlug: 'ladoniso' })).toBeNull();
    expect(enteteOfficiellePourEcole({ email: 'direction@ladoniso.test' })?.republique).toBe('');
    // Cas théorique : fiche corrigée en base → c'est la donnée qui fait foi.
    const entete = enteteOfficiellePourEcole({ pays: 'ML', ecoleSlug: 'autre-ecole' });
    expect(entete?.republique).toBe('République du Mali');
  });
});

it('résout le pays de session et donne priorité à la fiche école', () => {
  expect(enteteOfficiellePourEcole({ ecolePays: ' ML ' })?.republique).toBe('République du Mali');
  expect(enteteOfficiellePourEcole({ ecolePays: 'CI' })).toBeNull();
  expect(enteteOfficiellePourEcole({ pays: 'SN', ecolePays: 'CI' })?.ministere).toBe('');
});
