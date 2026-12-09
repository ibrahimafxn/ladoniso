import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1A5C38' },
};
const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 11,
};
const TITLE_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  size: 14,
  color: { argb: 'FF0F6B3F' },
};
const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE8F5E9' },
};
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
};

const CYCLE_LABEL: Record<string, string> = {
  maternelle: 'Préscolaire / Maternelle',
  primaire: 'Primaire',
  college: 'Collège',
  lycee: 'Lycée',
};
const TYPE_LABEL: Record<string, string> = {
  prescolaire: 'Préscolaire',
  maternelle: 'Préscolaire',
  maternelle_primaire: 'Maternelle + primaire',
  primaire: 'Primaire',
  college: 'Secondaire 1er cycle',
  lycee: 'Secondaire 2nd cycle',
  mixte: 'Mixte',
};
const STATUT_LABEL: Record<string, string> = {
  active: 'Actives',
  trial: 'Prévalidation',
  suspended: 'Suspendues',
};

export const PERIODE_LABEL: Record<string, string> = {
  annuel: 'Bilan annuel',
  semestre_1: 'Bilan semestriel — 1er semestre',
  semestre_2: 'Bilan semestriel — 2nd semestre',
};

/** Forme structurelle des données consommées (sortie de getSynthese). */
export interface BilanNationalData {
  anneeScol: string;
  periode: string;
  couverture: {
    totalEcoles: number;
    parStatut: Record<string, number>;
    parType: Array<{ type: string; count: number }>;
    parRegion: Array<{ region: string; count: number }>;
  };
  demographie: {
    totalEleves: number;
    totalGarcons: number;
    totalFilles: number;
    tauxFilles: number;
    totalEnseignants: number;
    ratioGlobal: number | null;
    parCycle: Array<{ cycle: string; nbEleves: number }>;
  };
  resultats: {
    parMatiere: Array<{ matiere: string; moyenne: number; nbNotes: number }>;
    distribution: Array<{ mention: string; count: number }>;
    topEcoles: Array<{
      nom: string;
      ville: string;
      region: string;
      moyenne: number;
    }>;
  };
  financier: {
    totalDu: number;
    totalEncaisse: number;
    tauxRecouvrement: number;
    parStatut: Array<{
      statut: string;
      count: number;
      totalDu: number;
      totalPaye: number;
    }>;
  };
}

function styleHeader(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.border = BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  row.height = 20;
}
function styleData(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.border = BORDER;
    cell.alignment = { vertical: 'middle' };
  });
}
function styleTotal(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true };
    cell.border = BORDER;
  });
}

/**
 * Met en forme le « Bilan national MENA-CI » — document de synthèse sectorielle
 * destiné à la DESPS (production des statistiques et bilans semestriel/annuel
 * des volets sectoriels du PND/PIP). Construit à partir de la synthèse nationale.
 */
@Injectable()
export class BilanNationalXlsxFormatter {
  async format(data: BilanNationalData): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'DONISO ENT — MENA-CI / DESPS';
    wb.created = new Date();

