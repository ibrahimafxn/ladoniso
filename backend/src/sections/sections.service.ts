import { classroomFor } from '../facility/classroom';
import { cursusAnnee } from '../schools/cursus-annee';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from '../inscriptions/campagne-inscription.schema';
import { niveauVersSection, verifierSerie } from './niveau-section';
import { parentLinkFilter } from '../eleves/student-scope';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { contexteScolaire } from '../schools/annee-active';
import { estAnneeScolaire } from '../common/validators/annee-scolaire.validator';
import {
  GrilleTarifaire,
  GrilleTarifaireDocument,
} from '../frais/grille-tarifaire.schema';
import {
  categorieDepuisNiveau,
  droitEntreePourNiveau,
} from '../frais/tarification-ladoniso';
import { Section, SectionDocument } from './section.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { CreateSectionDto } from './dto/create-section.dto';
import { UpdateSectionDto } from './dto/update-section.dto';
import { SectionAccessService } from './section-access.service';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { ecoleObjectId } from '../common/tenant-scope';

interface RequestUser {
  userId: string;
  roles: string[];
}

export type SectionListScope =
  | string
  | { enseignantId?: string; parentId?: string }
  | undefined;

@Injectable()
export class SectionsService {
  constructor(
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private sectionAccess: SectionAccessService,
    @InjectModel(GrilleTarifaire.name)
    private grilles: Model<GrilleTarifaireDocument>,
    @InjectModel(CampagneInscription.name)
    private campagnes: Model<CampagneInscriptionDocument>,
  ) {}

  async findByEcole(
    ecoleId: string,
    anneeScol?: string,
    scope?: SectionListScope,
  ) {
    const schoolId = ecoleObjectId(ecoleId);
    const teacherScope =
      typeof scope === 'string' || (scope && 'enseignantId' in scope);
    // Une année explicite reste consultable par la direction et les familles.
    const activeYear =
      teacherScope || !anneeScol
        ? await this.resolveActiveSchoolYear(ecoleId)
        : anneeScol;
    if (teacherScope && anneeScol !== undefined && anneeScol !== activeYear) {
      return [];
    }
    const filter: Record<string, unknown> = {
      ecoleId: schoolId,
      anneeScol: activeYear,
    };

    const enseignantId =
      typeof scope === 'string' ? scope : scope?.enseignantId;
    const parentId = typeof scope === 'object' ? scope.parentId : undefined;

    if (teacherScope) {
      if (!enseignantId || !Types.ObjectId.isValid(enseignantId)) return [];
      filter.enseignantId = new Types.ObjectId(enseignantId);
      filter.active = true;
    }
    if (parentId) {
      if (!Types.ObjectId.isValid(parentId)) return [];
      const enfants = await this.eleveModel
        .find({
          ecoleId: schoolId,
          ...parentLinkFilter(new Types.ObjectId(parentId)),
          actif: true,
          sectionId: { $exists: true, $ne: null },
        })
        .select('sectionId')
        .lean()
        .exec();
      const sectionIds = [
        ...new Set(
          enfants
            .map((enfant) => enfant.sectionId?.toString())
            .filter((id): id is string => !!id),
        ),
      ];
      if (sectionIds.length === 0) return [];
      filter._id = { $in: sectionIds.map((id) => new Types.ObjectId(id)) };
    }

    return this.sectionModel
      .find(filter)
      .sort({ niveau: 1, nom: 1 })
      .lean()
      .exec();
  }

