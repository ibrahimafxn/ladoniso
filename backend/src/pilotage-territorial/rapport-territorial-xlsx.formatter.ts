import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import type { ConsolidationTerritoriale } from './pilotage-territorial.service';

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
  maternelle_primaire: 'Maternelle + primaire',
  primaire: 'Primaire',
  college: 'Collège',
  lycee: 'Lycée',
};

const TYPE_LABEL: Record<string, string> = {
  prescolaire: 'Préscolaire',
  maternelle: 'Maternelle',
  maternelle_primaire: 'Maternelle + primaire',
  primaire: 'Primaire',
  college: 'Collège',
  lycee: 'Lycée',
  mixte: 'Mixte',
};

const ALERTE_LABEL: Record<string, string> = {
  GEOLOCALISATION_A_VALIDER: 'Géolocalisation à valider',
  ENSEIGNANT_MANQUANT: 'Aucun enseignant rattaché',
  SUREFFECTIF: 'Encadrement sous tension',
  EFFECTIF_A_CONFIRMER: 'Effectif à confirmer',
};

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
 * Met en forme un classeur Excel « Rapport régional DREN » à partir de la vue
 * consolidée territoriale. Document de synthèse régional (≠ STATMEN école) :
 * une feuille de synthèse, une feuille effectifs/parité par cycle, la liste
 * des établissements et les points critiques.
 */
@Injectable()
export class RapportTerritorialXlsxFormatter {
  async format(consolidation: ConsolidationTerritoriale): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Doniso ENT — MENA-CI';
    wb.created = new Date();

