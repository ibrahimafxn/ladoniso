import { parentLinkFilter } from '../eleves/student-scope';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { assertOwnedByEcole } from '../common/tenant-scope';
import { CreateActiviteExtraScolaireDto } from './dto/create-activite-extra-scolaire.dto';
import { InscrireEleveActiviteDto } from './dto/inscrire-eleve-activite.dto';
import { UpdateActiviteExtraScolaireDto } from './dto/update-activite-extra-scolaire.dto';
import {
  ActiviteExtraScolaire,
  ActiviteExtraScolaireDocument,
  CategorieActiviteExtraScolaire,
  CreneauActiviteExtraScolaire,
  InscriptionActiviteExtraScolaire,
  InscriptionActiviteExtraScolaireDocument,
  StatutActiviteExtraScolaire,
  StatutInscriptionActivite,
} from './extra-scolaire.schema';

interface ActiviteFilter {
  statut?: StatutActiviteExtraScolaire;
  categorie?: CategorieActiviteExtraScolaire;
  recherche?: string;
}

export interface ParentActiviteExtraScolaire {
  inscription: InscriptionActiviteExtraScolaire & {
    _id: Types.ObjectId;
    activiteId: Types.ObjectId;
    eleveId: Types.ObjectId;
  };
  activite: ActiviteExtraScolaire & {
    _id: Types.ObjectId;
    /**
     * Nom du compte RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE affecté, dérivé de
     * `responsableId` — prioritaire sur le champ libre `encadrant` (source de
     * vérité quand un compte existe, cf. formulaire direction).
     */
    responsableNom: string | null;
  };
  eleve: Pick<Eleve, 'prenom' | 'nom'> & { _id: Types.ObjectId };
}

