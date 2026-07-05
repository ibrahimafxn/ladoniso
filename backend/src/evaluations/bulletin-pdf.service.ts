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
import {
  BulletinCompetences,
  BulletinScolaireService,
} from './bulletin-scolaire.service';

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
    private readonly bulletinScolaire: BulletinScolaireService,
  ) {}

  /**
   * Génère le bulletin trimestriel au format PDF institutionnel
   * (en-tête République de Côte d'Ivoire — utilisable pour archivage
   * et signature par le Directeur).
   */
  async generateBulletinPdf(
    eleveId: string,
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    user: RequestUser,
  ): Promise<Buffer> {
    // Données métier (autorisations gérées dans getBulletinTrimestre)
    const bulletin = await this.bulletinScolaire.getBulletinTrimestre(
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

      // ─── Bandeau couleurs CI (orange / blanc / vert) ─────────────────
      this.drawCiBanner(doc);

      // ─── En-tête République ─────────────────────────────────────────
      this.drawHeader(doc, ecole, anneeScol, trimestre, bulletin.format);

      // ─── Identité élève + classe ────────────────────────────────────
      this.drawIdentite(doc, eleve, section);

      if (bulletin.format === 'competences') {
        this.drawTableCompetences(doc, bulletin);
        this.drawSyntheseCompetences(doc, bulletin);
      } else {
        this.drawTableMatieres(doc, bulletin.parMatiere);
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
    format: 'competences' | 'notes',
  ): void {
    doc.moveDown();
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .text("RÉPUBLIQUE DE CÔTE D'IVOIRE", { align: 'center' });
    doc
      .fontSize(9)
      .font('Helvetica-Oblique')
      .fillColor('#555')
      .text('Union — Discipline — Travail', { align: 'center' });
    doc
      .fontSize(8)
      .font('Helvetica')
      .fillColor('#555')
      .text("Ministère de l'Éducation Nationale et de l'Alphabétisation", {
        align: 'center',
      });
    doc.fillColor('black');
    doc.moveDown(0.5);

    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(COULEUR_BLEU)
      .text(
        format === 'competences'
          ? 'BULLETIN DE COMPÉTENCES'
          : 'BULLETIN SCOLAIRE',
        {
          align: 'center',
        },
      );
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
      ecole.codeIepp ? `IEPP : ${ecole.codeIepp}` : null,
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

  private drawTableCompetences(
    doc: PDFKit.PDFDocument,
    bulletin: BulletinCompetences,
  ): void {
    const tableX = 50;
    const tableW = doc.page.width - 100;
    const competenceW = tableW - 58;

    doc
      .fontSize(9)
      .font('Helvetica-Oblique')
      .fillColor('#555')
      .text(
        `Niveau ${bulletin.niveau} — Échelle APC : A = Acquis · EC = En cours d'acquisition · NE = Non évalué`,
        tableX,
        doc.y,
        { width: tableW },
      );
    doc.moveDown(0.5).fillColor('black');

    for (const domaine of bulletin.parDomaine) {
      if (doc.y > doc.page.height - 110) {
        doc.addPage();
        this.drawCiBanner(doc);
        doc.y = 30;
      }
      const domainY = doc.y;
      doc.rect(tableX, domainY, tableW, 19).fill('#eef5ff');
      doc
        .fillColor(COULEUR_BLEU)
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(domaine.domaine, tableX + 6, domainY + 5, {
          width: competenceW - 6,
        });
      doc
        .fontSize(8)
        .text(
          `${domaine.acquis} A · ${domaine.enCours} EC · ${domaine.nonEvalue} NE`,
          tableX + competenceW,
          domainY + 5,
          { width: 52, align: 'right' },
        );
      doc.y = domainY + 19;
      doc.fillColor('black');

      for (const item of domaine.items) {
        const textHeight = doc
          .fontSize(8.5)
          .font('Helvetica')
          .heightOfString(item.competence, { width: competenceW - 12 });
        const rowH = Math.max(19, textHeight + 8);
        if (doc.y + rowH > doc.page.height - 70) {
          doc.addPage();
          this.drawCiBanner(doc);
          doc.y = 30;
        }
        const rowY = doc.y;
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('black')
          .text(item.competence, tableX + 6, rowY + 4, {
            width: competenceW - 12,
          });
        doc
          .fontSize(9)
          .font('Helvetica-Bold')
          .fillColor(this.couleurNiveau(item.niveau))
          .text(
            this.libelleNiveau(item.niveau),
            tableX + competenceW,
            rowY + 5,
            {
              width: 52,
              align: 'center',
            },
          );
        doc
          .moveTo(tableX, rowY + rowH)
          .lineTo(tableX + tableW, rowY + rowH)
          .strokeColor('#ddd')
          .lineWidth(0.4)
          .stroke();
        doc.y = rowY + rowH;
      }
    }
    doc.fillColor('black').strokeColor('black').lineWidth(1).moveDown(0.7);
  }

  private drawSyntheseCompetences(
    doc: PDFKit.PDFDocument,
    bulletin: BulletinCompetences,
  ): void {
    if (doc.y > doc.page.height - 155) doc.addPage();
    const blocY = doc.y;
    const blocW = doc.page.width - 100;
    const blocH = 65;
    const colW = blocW / 4;

    doc.rect(50, blocY, blocW, blocH).fill('#f5f8f6');
    const libelles = ['Acquis', 'En cours', 'Non évalués', 'Taux acquis'];
    const valeurs = [
      bulletin.synthese.acquis.toString(),
      bulletin.synthese.enCours.toString(),
      bulletin.synthese.nonEvalue.toString(),
      `${bulletin.synthese.pourcentageAcquis} %`,
    ];
    for (let i = 0; i < libelles.length; i += 1) {
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#555')
        .text(libelles[i], 50 + i * colW, blocY + 9, {
          width: colW,
          align: 'center',
        });
      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor(i === 0 ? COULEUR_VERT_CI : COULEUR_BLEU)
        .text(valeurs[i], 50 + i * colW, blocY + 27, {
          width: colW,
          align: 'center',
        });
    }
    doc.y = blocY + blocH + 5;
    doc
      .fontSize(6.8)
      .font('Helvetica-Oblique')
      .fillColor('#777')
      .text(
        `Référentiel ${bulletin.sourceReferentiel.organisme} — ${bulletin.niveau} — ${bulletin.sourceReferentiel.version}`,
        50,
        doc.y,
        { width: blocW, align: 'center' },
      );
    doc.fillColor('black').moveDown(0.8);
  }

  private libelleNiveau(niveau: string): string {
    return { acquis: 'A', en_cours: 'EC', non_evalue: 'NE' }[niveau] ?? 'NE';
  }

  private couleurNiveau(niveau: string): string {
    return (
      {
        acquis: COULEUR_VERT_CI,
        en_cours: COULEUR_ORANGE_CI,
        non_evalue: '#777777',
      }[niveau] ?? '#777777'
    );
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
      const total = Math.round(m.moyenne * m.coefficient * 100) / 100;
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
      `Document généré par Doniso ENT — ${ecole.nom}, ${ecole.ville}. ` +
        `Référentiels pédagogiques ivoiriens MENA-DPFC. ` +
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
