import { arrondirNote } from './calcul-notes';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import type { RequestUser } from './evaluations.service';
import { Trimestre } from './evaluation.schema';
import { NiveauMaitrise } from '../acquis/acquis.schema';
import {
  BulletinScolaireService,
  BulletinCompetences,
  DomaineAcquisBulletin,
  SyntheseAcquisBulletin,
} from './bulletin-scolaire.service';

const NIVEAU_MAITRISE_LABEL: Record<NiveauMaitrise, string> = {
  [NiveauMaitrise.ACQUIS]: 'Acquis',
  [NiveauMaitrise.EN_COURS]: 'En cours',
  [NiveauMaitrise.NON_EVALUE]: 'À évaluer',
};

const COULEUR_ORANGE_CI = '#ff8400';
const COULEUR_VERT_CI = '#009e60';
const COULEUR_BLEU = '#1565c0';

const TRIMESTRE_LABELS: Record<Trimestre, string> = {
  T1: '1er Trimestre',
  T2: '2e Trimestre',
  T3: '3e Trimestre',
};

const SERIE_LABELS: Record<string, string> = {
  A1: 'A1',
  A2: 'A2',
  C: 'C',
  D: 'D',
  E: 'E',
  TI: 'T-Industriel',
  TG: 'T-Gestion',
  PRO_COMPTA: 'Pro-Compta',
  PRO_COMMERCE: 'Pro-Commerce',
  PRO_SECRETARIAT: 'Pro-Secrétariat',
  PRO_INDUSTRIEL: 'Pro-Industriel',
};

