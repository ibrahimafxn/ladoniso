import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Presence,
  PresenceDocument,
  StatutPresence,
} from '../presences/presence.schema';
import {
  Acquis,
  AcquisDocument,
  NiveauMaitrise,
} from '../acquis/acquis.schema';
import { Message, MessageDocument } from '../messages/message.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { Evenement, EvenementDocument } from '../agenda/evenement.schema';
import { Pointage, PointageDocument } from '../pointage/pointage.schema';
import { CryptoService } from '../crypto/crypto.service';

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(Message.name) private messageModel: Model<MessageDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(Evenement.name)
    private evenementModel: Model<EvenementDocument>,
    @InjectModel(Pointage.name) private pointageModel: Model<PointageDocument>,
    private crypto: CryptoService,
  ) {}

  /** Compteurs généraux de l'école */
  async getCompteurs(ecoleId: string) {
    const id = new Types.ObjectId(ecoleId);
    const [elevesActifs, messagesNonLus] = await Promise.all([
      this.eleveModel.countDocuments({ ecoleId: id, actif: true }).exec(),
      this.messageModel.countDocuments({ ecoleId: id, lu: false }).exec(),
    ]);
    return { elevesActifs, messagesNonLus };
  }

  /** Taux de présence pour une date donnée */
  async getPresencesJour(ecoleId: string, date: string) {
    const id = new Types.ObjectId(ecoleId);
    // Requête par PLAGE [jour, lendemain[ plutôt qu'égalité exacte de Date :
    // un enregistrement avec composante horaire (≠ minuit UTC) était sinon
    // silencieusement manqué, faussant le taux de présence du jour.
    const jour = new Date(date);
    const lendemain = new Date(jour.getTime() + 24 * 60 * 60 * 1000);

    const presences = await this.presenceModel
      .find({
        ecoleId: id,
        date: { $gte: jour, $lt: lendemain },
      })
      .lean()
      .exec();

    const total = presences.length;
    const present = presences.filter(
      (p) => p.statut === StatutPresence.PRESENT,
    ).length;
    const justifie = presences.filter(
      (p) => p.statut === StatutPresence.JUSTIFIE,
    ).length;
    const absent = presences.filter(
      (p) => p.statut === StatutPresence.ABSENT,
    ).length;
    const cantine = presences.filter(
      (p) => p.statut === StatutPresence.CANTINE,
    ).length;

    return {
      date,
      total,
      present,
      absent,
      justifie,
      cantine,
      tauxPresence:
        total > 0 ? Math.round(((present + cantine) / total) * 100) : 0,
    };
  }

  /** Présences sur les 7 derniers jours */
  async getPresences7Jours(ecoleId: string) {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      const p = await this.getPresencesJour(ecoleId, dateStr);
      days.push(p);
    }
    return days;
  }

  /** Synthèse des acquis par niveau pour une école et une période */
  async getSyntheseAcquis(ecoleId: string, periode: string) {
    const id = new Types.ObjectId(ecoleId);

    const acquis = await this.acquisModel
      .find({
        ecoleId: id,
        periode,
      })
      .lean()
      .exec();

    const total = acquis.length;
    const parNiveau: Record<string, number> = {
      [NiveauMaitrise.NON_EVALUE]: 0,
      [NiveauMaitrise.EN_COURS]: 0,
      [NiveauMaitrise.ACQUIS]: 0,
    };
    for (const a of acquis) {
      parNiveau[a.niveau] = (parNiveau[a.niveau] ?? 0) + 1;
    }

    const acquis_total = parNiveau[NiveauMaitrise.ACQUIS] ?? 0;

    return {
      periode,
      total,
      parNiveau,
      tauxAcquis: total > 0 ? Math.round((acquis_total / total) * 100) : 0,
    };
  }

  /** Élèves par section active */
  async getElevesParSection(ecoleId: string, anneeScol: string) {
    const id = new Types.ObjectId(ecoleId);
    const sections = await this.sectionModel
      .find({ ecoleId: id, anneeScol, active: true })
      .lean()
      .exec();
    return Promise.all(
      sections.map(async (s) => {
        const nbEleves = await this.eleveModel
          .countDocuments({ ecoleId: id, sectionId: s._id, actif: true })
          .exec();
        return {
          sectionId: s._id.toString(),
          nom: s.nom,
          niveau: s.niveau,
          capacite: s.capacite,
          nbEleves,
          // Garde contre capacité nulle/absente (sinon NaN/Infinity).
          tauxRemplissage:
            s.capacite > 0 ? Math.round((nbEleves / s.capacite) * 100) : 0,
        };
      }),
    );
  }

  /** Statistiques pointage du jour */
  async getPointageJour(ecoleId: string) {
    const today = new Date().toISOString().slice(0, 10);
    const id = new Types.ObjectId(ecoleId);
    const pointages = await this.pointageModel
      .find({ ecoleId: id, date: today })
      .lean()
      .exec();
    return {
      nbPointes: pointages.length,
      nbPresents: pointages.filter((p) => p.heureArrivee && !p.heureDepart)
        .length,
      nbPartis: pointages.filter((p) => !!p.heureDepart).length,
    };
  }

  /** Alertes santé + personnes manquantes */
  async getAlertesSecurite(ecoleId: string) {
    const id = new Types.ObjectId(ecoleId);
    const [elevesAvecSante, sansSortieAutorisee] = await Promise.all([
      this.eleveModel
        .find({
          ecoleId: id,
          actif: true,
          sante: { $ne: null },
        })
        .select('sante.allergies sante.traitements')
        .lean()
        .exec(),
      this.eleveModel
        .countDocuments({
          ecoleId: id,
          actif: true,
          personnesAutorisees: { $size: 0 },
        })
        .exec(),
    ]);

    const avecAllergie = elevesAvecSante.filter((eleve) =>
      this.hasMeaningfulEncryptedValue(eleve.sante?.allergies),
    ).length;
    const avecTraitement = elevesAvecSante.filter((eleve) =>
      this.hasMeaningfulEncryptedValue(eleve.sante?.traitements),
    ).length;

    return { avecAllergie, avecTraitement, sansSortieAutorisee };
  }

  private hasMeaningfulEncryptedValue(value?: string | null): boolean {
    if (!value) return false;
    try {
      return !!this.crypto.decryptIfPresent(value)?.trim();
    } catch {
      // Une donnée chiffrée invalide ne doit pas devenir une fausse alerte santé.
      return false;
    }
  }

  /** Vue d'ensemble pour le directeur */
  async getVueEnsemble(ecoleId: string, periode: string) {
    const today = new Date().toISOString().slice(0, 10);
    const id = new Types.ObjectId(ecoleId);
    const [
      compteurs,
      presencesAujourdhui,
      acquis,
      presences7jours,
      elevesParSection,
      elevesArchives,
      prochainsEvenements,
      inscriptionsRecentes,
      pointageJour,
      alertesSecurite,
    ] = await Promise.all([
      this.getCompteurs(ecoleId),
      this.getPresencesJour(ecoleId, today),
      this.getSyntheseAcquis(ecoleId, periode),
      this.getPresences7Jours(ecoleId),
      this.getElevesParSection(ecoleId, periode),
      this.eleveModel.countDocuments({ ecoleId: id, actif: false }).exec(),
      this.evenementModel
        .find({ ecoleId: id, dateDebut: { $gte: new Date() } })
        .sort({ dateDebut: 1 })
        .limit(5)
        .select('titre type dateDebut dateFin destinataires')
        .lean()
        .exec(),
      this.eleveModel
        .find({ ecoleId: id, actif: true })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('prenom nom genre createdAt sectionId')
        .lean()
        .exec(),
      this.getPointageJour(ecoleId),
      this.getAlertesSecurite(ecoleId),
    ]);
    return {
      compteurs,
      presencesAujourdhui,
      acquis,
      presences7jours,
      elevesParSection,
      elevesArchives,
      prochainsEvenements,
      inscriptionsRecentes,
      pointageJour,
      alertesSecurite,
    };
  }
}
