import { Injectable, Logger } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { UploadService } from '../upload/upload.service';
import type { SubscriptionDocument } from './subscription.schema';
import type { SchoolDocument } from '../schools/school.schema';

@Injectable()
export class FacturesService {
  private readonly logger = new Logger(FacturesService.name);

  constructor(private readonly uploadService: UploadService) {}

  async genererEtStocker(
    school: SchoolDocument,
    subscription: SubscriptionDocument & { _id: { toString(): string } },
    numeroFacture: string,
  ): Promise<string> {
    const pdfBuffer = await this.genererPdf(
      school,
      subscription,
      numeroFacture,
    );
    const objectPath = `${school._id.toString()}/factures/${numeroFacture}.pdf`;

    try {
      await this.uploadService.uploadFile(
        objectPath,
        pdfBuffer,
        'application/pdf',
      );
      return objectPath;
    } catch (err) {
      this.logger.error(
        `Échec upload facture ${numeroFacture}: ${(err as Error).message}`,
      );
      return objectPath;
    }
  }

  private genererPdf(
    school: SchoolDocument,
    subscription: SubscriptionDocument,
    numeroFacture: string,
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 60, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const blue = '#1565c0';
      const grey = '#666666';
      const black = '#1a1a1a';
      const today = new Date();
      const planLabel =
        subscription.plan === 'premium' ? 'Premium' : 'Standard';

      // En-tête
      doc.rect(0, 0, 595, 100).fill(blue);
      doc
        .fill('#ffffff')
        .fontSize(24)
        .font('Helvetica-Bold')
        .text('DONISO', 60, 32);
      doc
        .fontSize(11)
        .font('Helvetica')
        .text('Espace Numérique de Travail', 60, 62);
      doc.fill(black).moveDown(3);

      // Infos facture
      doc
        .fontSize(10)
        .font('Helvetica')
        .fill(grey)
        .text('FACTURE', { align: 'right' });
      doc
        .fontSize(20)
        .font('Helvetica-Bold')
        .fill(blue)
        .text(`N° ${numeroFacture}`, { align: 'right' });
      doc
        .fontSize(10)
        .font('Helvetica')
        .fill(grey)
        .text(`Date : ${today.toLocaleDateString('fr-CI')}`, { align: 'right' })
        .moveDown(1);

      // Ligne séparateur
      doc
        .moveTo(60, doc.y)
        .lineTo(535, doc.y)
        .strokeColor(blue)
        .lineWidth(1.5)
        .stroke();
      doc.moveDown(1);

      // Destinataire
      doc.fontSize(11).font('Helvetica-Bold').fill(black).text('Facturé à :');
      doc
        .fontSize(10)
        .font('Helvetica')
        .fill(black)
        .text(school.nom)
        .text(school.ville + ', ' + (school.pays ?? 'CI'))
        .text(school.adminEmail)
        .moveDown(1.5);

      // Tableau des prestations
      const tableTop = doc.y;
      doc.rect(60, tableTop, 475, 28).fill('#e3f2fd');
      doc
        .fill(blue)
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Description', 72, tableTop + 8)
        .text('Montant', 430, tableTop + 8, { width: 90, align: 'right' });

      const rowTop = tableTop + 28;
      doc.rect(60, rowTop, 475, 28).fill('#fafafa');
      doc
        .fill(black)
        .fontSize(10)
        .font('Helvetica')
        .text(`Abonnement DONISO ${planLabel} — 1 mois`, 72, rowTop + 8)
        .text(
          `${subscription.montant.toLocaleString('fr-CI')} XOF`,
          430,
          rowTop + 8,
          { width: 90, align: 'right' },
        );

      doc
        .moveTo(60, rowTop + 56)
        .lineTo(535, rowTop + 56)
        .strokeColor('#dddddd')
        .lineWidth(0.5)
        .stroke();

      // Total
      doc
        .fill(black)
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('Total TTC :', 380, rowTop + 68)
        .fill(blue)
        .text(
          `${subscription.montant.toLocaleString('fr-CI')} XOF`,
          430,
          rowTop + 68,
          { width: 90, align: 'right' },
        );

      doc.moveDown(6);

      // Période
      if (subscription.dateDebut && subscription.dateFin) {
        doc
          .fontSize(10)
          .font('Helvetica')
          .fill(grey)
          .text(
            `Période : du ${subscription.dateDebut.toLocaleDateString('fr-CI')} au ${subscription.dateFin.toLocaleDateString('fr-CI')}`,
          );
      }

      doc.moveDown(2);

      // Pied
      doc
        .fontSize(9)
        .fill(grey)
        .text(
          'Merci de votre confiance. Pour toute question : support@doniso.ci',
          { align: 'center' },
        );
      doc.rect(0, 770, 595, 72).fill(blue);
      doc
        .fill('#90caf9')
        .fontSize(9)
        .text("DONISO — ENT maternelle & primaire, Côte d'Ivoire", 60, 785, {
          align: 'center',
        });

      doc.end();
    });
  }
}
