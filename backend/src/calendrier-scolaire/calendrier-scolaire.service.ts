import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertOwnedByEcole } from '../common/tenant-scope';
import {
  PeriodeFermeture,
  PeriodeFermetureDocument,
} from './periode-fermeture.schema';
import {
  Destinataires,
  Evenement,
  EvenementDocument,
  TypeEvenement,
} from '../agenda/evenement.schema';
import { CreatePeriodeFermetureDto } from './dto/create-periode-fermeture.dto';
import { UpdatePeriodeFermetureDto } from './dto/update-periode-fermeture.dto';

@Injectable()
export class CalendrierScolaireService {
  private readonly logger = new Logger(CalendrierScolaireService.name);

  constructor(
    @InjectModel(PeriodeFermeture.name)
    private periodeModel: Model<PeriodeFermetureDocument>,
    @InjectModel(Evenement.name)
    private evenementModel: Model<EvenementDocument>,
  ) {}

  async findByEcole(ecoleId: string, anneeScolaireCode?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (anneeScolaireCode) filter.anneeScolaireCode = anneeScolaireCode;

    return this.periodeModel.find(filter).sort({ dateDebut: 1 }).lean().exec();
  }

  async findById(id: string, ecoleId: string) {
    await assertOwnedByEcole(this.periodeModel, id, ecoleId, 'Période');
    return this.periodeModel.findById(id).lean().exec();
  }