@Injectable()
export class ExtraScolaireService {
  constructor(
    @InjectModel(ActiviteExtraScolaire.name)
    private readonly activiteModel: Model<ActiviteExtraScolaireDocument>,
    @InjectModel(InscriptionActiviteExtraScolaire.name)
    private readonly inscriptionModel: Model<InscriptionActiviteExtraScolaireDocument>,
    @InjectModel(Eleve.name)
    private readonly eleveModel: Model<EleveDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async findActivites(ecoleId: string, filter: ActiviteFilter = {}) {
    this.assertEcole(ecoleId);
    const query: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (filter.statut) query.statut = filter.statut;
    if (filter.categorie) query.categorie = filter.categorie;
    if (filter.recherche?.trim()) {
      query.nom = { $regex: filter.recherche.trim(), $options: 'i' };
    }

    const activites = await this.activiteModel
      .find(query)
      .sort({ statut: 1, nom: 1 })
      .lean()
      .exec();

    const counts = await this.inscriptionModel.aggregate<{
      _id: Types.ObjectId;
      inscrits: number;
      listeAttente: number;
    }>([
      {
        $match: {
          ecoleId: new Types.ObjectId(ecoleId),
          activiteId: { $in: activites.map((a) => a._id) },
          statut: {
            $in: [
              StatutInscriptionActivite.INSCRIT,
              StatutInscriptionActivite.LISTE_ATTENTE,
            ],
          },
        },
      },
      {
        $group: {
          _id: '$activiteId',
          inscrits: {
            $sum: {
              $cond: [
                { $eq: ['$statut', StatutInscriptionActivite.INSCRIT] },
                1,
                0,
              ],
            },
          },
          listeAttente: {
            $sum: {
              $cond: [
                { $eq: ['$statut', StatutInscriptionActivite.LISTE_ATTENTE] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const countByActivity = new Map(counts.map((c) => [c._id.toString(), c]));
    return activites.map((activite) => {
      const count = countByActivity.get(activite._id.toString());
      return {
        ...activite,
        inscritsCount: count?.inscrits ?? 0,
        listeAttenteCount: count?.listeAttente ?? 0,
      };
    });
  }

  async findActiviteById(id: string, ecoleId: string) {
    await assertOwnedByEcole(this.activiteModel, id, ecoleId, 'Activité');
    const activite = await this.activiteModel.findById(id).lean().exec();
    if (!activite) throw new NotFoundException('Activité introuvable');
    const inscriptions = await this.findInscriptions(id, ecoleId);
    return { ...activite, inscriptions };
  }

  async createActivite(
    ecoleId: string,
    dto: CreateActiviteExtraScolaireDto,
    createdBy: string,
  ) {
    this.assertEcole(ecoleId);
    const nom = dto.nom?.trim();
    if (!nom) throw new BadRequestException('Le nom de l’activité est requis');

    const exists = await this.activiteModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), nom })
      .lean()
      .exec();
    if (exists) {
      throw new ConflictException(
        'Une activité porte déjà ce nom dans cette école',
      );
    }

    const responsableId = await this.resolveResponsableId(
      dto.responsableId,
      ecoleId,
    );

    return this.activiteModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      nom,
      categorie: dto.categorie ?? CategorieActiviteExtraScolaire.AUTRE,
      description: this.optionalText(dto.description),
      lieu: this.optionalText(dto.lieu),
      encadrant: this.optionalText(dto.encadrant),
      responsableId,
      jours: dto.jours ?? [],
      creneaux: this.normalizeCreneaux(dto.creneaux),
      heureDebut: this.optionalText(dto.heureDebut),
      heureFin: this.optionalText(dto.heureFin),
      capacite: dto.capacite ?? 30,
      cout: dto.cout ?? 0,
      createdBy,
      updatedBy: null,
    });
  }

  async updateActivite(
    id: string,
    ecoleId: string,
    dto: UpdateActiviteExtraScolaireDto,
    updatedBy: string,
  ) {
    await assertOwnedByEcole(this.activiteModel, id, ecoleId, 'Activité');

    if (dto.capacite !== undefined) {
      const inscrits = await this.countActiveInscriptions(id, ecoleId);
      if (dto.capacite < inscrits) {
        throw new BadRequestException(
          `La capacité ne peut pas être inférieure aux ${inscrits} inscrits actifs`,
        );
      }
    }

    const update: Record<string, unknown> = { updatedBy };
    if (dto.nom !== undefined) update.nom = dto.nom.trim();
    if (dto.categorie !== undefined) update.categorie = dto.categorie;
    if (dto.description !== undefined)
      update.description = this.optionalText(dto.description);
    if (dto.lieu !== undefined) update.lieu = this.optionalText(dto.lieu);
    if (dto.encadrant !== undefined)
      update.encadrant = this.optionalText(dto.encadrant);
    if (dto.responsableId !== undefined) {
      update.responsableId = await this.resolveResponsableId(
        dto.responsableId,
        ecoleId,
        id,
      );
    }
    if (dto.jours !== undefined) update.jours = dto.jours;
    if (dto.creneaux !== undefined)
      update.creneaux = this.normalizeCreneaux(dto.creneaux);
    if (dto.heureDebut !== undefined)
      update.heureDebut = this.optionalText(dto.heureDebut);
    if (dto.heureFin !== undefined)
      update.heureFin = this.optionalText(dto.heureFin);
    if (dto.capacite !== undefined) update.capacite = dto.capacite;
    if (dto.cout !== undefined) update.cout = dto.cout;
    if (dto.statut !== undefined) update.statut = dto.statut;

    const activite = await this.activiteModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), ecoleId: new Types.ObjectId(ecoleId) },
        update,
        {
          returnDocument: 'after',
        },
      )
      .lean()
      .exec();
    if (!activite) throw new NotFoundException('Activité introuvable');
    return activite;
  }

  async archiveActivite(id: string, ecoleId: string, updatedBy: string) {
    return this.updateActivite(
      id,
      ecoleId,
      { statut: StatutActiviteExtraScolaire.ARCHIVEE },
      updatedBy,
    );
  }

  async findInscriptions(activiteId: string, ecoleId: string) {
    await assertOwnedByEcole(
      this.activiteModel,
      activiteId,
      ecoleId,
      'Activité',
    );
    return this.inscriptionModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        activiteId: new Types.ObjectId(activiteId),
        statut: {
          $in: [
            StatutInscriptionActivite.INSCRIT,
            StatutInscriptionActivite.LISTE_ATTENTE,
          ],
        },
      })
      .populate('eleveId', 'prenom nom sectionId actif dateNaissance')
      .sort({ statut: 1, createdAt: -1 })
      .lean()
      .exec();
  }

  async findParentActivites(
    ecoleId: string,
    parentId: string,
  ): Promise<ParentActiviteExtraScolaire[]> {
    this.assertEcole(ecoleId);
    this.assertObjectId(parentId, 'Parent introuvable');

    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const parentObjectId = new Types.ObjectId(parentId);
    const enfants = await this.eleveModel
      .find({
        ecoleId: ecoleObjectId,
        ...parentLinkFilter(parentObjectId),
        actif: true,
      })
      .select('_id prenom nom')
      .lean()
      .exec();

    if (enfants.length === 0) return [];

    const enfantIds = enfants.map((enfant) => enfant._id);
    const inscriptions = await this.inscriptionModel
      .find({
        ecoleId: ecoleObjectId,
        eleveId: { $in: enfantIds },
        statut: {
          $in: [
            StatutInscriptionActivite.INSCRIT,
            StatutInscriptionActivite.LISTE_ATTENTE,
          ],
        },
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    if (inscriptions.length === 0) return [];

    const activiteIds = inscriptions.map(
      (inscription) => inscription.activiteId,
    );
    const activites = await this.activiteModel
      .find({
        _id: { $in: activiteIds },
        ecoleId: ecoleObjectId,
        statut: { $ne: StatutActiviteExtraScolaire.ARCHIVEE },
      })
      .lean()
      .exec();

    // Nom du responsable affecté (si un compte existe) : dérivé plutôt que
    // stocké, pour ne jamais afficher un nom périmé après un changement de
    // titulaire ou une mise à jour de son profil.
    const responsableIds = activites
      .map((activite) => activite.responsableId)
      .filter((id): id is Types.ObjectId => !!id);
    const responsables = responsableIds.length
      ? await this.userModel
          .find({ _id: { $in: responsableIds } })
          .select('_id prenom nom')
          .lean()
          .exec()
      : [];
    const responsableNomById = new Map(
      responsables.map((r) => [
        r._id.toString(),
        [r.prenom, r.nom].filter(Boolean).join(' ').trim() || null,
      ]),
    );

    const activiteById = new Map(
      activites.map((activite) => [
        activite._id.toString(),
        {
          ...activite,
          responsableNom: activite.responsableId
            ? (responsableNomById.get(activite.responsableId.toString()) ??
              null)
            : null,
        },
      ]),
    );
    const enfantById = new Map(
      enfants.map((enfant) => [enfant._id.toString(), enfant]),
    );

    const result: ParentActiviteExtraScolaire[] = [];
    for (const inscription of inscriptions) {
      const activite = activiteById.get(inscription.activiteId.toString());
      const eleve = enfantById.get(inscription.eleveId.toString());
      if (!activite || !eleve) continue;
      result.push({
        inscription: inscription as ParentActiviteExtraScolaire['inscription'],
        activite: activite as ParentActiviteExtraScolaire['activite'],
        eleve: eleve as ParentActiviteExtraScolaire['eleve'],
      });
    }
    return result;
  }

  async inscrireEleve(
    activiteId: string,
    ecoleId: string,
    dto: InscrireEleveActiviteDto,
    createdBy: string,
  ) {
    this.assertObjectId(activiteId, 'Activité introuvable');
    this.assertObjectId(dto.eleveId, 'Élève introuvable');
    const activite = await this.activiteModel
      .findOne({
        _id: new Types.ObjectId(activiteId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .lean()
      .exec();
    if (!activite) throw new NotFoundException('Activité introuvable');
    if (activite.statut !== StatutActiviteExtraScolaire.ACTIVE) {
      throw new BadRequestException(
        'Cette activité n’accepte pas de nouvelles inscriptions',
      );
    }

    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(dto.eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (!eleve) {
      throw new ForbiddenException(
        'Élève introuvable ou extérieur à cet établissement',
      );
    }

    const existing = await this.inscriptionModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        activiteId: new Types.ObjectId(activiteId),
        eleveId: new Types.ObjectId(dto.eleveId),
        statut: {
          $in: [
            StatutInscriptionActivite.INSCRIT,
            StatutInscriptionActivite.LISTE_ATTENTE,
          ],
        },
      })
      .lean()
      .exec();
    if (existing)
      throw new ConflictException(
        'Cet élève est déjà inscrit à cette activité',
      );

    const inscrits = await this.countActiveInscriptions(activiteId, ecoleId);
    const statut =
      inscrits >= activite.capacite
        ? StatutInscriptionActivite.LISTE_ATTENTE
        : StatutInscriptionActivite.INSCRIT;

    return this.inscriptionModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      activiteId: new Types.ObjectId(activiteId),
      eleveId: new Types.ObjectId(dto.eleveId),
      statut,
      notes: this.optionalText(dto.notes),
      createdBy,
      cancelledAt: null,
      cancelledBy: null,
    });
  }

  async retirerEleve(
    activiteId: string,
    eleveId: string,
    ecoleId: string,
    cancelledBy: string,
  ) {
    this.assertObjectId(eleveId, 'Élève introuvable');
    await assertOwnedByEcole(
      this.activiteModel,
      activiteId,
      ecoleId,
      'Activité',
    );
    const inscription = await this.inscriptionModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          activiteId: new Types.ObjectId(activiteId),
          eleveId: new Types.ObjectId(eleveId),
          statut: {
            $in: [
              StatutInscriptionActivite.INSCRIT,
              StatutInscriptionActivite.LISTE_ATTENTE,
            ],
          },
        },
        {
          statut: StatutInscriptionActivite.ANNULE,
          cancelledAt: new Date(),
          cancelledBy,
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!inscription) throw new NotFoundException('Inscription introuvable');

    await this.promoteNextWaitingStudent(activiteId, ecoleId);
    return { removed: true };
  }

  async dashboard(ecoleId: string) {
    this.assertEcole(ecoleId);
    const [activites, inscriptions] = await Promise.all([
      this.activiteModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          statut: { $ne: StatutActiviteExtraScolaire.ARCHIVEE },
        })
        .lean()
        .exec(),
      this.inscriptionModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          statut: {
            $in: [
              StatutInscriptionActivite.INSCRIT,
              StatutInscriptionActivite.LISTE_ATTENTE,
            ],
          },
        })
        .lean()
        .exec(),
    ]);

    const activeCount = activites.filter(
      (a) => a.statut === StatutActiviteExtraScolaire.ACTIVE,
    ).length;
    const inscritsCount = inscriptions.filter(
      (i) => i.statut === StatutInscriptionActivite.INSCRIT,
    ).length;
    const capacity = activites.reduce((sum, a) => sum + (a.capacite ?? 0), 0);
    return {
      activitesCount: activites.length,
      activeCount,
      inscritsCount,
      listeAttenteCount: inscriptions.length - inscritsCount,
      tauxRemplissage: capacity
        ? Math.round((inscritsCount / capacity) * 100)
        : 0,
    };
  }

  private async countActiveInscriptions(activiteId: string, ecoleId: string) {
    return this.inscriptionModel.countDocuments({
      ecoleId: new Types.ObjectId(ecoleId),
      activiteId: new Types.ObjectId(activiteId),
      statut: StatutInscriptionActivite.INSCRIT,
    });
  }

  private async promoteNextWaitingStudent(activiteId: string, ecoleId: string) {
    const activite = await this.activiteModel
      .findById(activiteId)
      .select('capacite')
      .lean()
      .exec();
    if (!activite) return;
    const inscrits = await this.countActiveInscriptions(activiteId, ecoleId);
    if (inscrits >= activite.capacite) return;
    await this.inscriptionModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          activiteId: new Types.ObjectId(activiteId),
          statut: StatutInscriptionActivite.LISTE_ATTENTE,
        },
        { statut: StatutInscriptionActivite.INSCRIT },
        { sort: { createdAt: 1 } },
      )
      .exec();
  }

  /**
   * Valide et normalise le `responsableId` reçu d'un DTO create/update.
   * - `undefined` (non fourni) : géré par l'appelant, jamais transmis ici.
   * - `null` : désaffecte explicitement le responsable actuel.
   * - Sinon : le compte doit exister, appartenir à la même école et porter
   *   le rôle `RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE`, et n'être affecté à
   *   aucune AUTRE activité (un responsable = une seule activité).
   */
  private async resolveResponsableId(
    responsableId: string | null | undefined,
    ecoleId: string,
    excludeActiviteId?: string,
  ): Promise<Types.ObjectId | null> {
    if (!responsableId) return null;
    if (!Types.ObjectId.isValid(responsableId)) {
      throw new BadRequestException('Responsable invalide');
    }

    const user = await this.userModel
      .findOne({ _id: responsableId, ecoleId })
      .select('roles')
      .lean()
      .exec();
    if (
      !user ||
      !user.roles?.includes(Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE)
    ) {
      throw new BadRequestException(
        'Ce compte ne porte pas le rôle Responsable d’activité extra-scolaire dans cette école',
      );
    }

    const autreActivite = await this.activiteModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        responsableId: new Types.ObjectId(responsableId),
        ...(excludeActiviteId
          ? { _id: { $ne: new Types.ObjectId(excludeActiviteId) } }
          : {}),
      })
      .select('_id')
      .lean()
      .exec();
    if (autreActivite) {
      throw new ConflictException(
        'Ce responsable est déjà affecté à une autre activité',
      );
    }

    return new Types.ObjectId(responsableId);
  }

  private optionalText(value?: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private normalizeCreneaux(
    creneaux?: CreneauActiviteExtraScolaire[],
  ): CreneauActiviteExtraScolaire[] {
    return (creneaux ?? [])
      .map((creneau) => ({
        jour: creneau.jour?.trim(),
        heureDebut: creneau.heureDebut?.trim(),
        heureFin: creneau.heureFin?.trim(),
      }))
      .filter(
        (creneau) => creneau.jour && creneau.heureDebut && creneau.heureFin,
      )
      .map((creneau) => {
        if (creneau.heureDebut >= creneau.heureFin) {
          throw new BadRequestException(
            `Le créneau ${creneau.jour} doit finir après son heure de début`,
          );
        }
        return creneau;
      });
  }

  private assertEcole(ecoleId: string): void {
    if (!ecoleId || !Types.ObjectId.isValid(ecoleId)) {
      throw new ForbiddenException('Aucune école valide associée à ce compte');
    }
  }

  private assertObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException(message);
  }
}