    this.buildSynthese(wb, data);
    this.buildCouverture(wb, data);
    this.buildDemographie(wb, data);
    this.buildResultats(wb, data);
    this.buildFinancier(wb, data);

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  private buildSynthese(wb: ExcelJS.Workbook, d: BilanNationalData): void {
    const ws = wb.addWorksheet('Bilan national');
    ws.columns = [{ width: 44 }, { width: 28 }];

    ws.mergeCells('A1:B1');
    ws.getCell('A1').value =
      'RÉPUBLIQUE DE CÔTE D’IVOIRE — Ministère de l’Éducation Nationale et de l’Alphabétisation';
    ws.getCell('A1').font = { bold: true, size: 10 };

    ws.mergeCells('A2:B2');
    ws.getCell('A2').value =
      `${PERIODE_LABEL[d.periode] ?? 'Bilan'} — Année scolaire ${d.anneeScol}`;
    ws.getCell('A2').font = TITLE_FONT;

    ws.mergeCells('A3:B3');
    ws.getCell('A3').value =
      'Volets sectoriels PND / PIP — synthèse DESPS · Édité le ' +
      new Date().toLocaleDateString('fr-FR');
    ws.getCell('A3').font = { italic: true, size: 9 };

    const header = ws.addRow(['Indicateur sectoriel', 'Valeur']);
    header.eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.border = BORDER;
    });

    const rows: Array<[string, string | number]> = [
      ['Établissements couverts', d.couverture.totalEcoles],
      ['Régions DRENA couvertes', d.couverture.parRegion.length],
      ['Élèves inscrits', d.demographie.totalEleves],
      [
        'dont filles',
        `${d.demographie.totalFilles} (${d.demographie.tauxFilles} %)`,
      ],
      ['Enseignants', d.demographie.totalEnseignants],
      [
        'Ratio élèves / enseignant',
        d.demographie.ratioGlobal ?? 'indisponible',
      ],
      ['Taux de recouvrement financier', `${d.financier.tauxRecouvrement} %`],
    ];
    for (const [label, val] of rows) styleData(ws.addRow([label, val]));
  }

  private buildCouverture(wb: ExcelJS.Workbook, d: BilanNationalData): void {
    const ws = wb.addWorksheet('Couverture & réseau');
    ws.addRow(['Établissements par type']).font = { bold: true };
    const h1 = ws.addRow(['Type', 'Nombre']);
    styleHeader(h1);
    for (const t of d.couverture.parType) {
      styleData(ws.addRow([TYPE_LABEL[t.type] ?? t.type, t.count]));
    }
    ws.addRow([]);
    ws.addRow(['Établissements par région DRENA']).font = { bold: true };
    const h2 = ws.addRow(['Région', 'Nombre']);
    styleHeader(h2);
    for (const r of d.couverture.parRegion) {
      styleData(ws.addRow([r.region, r.count]));
    }
    ws.getColumn(1).width = 32;
    ws.getColumn(2).width = 14;
  }

  private buildDemographie(wb: ExcelJS.Workbook, d: BilanNationalData): void {
    const ws = wb.addWorksheet('Démographie & équité');
    ws.columns = [
      { header: 'Cycle', width: 30 },
      { header: 'Élèves', width: 16 },
      { header: 'Part', width: 12 },
    ];
    styleHeader(ws.getRow(1));
    const total = d.demographie.totalEleves || 1;
    for (const c of d.demographie.parCycle) {
      styleData(
        ws.addRow([
          CYCLE_LABEL[c.cycle] ?? c.cycle,
          c.nbEleves,
          `${Math.round((c.nbEleves / total) * 1000) / 10} %`,
        ]),
      );
    }
    styleTotal(
      ws.addRow([
        'TOTAL — parité filles',
        d.demographie.totalEleves,
        `${d.demographie.tauxFilles} % F`,
      ]),
    );
  }

  private buildResultats(wb: ExcelJS.Workbook, d: BilanNationalData): void {
    const ws = wb.addWorksheet('Résultats académiques');
    ws.addRow(['Moyenne par matière (/20)']).font = { bold: true };
    styleHeader(ws.addRow(['Matière', 'Moyenne', 'Nb notes']));
    for (const m of d.resultats.parMatiere) {
      styleData(ws.addRow([m.matiere, m.moyenne, m.nbNotes]));
    }
    ws.addRow([]);
    ws.addRow(['Top établissements']).font = { bold: true };
    styleHeader(ws.addRow(['Établissement', 'Ville', 'Région', 'Moyenne']));
    for (const t of d.resultats.topEcoles) {
      styleData(ws.addRow([t.nom, t.ville, t.region, t.moyenne]));
    }
    ws.getColumn(1).width = 34;
    ws.getColumn(2).width = 18;
    ws.getColumn(3).width = 18;
    ws.getColumn(4).width = 12;
  }

  private buildFinancier(wb: ExcelJS.Workbook, d: BilanNationalData): void {
    const ws = wb.addWorksheet('Flux financiers');
    ws.columns = [{ width: 44 }, { width: 24 }];
    styleHeader(ws.addRow(['Indicateur', 'Montant (FCFA)']));
    styleData(ws.addRow(['Total dû', d.financier.totalDu]));
    styleData(ws.addRow(['Total encaissé', d.financier.totalEncaisse]));
    styleTotal(
      ws.addRow(['Taux de recouvrement', `${d.financier.tauxRecouvrement} %`]),
    );
    ws.addRow([]);
    styleHeader(ws.addRow(['Statut', 'Dossiers']));
    for (const s of d.financier.parStatut) {
      styleData(ws.addRow([STATUT_LABEL[s.statut] ?? s.statut, s.count]));
    }
  }
}
