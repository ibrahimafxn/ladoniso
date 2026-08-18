import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Presence,
  PresenceDocument,
  StatutPresence,
} from '../presences/presence.schema';
import { Acquis, AcquisDocument } from '../acquis/acquis.schema';
import {
  PortfolioItem,
  PortfolioItemDocument,
} from '../portfolio/portfolio-item.schema';
import { Message, MessageDocument } from '../messages/message.schema';
import {
  JournalAcces,
  JournalAccesDocument,
} from '../logs/journal-acces.schema';
import {
  GaleriePhoto,
  GaleriePhotoDocument,
} from '../galerie/galerie-photo.schema';
import {
  Observation,
  ObservationDocument,
} from '../carnet-numerique/observation.schema';
import {
  VieQuotidienne,
  VieQuotidienneDocument,
} from '../vie-quotidienne/vie-quotidienne.schema';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import {
  Appreciation,
  AppreciationDocument,
} from '../appreciations/appreciation.schema';
import {
  CantineRepas,
  CantineRepasDocument,
} from '../cantine/cantine-repas.schema';
import {
  PresenceActiviteExtraScolaire,
  PresenceActiviteExtraScolaireDocument,
} from '../extra-scolaire/presence-activite.schema';
import { Pointage, PointageDocument } from '../pointage/pointage.schema';
import {
  RecommandationParentale,
  RecommandationParentaleDocument,
} from '../aide-maison/aide-maison.schema';
import { Animation, AnimationDocument } from '../animations/animation.schema';
import {
  Reinscription,
  ReinscriptionDocument,
} from '../inscriptions/reinscription.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { Paiement, PaiementDocument } from '../frais/paiement.schema';
import {
  PaiementCinetpay,
  PaiementCinetpayDocument,
} from '../paiements-mobile/paiement-cinetpay.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UploadService } from '../upload/upload.service';
import { OppositionDto } from './dto/opposition.dto';
import { RectificationDto } from './dto/rectification.dto';
import { Role } from '../common/enums/roles.enum';

/** Contexte d'accès de l'utilisateur courant (issu du JWT). */
export interface RgpdRequestUser {
  userId: string;
  roles: string[];
  ecoleId?: string;
}

const STAFF_ROLES: string[] = [
  Role.DIRECTEUR,
  Role.ADMIN,
  Role.ENSEIGNANT,
  Role.ATSEM,
];

// Registre des traitements Art. 30 RGPD (statique)
const REGISTRE = [
  {
    module: 'eleves',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: 'Durée scolarité + 5 ans',
  },
  {
    module: 'sante',
    base_legale: 'Art. 6.1.c + Art. 9 — Obligation légale',
    duree: 'Année scolaire (purge annuelle)',
  },
  {
    module: 'famille',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: 'Durée scolarité',
  },
  {
    module: 'consentements',
    base_legale: 'Art. 6.1.a — Consentement explicite',
    duree: 'Durée consentement',
  },
  {
    module: 'presences',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: 'Année + 1 an (stats anonymes 3 ans)',
  },
  {
    module: 'portfolio',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: 'Durée scolarité',
  },
  {
    module: 'acquis',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: 'Durée scolarité',
  },
  {
    module: 'messages',
    base_legale: 'Art. 6.1.e — Mission service public',
    duree: '1 an (TTL MongoDB)',
  },
  {
    module: 'logs_acces',
    base_legale: 'Art. 6.1.c — Obligation légale (sécurité)',
    duree: '12 mois (TTL MongoDB)',
  },
];