  async findById(id: string, ecoleId?: string, user?: RequestUser) {
    const section = await this.sectionModel.findById(id).lean().exec();
    if (!section) throw new NotFoundException('Section introuvable');
    if (ecoleId && section.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    // ENSEIGNANT/ATSEM : le détail n'est lisible que pour leurs propres sections.
    if (user && ecoleId) {
      await this.sectionAccess.assertSectionAllowed(
        user.userId,
        user.roles,
        ecoleId,
        id,
      );
    }
    return section;
  }

  async create(dto: CreateSectionDto, ecoleIdFromJwt?: string) {
    const ecoleId = ecoleIdFromJwt ?? dto.ecoleId;
    if (!ecoleId) {
      throw new BadRequestException(
        'Établissement requis pour créer une classe.',
      );
    }
    const { active, niveauxProposes } = await this.cursusCreation(ecoleId);
    if (dto.anneeScol !== active) {
      throw new BadRequestException(
        `Une classe ne peut être créée que pour l’année active (${active}). Actualisez la page.`,
      );
    }
    if (!niveauxProposes.some((code) => niveauVersSection(code) === dto.niveau))
      throw new ForbiddenException(
        'Ce niveau est incompatible avec le cursus de cette rentrée.',
      );
    verifierSerie(dto.niveau, dto.serie);
    const nom = dto.nom.trim();
    if (!nom) throw new BadRequestException('Indiquez le nom de la classe.');
    if (dto.enseignantId) {
      await this.assertAssignableTeacher(ecoleId, dto.enseignantId);
    }
    const schoolId = ecoleObjectId(ecoleId);
    const exists = await this.sectionModel
      .findOne({
        ecoleId: schoolId,
        nom,
        anneeScol: dto.anneeScol,
      })
      .lean()
      .exec();
    if (exists)
      throw new ConflictException(
        `Une classe "${nom}" existe déjà pour ${dto.anneeScol}`,
      );

    return this.sectionModel.db.transaction(async (session) => {
      const room = await classroomFor(
        this.sectionModel.db,
        session,
        schoolId,
        nom,
        dto.capacite,
      );
      const [created] = await this.sectionModel.create(
        [
          {
            ecoleId: schoolId,
            nom,
            niveau: dto.niveau,
            serie: dto.serie ?? null,
            enseignantId: dto.enseignantId
              ? new Types.ObjectId(dto.enseignantId)
              : null,
            capacite: dto.capacite ?? 25,
            anneeScol: dto.anneeScol,
            active: true,
            localId: room._id,
          },
        ],
        { session },
      );
      return { ...created.toObject(), localACompleter: room.aCompleter };
    });
  }

  /** Rattrapage des classes créées avant la liaison automatique. */
  async completerLocaux(ecoleId: string) {
    const schoolId = ecoleObjectId(ecoleId);
    const anneeScol = await this.resolveActiveSchoolYear(ecoleId);
    const classes = await this.sectionModel
      .find({ ecoleId: schoolId, anneeScol, active: true })
      .select('_id')
      .lean()
      .exec();
    let rattachees = 0;
    for (const { _id } of classes) {
      const changed = await this.sectionModel.db.transaction(
        async (session) => {
          const classe = await this.sectionModel
            .findOne({ _id, ecoleId: schoolId, anneeScol, active: true })
            .session(session);
          if (!classe) return false;
          const room = await classroomFor(
            this.sectionModel.db,
            session,
            schoolId,
            classe.nom,
            classe.capacite,
            classe.localId,
          );
          if (classe.localId?.equals(room._id)) return false;
          classe.localId = room._id;
          await classe.save({ session });
          return true;
        },
      );
      if (changed) rattachees++;
    }
    return { rattachees };
  }

  /**
   * Reconduit la structure de classes d'une année vers l'année active.
   *
   * `clotureAnnee` archive les classes de l'année close et bascule l'année
   * active, mais ne recrée RIEN : l'école repart avec zéro classe, sans que
   * rien ne le signale. Il fallait ressaisir vingt classes à la main, et
   * l'oubli d'un cycle entier — le primaire, chez LadoniSô — ne se découvrait
   * qu'au moment où un surveillant s'étonnait de ne pas voir le CP.
   *
   * Ce que la reconduction copie : le nom, le niveau, la série, la capacité.
   * Ce qu'elle ne copie PAS :
   *  - les élèves. Une classe se remplit par (ré)inscription, dossier par
   *    dossier ; recopier des affectations reviendrait à inscrire des enfants
   *    que personne n'a réinscrits ;
   *  - un enseignant qui a quitté l'école ou perdu son rôle. Il est alors
   *    laissé vide, et le compte rendu le dit — plutôt qu'affecter une classe
   *    à quelqu'un qui n'est plus là.
   *
   * Idempotente : une classe dont le nom existe déjà pour l'année cible est
   * ignorée, jamais dupliquée. Relancer l'opération ne fait rien de plus.
   */
  async reconduire(
    ecoleId: string,
    depuisAnnee?: string,
  ): Promise<{
    depuis: string;
    vers: string;
    creees: string[];
    ignorees: string[];
    horsCursus: string[];
    enseignantsNonRepris: string[];
  }> {
    const { active: vers, niveauxProposes } = await cursusAnnee(
      this.schoolModel,
      this.campagnes,
      ecoleId,
    );
    const niveaux = new Set(niveauxProposes.map(niveauVersSection));
    const schoolId = ecoleObjectId(ecoleId);

    const depuis =
      depuisAnnee ?? (await this.derniereAnneeAvecClasses(ecoleId, vers));
    if (!depuis) {
      throw new BadRequestException(
        'Aucune année antérieure ne porte de classes à reconduire.',
      );
    }
    if (!estAnneeScolaire(depuis) || depuis > vers)
      throw new BadRequestException(
        'Choisissez une année antérieure à la rentrée active.',
      );
    if (depuis === vers) {
      throw new BadRequestException(
        `L'année ${vers} est déjà l'année active : il n'y a rien à reconduire.`,
      );
    }

    const modeles = await this.sectionModel
      .find({ ecoleId: schoolId, anneeScol: depuis })
      .sort({ niveau: 1, nom: 1 })
      .lean()
      .exec();
    if (modeles.length === 0) {
      throw new BadRequestException(`Aucune classe trouvée pour ${depuis}.`);
    }

    const existantes = new Set(
      (
        await this.sectionModel
          .find({ ecoleId: schoolId, anneeScol: vers })
          .select('nom')
          .lean()
          .exec()
      ).map((s) => s.nom),
    );

    const creees: string[] = [];
    const ignorees: string[] = [];
    const horsCursus: string[] = [];
    const enseignantsNonRepris: string[] = [];

    for (const modele of modeles) {
      if (existantes.has(modele.nom)) {
        ignorees.push(modele.nom);
        continue;
      }

      // Le type d'établissement peut avoir changé depuis : une classe dont le
      // cycle n'est plus autorisé est écartée plutôt que recréée en fraude.
      if (!niveaux.has(modele.niveau)) {
        horsCursus.push(modele.nom);
        ignorees.push(modele.nom);
        continue;
      }

      let enseignantId: Types.ObjectId | null = null;
      if (modele.enseignantId) {
        const encoreLa = await this.userModel
          .exists({
            _id: modele.enseignantId,
            ecoleId,
            roles: { $in: [Role.ENSEIGNANT, Role.ATSEM] },
          })
          .exec();
        if (encoreLa) enseignantId = modele.enseignantId;
        else enseignantsNonRepris.push(modele.nom);
      }

      await this.sectionModel.db.transaction(async (session) => {
        const room = await classroomFor(
          this.sectionModel.db,
          session,
          schoolId,
          modele.nom,
          modele.capacite,
          modele.localId,
        );
        await this.sectionModel.create(
          [
            {
              ecoleId: schoolId,
              nom: modele.nom,
              niveau: modele.niveau,
              serie: modele.serie ?? null,
              enseignantId,
              capacite: modele.capacite ?? 25,
              anneeScol: vers,
              active: true,
              localId: room._id,
            },
          ],
          { session },
        );
      });
      creees.push(modele.nom);
      existantes.add(modele.nom);
    }

    return { depuis, vers, creees, ignorees, horsCursus, enseignantsNonRepris };
  }

  /**
   * Affecte plusieurs élèves à leur classe, en une opération.
   *
   * Les rentrées se préparent par cohortes de cent à deux cents enfants :
   * affecter un par un depuis chaque fiche est irréaliste, et c'est ce qui
   * laisse des écoles entières avec des élèves actifs sans classe — donc
   * invisibles au pointage, à l'appel et aux bulletins.
   *
   * Écrit élève par élève plutôt qu'en `updateMany` : chaque ligne a sa propre
   * classe, et surtout son propre verdict. Un refus — classe pleine, classe
   * d'une autre année, élève inconnu — ne doit pas annuler les affectations
   * valides de la même liste, sinon la direction reprend deux cents lignes
   * pour une seule fautive.
   *
   * La capacité tient compte de ce que la boucle vient d'écrire : sans cela,
   * une liste de trente élèves entrerait tout entière dans une classe de
   * vingt-cinq places.
   */
  async affecterEnLot(
    ecoleId: string,
    affectations: Array<{ eleveId: string; sectionId: string }>,
  ): Promise<{
    affectes: number;
    refuses: Array<{ eleveId: string; motif: string }>;
  }> {
    const schoolId = ecoleObjectId(ecoleId);
    const anneeActive = await this.resolveActiveSchoolYear(ecoleId);

    const sectionIds = [...new Set(affectations.map((a) => a.sectionId))];
    const sectionObjectIds = sectionIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const sections = await this.sectionModel
      .find({
        _id: { $in: sectionObjectIds },
        ecoleId: schoolId,
      })
      .select('_id nom capacite anneeScol active')
      .lean()
      .exec();
    const parSection = new Map(sections.map((s) => [s._id.toString(), s]));

    // Effectif déjà en place, par classe : le point de départ du contrôle.
    const effectifs = new Map<string, number>(sectionIds.map((id) => [id, 0]));
    const effectifRows =
      sectionObjectIds.length > 0
        ? await this.eleveModel
            .aggregate<{ _id: Types.ObjectId; count: number }>([
              {
                $match: {
                  ecoleId: schoolId,
                  sectionId: { $in: sectionObjectIds },
                  actif: true,
                },
              },
              { $group: { _id: '$sectionId', count: { $sum: 1 } } },
            ])
            .exec()
        : [];
    for (const row of effectifRows) {
      effectifs.set(row._id.toString(), row.count);
    }

    const refuses: Array<{ eleveId: string; motif: string }> = [];
    let affectes = 0;

    for (const { eleveId, sectionId } of affectations) {
      const section = parSection.get(sectionId);
      if (!section) {
        refuses.push({
          eleveId,
          motif: 'Classe inconnue dans cet établissement.',
        });
        continue;
      }
      if (section.anneeScol !== anneeActive || section.active === false) {
        refuses.push({
          eleveId,
          motif: `« ${section.nom} » n'appartient pas à l'année active (${anneeActive}).`,
        });
        continue;
      }

      const occupees = effectifs.get(sectionId) ?? 0;
      const capacite = section.capacite ?? 25;
      if (occupees >= capacite) {
        refuses.push({
          eleveId,
          motif: `« ${section.nom} » est complète (${capacite} places).`,
        });
        continue;
      }

      if (!Types.ObjectId.isValid(eleveId)) {
        refuses.push({
          eleveId,
          motif: 'Élève invalide.',
        });
        continue;
      }

      const maj = await this.eleveModel
        .updateOne(
          {
            _id: new Types.ObjectId(eleveId),
            ecoleId: schoolId,
            sectionId: null,
          },
          { $set: { sectionId: new Types.ObjectId(sectionId), actif: true } },
        )
        .exec();

      if (maj.matchedCount === 0) {
        refuses.push({
          eleveId,
          motif: 'Élève introuvable ou déjà affecté. Vérifiez sa fiche.',
        });
        continue;
      }

      effectifs.set(sectionId, occupees + 1);
      affectes += 1;
    }

    return { affectes, refuses };
  }

  /**
   * Élèves actifs sans classe pour l'année en cours.
   *
   * C'est l'angle mort de la rentrée : ces enfants existent, comptent dans les
   * effectifs, mais n'apparaissent sur aucune liste de classe. Les lister est
   * le préalable à toute affectation en lot.
   */
  async elevesSansClasse(ecoleId: string) {
    return this.eleveModel
      .find({
        ecoleId: ecoleObjectId(ecoleId),
        actif: true,
        $or: [{ sectionId: null }, { sectionId: { $exists: false } }],
      })
      .select('prenom nom dateNaissance genre')
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();
  }

  /**
   * Dernière année avec des classes avant la rentrée cible.
   *
   * Les années sont au format « 2025-2026 » : l'ordre lexicographique suffit
   * et évite d'analyser des dates que le champ ne contient pas.
   */
  private async derniereAnneeAvecClasses(
    ecoleId: string,
    cible: string,
  ): Promise<string | null> {
    const annees = await this.sectionModel
      .distinct('anneeScol', { ecoleId: ecoleObjectId(ecoleId) })
      .exec();
    const candidates = annees
      .filter((a) => estAnneeScolaire(a) && a < cible)
      .sort();
    return candidates.length ? candidates[candidates.length - 1] : null;
  }

  async update(id: string, dto: UpdateSectionDto, ecoleId: string) {
    const existing = await this.sectionModel
      .findById(id)
      .select('ecoleId anneeScol active enseignantId niveau')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Section introuvable');
    if (existing.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');

    const update: Record<string, unknown> = {};
    if (dto.nom !== undefined) update.nom = dto.nom;
    if (dto.capacite !== undefined) update.capacite = dto.capacite;
    if (dto.active !== undefined) update.active = dto.active;
    if (dto.serie !== undefined) {
      verifierSerie(existing.niveau, dto.serie);
      update.serie = dto.serie ?? null;
    }

    if (dto.enseignantId !== undefined) {
      if (
        dto.enseignantId &&
        dto.enseignantId !== existing.enseignantId?.toString()
      ) {
        const year = await this.resolveActiveSchoolYear(ecoleId);
        if (existing.anneeScol !== year || !(dto.active ?? existing.active)) {
          throw new BadRequestException(
            'Affectation réservée aux classes actives de l’année en cours.',
          );
        }
        await this.assertAssignableTeacher(ecoleId, dto.enseignantId);
      }
      update.enseignantId = dto.enseignantId
        ? new Types.ObjectId(dto.enseignantId)
        : null;
    }

    const section = await this.sectionModel
      .findByIdAndUpdate(id, update, { returnDocument: 'after' })
      .lean()
      .exec();
    return section;
  }

  async remove(id: string, ecoleId?: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Section introuvable');
    }
    const section = ecoleId
      ? await this.sectionModel
          .findOneAndDelete({
            _id: new Types.ObjectId(id),
            ecoleId: ecoleObjectId(ecoleId),
          })
          .lean()
          .exec()
      : await this.sectionModel.findByIdAndDelete(id).lean().exec();
    if (!section) throw new NotFoundException('Section introuvable');
    // Désaffecter les élèves
    const eleveFilter: Record<string, unknown> = {
      sectionId: new Types.ObjectId(id),
    };
    if (ecoleId) eleveFilter.ecoleId = ecoleObjectId(ecoleId);
    await this.eleveModel.updateMany(eleveFilter, {
      $unset: { sectionId: '' },
    });
    return { message: 'Section supprimée' };
  }

  async findElevesBySection(id: string, ecoleId: string, user: RequestUser) {
    const section = await this.sectionModel.findById(id).lean().exec();
    if (!section) throw new NotFoundException('Section introuvable');
    if (section.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    // ENSEIGNANT/ATSEM : interdit de lister les élèves d'une section qui
    // n'est pas la leur.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      id,
    );
    return this.eleveModel
      .find(
        {
          ecoleId: ecoleObjectId(ecoleId),
          sectionId: new Types.ObjectId(id),
          actif: true,
        },
        user.roles.includes(Role.ENSEIGNANT) || user.roles.includes(Role.ATSEM)
          ? '_id ecoleId sectionId prenom nom actif genre dateNaissance inscritCantine'
          : undefined,
      )
      .lean()
      .exec();
  }

  private async assertAssignableTeacher(
    ecoleId: string,
    enseignantId: string,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(enseignantId)) {
      throw new BadRequestException('Enseignant invalide.');
    }
    const user = await this.userModel
      .findOne({
        _id: new Types.ObjectId(enseignantId),
        ecoleId,
        roles: { $in: [Role.ENSEIGNANT, Role.ATSEM] },
      })
      .select('_id')
      .lean()
      .exec();
    if (!user) {
      throw new BadRequestException(
        "L'enseignant affecté n'appartient pas à cet établissement.",
      );
    }
  }

