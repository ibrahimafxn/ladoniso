import { parentLinkFilter, STUDENT_SCOPE_FIELDS } from './student-scope';
import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from './eleve.schema';
import { CompletudeService } from '../completude/completude.service';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import { MettreAJourFicheDto } from './dto/mettre-a-jour-fiche.dto';
import { Role } from '../common/enums/roles.enum';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { EleveAccessService, EleveScopeFields } from './eleve-access.service';

interface RequestUser {
  userId: string;
  roles: string[];
}

const PHOTO_URL_TTL_SECONDS = 15 * 60;

@Injectable()
export class ElevesService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private uploadService: UploadService,
    private sectionAccessService: SectionAccessService,
    private eleveAccess: EleveAccessService,
    private readonly liens: ResponsablesLiesService,
    /**
     * Optionnelle : plusieurs suites instancient ce service à la main pour
     * éprouver le cloisonnement, sans rien vouloir savoir du score.
     */
    @Optional()
    private completude?: CompletudeService,
  ) {}

  private async assertScopedAccess(
    eleve: EleveScopeFields,
    user: RequestUser,
    ecoleId?: string,
  ): Promise<void> {
    return this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);
  }

  /** Vrai si l'utilisateur est enseignant/ATSEM sans casquette de direction. */
  private isTeacherOnly(user: RequestUser): boolean {
    const isStaffAdmin =
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN);
    const isTeacher =
      user.roles.includes(Role.ENSEIGNANT) || user.roles.includes(Role.ATSEM);
    return isTeacher && !isStaffAdmin;
  }

  /**
   * Vrai si l'utilisateur n'a qu'un accès pédagogique de terrain
   * (ENSEIGNANT / ATSEM / SURVEILLANT) sans casquette direction ni parent.
   * Ces rôles ne doivent recevoir qu'une fiche enfant allégée : la fiche
   * complète (contacts parents, santé, vulnérabilité, personnes autorisées)
   * reste réservée à DIRECTEUR / ADMIN / PARENT (son propre enfant).
   */
  private isFieldStaffOnly(user: RequestUser): boolean {
    const isStaffAdmin =
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN);
    const isParent = user.roles.includes(Role.PARENT);
    const isFieldStaff =
      user.roles.includes(Role.ENSEIGNANT) ||
      user.roles.includes(Role.ATSEM) ||
      user.roles.includes(Role.SURVEILLANT);
    return isFieldStaff && !isStaffAdmin && !isParent;
  }

  /**
   * Fiche enfant allégée pour le personnel de terrain : identité, section,
   * photo, statut cantine. Exclut explicitement contacts parents, santé,
   * vulnérabilité/inclusion (détail) et personnes autorisées au retrait.
   *
   * Exception volontaire : `amenagementRequis`, un simple booléen dérivé,
   * reste exposé — un enseignant a besoin de savoir qu'un enfant de sa
   * classe nécessite un aménagement pédagogique, sans accéder au détail
   * (type de handicap, statut orphelin, observations libres, etc.).
   */
  private toLightFiche(eleve: Record<string, unknown>) {
    const {
      _id,
      ecoleId,
      prenom,
      nom,
      dateNaissance,
      genre,
      sectionId,
      actif,
      inscritCantine,
      nationalite,
      photoUrl,
      vulnerabilite,
    } = eleve as Record<string, unknown> & {
      photoUrl?: string | null;
      vulnerabilite?: {
        amenagementRequis?: boolean;
        situationHandicap?: boolean;
      } | null;
    };
    return {
      _id,
      ecoleId,
      prenom,
      nom,
      dateNaissance,
      genre,
      sectionId,
      actif,
      inscritCantine,
      nationalite,
      photoUrl: photoUrl ?? null,
      amenagementRequis: Boolean(
        vulnerabilite?.amenagementRequis || vulnerabilite?.situationHandicap,
      ),
    };
  }

  async findAll(user: RequestUser, ecoleId: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };

    // PARENT ne voit que ses propres enfants
    if (user.roles.includes(Role.PARENT)) {
      Object.assign(filter, parentLinkFilter(new Types.ObjectId(user.userId)));
    }

    // ENSEIGNANT / ATSEM : limité aux élèves de ses sections
    if (
      user.roles.includes(Role.ENSEIGNANT) ||
      user.roles.includes(Role.ATSEM)
    ) {
      const sectionIds = await this.sectionAccessService.getSectionIdsForUser(
        user.userId,
        user.roles,
        ecoleId,
      );
      if (sectionIds !== null) {
        filter.sectionId =
          sectionIds.length > 0
            ? { $in: sectionIds.map((id) => new Types.ObjectId(id)) }
            : { $in: [] }; // aucune section assignée → aucun résultat
      }
    }

    const eleves = await this.eleveModel.find(filter).lean().exec();
    const withUrls = await this.attachPhotoUrls(eleves);
    return this.isFieldStaffOnly(user)
      ? withUrls.map((e) => this.toLightFiche(e))
      : withUrls;
  }

  async findOne(id: string, user: RequestUser, ecoleId?: string) {
    const eleve = await this.eleveModel
      .findById(id, '+parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    await this.assertScopedAccess(eleve, user, ecoleId);

    if (
      user.roles.includes(Role.DIRECTEUR) ||
      user.roles.includes(Role.ADMIN)
    ) {
      eleve.responsablesLegaux = await this.liens.lire(eleve, true);
    }
    const { parentIdsRevoques: _revoques, ...fiche } = eleve;
    const [withUrl] = await this.attachPhotoUrls([fiche]);
    return this.isFieldStaffOnly(user) ? this.toLightFiche(withUrl) : withUrl;
  }

  async create(dto: CreateEleveDto & { ecoleId: string }) {
    if (dto.sectionId) {
      await this.sectionAccessService.assertSectionBelongsToEcole(
        dto.ecoleId,
        dto.sectionId,
      );
    }
    const eleve = new this.eleveModel({
      ...dto,
      ecoleId: new Types.ObjectId(dto.ecoleId),
      sectionId: dto.sectionId ? new Types.ObjectId(dto.sectionId) : undefined,
    });
    return eleve.save();
  }

  async update(
    id: string,
    dto: UpdateEleveDto,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select(STUDENT_SCOPE_FIELDS)
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);

    // Un enseignant ne peut pas réaffecter un élève (école / section / parents /
    // archivage) : ces opérations relèvent de la direction.
    const patch: Record<string, unknown> = { ...dto };
    delete patch.ecoleId;
    if (this.isTeacherOnly(user)) {
      delete patch.sectionId;
      delete patch.parentIds;
      delete patch.actif;
    }
    if ('sectionId' in patch) {
      // Même une édition ouverte avant un transfert ne doit pas restaurer l’ancienne classe.
      if (String(patch.sectionId ?? '') !== String(existing.sectionId ?? ''))
        throw new ConflictException('Utilisez l’affectation ou le transfert de classe depuis la fiche élève.');
      delete patch.sectionId;
    }

    const eleve = await this.eleveModel
      .findByIdAndUpdate(id, patch, { returnDocument: 'after' })
      .lean()
      .exec();
    // Santé, entourage, photo : presque tout ce qui s'édite ici pèse sur la
    // complétude. La rafraîchir ici évite un score périmé sur la vue école.
    await this.completude?.rafraichir(ecoleId, id);
    return eleve;
  }

  /**
   * Tenue de la fiche élève par la direction.
   *
   * Distincte d'`update()`, qui ne connaît que l'identité et l'affectation.
   * C'est ici que se saisit ce dont l'équipe a besoin au quotidien —
   * entourage, personnes habilitées, habitudes de crèche, autorisations — et
   * ce que le score de complétude réclame.
   *
   * Deux règles gouvernent l'écriture, et elles ne sont pas décoratives :
   *
   *  1. **Seules les clés transmises sont écrites.** L'écran envoie ce qu'il
   *     affiche ; enregistrer une correction de téléphone ne doit pas effacer
   *     des habitudes de crèche qui n'étaient pas à l'écran.
   *
   *  2. **Les listes fusionnent par `_id`.** Un responsable porte `userId`,
   *     le lien vers le compte famille, et une personne habilitée porte
   *     `photoMinioPath` : remplacer la liste en bloc couperait l'accès des
   *     parents à leur propre enfant et ferait disparaître la photo qui sert
   *     à reconnaître qui repart avec lui.
   */
  async mettreAJourFiche(
    id: string,
    dto: MettreAJourFicheDto,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select(
        STUDENT_SCOPE_FIELDS + ' responsablesLegaux personnesAutorisees contactsUrgence creche autorisations __v',
      )
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);

    const {
      responsablesLegaux,
      contactsUrgence,
      personnesAutorisees,
      creche,
      autorisations,
      ...scalaires
    } = dto;

    const patch: Record<string, unknown> = {};
    for (const [cle, valeur] of Object.entries(scalaires)) {
      if (valeur !== undefined) patch[cle] = valeur;
    }

    const lignes =
      responsablesLegaux &&
      this.liens.preparer(existing, responsablesLegaux, true);
    if (lignes) patch.responsablesLegaux = lignes;

    if (contactsUrgence) {
      patch.contactsUrgence = contactsUrgence
        .filter((c) => c.nomComplet?.trim())
        .map((c) => ({
          ...(c._id ? { _id: c._id } : {}),
          nomComplet: c.nomComplet,
          telephone: c.telephone ?? null,
          email: c.email ?? null,
          lien: c.lien ?? null,
        }));
    }

    if (personnesAutorisees) {
      const parId = new Map(
        (existing.personnesAutorisees ?? []).map((p) => [
          p._id?.toString() ?? '',
          p,
        ]),
      );
      patch.personnesAutorisees = personnesAutorisees.map((p) => {
        const ancienne = p._id ? parId.get(p._id) : undefined;
        return {
          ...(ancienne?._id ? { _id: ancienne._id } : {}),
          prenom: p.prenom,
          nom: p.nom,
          lienAvecEnfant: p.lienAvecEnfant,
          telephone: p.telephone ?? null,
          // Déposée par une route séparée : elle survit à l'édition de la liste.
          photoMinioPath: ancienne?.photoMinioPath ?? null,
        };
      });
    }

    if (creche) {
      patch.creche = this.fusionner(
        existing.creche,
        creche as unknown as Record<string, unknown>,
      );
    }

    if (autorisations) {
      // `dateSignature` horodate le recueil : la fiche atteste que quelqu'un
      // a posé la question, elle ne se contente pas d'un booléen orphelin.
      patch.autorisations = {
        ...this.fusionner(
          existing.autorisations as unknown as Record<string, unknown> | null,
          autorisations as unknown as Record<string, unknown>,
        ),
        dateSignature: new Date(),
      };
    }

    if (Object.keys(patch).length === 0) {
      return this.findOne(id, user, ecoleId);
    }

    const enregistrer = async (session?: ClientSession) => {
      if (session && lignes && responsablesLegaux) {
        await this.liens.synchroniser(
          existing,
          lignes,
          responsablesLegaux,
          session,
        );
      }
      const resultat = session
        ? await this.eleveModel
            .findOneAndUpdate(
              { _id: id, ecoleId: existing.ecoleId, __v: existing.__v },
              { $set: patch, $inc: { __v: 1 } },
              {
                returnDocument: 'after',
                session,
                projection: '+parentIdsRevoques',
              },
            )
            .lean()
            .exec()
        : await this.eleveModel
            .findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' })
            .lean()
            .exec();
      // Un échec ici doit également annuler les écritures sur la famille.
      if (!resultat) {
        if (session)
          throw new ConflictException(
            'La fiche a changé. Rechargez-la avant de réessayer.',
          );
        throw new NotFoundException('Élève introuvable');
      }
      return resultat;
    };
    const eleve =
      lignes && existing.parentIds?.length
        ? await this.eleveModel.db.transaction(enregistrer)
        : await enregistrer();

    // Entourage, crèche, autorisations : presque tout ce qui s'édite ici pèse
    // sur le score. Le laisser figé, c'est afficher à la direction un dossier
    // incomplet qu'elle vient précisément de compléter.
    await this.completude?.rafraichir(ecoleId, id);

    eleve.responsablesLegaux = await this.liens.lire(eleve, true);
    const { parentIdsRevoques: _revoques, ...fiche } = eleve;
    const [avecUrl] = await this.attachPhotoUrls([fiche]);
    return avecUrl;
  }

  /** Fusion clé à clé : `undefined` conserve, une valeur écrase. */
  private fusionner(
    existante: Record<string, unknown> | null | undefined,
    patch: Record<string, unknown>,
  ): Record<string, unknown> {
    const fusion: Record<string, unknown> = { ...(existante ?? {}) };
    for (const [cle, valeur] of Object.entries(patch)) {
      if (valeur !== undefined) fusion[cle] = valeur;
    }
    return fusion;
  }

  /**
   * Met à jour les marqueurs d'inclusion / vulnérabilité d'un élève.
   * Seules les clés fournies sont écrites ; horodate la modification.
   */
  async updateVulnerabilite(
    id: string,
    patch: Record<string, unknown>,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select(STUDENT_SCOPE_FIELDS)
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);

    const set: Record<string, unknown> = {
      'vulnerabilite.miseAJour': new Date(),
    };
    for (const [cle, valeur] of Object.entries(patch)) {
      if (valeur !== undefined) set[`vulnerabilite.${cle}`] = valeur;
    }

    const misAJour = await this.eleveModel
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' })
      .select('vulnerabilite')
      .lean()
      .exec();

    // `vulnerabilite.miseAJour` EST le point de complétude « situation de
    // l'enfant examinée » : tous les autres champs ont une valeur par défaut,
    // seule cette date atteste que quelqu'un les a regardés. Ne pas
    // rafraîchir laissait le point manquant après l'avoir traité.
    await this.completude?.rafraichir(ecoleId, id);

    return misAJour;
  }

  async setCantine(
    id: string,
    inscrit: boolean,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select(STUDENT_SCOPE_FIELDS)
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);
    const eleve = await this.eleveModel
      .findByIdAndUpdate(
        id,
        { inscritCantine: inscrit },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    return eleve;
  }

  async uploadPhotoEleve(
    id: string,
    file: Express.Multer.File,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(id).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    if (
      !eleve.consentementImage?.accord ||
      eleve.consentementImage.dateRetrait
    ) {
      throw new BadRequestException(
        'Consentement image actif requis avant d’ajouter une photo.',
      );
    }

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${eleve.ecoleId.toString()}/eleves/${id}/profil-${new Types.ObjectId()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    // L'accord ou la photo ont pu changer durant le transfert.
    const updated = await this.eleveModel.findOneAndUpdate(
      {
        _id: id, ecoleId: eleve.ecoleId, photoMinioPath: eleve.photoMinioPath ?? null,
        'consentementImage.accord': true,
        'consentementImage.dateRetrait': null,
        'consentementImage.dateSignature': eleve.consentementImage.dateSignature ?? null,
      },
      { $set: { photoMinioPath: objectPath } },
      { returnDocument: 'after' },
    ).lean().exec();
    if (!updated) {
      await this.uploadService.deletePhoto(objectPath);
      throw new ConflictException('La photo ou le droit à l’image a changé. Actualisez la fiche.');
    }
    if (eleve.photoMinioPath) {
      await this.uploadService.deletePhoto(eleve.photoMinioPath).catch(() => undefined);
    }
    const photoUrl = await this.uploadService.getSignedUrl(objectPath, PHOTO_URL_TTL_SECONDS);
    return { ...updated, photoUrl };
  }

  async archive(id: string, ecoleId: string) {
    const existing = await this.eleveModel
      .findById(id)
      .select('ecoleId')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    if (existing.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    const eleve = await this.eleveModel
      .findByIdAndUpdate(id, { actif: false }, { returnDocument: 'after' })
      .lean()
      .exec();
    return eleve;
  }

  // ── Personnes autorisées retrait ─────────────────────────────────────────

  async getPersonnesAutorisees(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);
    return Promise.all(
      (eleve.personnesAutorisees ?? []).map(async (p) => ({
        ...p,
        photoUrl: p.photoMinioPath
          ? await this.uploadService.getSignedUrl(p.photoMinioPath, PHOTO_URL_TTL_SECONDS)
          : null,
      })),
    );
  }

  async addPersonneAutorisee(
    eleveId: string,
    dto: {
      prenom: string;
      nom: string;
      telephone?: string;
      lienAvecEnfant: string;
    },
    file: Express.Multer.File | undefined,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    let photoMinioPath: string | null = null;
    if (file) {
      const ext = file.mimetype.split('/')[1] ?? 'jpg';
      photoMinioPath = `${eleve.ecoleId.toString()}/personnes-autorisees/${eleveId}/${Date.now()}.${ext}`;
      await this.uploadService.uploadFile(
        photoMinioPath,
        file.buffer,
        file.mimetype,
      );
    }

    eleve.personnesAutorisees = eleve.personnesAutorisees ?? [];
    eleve.personnesAutorisees.push({
      prenom: dto.prenom,
      nom: dto.nom,
      telephone: dto.telephone ?? null,
      lienAvecEnfant: dto.lienAvecEnfant,
      photoMinioPath,
    } as never);

    await eleve.save();
    return this.getPersonnesAutorisees(eleveId, ecoleId, user);
  }

  async removePersonneAutorisee(
    eleveId: string,
    personneId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    const personne = eleve.personnesAutorisees?.find(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() === personneId,
    );

    if (personne?.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(personne.photoMinioPath);
      } catch {
        /* continue */
      }
    }

    eleve.personnesAutorisees = (eleve.personnesAutorisees ?? []).filter(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() !== personneId,
    );
    await eleve.save();
    return { deleted: true };
  }

  async uploadPhotoPersonne(
    eleveId: string,
    personneId: string,
    file: Express.Multer.File,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    const idx = (eleve.personnesAutorisees ?? []).findIndex(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() === personneId,
    );
    if (idx === -1)
      throw new NotFoundException('Personne autorisée introuvable');

    const personne = eleve.personnesAutorisees[idx];
    if (personne.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(personne.photoMinioPath);
      } catch {
        /* continue */
      }
    }

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${eleve.ecoleId.toString()}/personnes-autorisees/${eleveId}/${Date.now()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    eleve.personnesAutorisees[idx].photoMinioPath = objectPath;
    await eleve.save();

    const photoUrl = await this.uploadService.getSignedUrl(objectPath, PHOTO_URL_TTL_SECONDS);
    const p = eleve.personnesAutorisees[idx] as unknown as Record<
      string,
      unknown
    >;
    const plain =
      typeof (p as any).toObject === 'function' ? (p as any).toObject() : p;
    return { ...plain, photoUrl };
  }

  private async attachPhotoUrls(
    eleves: Array<EleveDocument | Record<string, unknown>>,
  ) {
    return Promise.all(
      eleves.map(async (e) => {
        const eleve = e as EleveDocument;
        if (eleve.consentementImage?.accord !== true || eleve.consentementImage.dateRetrait) {
          return { ...eleve, photoMinioPath: null, photoUrl: null };
        }
        const photoUrl = eleve.photoMinioPath
          ? await this.uploadService.getSignedUrl(eleve.photoMinioPath, PHOTO_URL_TTL_SECONDS)
          : null;
        return { ...eleve, photoUrl };
      }),
    );
  }
}