    this.buildSynthese(wb, consolidation);
    this.buildEffectifs(wb, consolidation);
    this.buildEtablissements(wb, consolidation);
    this.buildPointsCritiques(wb, consolidation);

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  private buildSynthese(
    wb: ExcelJS.Workbook,
    c: ConsolidationTerritoriale,
  ): void {
    const ws = wb.addWorksheet('Synthèse régionale');
    ws.columns = [{ width: 42 }, { width: 28 }];

    const scopeLabel = c.scope.type === 'drena' ? 'DRENA' : 'IEPP';
    ws.mergeCells('A1:B1');
    ws.getCell('A1').value =
      'RÉPUBLIQUE DE CÔTE D’IVOIRE — Ministère de l’Éducation Nationale';
    ws.getCell('A1').font = { bold: true, size: 10 };

    ws.mergeCells('A2:B2');
    const titre = c.filtreIepp
      ? `Rapport régional — ${scopeLabel} ${c.scope.value} · IEPP ${c.filtreIepp}`
      : `Rapport régional — ${scopeLabel} ${c.scope.value}`;
    ws.getCell('A2').value = titre;
    ws.getCell('A2').font = TITLE_FONT;

    ws.mergeCells('A3:B3');
    ws.getCell('A3').value =
      `Édité le ${new Date().toLocaleDateString('fr-FR')}`;
    ws.getCell('A3').font = { italic: true, size: 9 };

    const pctFilles =
      c.totalEleves > 0
        ? Math.round((c.totalFilles / c.totalEleves) * 1000) / 10
        : 0;
    const ratio =
      c.totalEnseignants > 0
        ? Math.round((c.totalEleves / c.totalEnseignants) * 10) / 10
        : null;
    const villes = new Set(c.ecoles.map((e) => e.ville).filter(Boolean)).size;
    const geoloc = c.ecoles.filter(
      (e) => e.localisation.statut === 'validee',
    ).length;
    const aValider = c.ecoles.filter(
      (e) => e.localisation.statut !== 'validee',
    ).length;
    const totalAlertes = c.ecoles.reduce((s, e) => s + e.alertes.length, 0);

    const header = ws.addRow(['Indicateur', 'Valeur']);
    header.eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.border = BORDER;
    });

    const rows: Array<[string, string | number]> = [
      ['Établissements consolidés', c.nbEcoles],
      ['Villes / localités couvertes', villes],
      ['Élèves inscrits', c.totalEleves],
      ['dont filles', `${c.totalFilles} (${pctFilles} %)`],
      ['dont garçons', c.totalGarcons],
      ['Enseignants rattachés', c.totalEnseignants],
      ['Ratio élèves / enseignant', ratio ?? 'indisponible'],
      ['Établissements géolocalisés (validés)', geoloc],
      ['Géolocalisations à valider', aValider],
      ['Alertes de pilotage', totalAlertes],
    ];
    for (const [label, val] of rows) {
      const r = ws.addRow([label, val]);
      styleData(r);
    }
  }

  private buildEffectifs(
    wb: ExcelJS.Workbook,
    c: ConsolidationTerritoriale,
  ): void {
    const ws = wb.addWorksheet('Effectifs par cycle');
    ws.columns = [
      { key: 'cycle', header: 'Cycle', width: 30 },
      { key: 'eleves', header: 'Élèves', width: 14 },
      { key: 'filles', header: 'Filles', width: 14 },
      { key: 'garcons', header: 'Garçons', width: 14 },
      { key: 'parite', header: '% Filles', width: 14 },
    ];
    styleHeader(ws.getRow(1));

    for (const s of c.parCycle) {
      const parite =
        s.nbEleves > 0 ? Math.round((s.filles / s.nbEleves) * 1000) / 10 : 0;
      const r = ws.addRow({
        cycle: CYCLE_LABEL[s.cycle] ?? s.cycle,
        eleves: s.nbEleves,
        filles: s.filles,
        garcons: s.garcons,
        parite: `${parite} %`,
      });
      styleData(r);
    }

    const pariteTotale =
      c.totalEleves > 0
        ? Math.round((c.totalFilles / c.totalEleves) * 1000) / 10
        : 0;
    const total = ws.addRow({
      cycle: 'TOTAL',
      eleves: c.totalEleves,
      filles: c.totalFilles,
      garcons: c.totalGarcons,
      parite: `${pariteTotale} %`,
    });
    styleTotal(total);
  }

  private buildEtablissements(
    wb: ExcelJS.Workbook,
    c: ConsolidationTerritoriale,
  ): void {
    const ws = wb.addWorksheet('Établissements');
    ws.columns = [
      { key: 'nom', header: 'Établissement', width: 34 },
      { key: 'ville', header: 'Ville', width: 18 },
      { key: 'iepp', header: 'IEPP', width: 26 },
      { key: 'type', header: 'Type', width: 20 },
      { key: 'eleves', header: 'Élèves', width: 12 },
      { key: 'sections', header: 'Sections', width: 12 },
      { key: 'enseignants', header: 'Enseignants', width: 14 },
      { key: 'ratio', header: 'Ratio E/M', width: 12 },
      { key: 'gps', header: 'Géoloc', width: 16 },
      { key: 'alertes', header: 'Alertes', width: 40 },
    ];
    styleHeader(ws.getRow(1));

    for (const e of c.ecoles) {
      const ratio =
        e.nbEnseignants > 0
          ? Math.round((e.nbEleves / e.nbEnseignants) * 10) / 10
          : '—';
      const r = ws.addRow({
        nom: e.nom,
        ville: e.ville,
        iepp: e.codeIepp ?? '—',
        type: TYPE_LABEL[e.typeEtablissement] ?? e.typeEtablissement,
        eleves: e.nbEleves,
        sections: e.nbSections,
        enseignants: e.nbEnseignants,
        ratio,
        gps: e.localisation.statut === 'validee' ? 'Validée' : 'À valider',
        alertes: e.alertes.map((a) => ALERTE_LABEL[a] ?? a).join(' · ') || '—',
      });
      styleData(r);
    }
  }

  private buildPointsCritiques(
    wb: ExcelJS.Workbook,
    c: ConsolidationTerritoriale,
  ): void {
    const ws = wb.addWorksheet('Points critiques');
    ws.columns = [
      { key: 'nom', header: 'Établissement', width: 34 },
      { key: 'ville', header: 'Ville', width: 18 },
      { key: 'iepp', header: 'IEPP', width: 26 },
      { key: 'alerte', header: 'Point d’attention', width: 34 },
    ];
    styleHeader(ws.getRow(1));

    const lignes = c.ecoles
      .filter((e) => e.alertes.length > 0)
      .flatMap((e) =>
        e.alertes.map((a) => ({
          nom: e.nom,
          ville: e.ville,
          iepp: e.codeIepp ?? '—',
          alerte: ALERTE_LABEL[a] ?? a,
        })),
      );

    if (lignes.length === 0) {
      const r = ws.addRow({
        nom: 'Aucun point critique détecté sur le périmètre',
        ville: '',
        iepp: '',
        alerte: '',
      });
      styleData(r);
      return;
    }

    for (const ligne of lignes) {
      styleData(ws.addRow(ligne));
    }
  }
}