  private async resolveActiveSchoolYear(ecoleId: string): Promise<string> {
    return (await contexteScolaire(this.schoolModel, ecoleId)).active;
  }

  // La saisie manuelle du CP1 reste possible même si la campagne propose un CP unique.
  private async cursusCreation(ecoleId: string) {
    const cursus = await cursusAnnee(this.schoolModel, this.campagnes, ecoleId);
    const niveaux: string[] = [...cursus.niveauxProposes].map((niveau) =>
      String(niveau),
    );
    if (
      cursus.pays !== 'ML' &&
      cursus.cycles.some((cycle) => cycle === 'primaire') &&
      !niveaux.includes('CP1')
    ) {
      const cpIndex = niveaux.indexOf('CP');
      niveaux.splice(cpIndex >= 0 ? cpIndex + 1 : 0, 0, 'CP1');
    }
    return { ...cursus, niveauxProposes: niveaux };
  }

  async preparation(ecoleId: string) {
    const { active, cycles, niveauxProposes } =
      await this.cursusCreation(ecoleId);
    const g = await this.grilles
      .findOne({
        ecoleId: ecoleObjectId(ecoleId),
        anneeScol: active,
        statut: 'PUBLIEE',
      })
      .select('version droitsEntree scolarites.categorie scolarites.niveauCode')
      .lean()
      .exec();
    const tarifs = g
      ? niveauxProposes.flatMap((niveau) => {
          const categorie = categorieDepuisNiveau(niveau);
          const inscription = droitEntreePourNiveau(
            g,
            categorie,
            niveau,
            'INSCRIPTION',
          );
          const reinscription = droitEntreePourNiveau(
            g,
            categorie,
            niveau,
            'REINSCRIPTION',
          );
          if (
            !inscription ||
            !reinscription ||
            !g.scolarites.some(
              (s) =>
                s.categorie === categorie &&
                (!s.niveauCode || s.niveauCode === niveau),
            )
          )
            return [];
          return [
            {
              version: g.version,
              niveau,
              inscription: inscription.montant,
              reinscription: reinscription.montant,
            },
          ];
        })
      : [];
    const anneeSource = await this.derniereAnneeAvecClasses(ecoleId, active);
    return { active, cycles, niveauxProposes, tarifs, anneeSource };
  }
}
