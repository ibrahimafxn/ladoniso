import { Types } from 'mongoose';
import { InventaireLocauxBuilder } from './inventaire-locaux.builder';
import { TypeLocal } from '../../facility/facility.schema';

const ECOLE_ID = new Types.ObjectId().toString();

function makeModel(facilities: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(facilities),
    }),
  };
}

describe('InventaireLocauxBuilder', () => {
  it('retourne un inventaire vide sans locaux', async () => {
    const builder = new InventaireLocauxBuilder(makeModel() as never);
    const result = await builder.build(ECOLE_ID);
    expect(result).toEqual({
      lignes: [],
      sallesClasse: 0,
      autresLocaux: 0,
      totalLocaux: 0,
      alertesDegradees: [],
    });
  });

  it('numérote les lignes et calcule les compteurs par type', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        { nom: 'Salle A', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
        { nom: 'Bureau direction', type: TypeLocal.BUREAU, etat: 'bon' },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.totalLocaux).toBe(2);
    expect(result.sallesClasse).toBe(1);
    expect(result.autresLocaux).toBe(1);
    expect(result.lignes[0].idLocal).toBe('001');
    expect(result.lignes[1].idLocal).toBe('002');
  });

  it('trie les salles de classe en premier, puis par nom', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        { nom: 'Zoo', type: TypeLocal.BUREAU, etat: 'bon' },
        { nom: 'Salle B', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
        { nom: 'Salle A', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.lignes.map((l) => l.nom)).toEqual([
      'Salle A',
      'Salle B',
      'Zoo',
    ]);
  });

  it('déduit usage=pedagogique/administratif/sanitaire/autre si non renseigné', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        { nom: 'Salle', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
        { nom: 'Bureau', type: TypeLocal.BUREAU, etat: 'bon' },
        { nom: 'Sanitaire', type: TypeLocal.BLOC_SANITAIRE, etat: 'bon' },
        { nom: 'Cour', type: TypeLocal.COUR, etat: 'bon' },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    const usageParNom = Object.fromEntries(
      result.lignes.map((l) => [l.nom, l.usage]),
    );
    expect(usageParNom['Salle']).toBe('pedagogique');
    expect(usageParNom['Bureau']).toBe('administratif');
    expect(usageParNom['Sanitaire']).toBe('sanitaire');
    expect(usageParNom['Cour']).toBe('autre');
  });

  it('respecte usage explicite si fourni', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        {
          nom: 'Salle',
          type: TypeLocal.SALLE_CLASSE,
          etat: 'bon',
          usage: 'mixte',
        },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.lignes[0].usage).toBe('mixte');
  });

  it('liste les locaux dégradés', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        {
          nom: 'Salle dégradée',
          type: TypeLocal.SALLE_CLASSE,
          etat: 'degrade',
        },
        { nom: 'Salle ok', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.alertesDegradees).toEqual(['Salle dégradée']);
  });

  it('utilise equipementsDetails si fourni, avec quantite/etat par défaut', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        {
          nom: 'Salle',
          type: TypeLocal.SALLE_CLASSE,
          etat: 'bon',
          equipementsDetails: [
            { nom: 'Tableau' },
            { nom: 'Bureau', quantite: 2 },
          ],
        },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.lignes[0].equipementsDetails).toEqual([
      { nom: 'Tableau', quantite: 1, etat: 'bon' },
      { nom: 'Bureau', quantite: 2, etat: 'bon' },
    ]);
  });

  it('retombe sur la liste equipements (string[]) si equipementsDetails absent', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        {
          nom: 'Salle',
          type: TypeLocal.SALLE_CLASSE,
          etat: 'bon',
          equipements: ['Tableau', 'Chaises'],
        },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.lignes[0].equipementsDetails).toEqual([
      { nom: 'Tableau', quantite: 1, etat: 'bon' },
      { nom: 'Chaises', quantite: 1, etat: 'bon' },
    ]);
  });

  it('applique les valeurs par défaut sousType/site/commentaires', async () => {
    const builder = new InventaireLocauxBuilder(
      makeModel([
        { nom: 'Salle', type: TypeLocal.SALLE_CLASSE, etat: 'bon' },
      ]) as never,
    );
    const result = await builder.build(ECOLE_ID);
    expect(result.lignes[0].sousType).toBe('dur');
    expect(result.lignes[0].site).toBeNull();
    expect(result.lignes[0].commentaires).toBeNull();
  });
});
