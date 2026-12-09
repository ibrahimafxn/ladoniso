import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { School, SchoolDocument } from '../schools/school.schema';
import { CarnetService } from './carnet.service';

const COULEUR_ORANGE_CI = '#ff8400';
const COULEUR_VERT_CI = '#009e60';
const COULEUR_GRIS = '#555555';

const NIVEAU_MAITRISE_LABEL: Record<string, string> = {
  acquis: 'Acquis',
  en_cours: 'En cours',
  non_evalue: 'À évaluer',
};

interface RequestUser {
  userId: string;
  email?: string;
  prenom?: string | null;
  nom?: string | null;
  roles: string[];
}

/**
 * Génère le PDF officiel du carnet numérique (V2-22-03), style République de
 * Côte d'Ivoire, cohérent avec le bulletin DECO. Réutilise CarnetService pour
 * les données (accès asserté) et n'expose que les observations validées.
 */
@Injectable()
export class CarnetPdfService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private readonly carnet: CarnetService,
  ) {}

  async generateDossierPdf(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<Buffer> {
    const dossier = await this.carnet.getDossier(eleveId, ecoleId, user);
    const ecole = await this.schoolModel
      .findById(new Types.ObjectId(ecoleId))
      .lean()
      .exec();
    if (!ecole) throw new NotFoundException('École introuvable');

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 40, bottom: 40, left: 50, right: 50 },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.renderHeader(doc, ecole.nom ?? 'École', dossier.eleve);
      this.renderParcours(doc, dossier.parcours);
      this.renderCompetences(doc, dossier.registreCompetences);
      this.renderNotes(doc, dossier.registreNotes.bulletins);
      this.renderObservations(doc, dossier.observations);
      this.renderFooter(doc);

      doc.end();
    });
  }

  private renderHeader(
    doc: PDFKit.PDFDocument,
    nomEcole: string,
    eleve: { prenom: string; nom: string; cycleActuel: string | null },
  ): void {
    doc.rect(0, 0, doc.page.width, 6).fill(COULEUR_ORANGE_CI);
    doc
      .fillColor('#000000')
      .fontSize(9)
      .font('Helvetica')
      .text(
        "RÉPUBLIQUE DE CÔTE D'IVOIRE — Union · Discipline · Travail",
        50,
        20,
        { align: 'center' },
      );
    doc.moveDown(0.5);
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(COULEUR_VERT_CI)
      .text("CARNET NUMÉRIQUE DE L'ÉLÈVE", { align: 'center' });
    doc
      .fontSize(11)
      .font('Helvetica')
      .fillColor('#000000')
      .text(nomEcole, { align: 'center' });
    doc.moveDown(1);

    doc
      .fontSize(12)
      .font('Helvetica-Bold')
      .text(`${eleve.prenom} ${eleve.nom}`, { continued: false });
    if (eleve.cycleActuel) {
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor(COULEUR_GRIS)
        .text(`Cycle actuel : ${eleve.cycleActuel}`);
    }
    doc.fillColor('#000000').moveDown(0.5);
  }

  private sectionTitle(doc: PDFKit.PDFDocument, titre: string): void {
    doc.moveDown(0.8);
    doc
      .fontSize(12)
      .font('Helvetica-Bold')
      .fillColor(COULEUR_VERT_CI)
      .text(titre);
    doc
      .moveTo(50, doc.y)
      .lineTo(doc.page.width - 50, doc.y)
      .strokeColor(COULEUR_ORANGE_CI)
      .stroke();
    doc.moveDown(0.4).fillColor('#000000').font('Helvetica').fontSize(10);
  }

  private renderParcours(
    doc: PDFKit.PDFDocument,
    parcours: Array<{
      anneeScol: string | null;
      niveau: string | null;
      cycle: string | null;
    }>,
  ): void {
    this.sectionTitle(doc, 'Parcours');
    if (parcours.length === 0) {
      doc.text('Aucune inscription enregistrée.');
      return;
    }
    for (const p of parcours) {
      doc.text(
        `• ${p.anneeScol ?? '—'} — ${p.niveau ?? '—'} (${p.cycle ?? '—'})`,
      );
    }
  }

  private renderCompetences(
    doc: PDFKit.PDFDocument,
    registre: {
      periodes: Array<{
        periode: string;
        domaines: Array<{
          domaine: string;
          competences: Array<{ libelle: string; niveau: string }>;
        }>;
      }>;
    },
  ): void {
    if (registre.periodes.length === 0) return;
    this.sectionTitle(doc, 'Compétences (préscolaire)');
    for (const p of registre.periodes) {
      doc.font('Helvetica-Bold').text(`Période ${p.periode}`);
      doc.font('Helvetica');
      for (const d of p.domaines) {
        doc.text(`  ${d.domaine}`, { continued: false });
        for (const c of d.competences) {
          doc.text(
            `    – ${c.libelle} : ${NIVEAU_MAITRISE_LABEL[c.niveau] ?? c.niveau}`,
          );
        }
      }
      doc.moveDown(0.3);
    }
  }

  private renderNotes(
    doc: PDFKit.PDFDocument,
    bulletins: Array<{
      anneeScol: string;
      trimestre: string;
      moyenneGenerale: number;
      rang: number | null;
      effectifClasse: number | null;
    }>,
  ): void {
    if (bulletins.length === 0) return;
    this.sectionTitle(doc, 'Notes (primaire → terminale)');
    for (const b of bulletins) {
      const rang =
        b.rang != null
          ? `${b.rang}${b.effectifClasse ? `/${b.effectifClasse}` : ''}`
          : '—';
      doc.text(
        `• ${b.anneeScol} · ${b.trimestre} — Moyenne ${b.moyenneGenerale.toFixed(2)}/20 · Rang ${rang}`,
      );
    }
  }

  private renderObservations(
    doc: PDFKit.PDFDocument,
    observations: Array<{
      periode: string;
      cycle: string;
      texte: string;
      auteurNom: string | null;
      visibleParent: boolean;
    }>,
  ): void {
    // Seules les observations validées (visibles parent) figurent au carnet officiel.
    const validees = observations.filter((o) => o.visibleParent);
    if (validees.length === 0) return;
    this.sectionTitle(doc, 'Observations des enseignants');
    for (const o of validees) {
      doc
        .font('Helvetica-Oblique')
        .fillColor(COULEUR_GRIS)
        .text(
          `${o.periode} · ${o.cycle}${o.auteurNom ? ` · ${o.auteurNom}` : ''}`,
        );
      doc.font('Helvetica').fillColor('#000000').text(o.texte);
      doc.moveDown(0.3);
    }
  }

  private renderFooter(doc: PDFKit.PDFDocument): void {
    doc.moveDown(1);
    doc
      .fontSize(8)
      .fillColor(COULEUR_GRIS)
      .font('Helvetica')
      .text(
        `Document généré par DONISO le ${new Date().toLocaleDateString('fr-FR')}.`,
        { align: 'center' },
      );
  }
}