@Injectable()
export class BulletinPdfService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private readonly bulletinScolaireService: BulletinScolaireService,
  ) {}

  /**
   * Génère le bulletin trimestriel au format PDF officiel
   * (style République de Côte d'Ivoire — utilisable pour archivage
   * et signature par le Directeur).
   */
  async generateBulletinPdf(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    user: RequestUser,
  ): Promise<Buffer> {
    // Données métier (autorisations gérées dans getBulletinTrimestre).
    // Passe par BulletinScolaireService — pas EvaluationsService directement
    // — pour router vers le bulletin de compétences (Acquis) au primaire :
    // sans ce routage, un élève de primaire/maternelle n'a aucune Evaluation
    // chiffrée et le PDF affichait un faux 0/20 « Très Insuffisant ».
    const bulletin = await this.bulletinScolaireService.getBulletinTrimestre(
      eleveId,
      ecoleId,
      anneeScol,
      trimestre,
      true,
      user,
    );

    const [eleve, ecole] = await Promise.all([
      this.eleveModel.findById(eleveId).lean().exec(),
      this.schoolModel.findById(new Types.ObjectId(ecoleId)).lean().exec(),
    ]);
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (!ecole) throw new NotFoundException('École introuvable');

    const section = eleve.sectionId
      ? await this.sectionModel.findById(eleve.sectionId).lean().exec()
      : null;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 40, bottom: 40, left: 50, right: 50 },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      if (bulletin.cycle === 'maternelle') {
        this.drawProgression(doc, bulletin, ecole, eleve, section);
        doc.end();
        return;
      }

      // ─── Bandeau couleurs CI (orange / blanc / vert) ─────────────────
      this.drawCiBanner(doc);

      // ─── En-tête République ─────────────────────────────────────────
      this.drawHeader(doc, ecole, anneeScol, trimestre);

      // ─── Identité élève + classe ────────────────────────────────────
      this.drawIdentite(doc, eleve, section);

      if (bulletin.format === 'competences') {
        // ─── Tableau des compétences par domaine (primaire) ────────────
        this.drawTableCompetences(doc, bulletin.parDomaine);

        // ─── Synthèse (% de compétences acquises) ──────────────────────
        this.drawSyntheseCompetences(doc, bulletin.synthese);
      } else {
        // ─── Tableau des matières (collège/lycée) ──────────────────────
        this.drawTableMatieres(doc, bulletin.parMatiere);

        // ─── Synthèse (moyenne générale + mention + rang) ──────────────
        this.drawSynthese(doc, bulletin);
      }

      // ─── Signatures ─────────────────────────────────────────────────
      this.drawSignatures(doc);

      // ─── Pied de page ───────────────────────────────────────────────
      this.drawFooter(doc, ecole);

      doc.end();
    });
  }

  // ── Sections PDF ──────────────────────────────────────────────────────

  private drawProgression(
    doc: PDFKit.PDFDocument,
    bulletin: BulletinCompetences,
    ecole: School,
    eleve: Eleve,
    section: Section | null,
  ): void {
    const largeur = doc.page.width - 100;
    const encre = '#12394B';
    const accent = '#00685F';
    const { synthese } = bulletin;
    doc.font('Helvetica-Bold').fillColor(accent).fontSize(11).text(ecole.nom);
    doc
      .moveDown(0.5)
      .fontSize(21)
      .fillColor(encre)
      .text('Bulletin de progression');
    doc
      .moveDown(0.25)
      .font('Helvetica')
      .fontSize(11)
      .text(
        [section?.nom, TRIMESTRE_LABELS[bulletin.trimestre], bulletin.anneeScol]
          .filter(Boolean)
          .join('   /   '),
      );
    doc
      .moveDown()
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(eleve.prenom + ' ' + eleve.nom);
    doc.moveDown(0.6).font('Helvetica').fontSize(11);
    if (!synthese.total) {
      doc.text('Aucune compétence renseignée pour ce trimestre.');
      return;
    }
    doc.text(
      [
        'Acquis : ' + synthese.acquis,
        'En cours : ' + synthese.enCours,
        'À évaluer : ' + synthese.nonEvalue,
      ].join('       '),
    );
    for (const domaine of bulletin.parDomaine) {
      if (doc.y > doc.page.height - 138) doc.addPage();
      doc
        .moveDown()
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor(accent)
        .text(domaine.domaine);
      for (const item of domaine.items) {
        doc.font('Helvetica').fontSize(10);
        const libelle =
          item.competence + '  —  ' + NIVEAU_MAITRISE_LABEL[item.niveau];
        const hauteur =
          doc.heightOfString(libelle, { width: largeur }) +
          (item.commentaire
            ? doc.heightOfString(item.commentaire, { width: largeur })
            : 0);
        if (doc.y + hauteur > doc.page.height - 75) doc.addPage();
        doc.moveDown(0.45).fillColor(encre).text(libelle);
        if (item.commentaire)
          doc.moveDown(0.2).fillColor('#455C68').text(item.commentaire);
      }
    }
    doc
      .moveDown(1.5)
      .font('Helvetica-Oblique')
      .fontSize(9)
      .fillColor('#455C68')
      .text('DONISO   /   Suivi des apprentissages en maternelle');
  }

  private drawCiBanner(doc: PDFKit.PDFDocument): void {
    const w = doc.page.width;
    const h = 8;
    doc.save();
    doc.rect(0, 0, w / 3, h).fill(COULEUR_ORANGE_CI);
    doc.rect(w / 3, 0, w / 3, h).fill('#ffffff');
    doc.rect((2 * w) / 3, 0, w / 3, h).fill(COULEUR_VERT_CI);
    doc.restore();
    doc.fillColor('black');
  }

  private drawHeader(
    doc: PDFKit.PDFDocument,
    ecole: School,
    anneeScol: string,
    trimestre: Trimestre,
  ): void {
    const pays = ecole.pays?.trim().toUpperCase();
    if (pays === 'CI' || pays === 'ML') {
      const mali = pays === 'ML';
      doc.moveDown();
      doc.fontSize(10).font('Helvetica-Bold').text(
        mali ? 'RÉPUBLIQUE DU MALI' : "RÉPUBLIQUE DE CÔTE D'IVOIRE",
        { align: 'center' },
      );
      doc.fontSize(9).font('Helvetica-Oblique').fillColor('#555').text(
        mali ? 'Un Peuple — Un But — Une Foi' : 'Union — Discipline — Travail',
        { align: 'center' },
      );
      doc.fontSize(8).font('Helvetica').text(
        mali ? "Ministère de l'Éducation Nationale" : "Ministère de l'Éducation Nationale et de l'Alphabétisation",
        { align: 'center' },
      );
      doc.fillColor('black').moveDown(0.5);
    }

    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(COULEUR_BLEU)
      .text('BULLETIN SCOLAIRE', { align: 'center' });
    doc
      .fontSize(11)
      .font('Helvetica')
      .fillColor('black')
      .text(`${TRIMESTRE_LABELS[trimestre]} — Année scolaire ${anneeScol}`, {
        align: 'center',
      });
    doc.moveDown(0.5);

    // Bloc école centré
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .text(ecole.nom, { align: 'center' });
    const sousLigne = [
      ecole.ville,
      pays === 'CI' && ecole.codeIepp ? `IEPP : ${ecole.codeIepp}` : null,
      ecole.numeroAgrement ? `Agrément ${ecole.numeroAgrement}` : null,
    ]
      .filter(Boolean)
      .join(' — ');
    if (sousLigne) {
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#555')
        .text(sousLigne, { align: 'center' });
      doc.fillColor('black');
    }
    doc.moveDown(0.5);

    // Trait séparateur
    doc
      .moveTo(50, doc.y)
      .lineTo(doc.page.width - 50, doc.y)
      .strokeColor('#bbb')
      .lineWidth(0.5)
      .stroke();
    doc.strokeColor('black').lineWidth(1);
    doc.moveDown(0.5);
  }

  private drawIdentite(
    doc: PDFKit.PDFDocument,
    eleve: Eleve,
    section: Section | null,
  ): void {
    const startY = doc.y;
    const colW = (doc.page.width - 100) / 2;

    doc.fontSize(9).fillColor('#777');
    doc.text('Nom & Prénoms :', 50, startY, { width: colW, continued: false });
    doc.text('Classe :', 50 + colW, startY, { width: colW });

    doc.fontSize(11).font('Helvetica-Bold').fillColor('black');
    doc.text(`${eleve.nom} ${eleve.prenom}`, 50, startY + 11, { width: colW });

    let classeLabel = '—';
    if (section) {
      const serieSuffix = section.serie
        ? ` ${SERIE_LABELS[section.serie] ?? section.serie}`
        : '';
      classeLabel = `${section.nom} (${section.niveau}${serieSuffix})`;
    }
    doc.text(classeLabel, 50 + colW, startY + 11, { width: colW });

    // Ligne 2 : date de naissance
    const startY2 = startY + 30;
    doc.fontSize(9).font('Helvetica').fillColor('#777');
    doc.text('Date de naissance :', 50, startY2);
    doc.fontSize(10).font('Helvetica-Bold').fillColor('black');
    doc.text(
      new Date(eleve.dateNaissance).toLocaleDateString('fr-FR'),
      50,
      startY2 + 11,
    );

    doc.y = startY2 + 28;
    doc
      .moveTo(50, doc.y)
      .lineTo(doc.page.width - 50, doc.y)
      .strokeColor('#ddd')
      .lineWidth(0.5)
      .stroke();
    doc.strokeColor('black').lineWidth(1);
    doc.moveDown(0.7);
  }

  private drawTableMatieres(
    doc: PDFKit.PDFDocument,
    parMatiere: Array<{
      matiere: string;
      moyenne: number;
      coefficient: number;
      notes: number;
    }>,
  ): void {
    const tableX = 50;
    const tableW = doc.page.width - 100;
    const cols = {
      matiere: { x: tableX, w: tableW * 0.4 },
      notes: {
        x: tableX + tableW * 0.4,
        w: tableW * 0.12,
        align: 'right' as const,
      },
      moy: {
        x: tableX + tableW * 0.52,
        w: tableW * 0.16,
        align: 'right' as const,
      },
      coef: {
        x: tableX + tableW * 0.68,
        w: tableW * 0.12,
        align: 'right' as const,
      },
      total: {
        x: tableX + tableW * 0.8,
        w: tableW * 0.2,
        align: 'right' as const,
      },
    };

    // En-tête tableau
    const headerY = doc.y;
    doc.rect(tableX, headerY, tableW, 18).fill('#f5f5f5');
    doc.fillColor('black').fontSize(9).font('Helvetica-Bold');
    doc.text('Matière', cols.matiere.x + 6, headerY + 5, {
      width: cols.matiere.w - 6,
    });
    doc.text('Nb notes', cols.notes.x, headerY + 5, {
      width: cols.notes.w - 6,
      align: 'right',
    });
    doc.text('Moyenne /20', cols.moy.x, headerY + 5, {
      width: cols.moy.w - 6,
      align: 'right',
    });
    doc.text('Coef.', cols.coef.x, headerY + 5, {
      width: cols.coef.w - 6,
      align: 'right',
    });
    doc.text('Total', cols.total.x, headerY + 5, {
      width: cols.total.w - 12,
      align: 'right',
    });
    doc.y = headerY + 18;
    doc
      .moveTo(tableX, doc.y)
      .lineTo(tableX + tableW, doc.y)
      .strokeColor('#999')
      .lineWidth(0.5)
      .stroke();
    doc.strokeColor('black').lineWidth(1);

    // Lignes
    doc.fontSize(10).font('Helvetica').fillColor('black');
    let zebra = false;
    for (const m of parMatiere) {
      if (doc.y > doc.page.height - 200) {
        doc.addPage();
        this.drawCiBanner(doc);
        doc.moveDown(1);
      }
      const rowY = doc.y;
      const rowH = 18;
      if (zebra) {
        doc.rect(tableX, rowY, tableW, rowH).fill('#fafafa');
        doc.fillColor('black');
      }
      const total = arrondirNote(m.moyenne * m.coefficient);
      doc.font('Helvetica').text(m.matiere, cols.matiere.x + 6, rowY + 5, {
        width: cols.matiere.w - 6,
      });
      doc.text(String(m.notes), cols.notes.x, rowY + 5, {
        width: cols.notes.w - 6,
        align: 'right',
      });
      doc
        .font('Helvetica-Bold')
        .text(m.moyenne.toFixed(2), cols.moy.x, rowY + 5, {
          width: cols.moy.w - 6,
          align: 'right',
        });
      doc.font('Helvetica').text(String(m.coefficient), cols.coef.x, rowY + 5, {
        width: cols.coef.w - 6,
        align: 'right',
      });
      doc.text(total.toFixed(2), cols.total.x, rowY + 5, {
        width: cols.total.w - 12,
        align: 'right',
      });
      doc.y = rowY + rowH;
      zebra = !zebra;
    }

    if (parMatiere.length === 0) {
      doc
        .fontSize(10)
        .font('Helvetica-Oblique')
        .fillColor('#888')
        .text(
          'Aucune évaluation enregistrée pour ce trimestre.',
          tableX + 6,
          doc.y + 6,
        );
      doc.fillColor('black');
      doc.y += 24;
    }
    doc
      .moveTo(tableX, doc.y)
      .lineTo(tableX + tableW, doc.y)
      .strokeColor('#999')
      .lineWidth(0.5)
      .stroke();
    doc.strokeColor('black').lineWidth(1);
    doc.moveDown(0.8);
  }

  /** Préscolaire/primaire : compétences par domaine (référentiel MENA-CI), pas de notes chiffrées. */
  private drawTableCompetences(
    doc: PDFKit.PDFDocument,
    parDomaine: DomaineAcquisBulletin[],
  ): void {
    const tableX = 50;
    const tableW = doc.page.width - 100;
    const niveauColor: Record<NiveauMaitrise, string> = {
      [NiveauMaitrise.ACQUIS]: COULEUR_VERT_CI,
      [NiveauMaitrise.EN_COURS]: COULEUR_ORANGE_CI,
      [NiveauMaitrise.NON_EVALUE]: '#999999',
    };

    if (parDomaine.length === 0) {
      doc
        .fontSize(10)
        .font('Helvetica-Oblique')
        .fillColor('#888')
        .text('Aucune compétence évaluée pour ce trimestre.', tableX, doc.y);
      doc.fillColor('black');
      doc.moveDown(0.8);
      return;
    }

    for (const domaine of parDomaine) {
      if (doc.y > doc.page.height - 160) {
        doc.addPage();
        this.drawCiBanner(doc);
        doc.moveDown(1);
      }

      const headerY = doc.y;
      doc.rect(tableX, headerY, tableW, 18).fill('#f5f5f5');
      doc.fillColor('black').fontSize(9).font('Helvetica-Bold');
      doc.text(domaine.domaine, tableX + 6, headerY + 5, {
        width: tableW - 12,
      });
      doc.y = headerY + 18;

      doc.font('Helvetica').fontSize(9);
      let zebra = false;
      for (const item of domaine.items) {
        if (doc.y > doc.page.height - 100) {
          doc.addPage();
          this.drawCiBanner(doc);
          doc.moveDown(1);
        }
        const rowY = doc.y;
        const rowH = 15;
        if (zebra) {
          doc.rect(tableX, rowY, tableW, rowH).fill('#fafafa');
          doc.fillColor('black');
        }
        doc
          .font('Helvetica')
          .fillColor('black')
          .text(item.competence, tableX + 10, rowY + 3, {
            width: tableW * 0.7 - 10,
          });
        doc
          .font('Helvetica-Bold')
          .fillColor(niveauColor[item.niveau])
          .text(
            NIVEAU_MAITRISE_LABEL[item.niveau],
            tableX + tableW * 0.7,
            rowY + 3,
            { width: tableW * 0.3 - 6, align: 'right' },
          );
        doc.fillColor('black');
        doc.y = rowY + rowH;
        zebra = !zebra;
      }
      doc.moveDown(0.4);
    }
  }

  private drawSyntheseCompetences(
    doc: PDFKit.PDFDocument,
    synthese: SyntheseAcquisBulletin,
  ): void {
    if (synthese.total === 0) return;

    const blocY = doc.y;
    const blocW = doc.page.width - 100;
    const blocH = 60;

    doc.rect(50, blocY, blocW, blocH).fill('#eef5ff');
    doc.fillColor('black');

    const colW = blocW / 3;
    const cols: Array<{ label: string; value: string; color: string }> = [
      {
        label: 'Compétences acquises',
        value: `${synthese.acquis} / ${synthese.total}`,
        color: COULEUR_VERT_CI,
      },
      {
        label: 'Taux de réussite',
        value: `${synthese.pourcentageAcquis} %`,
        color: COULEUR_BLEU,
      },
      {
        label: 'En cours / à évaluer',
        value: `${synthese.enCours} / ${synthese.nonEvalue}`,
        color: COULEUR_ORANGE_CI,
      },
    ];

    cols.forEach((col, i) => {
      const x = 50 + i * colW;
      doc.fontSize(9).fillColor('#555').font('Helvetica');
      doc.text(col.label, x, blocY + 8, { width: colW, align: 'center' });
      doc.fontSize(16).font('Helvetica-Bold').fillColor(col.color);
      doc.text(col.value, x, blocY + 28, { width: colW, align: 'center' });
    });

    doc.y = blocY + blocH;
    doc.fillColor('black');
    doc.moveDown(1);
  }

  private drawSynthese(
    doc: PDFKit.PDFDocument,
    bulletin: {
      moyenneGenerale: number;
      rang: number | null;
      effectifClasse: number | null;
      parMatiere: Array<unknown>;
    },
  ): void {
    if (bulletin.parMatiere.length === 0) return;

    const mention = this.calculerMention(bulletin.moyenneGenerale);
    const blocY = doc.y;
    const blocW = doc.page.width - 100;
    const blocH = 60;

    doc.rect(50, blocY, blocW, blocH).fill('#eef5ff');
    doc.fillColor('black');

    const colW = blocW / 3;

    doc.fontSize(9).fillColor('#555').font('Helvetica');
    doc.text('Moyenne générale', 50, blocY + 8, {
      width: colW,
      align: 'center',
    });
    doc.text('Mention', 50 + colW, blocY + 8, { width: colW, align: 'center' });
    doc.text('Rang', 50 + 2 * colW, blocY + 8, {
      width: colW,
      align: 'center',
    });

    doc.fontSize(18).font('Helvetica-Bold').fillColor(COULEUR_BLEU);
    doc.text(`${bulletin.moyenneGenerale.toFixed(2)} / 20`, 50, blocY + 24, {
      width: colW,
      align: 'center',
    });

    doc.fontSize(14).fillColor('black');
    doc.text(mention, 50 + colW, blocY + 28, { width: colW, align: 'center' });

    if (bulletin.rang !== null && bulletin.effectifClasse !== null) {
      const suffix = bulletin.rang === 1 ? 'er' : 'e';
      doc.text(
        `${bulletin.rang}${suffix} / ${bulletin.effectifClasse}`,
        50 + 2 * colW,
        blocY + 28,
        { width: colW, align: 'center' },
      );
    } else {
      doc
        .fontSize(11)
        .fillColor('#777')
        .text('—', 50 + 2 * colW, blocY + 30, { width: colW, align: 'center' });
    }

    doc.y = blocY + blocH;
    doc.fillColor('black');
    doc.moveDown(1);
  }

  private drawSignatures(doc: PDFKit.PDFDocument): void {
    if (doc.y > doc.page.height - 130) doc.addPage();
    const sigY = doc.y;
    const colW = (doc.page.width - 100) / 2 - 10;

    doc.fontSize(9).fillColor('#555').font('Helvetica-Oblique');
    doc.text('Visa du Directeur', 50, sigY, { width: colW });
    doc.text('Visa des parents', 50 + colW + 20, sigY, { width: colW });

    doc.strokeColor('#999');
    doc.rect(50, sigY + 12, colW, 55).stroke();
    doc.rect(50 + colW + 20, sigY + 12, colW, 55).stroke();
    doc.strokeColor('black');
    doc.fillColor('black');

    doc.y = sigY + 80;
  }

  private drawFooter(doc: PDFKit.PDFDocument, ecole: School): void {
    const y = doc.page.height - 35;
    doc.fontSize(7).fillColor('#888').font('Helvetica');
    doc.text(
      `Document généré par DONISO ENT — ${ecole.nom}, ${ecole.ville}. ` +
        (ecole.pays?.trim().toUpperCase() === 'CI' ? 'Conforme au système éducatif ivoirien (MENA-CI / DECO). ' : '') +
        `Édité le ${new Date().toLocaleDateString('fr-FR')}.`,
      50,
      y,
      { width: doc.page.width - 100, align: 'center' },
    );
    doc.fillColor('black');
  }

  private calculerMention(moyenne: number): string {
    if (moyenne >= 16) return 'Très Bien';
    if (moyenne >= 14) return 'Bien';
    if (moyenne >= 12) return 'Assez Bien';
    if (moyenne >= 10) return 'Passable';
    if (moyenne >= 8) return 'Insuffisant';
    return 'Très Insuffisant';
  }
}
