import * as ExcelJS from 'exceljs';
import { RapportTerritorialXlsxFormatter } from './rapport-territorial-xlsx.formatter';
import type { ConsolidationTerritoriale } from './pilotage-territorial.service';

const CONSOLIDATION_VIDE: ConsolidationTerritoriale = {
  scope: { type: 'iepp', value: 'IEPP-BAMAKO-1' },
  filtreIepp: null,
  nbEcoles: 0,
  totalEleves: 0,
  totalGarcons: 0,
  totalFilles: 0,
  totalEnseignants: 0,
  parCycle: [],
  ecoles: [],
};

const CONSOLIDATION_RICHE: ConsolidationTerritoriale = {
  scope: { type: 'drena', value: 'DRENA-BAMAKO' },
  filtreIepp: 'IEPP-BAMAKO-1',
  nbEcoles: 2,
  totalEleves: 100,
  totalGarcons: 55,
  totalFilles: 45,
  totalEnseignants: 10,
  parCycle: [
    { cycle: 'primaire' as never, nbEleves: 100, garcons: 55, filles: 45 },
  ],
  ecoles: [
    {
      ecoleId: 'e1',
      nom: 'EPP DONISO',
      ville: 'Bamako',
      codeIepp: 'IEPP-BAMAKO-1',
      regionDrena: 'DRENA-BAMAKO',
      typeEtablissement: 'primaire',
      localisation: {
        latitude: 12.6,
        longitude: -8.0,
        statut: 'validee' as never,
        source: 'gps',
      },
      nbEleves: 80,
      nbSections: 6,
      nbEnseignants: 8,
      alertes: ['SUREFFECTIF'],
    },
    {
      ecoleId: 'e2',
      nom: 'École Sans Nom',
      ville: 'Kati',
      codeIepp: null,
      regionDrena: 'DRENA-BAMAKO',
      typeEtablissement: 'inconnu',
      localisation: {
        latitude: null,
        longitude: null,
        statut: 'a_valider' as never,
        source: null,
      },
      nbEleves: 20,
      nbSections: 2,
      nbEnseignants: 0,
      alertes: ['ENSEIGNANT_MANQUANT', 'GEOLOCALISATION_A_VALIDER'],
    },
  ],
};

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return wb;
}

describe('RapportTerritorialXlsxFormatter', () => {
  const formatter = new RapportTerritorialXlsxFormatter();

  it('génère les 4 feuilles attendues', async () => {
    const buffer = await formatter.format(CONSOLIDATION_VIDE);
    const wb = await loadWorkbook(buffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Synthèse régionale',
      'Effectifs par cycle',
      'Établissements',
      'Points critiques',
    ]);
  });

  it('affiche le scope IEPP simple sans filtre', async () => {
    const buffer = await formatter.format(CONSOLIDATION_VIDE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Synthèse régionale')!;
    expect(ws.getCell('A2').value).toBe(
      'Rapport régional — IEPP IEPP-BAMAKO-1',
    );
  });

  it('affiche le scope DRENA avec drill-down IEPP', async () => {
    const buffer = await formatter.format(CONSOLIDATION_RICHE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Synthèse régionale')!;
    expect(ws.getCell('A2').value).toBe(
      'Rapport régional — DRENA DRENA-BAMAKO · IEPP IEPP-BAMAKO-1',
    );
  });

  it('calcule le pourcentage de filles et le ratio élève/enseignant', async () => {
    const buffer = await formatter.format(CONSOLIDATION_RICHE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Synthèse régionale')!;
    const rows = ws.getSheetValues() as unknown[][];
    const ligneFilles = rows.find(
      (r) => Array.isArray(r) && r[1] === 'dont filles',
    ) as unknown[];
    expect(ligneFilles[2]).toBe('45 (45 %)');
    const ligneRatio = rows.find(
      (r) => Array.isArray(r) && r[1] === 'Ratio élèves / enseignant',
    ) as unknown[];
    expect(ligneRatio[2]).toBe(10);
  });

  it('affiche "indisponible" si aucun enseignant', async () => {
    const buffer = await formatter.format({
      ...CONSOLIDATION_RICHE,
      totalEnseignants: 0,
    });
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Synthèse régionale')!;
    const rows = ws.getSheetValues() as unknown[][];
    const ligneRatio = rows.find(
      (r) => Array.isArray(r) && r[1] === 'Ratio élèves / enseignant',
    ) as unknown[];
    expect(ligneRatio[2]).toBe('indisponible');
  });

  it('remplit la feuille Effectifs par cycle avec le libellé connu et la ligne TOTAL', async () => {
    const buffer = await formatter.format(CONSOLIDATION_RICHE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Effectifs par cycle')!;
    expect(ws.getRow(2).getCell(1).value).toBe('Primaire');
    expect(ws.getRow(2).getCell(5).value).toBe('45 %');
    const totalRow = ws.getRow(3);
    expect(totalRow.getCell(1).value).toBe('TOTAL');
    expect(totalRow.getCell(2).value).toBe(100);
  });

  it("utilise le code brut comme libellé si le cycle n'est pas connu", async () => {
    const buffer = await formatter.format({
      ...CONSOLIDATION_RICHE,
      parCycle: [
        {
          cycle: 'cycle-exotique' as never,
          nbEleves: 10,
          garcons: 5,
          filles: 5,
        },
      ],
    });
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Effectifs par cycle')!;
    expect(ws.getRow(2).getCell(1).value).toBe('cycle-exotique');
  });

  it('remplit la feuille Établissements avec ratio, géoloc et alertes traduites', async () => {
    const buffer = await formatter.format(CONSOLIDATION_RICHE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Établissements')!;
    const ligne1 = ws.getRow(2);
    expect(ligne1.getCell(1).value).toBe('EPP DONISO');
    expect(ligne1.getCell(7).value).toBe(8);
    expect(ligne1.getCell(8).value).toBe(10); // ratio 80/8
    expect(ligne1.getCell(9).value).toBe('Validée');
    expect(ligne1.getCell(10).value).toBe('Encadrement sous tension');

    const ligne2 = ws.getRow(3);
    expect(ligne2.getCell(3).value).toBe('—'); // codeIepp absent
    expect(ligne2.getCell(4).value).toBe('inconnu'); // type non mappé
    expect(ligne2.getCell(8).value).toBe('—'); // ratio indisponible (0 enseignant)
    expect(ligne2.getCell(9).value).toBe('À valider');
    expect(ligne2.getCell(10).value).toBe(
      'Aucun enseignant rattaché · Géolocalisation à valider',
    );
  });

  it("remplit la feuille Points critiques et signale l'absence de point critique", async () => {
    const buffer = await formatter.format(CONSOLIDATION_VIDE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Points critiques')!;
    expect(ws.getRow(2).getCell(1).value).toBe(
      'Aucun point critique détecté sur le périmètre',
    );
  });

  it('liste une ligne par (établissement, alerte)', async () => {
    const buffer = await formatter.format(CONSOLIDATION_RICHE);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Points critiques')!;
    // École 2 a 2 alertes → 2 lignes ; École 1 en a 1 → 1 ligne ; total 3 lignes de données
    expect(ws.rowCount).toBe(4); // en-tête + 3 lignes
  });
});
