import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Acquis,
  AcquisDocument,
  NiveauMaitrise,
} from '../acquis/acquis.schema';
import { CryptoService } from '../crypto/crypto.service';
import {
  EleveAccessService,
  ScopedCaller,
} from '../eleves/eleve-access.service';

const NIVEAU_LABELS: Record<string, string> = {
  [NiveauMaitrise.ACQUIS]: 'Acquis',
  [NiveauMaitrise.EN_COURS]: "En cours d'acquisition",
  [NiveauMaitrise.NON_EVALUE]: 'Non évalué',
};

@Injectable()
export class ExportService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    private crypto: CryptoService,
    private eleveAccess: EleveAccessService,
  ) {}

  async exportDossierPdf(
    eleveId: string,
    user: ScopedCaller,
    ecoleId?: string,
  ): Promise<Buffer> {
    // Le dossier contient les données de santé DÉCHIFFRÉES : le périmètre
    // doit être vérifié avant toute lecture (le TenantGuard ne voit pas
    // `:id`, il n'a aucun `ecoleId` à comparer sur cette route).
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // En-tête
      doc
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('Dossier Scolaire — Donisô ENT', { align: 'center' });
      doc.moveDown();
      doc
        .fontSize(10)
        .font('Helvetica')
        .text(`Exporté le : ${new Date().toLocaleDateString('fr-FR')}`, {
          align: 'right',
        });
      doc.moveDown(2);

      // Identité
      doc.fontSize(14).font('Helvetica-Bold').text("Identité de l'élève");
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);
      doc.fontSize(11).font('Helvetica');
      doc.text(`Prénom : ${eleve.prenom}`);
      doc.text(`Nom : ${eleve.nom}`);
      doc.text(
        `Date de naissance : ${new Date(eleve.dateNaissance).toLocaleDateString('fr-FR')}`,
      );
      doc.text(`Statut : ${eleve.actif ? 'Actif' : 'Archivé'}`);
      doc.moveDown(1.5);

      // Santé / PAI
      doc.fontSize(14).font('Helvetica-Bold').text('Santé / PAI');
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);
      doc.fontSize(11).font('Helvetica');
      if (eleve.sante) {
        const allergies = this.crypto.decryptIfPresent(eleve.sante.allergies);
        const pathologies = this.crypto.decryptIfPresent(
          eleve.sante.pathologies,
        );
        const traitements = this.crypto.decryptIfPresent(
          eleve.sante.traitements,
        );
        const medecin = this.crypto.decryptIfPresent(
          eleve.sante.medecinContact,
        );
        doc.text(`Allergies : ${allergies ?? 'Aucune'}`);
        doc.text(`Pathologies : ${pathologies ?? 'Aucune'}`);
        doc.text(`Traitements : ${traitements ?? 'Aucun'}`);
        doc.text(`Médecin contact : ${medecin ?? 'Non renseigné'}`);
      } else {
        doc.text('Aucune information de santé enregistrée.');
      }
      doc.moveDown(1.5);

      // Responsables légaux
      doc.fontSize(14).font('Helvetica-Bold').text('Responsables légaux');
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);
      doc.fontSize(11).font('Helvetica');
      if (eleve.responsablesLegaux?.length) {
        for (const r of eleve.responsablesLegaux) {
          doc.text(`${r.type.toUpperCase()} — ${r.prenom} ${r.nom}`);
          if (r.telephone) doc.text(`  Tél. : ${r.telephone}`);
          if (r.email) doc.text(`  Email : ${r.email}`);
          doc.text(
            `  Autorité parentale : ${r.autoriteParentale ? 'Oui' : 'Non'}`,
          );
          doc.moveDown(0.5);
        }
      } else {
        doc.text('Aucun responsable légal enregistré.');
      }
      doc.moveDown(1.5);

      // Consentement image
      doc.fontSize(14).font('Helvetica-Bold').text("Droit à l'image");
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);
      doc.fontSize(11).font('Helvetica');
      const c = eleve.consentementImage;
      if (c) {
        doc.text(`Accord : ${c.accord ? 'Oui' : 'Non'}`);
        if (c.dateSignature)
          doc.text(
            `Signé le : ${new Date(c.dateSignature).toLocaleDateString('fr-FR')}`,
          );
        if (c.dateRetrait)
          doc.text(
            `Retiré le : ${new Date(c.dateRetrait).toLocaleDateString('fr-FR')}`,
          );
      } else {
        doc.text('Aucun consentement enregistré.');
      }
      doc.moveDown(2);

      // Pied de page RGPD
      doc
        .fontSize(8)
        .fillColor('gray')
        .text(
          "Document généré conformément au droit d'accès (Art. 15 RGPD). Données confidentielles — usage strictement interne.",
          { align: 'center' },
        );

      doc.end();
    });
  }

  async exportAcquisPdf(
    eleveId: string,
    user: ScopedCaller,
    ecoleId?: string,
    periode?: string,
    appreciation?: string,
  ): Promise<Buffer> {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const query: Record<string, unknown> = {
      eleveId: new Types.ObjectId(eleveId),
    };
    if (periode) query.periode = periode;
    const acquisList = await this.acquisModel
      .find(query)
      .sort({ domaine: 1, competence: 1 })
      .lean()
      .exec();

    // Regrouper par domaine
    const parDomaine = new Map<string, typeof acquisList>();
    for (const a of acquisList) {
      const dom = a.domaine ?? 'Sans domaine';
      if (!parDomaine.has(dom)) parDomaine.set(dom, []);
      parDomaine.get(dom)!.push(a);
    }

    const acquis = acquisList.filter(
      (a) => a.niveau === NiveauMaitrise.ACQUIS,
    ).length;
    const enCours = acquisList.filter(
      (a) => a.niveau === NiveauMaitrise.EN_COURS,
    ).length;
    const nonEvalue = acquisList.filter(
      (a) => a.niveau === NiveauMaitrise.NON_EVALUE,
    ).length;
    const total = acquisList.length;
    const pct = total > 0 ? Math.round((acquis / total) * 100) : 0;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── En-tête ──
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .text('Rapport de compétences — LadoniSô', { align: 'center' });
      doc.moveDown(0.3);
      doc
        .fontSize(10)
        .font('Helvetica')
        .text(`Exporté le : ${new Date().toLocaleDateString('fr-FR')}`, {
          align: 'right',
        });
      doc.moveDown();

      // ── Identité ──
      doc.fontSize(13).font('Helvetica-Bold').text('Élève');
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(0.4);
      doc.fontSize(11).font('Helvetica');
      doc.text(`Nom : ${eleve.prenom} ${eleve.nom}`);
      doc.text(
        `Né(e) le : ${new Date(eleve.dateNaissance).toLocaleDateString('fr-FR')}`,
      );
      if (periode) doc.text(`Période : ${periode}`);
      doc.moveDown();

      // ── Synthèse ──
      doc.fontSize(13).font('Helvetica-Bold').text('Synthèse');
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(0.4);
      doc.fontSize(11).font('Helvetica');
      doc.text(`Total compétences : ${total}`);
      doc.text(`Acquis : ${acquis} (${pct}%)`);
      doc.text(`En cours d'acquisition : ${enCours}`);
      doc.text(`Non évalués : ${nonEvalue}`);
      doc.moveDown();

      // ── Détail par domaine ──
      doc.fontSize(13).font('Helvetica-Bold').text('Détail par domaine');
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(0.5);

      for (const [domaine, items] of parDomaine) {
        // Éviter les coupures de page au milieu d'un domaine
        if (doc.y > 680) doc.addPage();

        doc.fontSize(12).font('Helvetica-Bold').text(domaine);
        doc.moveDown(0.3);

        const colW = [380, 120];
        const startX = 50;
        let y = doc.y;

        for (const item of items) {
          const label = NIVEAU_LABELS[item.niveau] ?? item.niveau;
          if (y > 730) {
            doc.addPage();
            y = doc.y;
          }
          doc.fontSize(10).font('Helvetica').text(item.competence, startX, y, {
            width: colW[0],
            ellipsis: true,
          });
          doc
            .fontSize(10)
            .font('Helvetica-Bold')
            .text(label, startX + colW[0], y, { width: colW[1] });
          y += 18;
          if (item.commentaire) {
            doc
              .fontSize(9)
              .font('Helvetica-Oblique')
              .fillColor('gray')
              .text(`  ↳ ${item.commentaire}`, startX + 10, y, { width: 460 });
            doc.fillColor('black');
            y += 14;
          }
        }
        doc.y = y;
        doc.moveDown(0.8);
      }

      if (acquisList.length === 0) {
        doc
          .fontSize(11)
          .font('Helvetica')
          .fillColor('gray')
          .text('Aucune compétence saisie pour cette période.');
        doc.fillColor('black');
      }

      // ── Appréciation ──
      if (appreciation?.trim()) {
        doc.moveDown(0.5);
        doc
          .fontSize(13)
          .font('Helvetica-Bold')
          .fillColor('#000')
          .text('Appréciation');
        doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
        doc.moveDown(0.4);
        doc
          .fontSize(11)
          .font('Helvetica')
          .fillColor('#000')
          .text(appreciation.trim());
      }

      // ── Signatures ──
      doc.moveDown(2);
      const sigY = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor('#000');
      doc.rect(55, sigY, 200, 50).stroke();
      doc.rect(340, sigY, 200, 50).stroke();
      doc
        .fontSize(9)
        .fillColor('#555')
        .text("Signature de l'enseignant(e)", 55, sigY + 36, {
          width: 200,
          align: 'center',
        })
        .text('Signature des parents', 340, sigY + 36, {
          width: 200,
          align: 'center',
        });

      // ── Pied de page ──
      doc.moveDown(4);
      doc
        .fontSize(8)
        .fillColor('gray')
        .text('Document généré par LadoniSô ENT. Usage pédagogique interne.', {
          align: 'center',
        });

      doc.end();
    });
  }
}
