import { linkedParents } from '../eleves/student-scope';
import { scopedByEcole } from '../common/tenant-scope';
import { anneeActive } from '../schools/annee-active';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { Frais, FraisDocument } from './frais.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { SmsService } from '../sms/sms.service';

@Injectable()
export class RappelsService {
  private readonly logger = new Logger(RappelsService.name);

  constructor(
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private smsService: SmsService,
  ) {}

  /** Cron tous les lundis à 8h00 */
  @Cron('0 8 * * 1')
  async rappelsHebdo() {
    this.logger.log('Cron rappels impayés — démarrage');
    const ecoles = await this.schoolModel
       .find({ archivedAt: null, statut: { $ne: 'suspended' }, provisioningStatus: { $in: [null, 'ready'] } })
      .select('_id anneeScolaireActive anneesScolaires')
      .lean();
    for (const ecole of ecoles) {
      // L'année de référence est celle que l'école a ouverte, pas celle que
      // le calendrier suggère : entre janvier et août, les deux divergent
      // dès que la rentrée suivante est déclarée, et relancer sur l'année
      // close revient à réclamer des soldes gelés en ignorant les impayés
      // de l'année en cours.
      const annee = anneeActive(ecole);
      await this.envoyerRappelsEcole(ecole._id.toString(), annee).catch((err) =>
        this.logger.error(
          `Rappels échoués pour école ${ecole._id}: ${String(err)}`,
        ),
      );
    }
    this.logger.log('Cron rappels impayés — terminé');
  }

  /** Déclencher manuellement depuis le controller */
  async envoyerRappelsEcole(
    ecoleId: string,
    anneeScol: string,
  ): Promise<{ envoyes: number }> {
    const impayes = await this.fraisModel
      .find({
        ...scopedByEcole(ecoleId),
        anneeScol,
        statut: { $in: ['IMPAYE', 'PARTIEL'] },
      })
      .lean();

    if (impayes.length === 0) return { envoyes: 0 };

    // Agréger le restant par élève
    const parEleve = new Map<string, number>();
    for (const f of impayes) {
      const key = f.eleveId.toString();
      parEleve.set(
        key,
        (parEleve.get(key) ?? 0) + (f.montantDu - f.montantPaye),
      );
    }

    let envoyes = 0;
    for (const [eleveId, restant] of parEleve) {
      const eleve = await this.eleveModel
        .findOne(scopedByEcole(ecoleId, { _id: new Types.ObjectId(eleveId) }))
        .select('prenom nom parentIds parentIdsRevoques')
        .lean();
      if (!eleve?.parentIds?.length) continue;
      const eleveNom = `${eleve.prenom} ${eleve.nom}`;
      for (const parentId of linkedParents(eleve)) {
        // `envoyes` doit refléter des envois réellement mis en file, pas de
        // simples tentatives : `triggerPaiementRetard` renvoie `false` sans
        // lever d'exception quand le rappel est silencieusement ignoré (type
        // désactivé pour l'école, parent sans téléphone, désabonnement) —
        // compter ces cas ferait croire à une relance qui n'a jamais eu lieu.
        // L'envoi réel du SMS est ensuite asynchrone (file Bull + retries) ;
        // ce chiffre mesure la mise en file, pas la livraison confirmée.
        const envoye = await this.smsService
          .triggerPaiementRetard(
            ecoleId,
            parentId.toString(),
            eleveNom,
            restant,
          )
          .catch(() => false);
        if (envoye) envoyes++;
      }
    }

    this.logger.log(`Rappels envoyés : ${envoyes} SMS pour école ${ecoleId}`);
    return { envoyes };
  }

}
