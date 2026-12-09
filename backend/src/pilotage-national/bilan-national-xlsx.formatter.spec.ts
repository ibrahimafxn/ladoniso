import * as ExcelJS from 'exceljs';
import {
  BilanNationalXlsxFormatter,
  BilanNationalData,
} from './bilan-national-xlsx.formatter';

const DATA: BilanNationalData = {
  anneeScol: '2025-2026',
  periode: 'annuel',
  couverture: {
    totalEcoles: 12,
    parStatut: { active: 10, trial: 2 },
    parType: [
      { type: 'primaire', count: 8 },
      { type: 'exotique', count: 4 },
    ],
    parRegion: [
      { region: 'Bamako', count: 7 },
      { region: 'Sikasso', count: 5 },
    ],
  },
  demographie: {
    totalEleves: 1000,
    totalGarcons: 550,
    totalFilles: 450,
    tauxFilles: 45,
    totalEnseignants: 50,
    ratioGlobal: 20,
    parCycle: [
      { cycle: 'primaire', nbEleves: 700 },
      { cycle: 'college', nbEleves: 300 },
    ],
  },
  resultats: {
    parMatiere: [{ matiere: 'Français', moyenne: 12.5, nbNotes: 400 }],
    distribution: [{ mention: 'Bien', count: 150 }],
    topEcoles: [
      { nom: 'EPP DONISO', ville: 'Bamako', region: 'Bamako', moyenne: 16.2 },
    ],
  },
  financier: {
    totalDu: 5_000_000,
    totalEncaisse: 4_000_000,
    tauxRecouvrement: 80,
    parStatut: [
      { statut: 'active', count: 10, totalDu: 4_000_000, totalPaye: 3_500_000 },
      { statut: 'exotique', count: 2, totalDu: 1_000_000, totalPaye: 500_000 },
    ],
  },
};

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  return wb;
}

describe('BilanNationalXlsxFormatter', () => {
  const formatter = new BilanNationalXlsxFormatter();

  it('génère les 5 feuilles attendues', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Bilan national',
      'Couverture & réseau',
      'Démographie & équité',
      'Résultats académiques',
      'Flux financiers',
    ]);
  });

  it('affiche le libellé de période et l’année scolaire', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Bilan national')!;
    expect(ws.getCell('A2').value).toBe(
      'Bilan annuel — Année scolaire 2025-2026',
    );
  });

  it('retombe sur "Bilan" si la période est inconnue', async () => {
    const buffer = await formatter.format({ ...DATA, periode: 'exotique' });
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Bilan national')!;
    expect(ws.getCell('A2').value).toBe('Bilan — Année scolaire 2025-2026');
  });

  it('affiche "indisponible" si ratioGlobal est null', async () => {
    const buffer = await formatter.format({
      ...DATA,
      demographie: { ...DATA.demographie, ratioGlobal: null },
    });
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Bilan national')!;
    const rows = ws.getSheetValues() as unknown[][];
    const ligne = rows.find(
      (r) => Array.isArray(r) && r[1] === 'Ratio élèves / enseignant',
    ) as unknown[];
    expect(ligne[2]).toBe('indisponible');
  });

  it('remplit la couverture par type et par région (avec libellé inconnu passthrough)', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Couverture & réseau')!;
    const values = ws.getSheetValues();
    expect(values).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(['Primaire', 8]),
        expect.arrayContaining(['exotique', 4]),
        expect.arrayContaining(['Bamako', 7]),
      ]),
    );
  });

  it('calcule la part de chaque cycle en démographie', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Démographie & équité')!;
    expect(ws.getRow(2).getCell(1).value).toBe('Primaire');
    expect(ws.getRow(2).getCell(3).value).toBe('70 %');
    const total = ws.getRow(4);
    expect(total.getCell(1).value).toBe('TOTAL — parité filles');
    expect(total.getCell(3).value).toBe('45 % F');
  });

  it('évite la division par zéro si totalEleves=0', async () => {
    const buffer = await formatter.format({
      ...DATA,
      demographie: {
        ...DATA.demographie,
        totalEleves: 0,
        parCycle: [{ cycle: 'primaire', nbEleves: 0 }],
      },
    });
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Démographie & équité')!;
    expect(ws.getRow(2).getCell(3).value).toBe('0 %');
  });

  it('liste les résultats par matière et le top établissements', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Résultats académiques')!;
    const values = ws.getSheetValues();
    expect(values).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(['Français', 12.5, 400]),
        expect.arrayContaining(['EPP DONISO', 'Bamako', 'Bamako', 16.2]),
      ]),
    );
  });

  it('remplit les flux financiers avec le taux de recouvrement et le détail par statut', async () => {
    const buffer = await formatter.format(DATA);
    const wb = await loadWorkbook(buffer);
    const ws = wb.getWorksheet('Flux financiers')!;
    expect(ws.getRow(2).getCell(2).value).toBe(5_000_000);
    expect(ws.getRow(3).getCell(2).value).toBe(4_000_000);
    expect(ws.getRow(4).getCell(2).value).toBe('80 %');
    const values = ws.getSheetValues();
    expect(values).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(['Actives', 10]),
        expect.arrayContaining(['exotique', 2]),
      ]),
    );
  });
});