@Injectable()
export class RgpdService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(PortfolioItem.name)
    private portfolioModel: Model<PortfolioItemDocument>,
    @InjectModel(Message.name) private messageModel: Model<MessageDocument>,
    @InjectModel(JournalAcces.name)
    private journalModel: Model<JournalAccesDocument>,
    private crypto: CryptoService,
    private upload: UploadService,
    @InjectModel(GaleriePhoto.name)
    private galeriePhotoModel: Model<GaleriePhotoDocument>,
    @InjectModel(Observation.name)
    private observationModel: Model<ObservationDocument>,
    @InjectModel(VieQuotidienne.name)
    private vieQuotidienneModel: Model<VieQuotidienneDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Appreciation.name)
    private appreciationModel: Model<AppreciationDocument>,
    @InjectModel(CantineRepas.name)
    private cantineRepasModel: Model<CantineRepasDocument>,
    @InjectModel(PresenceActiviteExtraScolaire.name)
    private presenceActiviteModel: Model<PresenceActiviteExtraScolaireDocument>,
    @InjectModel(Pointage.name)
    private pointageModel: Model<PointageDocument>,
    @InjectModel(RecommandationParentale.name)
    private recommandationParentaleModel: Model<RecommandationParentaleDocument>,
    @InjectModel(Animation.name)
    private animationModel: Model<AnimationDocument>,
    @InjectModel(Reinscription.name)
    private reinscriptionModel: Model<ReinscriptionDocument>,
    @InjectModel(Frais.name)
    private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name)
    private paiementModel: Model<PaiementDocument>,
    @InjectModel(PaiementCinetpay.name)
    private paiementCinetpayModel: Model<PaiementCinetpayDocument>,
  ) {}

  /**
   * Contrôle d'accès à un élève : isolation multi-tenant (même établissement)
   * + cloisonnement parent (uniquement ses propres enfants). Empêche l'accès
   * par simple manipulation de l'`eleveId` dans l'URL (IDOR).
   */
  private assertAccesEleve(
    eleve: { ecoleId?: unknown; parentIds?: unknown[] },
    user: RgpdRequestUser,
  ): void {
    if (user.ecoleId && String(eleve.ecoleId) !== String(user.ecoleId)) {
      throw new ForbiddenException(
        'Accès refusé : élève hors de votre établissement',
      );
    }
    const estStaff = user.roles.some((r) => STAFF_ROLES.includes(r));
    if (!estStaff && user.roles.includes(Role.PARENT)) {
      const owned = (eleve.parentIds ?? []).some(
        (p) => String(p) === user.userId,
      );
      if (!owned) {
        throw new ForbiddenException(
          'Accès refusé : élève non rattaché à votre compte',
        );
      }
    }
  }

  /** Art.20 — Export portabilité JSON */
  async exportPortabilite(eleveId: string, user: RgpdRequestUser) {
    const id = new Types.ObjectId(eleveId);
    const eleve = await this.eleveModel.findById(id).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    this.assertAccesEleve(eleve, user);

    // Déchiffrement des données sensibles
    const eleveDecrypte = {
      ...eleve,
      sante: eleve.sante
        ? {
            allergies: this.crypto.decryptIfPresent(eleve.sante.allergies),
            pathologies: this.crypto.decryptIfPresent(eleve.sante.pathologies),
            traitements: this.crypto.decryptIfPresent(eleve.sante.traitements),
            medecinContact: this.crypto.decryptIfPresent(
              eleve.sante.medecinContact,
            ),
            updatedAt: eleve.sante.updatedAt,
          }
        : null,
    };

    const eleveEcoleId = new Types.ObjectId(String(eleve.ecoleId));
    const parentIds = (eleve.parentIds ?? [])
      .map((parentId) => parentId.toString())
      .filter((parentId) => Types.ObjectId.isValid(parentId))
      .map((parentId) => new Types.ObjectId(parentId));
    const messagesQuery = parentIds.length
      ? this.messageModel
          .find({
            ecoleId: eleveEcoleId,
            $or: [
              { expediteurId: { $in: parentIds } },
              { destinataireId: { $in: parentIds } },
            ],
          })
          .lean()
          .exec()
      : Promise.resolve([]);

    const [
      presences,
      acquis,
      portfolio,
      messages,
      photos,
      observations,
      vieQuotidienne,
      evaluations,
      appreciations,
      cantine,
      activitesExtraScolaire,
      pointages,
      recommandationsAideMaison,
      animations,
      reinscriptions,
      frais,
      paiements,
      paiementsMobile,
    ] = await Promise.all([
      this.presenceModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.acquisModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.portfolioModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      messagesQuery,
      this.galeriePhotoModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.observationModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.vieQuotidienneModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.evaluationModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.appreciationModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.cantineRepasModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.presenceActiviteModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.pointageModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.recommandationParentaleModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.animationModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.reinscriptionModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.fraisModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.paiementModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
      this.paiementCinetpayModel
        .find({ eleveId: id, ecoleId: eleveEcoleId })
        .lean()
        .exec(),
    ]);

    return {
      exportDate: new Date().toISOString(),
      eleve: eleveDecrypte,
      presences,
      acquis,
      portfolio,
      messages: messages.map((m) => ({
        ...m,
        corps: this.crypto.decryptIfPresent(m.corps) ?? '',
      })),
      photos,
      observationsCarnetNumerique: observations.map((o) => ({
        ...o,
        texte: this.crypto.decryptIfPresent(o.texteChiffre) ?? '',
        texteChiffre: undefined,
      })),
      vieQuotidienne,
      evaluations,
      appreciations,
      cantine,
      activitesExtraScolaire,
      pointages,
      recommandationsAideMaison,
      animations,
      reinscriptions,
      // Comptabilité : conservées même après effacement (obligation légale),
      // mais dues au parent au titre de la portabilité (Art.20).
      frais,
      paiements,
      paiementsMobile,
    };
  }

  /** Art.20 — Export portabilité PDF */
  async exportPortabilitePdf(
    eleveId: string,
    user: RgpdRequestUser,
  ): Promise<Buffer> {
    const data = await this.exportPortabilite(eleveId, user);
    const eleve = data.eleve as Record<string, unknown>;
    const presences = data.presences as unknown as Record<string, unknown>[];
    const acquis = data.acquis as unknown as Record<string, unknown>[];
    const messages = data.messages as Record<string, unknown>[];

    const fmt = (d: unknown) =>
      d ? new Date(String(d)).toLocaleDateString('fr-FR') : '—';

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const hr = () =>
        doc
          .moveTo(50, doc.y)
          .lineTo(545, doc.y)
          .stroke('#cccccc')
          .moveDown(0.4);

      const section = (title: string) => {
        if (doc.y > 700) doc.addPage();
        doc
          .moveDown(0.8)
          .fontSize(12)
          .font('Helvetica-Bold')
          .fillColor('#1e3a5f')
          .text(title);
        hr();
        doc.fontSize(10).font('Helvetica').fillColor('#222');
      };

      const row = (label: string, value: string) => {
        doc
          .font('Helvetica-Bold')
          .text(label, 50, doc.y, { continued: true, width: 180 });
        doc.font('Helvetica').text(value, { width: 315 });
      };

      // ── En-tête ──────────────────────────────────────────────────────
      doc.rect(50, 45, 495, 60).fill('#1e3a5f');
      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor('#ffffff')
        .text('DEMANDE DE PORTABILITÉ — ART. 20 RGPD', 50, 58, {
          align: 'center',
          width: 495,
        });
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#aec6e8')
        .text(
          'Règlement (UE) 2016/679 — Droit à la portabilité des données personnelles',
          50,
          82,
          { align: 'center', width: 495 },
        );
      doc.moveDown(0.3);
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#555')
        .text(`Responsable de traitement : Direction Donisô ENT`, {
          align: 'left',
        })
        .text(
          `Date de génération : ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        )
        .text(`Identifiant interne élève : ${eleveId}`);
      doc.moveDown(0.5);

      // ── 1. Identité ───────────────────────────────────────────────────
      section("1. Données d'identité");
      row('Prénom :', String(eleve['prenom'] ?? '—'));
      row('Nom :', String(eleve['nom'] ?? '—'));
      row('Date de naissance :', fmt(eleve['dateNaissance']));
      row('Genre :', String(eleve['genre'] ?? '—'));
      row('Section :', String(eleve['section'] ?? '—'));
      row('Statut :', eleve['actif'] ? 'Actif' : 'Archivé');

      // ── 2. Responsables légaux ────────────────────────────────────────
      section('2. Responsables légaux');
      const responsables = eleve['responsablesLegaux'] as
        | Record<string, unknown>[]
        | undefined;
      if (responsables?.length) {
        for (const r of responsables) {
          doc
            .font('Helvetica-Bold')
            .text(
              `${String(r['type'] ?? '').toUpperCase()} — ${String(r['prenom'] ?? '')} ${String(r['nom'] ?? '')}`,
            );
          doc.font('Helvetica');
          if (r['telephone']) row('  Téléphone :', String(r['telephone']));
          if (r['email']) row('  Email :', String(r['email']));
          row('  Autorité parentale :', r['autoriteParentale'] ? 'Oui' : 'Non');
          doc.moveDown(0.3);
        }
      } else {
        doc.text('Aucun responsable légal enregistré.');
      }

      // ── 3. Consentement droit à l'image ───────────────────────────────
      section("3. Consentement — droit à l'image");
      const consent = eleve['consentementImage'] as
        | Record<string, unknown>
        | null
        | undefined;
      if (consent) {
        row('Accord :', consent['accord'] ? 'Accordé' : 'Refusé');
        row('Date de signature :', fmt(consent['dateSignature']));
        if (consent['dateRetrait'])
          row('Retiré le :', fmt(consent['dateRetrait']));
      } else {
        doc.text('Aucun consentement enregistré.');
      }

      // ── 4. Données de santé / PAI ─────────────────────────────────────
      section('4. Données de santé / PAI');
      const sante = eleve['sante'] as
        | Record<string, unknown>
        | null
        | undefined;
      if (sante) {
        row('Allergies :', String(sante['allergies'] ?? 'Néant'));
        row('Pathologies :', String(sante['pathologies'] ?? 'Néant'));
        row('Traitements :', String(sante['traitements'] ?? 'Néant'));
        row(
          'Médecin contact :',
          String(sante['medecinContact'] ?? 'Non renseigné'),
        );
        row('Dernière mise à jour :', fmt(sante['updatedAt']));
      } else {
        doc.text('Aucune donnée de santé enregistrée.');
      }

      // ── 5. Présences ──────────────────────────────────────────────────
      section(`5. Enregistrements de présence (${presences.length} entrée(s))`);
      if (presences.length === 0) {
        doc.text('Aucune présence enregistrée.');
      } else {
        const statutPresence = (p: Record<string, unknown>) =>
          typeof p['statut'] === 'string'
            ? String(p['statut'])
            : p['present'] === true
              ? StatutPresence.PRESENT
              : StatutPresence.ABSENT;
        const presents = presences.filter((p) =>
          [StatutPresence.PRESENT, StatutPresence.CANTINE].includes(
            statutPresence(p) as StatutPresence,
          ),
        ).length;
        const justifies = presences.filter(
          (p) => statutPresence(p) === StatutPresence.JUSTIFIE,
        ).length;
        const cantine = presences.filter(
          (p) => statutPresence(p) === StatutPresence.CANTINE,
        ).length;
        row('Total enregistrements :', String(presences.length));
        row('Présent :', String(presents));
        row('Absent :', String(presences.length - presents));
        row('Absences justifiées :', String(justifies));
        row('Présences cantine :', String(cantine));
        // Détail des 15 dernières
        doc
          .moveDown(0.3)
          .font('Helvetica-Bold')
          .text('Dernières entrées :')
          .font('Helvetica');
        const labels: Record<string, string> = {
          [StatutPresence.PRESENT]: 'P',
          [StatutPresence.ABSENT]: 'A',
          [StatutPresence.JUSTIFIE]: 'J',
          [StatutPresence.CANTINE]: 'C',
        };
        for (const p of presences.slice(-15)) {
          const statut = labels[statutPresence(p)] ?? '?';
          const note = p['note'] ? ` (${String(p['note'])})` : '';
          doc.text(`  ${fmt(p['date'])}  [${statut}]${note}`);
        }
        if (presences.length > 15)
          doc.text(`  … et ${presences.length - 15} entrée(s) antérieure(s).`);
      }

      // ── 6. Évaluations / acquis ───────────────────────────────────────
      section(`6. Évaluations (${acquis.length} enregistrement(s))`);
      if (acquis.length === 0) {
        doc.text('Aucune évaluation enregistrée.');
      } else {
        const niveauLabel: Record<string, string> = {
          acquis: 'Acquis',
          en_cours: 'En cours',
          non_evalue: 'Non évalué',
        };
        // En-têtes de colonnes
        const x0 = 50,
          x1 = 150,
          x2 = 380;
        doc
          .font('Helvetica-Bold')
          .fillColor('#555')
          .text('Période', x0, doc.y, { width: 95 });
        doc.text('Compétence', x1, doc.y - doc.currentLineHeight(), {
          width: 225,
        });
        doc.text('Niveau', x2, doc.y - doc.currentLineHeight(), { width: 95 });
        doc.font('Helvetica').fillColor('#222');
        hr();
        for (const a of acquis) {
          if (doc.y > 740) {
            doc.addPage();
          }
          const y = doc.y;
          const niveau =
            niveauLabel[String(a['niveau'])] ?? String(a['niveau']);
          doc
            .fontSize(9)
            .text(String(a['periode'] ?? '—'), x0, y, { width: 95 })
            .text(String(a['competence'] ?? '—'), x1, y, { width: 225 })
            .text(niveau, x2, y, { width: 100 });
          doc.moveDown(0.1);
          doc.y = Math.max(doc.y, y + 14);
        }
        doc.fontSize(10);
      }

      // ── 7. Messages envoyés ───────────────────────────────────────────
      section(`7. Messages envoyés (${messages.length} enregistrement(s))`);
      if (messages.length === 0) {
        doc.text('Aucun message envoyé.', 50, doc.y);
      } else {
        for (const m of messages.slice(0, 20)) {
          doc.text(
            `  ${fmt(m['createdAt'])}  — ${String(m['sujet'] ?? '(sans sujet)')}`,
            50,
            doc.y,
          );
        }
        if (messages.length > 20)
          doc.text(`  … et ${messages.length - 20} autre(s).`, 50, doc.y);
      }

      // ── Pied de page ──────────────────────────────────────────────────
      doc.moveDown(1.5);
      hr();
      doc
        .fontSize(8)
        .fillColor('#888')
        .text(
          "Document généré automatiquement en vertu de l'Art. 20 RGPD (UE) 2016/679 — droit à la portabilité. " +
            "Données confidentielles, à l'usage exclusif de la personne concernée ou de son représentant légal.",
          { align: 'center' },
        );

      doc.end();
    });
  }

  /** Art.17 — Droit à l'oubli (anonymisation complète) */
  async effacer(eleveId: string, user: RgpdRequestUser) {
    const id = new Types.ObjectId(eleveId);
    const eleve = await this.eleveModel.findById(id).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    this.assertAccesEleve(eleve, user);

    // Suppression fichiers MinIO (portfolio + galerie)
    const [portfolioItems, photos] = await Promise.all([
      this.portfolioModel.find({ eleveId: id }).lean().exec(),
      this.galeriePhotoModel.find({ eleveId: id }).lean().exec(),
    ]);
    await Promise.allSettled(
      [...portfolioItems, ...photos].map((i) =>
        this.upload.deletePhoto(i.minioPath),
      ),
    );

    // Anonymisation de l'élève (effacement des PII)
    await this.eleveModel
      .findByIdAndUpdate(id, {
        prenom: 'ANONYMISÉ',
        nom: 'ANONYMISÉ',
        dateNaissance: null,
        photoMinioPath: null,
        photoUrl: null,
        sante: null,
        responsablesLegaux: [],
        consentementImage: null,
        actif: false,
      })
      .exec();

    // Suppression des données personnelles associées. Les collections
    // comptables (frais, paiements, paiements mobiles) sont volontairement
    // exclues : obligation légale de conservation distincte du RGPD
    // (Art.17.3.b), elles restent inchangées après cet effacement.
    await Promise.all([
      this.presenceModel.deleteMany({ eleveId: id }),
      this.acquisModel.deleteMany({ eleveId: id }),
      this.portfolioModel.deleteMany({ eleveId: id }),
      this.galeriePhotoModel.deleteMany({ eleveId: id }),
      this.observationModel.deleteMany({ eleveId: id }),
      this.vieQuotidienneModel.deleteMany({ eleveId: id }),
      this.evaluationModel.deleteMany({ eleveId: id }),
      this.appreciationModel.deleteMany({ eleveId: id }),
      this.cantineRepasModel.deleteMany({ eleveId: id }),
      this.presenceActiviteModel.deleteMany({ eleveId: id }),
      this.pointageModel.deleteMany({ eleveId: id }),
      this.recommandationParentaleModel.deleteMany({ eleveId: id }),
      this.animationModel.deleteMany({ eleveId: id }),
      this.reinscriptionModel.deleteMany({ eleveId: id }),
    ]);

    // Entrée de journal (obligatoire — conservation légale)
    await this.journalModel.create({
      ecoleId: eleve.ecoleId,
      userId: id.toString(),
      action: 'DELETE' as any,
      ressource: `eleve:${eleveId}`,
      timestamp: new Date(),
    });

    return {
      message: "Données personnelles effacées conformément à l'Art. 17 RGPD",
    };
  }

  /** Art.21 — Droit d'opposition */
  async opposition(dto: OppositionDto, user: RgpdRequestUser) {
    const id = new Types.ObjectId(dto.eleveId);
    const eleve = await this.eleveModel.findById(id).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    this.assertAccesEleve(eleve, user);

    // Enregistrement de l'opposition dans le journal
    await this.journalModel.create({
      ecoleId: eleve.ecoleId,
      userId: user.userId,
      action: 'DELETE' as any,
      ressource: `opposition:${dto.module}:${dto.eleveId}`,
      timestamp: new Date(),
    });

    return {
      message: `Opposition enregistrée pour le module "${dto.module}"`,
      eleveId: dto.eleveId,
      module: dto.module,
      motif: dto.motif,
    };
  }

  /**
   * Art.16 — Droit de rectification. Enregistre une demande de correction
   * (donnée erronée → valeur souhaitée) dans le journal et renvoie l'échéance
   * légale de traitement (< 30 j). La validation effective relève de la
   * direction / du DPO (pas de mutation automatique des données).
   */
  async rectification(dto: RectificationDto, user: RgpdRequestUser) {
    const id = new Types.ObjectId(dto.eleveId);
    const eleve = await this.eleveModel.findById(id).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    this.assertAccesEleve(eleve, user);

    await this.journalModel.create({
      ecoleId: eleve.ecoleId,
      userId: user.userId,
      action: 'UPDATE_ELEVE' as any,
      ressource: `rectification:${dto.champ}:${dto.eleveId}`,
      timestamp: new Date(),
    });

    const echeance = new Date();
    echeance.setDate(echeance.getDate() + 30);

    return {
      message: 'Demande de rectification enregistrée (Art. 16).',
      eleveId: dto.eleveId,
      champ: dto.champ,
      valeurSouhaitee: dto.valeurSouhaitee,
      motif: dto.motif,
      statut: 'EN_ATTENTE_VALIDATION',
      echeanceLegale: echeance.toISOString(),
    };
  }

  /**
   * Art.30 — Registre des traitements. Le DPO est paramétrable via les
   * variables d'environnement DPO_NOM / DPO_EMAIL (désignation exigée par le
   * régime d'autorisation ARTCI) ; fallback explicite si non renseigné.
   */
  getRegistre() {
    const dpoNom = process.env.DPO_NOM?.trim();
    const dpoEmail = process.env.DPO_EMAIL?.trim();
    return {
      responsable:
        process.env.DPO_RESPONSABLE?.trim() || 'Direction Donisô ENT',
      dpo: dpoNom
        ? dpoEmail
          ? `${dpoNom} <${dpoEmail}>`
          : dpoNom
        : 'À désigner',
      dpoDesigne: Boolean(dpoNom),
      traitements: REGISTRE,
      dateMAJ: '2026-03-21',
    };
  }
}