  async create(
    dto: CreatePeriodeFermetureDto,
    ecoleId: string,
    userId: string,
  ) {
    this.assertPlageValide(dto.dateDebut, dto.dateFin);

    const doc = await this.periodeModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      anneeScolaireCode: dto.anneeScolaireCode,
      libelle: dto.libelle,
      type: dto.type,
      dateDebut: new Date(dto.dateDebut),
      dateFin: new Date(dto.dateFin),
      recurrenceAnnuelle: dto.recurrenceAnnuelle ?? false,
      excluPresences: dto.excluPresences ?? true,
      visibleAgenda: dto.visibleAgenda ?? true,
      creePar: new Types.ObjectId(userId),
    });

    if (doc.visibleAgenda) {
      const evenement = await this.creerEvenementProjete(doc, userId);
      doc.evenementId = evenement._id;
      await doc.save();
    }

    return doc.toObject();
  }

  async update(id: string, dto: UpdatePeriodeFermetureDto, ecoleId: string) {
    await assertOwnedByEcole(this.periodeModel, id, ecoleId, 'Période');

    const update: Record<string, unknown> = {};
    if (dto.anneeScolaireCode !== undefined)
      update.anneeScolaireCode = dto.anneeScolaireCode;
    if (dto.libelle !== undefined) update.libelle = dto.libelle;
    if (dto.type !== undefined) update.type = dto.type;
    if (dto.dateDebut !== undefined) update.dateDebut = new Date(dto.dateDebut);
    if (dto.dateFin !== undefined) update.dateFin = new Date(dto.dateFin);
    if (dto.recurrenceAnnuelle !== undefined)
      update.recurrenceAnnuelle = dto.recurrenceAnnuelle;
    if (dto.excluPresences !== undefined)
      update.excluPresences = dto.excluPresences;
    if (dto.visibleAgenda !== undefined)
      update.visibleAgenda = dto.visibleAgenda;

    const before = await this.periodeModel.findById(id).exec();
    if (!before) throw new NotFoundException('Période introuvable');

    this.assertPlageValide(
      dto.dateDebut ?? before.dateDebut.toISOString(),
      dto.dateFin ?? before.dateFin.toISOString(),
    );

    const updated = await this.periodeModel
      .findOneAndUpdate(
        { _id: id, ecoleId: new Types.ObjectId(ecoleId) },
        update,
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!updated) throw new NotFoundException('Période introuvable');

    await this.synchroniserEvenement(updated);

    return updated.toObject();
  }

  async remove(id: string, ecoleId: string) {
    await assertOwnedByEcole(this.periodeModel, id, ecoleId, 'Période');

    const doc = await this.periodeModel.findById(id).exec();
    if (!doc) throw new NotFoundException('Période introuvable');

    if (doc.evenementId) {
      await this.evenementModel
        .findOneAndDelete({
          _id: doc.evenementId,
          ecoleId: doc.ecoleId,
          type: TypeEvenement.CONGE,
        })
        .exec();
    }
    await this.periodeModel
      .findOneAndDelete({ _id: id, ecoleId: new Types.ObjectId(ecoleId) })
      .exec();

    return { message: 'Période supprimée' };
  }

  /**
   * Recrée pour l'année scolaire suivante toute période marquée
   * `recurrenceAnnuelle` qui n'a pas déjà sa projection (idempotent — sûr à
   * exécuter aussi souvent que voulu, cf. `CalendrierScolaireRecurrenceService`).
   * Cocher « récurrence annuelle » sur des vacances n'avait jusqu'ici AUCUN
   * effet à la rentrée suivante : le champ était stocké mais jamais lu.
   *
   * Ne projette qu'un seul cran en avant à chaque passage : une période
   * recréée porte elle-même `recurrenceAnnuelle: true` (si la source
   * l'avait), donc un futur passage la projettera à son tour d'un cran —
   * la chaîne avance sans jamais sauter plusieurs années d'un coup.
   */
  async projeterRecurrences(): Promise<{ projetees: number }> {
    const sources = await this.periodeModel
      .find({ recurrenceAnnuelle: true })
      .lean()
      .exec();

    let projetees = 0;
    for (const source of sources) {
      // Une source en erreur (ex. code année scolaire malformé, hérité d'une
      // saisie ancienne) ne doit jamais interrompre la projection des autres
      // écoles — le cron continue et journalise, au lieu d'échouer en bloc.
      try {
        const dejaProjetee = await this.periodeModel.exists({
          recreeDepuisId: source._id,
        });
        if (dejaProjetee) continue;

        const anneeScolaireCode = this.anneeScolaireSuivante(
          source.anneeScolaireCode,
        );
        const dateDebut = this.plusUnAn(source.dateDebut);
        const dateFin = this.plusUnAn(source.dateFin);

        const doc = await this.periodeModel.create({
          ecoleId: source.ecoleId,
          anneeScolaireCode,
          libelle: source.libelle,
          type: source.type,
          dateDebut,
          dateFin,
          recurrenceAnnuelle: source.recurrenceAnnuelle,
          excluPresences: source.excluPresences,
          visibleAgenda: source.visibleAgenda,
          origine: source.origine,
          creePar: source.creePar,
          recreeDepuisId: source._id,
        });

        if (doc.visibleAgenda) {
          const evenement = await this.creerEvenementProjete(
            doc,
            source.creePar.toString(),
          );
          doc.evenementId = evenement._id;
          await doc.save();
        }

        this.logger.log(
          `Période récurrente recréée : « ${source.libelle} » ${source.anneeScolaireCode} → ${anneeScolaireCode} (école ${source.ecoleId.toString()})`,
        );
        projetees += 1;
      } catch (err) {
        this.logger.warn(
          `Échec de projection pour la période ${source._id.toString()} (« ${source.libelle} », école ${source.ecoleId.toString()}) : ${(err as Error).message}`,
        );
      }
    }

    return { projetees };
  }

  /** "2025-2026" → "2026-2027". */
  private anneeScolaireSuivante(code: string): string {
    const match = /^(\d{4})-(\d{4})$/.exec(code);
    if (!match) {
      throw new BadRequestException(
        `Code année scolaire invalide pour la projection de récurrence : ${code}`,
      );
    }
    const debut = Number(match[1]);
    const fin = Number(match[2]);
    return `${debut + 1}-${fin + 1}`;
  }

  private plusUnAn(date: Date): Date {
    const decalee = new Date(date);
    decalee.setUTCFullYear(decalee.getUTCFullYear() + 1);
    return decalee;
  }

  /**
   * Une plage inversée (dateFin < dateDebut) ne provoquerait aucune erreur
   * Mongoose — elle serait simplement silencieuse : `getFermetureDuJour` ne
   * matcherait jamais aucune date. On la rejette explicitement à la saisie.
   */
  private assertPlageValide(dateDebut: string, dateFin: string): void {
    if (new Date(dateFin).getTime() < new Date(dateDebut).getTime()) {
      throw new BadRequestException(
        'La date de fin doit être postérieure ou égale à la date de début',
      );
    }
  }

  /**
   * Période de fermeture couvrant `date`, avec son libellé et ses bornes —
   * consommée par la météo de l'école pour afficher « Vacances de Pâques,
   * du 24 au 31 juillet » plutôt qu'un simple badge « École fermée » muet.
   * Si plusieurs périodes se chevauchent (saisie erronée), on retient la
   * plus ancienne (`dateDebut` croissant) : c'est en général la période
   * « englobante » (ex. vacances) plutôt qu'un pont ponctuel ajouté dedans.
   */
  async getFermetureDuJour(
    ecoleId: string,
    date: Date,
  ): Promise<{ libelle: string; dateDebut: Date; dateFin: Date } | null> {
    const jour = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const periode = await this.periodeModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        excluPresences: true,
        dateDebut: { $lte: jour },
        dateFin: { $gte: jour },
      })
      .sort({ dateDebut: 1 })
      .select('libelle dateDebut dateFin')
      .lean()
      .exec();
    return periode
      ? {
          libelle: periode.libelle,
          dateDebut: periode.dateDebut,
          dateFin: periode.dateFin,
        }
      : null;
  }

  /**
   * Périodes de fermeture chevauchant `[dateDebut, dateFin]`, consommée par
   * les agrégations (ex. `PresencesService.getAlertes`) qui doivent exclure
   * les jours fermés sans refaire un aller-retour par date.
   */
  async getPeriodesFermeesDansPlage(
    ecoleId: string,
    dateDebut: Date,
    dateFin: Date,
  ): Promise<{ dateDebut: Date; dateFin: Date }[]> {
    return this.periodeModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        excluPresences: true,
        dateDebut: { $lte: dateFin },
        dateFin: { $gte: dateDebut },
      })
      .select('dateDebut dateFin')
      .lean()
      .exec();
  }

  private async creerEvenementProjete(
    periode: PeriodeFermetureDocument,
    userId: string,
  ) {
    return this.evenementModel.create({
      ecoleId: periode.ecoleId,
      titre: periode.libelle,
      description: null,
      dateDebut: periode.dateDebut,
      dateFin: periode.dateFin,
      type: TypeEvenement.CONGE,
      destinataires: Destinataires.ECOLE,
      sectionId: null,
      coverMinioPath: null,
      creePar: new Types.ObjectId(userId),
      visibleParents: true,
    });
  }

  private async synchroniserEvenement(after: PeriodeFermetureDocument) {
    if (after.visibleAgenda && !after.evenementId) {
      const evenement = await this.creerEvenementProjete(
        after,
        after.creePar.toString(),
      );
      after.evenementId = evenement._id;
      await after.save();
      return;
    }

    if (!after.visibleAgenda && after.evenementId) {
      await this.evenementModel
        .findOneAndDelete({
          _id: after.evenementId,
          ecoleId: after.ecoleId,
          type: TypeEvenement.CONGE,
        })
        .exec();
      after.evenementId = null;
      await after.save();
      return;
    }

    if (after.visibleAgenda && after.evenementId) {
      const event = await this.evenementModel
        .findOneAndUpdate(
          {
            _id: after.evenementId,
            ecoleId: after.ecoleId,
            type: TypeEvenement.CONGE,
          },
          {
            titre: after.libelle,
            dateDebut: after.dateDebut,
            dateFin: after.dateFin,
          },
        )
        .exec();
      if (!event) {
        const replacement = await this.creerEvenementProjete(after, after.creePar.toString());
        after.evenementId = replacement._id;
        await after.save();
      }
    }
  }
}
