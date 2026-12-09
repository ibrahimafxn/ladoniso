import { Types } from 'mongoose';
import { FicheSignaletiqueBuilder } from './fiche-signaletique.builder';

const ECOLE_ID = new Types.ObjectId().toString();

function makeModel(school: unknown) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(school),
    }),
  };
}

describe('FicheSignaletiqueBuilder', () => {
  it("lève une erreur si l'école est introuvable", async () => {
    const builder = new FicheSignaletiqueBuilder(makeModel(null) as never);
    await expect(builder.build(ECOLE_ID, '2025-2026')).rejects.toThrow(
      `École introuvable: ${ECOLE_ID}`,
    );
  });

  it('applique les valeurs par défaut pour les champs optionnels absents', async () => {
    const builder = new FicheSignaletiqueBuilder(
      makeModel({
        nom: 'EPP DONISO',
        typeEtablissement: 'primaire',
        ville: 'Bamako',
        adresse: 'Rue 1',
        telephone: '+223 00 00 00',
      }) as never,
    );
    const result = await builder.build(ECOLE_ID, '2025-2026');
    expect(result).toMatchObject({
      nomEtablissement: 'EPP DONISO',
      typeEtablissement: 'primaire',
      typeGestion: 'prive_laic',
      ville: 'Bamako',
      adresse: 'Rue 1',
      telephone: '+223 00 00 00',
      emailEtablissement: null,
      siteWeb: null,
      codeEtablissementMinisteriel: null,
      codeStatmen: null,
      numeroAgrement: null,
      dateOuverture: null,
      regime: null,
      codeIepp: null,
      regionDrena: null,
      departement: null,
      sousPrefecture: null,
      commune: null,
      quartier: null,
      zoneImplantation: null,
      latitude: null,
      longitude: null,
      directeurNom: null,
      directeurTelephone: null,
      directeurEmail: null,
      anneeScol: '2025-2026',
    });
  });

  it('reprend les champs renseignés tels quels', async () => {
    const builder = new FicheSignaletiqueBuilder(
      makeModel({
        nom: 'EPP DONISO',
        typeEtablissement: 'primaire',
        ville: 'Bamako',
        adresse: 'Rue 1',
        telephone: '+223 00 00 00',
        typeGestion: 'public',
        regionDrena: 'Bamako-Région',
        directeurNom: 'Mme Diallo',
      }) as never,
    );
    const result = await builder.build(ECOLE_ID, '2025-2026');
    expect(result.typeGestion).toBe('public');
    expect(result.regionDrena).toBe('Bamako-Région');
    expect(result.directeurNom).toBe('Mme Diallo');
  });
});
