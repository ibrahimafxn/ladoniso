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
import { acquisPeriodesAnnee } from '../acquis/acquis-periode';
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
        .text('Dossier Scolaire — DONISO ENT', { align: 'center' });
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

  /** Trimestres sans collision pour une année scolaire. */
  private trimestresAnnee(periode?: string): string[] | null {
    const m = periode ? /^(\d{4})-(\d{4})$/.exec(periode) : null;
    return m ? acquisPeriodesAnnee(periode!) : null;
  }

  /**
   * Agrège une année scolaire : dernier niveau saisi par compétence
   * (même règle que `acquisAnnee()` côté frontend), re-trié domaine/compétence.
   */
  private dernierNiveauParCompetence<
    T extends { competence: string; periode: string; domaine?: string | null },
  >(list: T[], trimestres: string[]): T[] {
    const rang = new Map(trimestres.map((p, i) => [p, i]));
    const parCompetence = new Map<string, T>();
    for (const a of list) {
      const prev = parCompetence.get(a.competence);
      if (
        !prev ||
        (rang.get(a.periode) ?? -1) >= (rang.get(prev.periode) ?? -1)
      ) {
        parCompetence.set(a.competence, a);
      }
    }
    return [...parCompetence.values()].sort(
      (a, b) =>
        (a.domaine ?? '').localeCompare(b.domaine ?? '') ||
        a.competence.localeCompare(b.competence),
    );
  }

  async exportAcquisPdf(
    eleveId: string,
    user: ScopedCaller,
    ecoleId?: string,
    periode?: string,
    appreciation?: string,
    periodeLabel?: string,
  ): Promise<Buffer> {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const query: Record<string, unknown> = {
      eleveId: new Types.ObjectId(eleveId),
    };
    // Les acquis sont stockés par trimestre (« 2025-2026-T1 ») : une année
    // scolaire (« 2025-2026 ») est développée en ses trois trimestres, sans
    // quoi le filtre littéral ne matcherait rien et le PDF sortirait vide.
    const trimestres = this.trimestresAnnee(periode);
    if (trimestres) query.periode = { $in: trimestres };
    else if (periode)
      query.periode =
        periode === 'legacy' ? { $not: /^\d{4}-\d{4}-T[123]$/ } : periode;
    let acquisList = await this.acquisModel
      .find(query)
      .sort({ domaine: 1, competence: 1 })
      .lean()
      .exec();
    if (trimestres) {
      acquisList = this.dernierNiveauParCompetence(acquisList, trimestres);
    }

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
        .text('Rapport de compétences — DONISO', { align: 'center' });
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
      if (periode) {
        doc.text(
          `Période : ${periodeLabel ?? (trimestres ? `Année scolaire ${periode}` : periode)}`,
        );
      }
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

      const colW = [380, 115];
      const startX = 50;
      const bottomY = 770;

      // Hauteurs réelles d'un item (la compétence peut passer sur plusieurs
      // lignes ; un pas fixe ferait chevaucher les lignes) — mesurées AVANT
      // écriture pour décider du saut de page sans orpheliner le commentaire.
      const mesureItem = (item: (typeof acquisList)[number]) => {
        const label = NIVEAU_LABELS[item.niveau] ?? item.niveau;
        doc.fontSize(10).font('Helvetica');
        const compH = doc.heightOfString(item.competence, {
          width: colW[0] - 10,
        });
        doc.font('Helvetica-Bold');
        const labelH = doc.heightOfString(label, { width: colW[1] });
        const rowH = Math.max(compH, labelH, 12) + 6;
        let comH = 0;
        if (item.commentaire) {
          doc.fontSize(9).font('Helvetica-Oblique');
          // « » » et non « ↳ » : Helvetica (WinAnsi) n'a pas ce glyphe.
          comH =
            doc.heightOfString(`» ${item.commentaire}`, { width: 455 }) + 4;
        }
        return { label, rowH, comH, total: rowH + comH };
      };

      for (const [domaine, items] of parDomaine) {
        // Garder le titre de domaine avec son premier item : s'ils ne
        // tiennent pas ensemble avant la marge basse, tout part page suivante.
        const premierH = items.length > 0 ? mesureItem(items[0]).total : 0;
        if (doc.y + 20 + premierH > bottomY) doc.addPage();

        doc.fontSize(12).font('Helvetica-Bold').text(domaine, startX, doc.y);
        doc.moveDown(0.3);

        let y = doc.y;

        for (const item of items) {
          const { label, rowH, comH, total } = mesureItem(item);
          if (y + total > bottomY) {
            doc.addPage();
            y = doc.y;
          }
          doc
            .fontSize(10)
            .font('Helvetica')
            .text(item.competence, startX, y, {
              width: colW[0] - 10,
            });
          doc
            .fontSize(10)
            .font('Helvetica-Bold')
            .text(label, startX + colW[0], y, { width: colW[1] });
          y += rowH;
          if (item.commentaire) {
            doc
              .fontSize(9)
              .font('Helvetica-Oblique')
              .fillColor('gray')
              .text(`» ${item.commentaire}`, startX + 12, y, { width: 455 });
            doc.fillColor('black');
            y += comH;
          }
        }
        // Les écritures positionnées déplacent le curseur : le ramener en
        // marge gauche pour que le domaine suivant reparte aligné.
        doc.x = startX;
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
      doc.x = startX;
      doc.moveDown(2);
      // Cadres + pied de page = ~85 pt : passer à la page suivante si le
      // bloc ne tient plus, plutôt que de déborder sous la marge basse.
      if (doc.y + 85 > bottomY) doc.addPage();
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
      doc
        .fontSize(8)
        .fillColor('gray')
        .text(
          'Document généré par DONISO ENT. Usage pédagogique interne.',
          startX,
          sigY + 68,
          { width: 495, align: 'center' },
        );

      doc.end();
    });
  }
}
