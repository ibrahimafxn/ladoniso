import { schoolLogoUrl } from './school-logos';
import { verifierSerie } from '../sections/niveau-section';
import { niveauCompatibleCP } from '../common/niveaux-scolaires';
import { currentSchoolYear } from '../common/school-year';
import { privateThemesForSchool } from './school-theme-catalog';
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, ClientSession } from 'mongoose';
import { randomUUID, createHash } from 'crypto';
import { Cron } from '@nestjs/schedule';
import { ReferentielCiService } from '../referentiel-ci/referentiel-ci.service';
import {
  Section,
  SectionDocument,
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  NiveauSection,
} from '../sections/section.schema';
import {
  countryProfileFor,
  cyclesForSchool,
  normaliserWhatsAppEcole,
} from './country-profile';
import { validerReferentielMl } from './education-profile-ml';
import { hash } from 'bcryptjs';
import {
  DEFAULT_ALLOWED_THEME_PRESETS,
  School,
  SchoolDocument,
  SchoolThemeConfig,
  SchoolThemePreset,
  SCHOOL_THEME_PRESETS,
  StatutEcole,
} from './school.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import { MailService } from '../mail/mail.service';
import { CreateSchoolDto } from './dto/create-school.dto';
import { SetupSchoolDto } from './dto/setup-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';
import { UpdateMonEcoleDto } from './dto/update-mon-ecole.dto';
import { UpdateAnneesScolairesDto } from './dto/update-annees-scolaires.dto';
import type { AnneeScolaireConfig } from './school.schema';
import { ReferentielTerritorialService } from '../referentiel-territorial/referentiel-territorial.service';
import { UploadService } from '../upload/upload.service';
import {
  assertSchoolAssetPath,
  isSchoolAssetPath,
  SchoolAssetKind,
} from '../upload/school-asset-path';
import { assertSchoolSlug, genererSlugUniqueUtil } from './slug.util';

const SETUP_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const SALT_ROUNDS = 12;
const THEME_COLOR_KEYS = new Set([
  'primary',
  'primaryDark',
  'primaryLight',
  'secondary',
  'accent',
  'accentDark',
  'accentLight',
  'background',
  'surface',
  'surfaceAlt',
  'text',
  'textMuted',
  'border',
  'navBackground',
  'navBackgroundStrong',
  'navText',
  'navActiveText',
  'navText',
  'success',
  'warning',
  'danger',
]);
const ANNEE_SCOLAIRE_RE = /^(\d{4})-(\d{4})$/;

function conflitIdentifiant(error: unknown): ConflictException {
  const { keyPattern } = error as { keyPattern?: Record<string, number> };
  if (keyPattern?.codeEtablissementMinisteriel)
    return new ConflictException(
      'Ce code ministériel est déjà attribué à une école de ce pays.',
    );
  if (keyPattern?.slug)
    return new ConflictException(
      'Ce lien est déjà utilisé par une autre école.',
    );
  if (keyPattern?.creationKey)
    return new ConflictException(
      'Clé de création utilisée pour une autre demande.',
    );
  return new ConflictException('Cet email est déjà utilisé.');
}

@Injectable()
export class SchoolsService {
  private readonly logger = new Logger(SchoolsService.name);

  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly mailService: MailService,
    private readonly referentiel: ReferentielTerritorialService,
    private readonly uploadService: UploadService,
    private readonly programmes: ReferentielCiService,
    @InjectModel(Section.name)
    private readonly sectionModel: Model<SectionDocument>,
  ) {}

  private initialProfile(
    dto: CreateSchoolDto,
    year: string,
    cycles: readonly string[],
  ) {
    const nom = dto.nom.trim();
    const ville = dto.ville.trim();
    const pays = (dto.pays ?? 'CI').trim().toUpperCase();
    if (!nom || !ville || !pays)
      throw new BadRequestException('Nom, ville et pays obligatoires');
    const countryProfile = countryProfileFor(pays);
    if (!countryProfile)
      throw new BadRequestException(
        `Aucun profil pays n’est configuré pour ${pays}.`,
      );
    this.assertSchoolYearCode(year);
    this.assertCycles(dto.typeEtablissement, cycles, pays);
    return {
      nom,
      ville,
      pays,
      locale: countryProfile.locale,
      timeZone: countryProfile.timeZone,
      devise: countryProfile.devise,
      cycles: [...cycles],
      typeEtablissement: dto.typeEtablissement,
      typeGestion: dto.typeGestion ?? 'prive_laic',
      adminEmail: dto.adminEmail.trim().toLowerCase(),
      adminCompteActif: false,
      statut: 'trial' as const,
      anneeScolaireActive: year,
      anneesScolaires: [this.defaultAnneeScolaire(year, 'active')],
      calendarNeedsValidation: true,
    };
  }

  /** Une seule validation MongoDB pour l’école et toutes ses ressources internes. */
  async create(dto: CreateSchoolDto): Promise<SchoolDocument> {
    const {
      adminPassword,
      adminNom,
      adminPrenom,
      creationKey,
      anneeScolaire,
      initialClasses = [],
      trialDays = 30,
      reporterInvitation = false,
      ...ecoleFields
    } = dto;
    if (reporterInvitation && adminPassword)
      throw new BadRequestException('Un compte immédiat ne peut pas différer son invitation.');
    const cycles = dto.cycles ?? cyclesForSchool(dto.typeEtablissement);
    const year = anneeScolaire ?? currentSchoolYear();
    const profile = this.initialProfile(dto, year, cycles);
    const { adminEmail, pays } = profile;
    const countryProfile = countryProfileFor(pays);
    if (pays !== 'CI') {
      delete ecoleFields.codeEtablissementMinisteriel;
      delete ecoleFields.codeStatmen;
      delete ecoleFields.numeroAgrement;
    }
    if (pays === 'ML')
      validerReferentielMl(
        cycles,
        initialClasses.map((classe) => classe.niveau),
      );
    if (pays !== 'CI' && pays !== 'ML' && initialClasses.length)
      throw new BadRequestException(
        'Les classes initiales nécessitent la validation du référentiel de niveaux de ce pays.',
      );
    const whatsappNumero = normaliserWhatsAppEcole(dto.whatsappNumero, pays);
    if (
      pays !== 'CI' &&
      (dto.ieppId || dto.drenaId || dto.codeIepp || dto.regionDrena)
    )
      throw new BadRequestException(
        'Le rattachement DRENA et IEPP est réservé au profil ivoirien.',
      );
    const cpEnDeuxAns =
      dto.cpEnDeuxAns ??
      initialClasses.some(
        (c) => c.niveau === NiveauSection.CP1 || c.niveau === NiveauSection.CP2,
      );
    for (const classe of initialClasses) {
      if (!classe.nom.trim())
        throw new BadRequestException('Nom de classe obligatoire');
      if (pays !== 'ML' && !cycles.includes(NIVEAU_TO_CYCLE[classe.niveau]))
        throw new BadRequestException('Classe hors des cycles sélectionnés');
      if (pays !== 'ML' && !niveauCompatibleCP(classe.niveau, cpEnDeuxAns))
        throw new BadRequestException(
          'Classe incompatible avec le parcours de CP choisi.',
        );
      verifierSerie(classe.niveau, classe.serie);
    }
    if (
      new Set(initialClasses.map((c) => c.nom.trim().toLowerCase())).size !==
      initialClasses.length
    )
      throw new BadRequestException('Noms de classes dupliqués');
    if (adminPassword && Buffer.byteLength(adminPassword) > 72)
      throw new BadRequestException(
        'Le mot de passe doit comporter au plus 72 octets.',
      );
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify(
          {
            ...ecoleFields,
            ...profile,
            cycles,
            trialDays,
            initialClasses,
            cpEnDeuxAns,
            adminNom,
            adminPrenom,
            compteImmediat: !!adminPassword,
            ...(reporterInvitation ? { reporterInvitation } : {}),
          },
          (_key, value) =>
            value && typeof value === 'object' && !Array.isArray(value)
              ? Object.fromEntries(
                  Object.keys(value)
                    .sort()
                    .map((k) => [k, value[k]]),
                )
              : value,
        ),
      )
      .digest('hex');
    const retrouver = async () => {
      if (!creationKey) return null;
      const existing = await this.schoolModel
        .findOne({ creationKey })
        .select('+creationFingerprint');
      if (!existing) return null;
      if (existing.creationFingerprint !== fingerprint)
        throw new ConflictException(
          'Clé de création utilisée pour une autre demande.',
        );
      const id = existing._id.toString();
      return existing.provisioningStatus === 'ready'
        ? this.findById(id)
        : this.resumeProvisioning(id);
    };
    const precedente = await retrouver();
    if (precedente) return precedente;
    if (dto.ieppId) {
      const territory = await this.referentiel.resoudreRattachement(dto.ieppId);
      if (dto.drenaId && dto.drenaId !== territory.drenaId)
        throw new BadRequestException('IEPP et DRENA incompatibles');
      Object.assign(ecoleFields, territory, { ieppId: dto.ieppId });
    } else if (dto.drenaId) {
      Object.assign(
        ecoleFields,
        await this.referentiel.resoudreDrena(dto.drenaId),
      );
    }
    const themeConfig = this.normalizeThemeConfiguration(
      ecoleFields.theme,
      ecoleFields.allowedThemePresets,
    );
    const passwordHash = adminPassword
      ? await hash(adminPassword, SALT_ROUNDS)
      : null;
    const donnees = {
      ...ecoleFields,
      ...themeConfig,
      ...this.geolocationFields(
        dto.latitude,
        dto.longitude,
        'saisie_enrolement',
      ),
      ...profile,
      cpEnDeuxAns,
      creationKey: creationKey ?? undefined,
      creationFingerprint: fingerprint,
      provisioningStatus: 'ready' as const,
      countryProfileVersion: countryProfile?.version ?? null,
      whatsappNumero,
      initialClasses,
      trialEndsAt: new Date(Date.now() + trialDays * 86_400_000),
      adminCompteActif: !!passwordHash,
      invitationStatus: passwordHash ? null : reporterInvitation ? ('deferred' as const) : ('pending' as const),
    };
    let id: string;
    for (let tentative = 0; ; tentative++) {
      const slug = await this.genererSlugUnique(profile.nom);
      try {
        id = await this.schoolModel.db.transaction(async (session) => {
          const [ecole] = await this.schoolModel.create(
            [{ ...donnees, slug }],
            { session },
          );
          const ecoleId = ecole._id.toString();
          if (passwordHash)
            await this.creerCompteDirection(
              session,
              ecoleId,
              adminEmail,
              passwordHash,
              adminNom,
              adminPrenom,
            );
          await this.initialiserRessources(ecole, session);
          return ecoleId;
        });
        break;
      } catch (error) {
        const { code, keyPattern } = error as {
          code?: number;
          keyPattern?: Record<string, number>;
        };
        if (code === 20)
          throw new ServiceUnavailableException(
            'Création indisponible. MongoDB doit accepter les transactions.',
          );
        if (code !== 11000) throw error;
        // Deux requêtes concurrentes peuvent avoir passé la première lecture.
        const existante = await retrouver();
        if (existante) return existante;
        if (keyPattern?.slug && tentative < 3) continue;
        throw conflitIdentifiant(error);
      }
    }
    // Le statut pending est durable. Le cron reprend même après un arrêt du processus.
    if (!passwordHash && !reporterInvitation) {
      try {
        await this.deliverInvitation(id);
      } catch {
        this.logger.warn(`Invitation à reprendre pour l’établissement ${id}.`);
      }
    }
    return this.findById(id);
  }

  private async creerCompteDirection(
    session: ClientSession,
    ecoleId: string,
    email: string,
    passwordHash: string,
    nom?: string,
    prenom?: string,
    role: Role.ADMIN | Role.DIRECTEUR = Role.ADMIN,
  ) {
    await this.userModel.create(
      [
        {
          email,
          passwordHash,
          roles: [role],
          ecoleId,
          nom: nom ?? null,
          prenom: prenom ?? null,
          mfaSecret: null,
          mustChangePassword: role === Role.ADMIN,
        },
      ],
      { session },
    );
  }

  private async initialiserRessources(
    school: SchoolDocument,
    session: ClientSession,
  ) {
    if (school.pays === 'CI')
      await this.programmes.bootstrap(
        school._id.toString(),
        {
          cycles: school.cycles as CycleScolaire[],
        },
        session,
      );
    for (const classe of school.initialClasses ?? []) {
      const filtre = {
        ecoleId: school._id,
        nom: classe.nom.trim(),
        anneeScol: school.anneeScolaireActive,
      };
      await this.sectionModel.updateOne(
        filtre,
        {
          $setOnInsert: {
            ...filtre,
            niveau: classe.niveau,
            serie: classe.serie ?? null,
            capacite: classe.capacite,
            active: true,
          },
        },
        { upsert: true, session, runValidators: true },
      );
    }
  }

  async resumeProvisioning(id: string): Promise<SchoolDocument> {
    const school = await this.schoolModel.findOneAndUpdate(
      {
        _id: id,
        $or: [
          { provisioningLeaseUntil: null },
          { provisioningLeaseUntil: { $lte: new Date() } },
        ],
      },
      { $set: { provisioningLeaseUntil: new Date(Date.now() + 120_000) } },
    );
    if (!school)
      throw new ConflictException(
        'Préparation déjà en cours ou école introuvable',
      );
    try {
      if (school.provisioningStatus !== 'ready') {
        if (!school.cycles?.length)
          school.cycles = cyclesForSchool(school.typeEtablissement);
        if (!school.anneeScolaireActive) {
          school.anneeScolaireActive = currentSchoolYear();
          school.anneesScolaires = [
            this.defaultAnneeScolaire(school.anneeScolaireActive, 'active'),
          ];
        }
        await this.schoolModel.updateOne(
          { _id: id },
          {
            $set: {
              cycles: school.cycles,
              anneeScolaireActive: school.anneeScolaireActive,
              anneesScolaires: school.anneesScolaires,
              countryProfileVersion:
                countryProfileFor(school.pays)?.version ?? null,
            },
          },
        );
        const existingAdmin = await this.userModel.findOne({
          email: school.adminEmail,
          ecoleId: id,
        });
        if (existingAdmin)
          await this.schoolModel.updateOne(
            { _id: id },
            { $set: { adminCompteActif: true, invitationStatus: null } },
          );
        await this.schoolModel.db.transaction(async (session) => {
          await this.initialiserRessources(school, session);
          await this.schoolModel.updateOne(
            { _id: school._id },
            { $set: { provisioningStatus: 'ready', provisioningError: null } },
            { session },
          );
        });
      }
    } catch {
      await this.schoolModel.updateOne(
        { _id: school._id },
        {
          $set: {
            provisioningStatus: 'failed',
            provisioningError:
              'Initialisation interrompue ; réessayez la préparation.',
          },
        },
      );
    } finally {
      await this.schoolModel.updateOne(
        { _id: school._id },
        { $set: { provisioningLeaseUntil: null } },
      );
    }
    await this.deliverInvitation(id);
    return this.findById(id);
  }

  async deliverInvitation(id: string): Promise<void> {
    const leaseUntil = new Date(Date.now() + 120_000);
    const school = await this.schoolModel
      .findOneAndUpdate(
        {
          _id: id,
          provisioningStatus: { $in: ['ready', null] },
          adminCompteActif: false,
          invitationStatus: { $in: ['pending', 'failed'] },
          $or: [
            { invitationLeaseUntil: null },
            { invitationLeaseUntil: { $lte: new Date() } },
          ],
        },
        {
          $set: {
            invitationLeaseUntil: leaseUntil,
            invitationLastAttempt: new Date(),
          },
        },
      )
      .select('+setupToken');
    if (!school) return;
    // Un envoi tardif ne peut modifier ni un compte activé ni un envoi plus récent.
    const claim = {
      _id: id,
      adminEmail: school.adminEmail,
      adminCompteActif: false,
      invitationLeaseUntil: leaseUntil,
    };
    try {
      const expiresAt = school.setupTokenExpiresAt;
      const reuse = school.setupToken && expiresAt && expiresAt > new Date();
      const token = reuse ? school.setupToken! : randomUUID();
      const saved = await this.schoolModel.updateOne(claim, {
        $set: {
          setupToken: token,
          setupTokenExpiresAt: reuse
            ? expiresAt
            : new Date(Date.now() + SETUP_TOKEN_TTL_MS),
        },
      });
      if (!saved.matchedCount) return;
      await this.mailService.sendSetupInvitation({
        to: school.adminEmail,
        nomEcole: school.nom,
        setupToken: token,
        typeEtablissement: school.typeEtablissement,
        strict: true,
      });
      await this.schoolModel.updateOne(claim, {
        $set: { invitationStatus: 'sent' },
      });
    } catch {
      await this.schoolModel.updateOne(claim, {
        $set: { invitationStatus: 'failed' },
      });
    } finally {
      await this.schoolModel.updateOne(claim, {
        $set: { invitationLeaseUntil: null },
      });
    }
  }

  @Cron('*/5 * * * *', { timeZone: 'Africa/Abidjan' })
  async retryPendingInvitations(): Promise<void> {
    const pending = await this.schoolModel
      .find({
        provisioningStatus: { $in: ['ready', null] },
        adminCompteActif: false,
        invitationStatus: { $in: ['pending', 'failed'] },
        $or: [
          { invitationLastAttempt: null },
          {
            invitationLastAttempt: { $lte: new Date(Date.now() - 15 * 60_000) },
          },
        ],
      })
      .select('_id')
      .limit(50)
      .lean()
      .exec();
    for (const school of pending)
      await this.deliverInvitation(school._id.toString());
  }

  // ── Finalisation du compte directeur ────────────────────────────────────
  async setup(
    token: string,
    dto: SetupSchoolDto,
  ): Promise<{ message: string }> {
    const school = await this.schoolModel.findOne({ setupToken: token });

    if (!school) {
      throw new BadRequestException(
        "Lien d'activation invalide ou déjà utilisé",
      );
    }
    if (school.setupTokenExpiresAt && school.setupTokenExpiresAt < new Date()) {
      throw new BadRequestException(
        "Lien d'activation expiré. Contactez le support.",
      );
    }
    if (school.adminCompteActif) {
      throw new BadRequestException('Ce compte a déjà été activé');
    }

    const existingUser = await this.userModel.findOne({
      email: school.adminEmail,
      ecoleId: school._id.toString(),
    });
    if (existingUser)
      throw new ConflictException('Un compte existe déjà pour cet email');

    const passwordHash = await hash(dto.password, SALT_ROUNDS);

    await this.schoolModel.db.transaction(async (session) => {
      const activation = await this.schoolModel.updateOne(
        {
          _id: school._id,
          adminEmail: school.adminEmail,
          setupToken: token,
          adminCompteActif: false,
          setupTokenExpiresAt: { $gt: new Date() },
          provisioningStatus: { $in: ['ready', null] },
        },
        {
          $set: {
            setupToken: null,
            setupTokenExpiresAt: null,
            adminCompteActif: true,
            invitationLeaseUntil: null,
            invitationStatus: null,
          },
        },
        { session },
      );
      if (!activation.matchedCount)
        throw new BadRequestException(
          'Lien d’activation expiré ou déjà utilisé.',
        );
      await this.creerCompteDirection(
        session,
        school._id.toString(),
        school.adminEmail,
        passwordHash,
        dto.nom,
        dto.prenom,
        Role.DIRECTEUR,
      );
    });
    try {
      await this.mailService.sendWelcome({
        to: school.adminEmail,
        prenom: dto.prenom,
        nomEcole: school.nom,
      });
    } catch {
      this.logger.warn(
        `Confirmation d’activation non envoyée pour ${school._id}.`,
      );
    }

    return {
      message:
        'Compte activé avec succès. Vous pouvez maintenant vous connecter.',
    };
  }

  // ── Lecture ──────────────────────────────────────────────────────────────
  async findAll(): Promise<SchoolDocument[]> {
    return this.schoolModel.find().sort({ createdAt: -1 }).lean().exec();
  }

  /**
   * Rejette proprement un identifiant qui n'est pas un ObjectId Mongo valide.
   * Les portails non rattachés à une école (ex. national « mena-national »)
   * transmettent un identifiant logique : on renvoie 404 plutôt que de laisser
   * Mongoose lever un CastError non géré (500).
   */
  private ensureValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Établissement introuvable');
    }
  }

  async findById(id: string): Promise<SchoolDocument> {
    this.ensureValidObjectId(id);
    const school = await this.schoolModel.findById(id).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return this.enrichSchool(school);
  }

  async findByEcoleId(ecoleId: string): Promise<SchoolDocument> {
    return this.findById(ecoleId);
  }

  /**
   * Profil « léger » de l'établissement, sans champs sensibles
   * (adminEmail, coordonnées du directeur, géolocalisation…) — destiné à
   * tout utilisateur authentifié du tenant (parent, enseignant…), là où
   * `mon-ecole` reste réservé à DIRECTEUR/ADMIN.
   */
  async getProfilLeger(ecoleId: string) {
    const school = await this.schoolModel
      .findById(ecoleId)
      .select(
        'nom ville pays telephone adresse quartier commune logoMinioPath logoCatalogue theme allowedThemePresets anneeScolaireActive anneesScolaires regionDrena numeroAgrement directeurNom planningActif pointageActif',
      )
      .lean()
      .exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    const enriched = await this.enrichSchool(school);
    return {
      _id: enriched._id,
      planningActif: school.planningActif !== false,
      pointageActif: school.pointageActif !== false,
      nom: enriched.nom,
      ville: enriched.ville,
      pays: enriched.pays,
      telephone: enriched.telephone ?? null,
      adresse: enriched.adresse ?? null,
      quartier: enriched.quartier ?? null,
      commune: enriched.commune ?? null,
      logoUrl: enriched.logoUrl ?? null,
      anneeScolaireActive: enriched.anneeScolaireActive ?? null,
      anneesScolaires: enriched.anneesScolaires ?? [],
      regionDrena: enriched.regionDrena ?? null,
      numeroAgrement: enriched.numeroAgrement ?? null,
      directeurNom: enriched.directeurNom ?? null,
      theme: enriched.theme ?? null,
      allowedThemePresets: this.normalizeAllowedThemePresets(
        enriched.allowedThemePresets,
        String(enriched._id),
      ),
    };
  }

  async getAnneesScolaires(ecoleId: string) {
    const school = await this.schoolModel.findById(ecoleId).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return this.resolveAnneesScolaires(school);
  }

  async updateAnneesScolaires(ecoleId: string, dto: UpdateAnneesScolairesDto) {
    const normalized = this.normalizeAnneesScolaires(
      dto.anneesScolaires,
      dto.anneeScolaireActive,
    );
    const school = await this.schoolModel
      .findByIdAndUpdate(
        ecoleId,
        {
          $set: {
            anneeScolaireActive: normalized.anneeScolaireActive,
            anneesScolaires: normalized.anneesScolaires,
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return this.resolveAnneesScolaires(school);
  }

  // ── Protocole de clôture d'année scolaire (RG-EDU-03 → RG-EDU-06) ────────
  /**
   * Vérifie qu'une année scolaire peut être clôturée SANS rien modifier.
   * Appelée par l'orchestrateur de clôture AVANT de toucher aux données
   * métier (sections, élèves) : si la configuration est invalide, on échoue
   * proprement avant toute écriture — pas d'état intermédiaire incohérent.
   */
  async assertAnneeCloturable(
    ecoleId: string,
    anneeScol: string,
  ): Promise<void> {
    this.assertSchoolYearCode(anneeScol);
    const config = await this.getAnneesScolaires(ecoleId);
    if (config.anneeScolaireActive !== anneeScol) {
      throw new BadRequestException(
        `Seule l'année scolaire active (${config.anneeScolaireActive}) peut être clôturée.`,
      );
    }
    const annee = config.anneesScolaires.find((a) => a.code === anneeScol);
    if (annee && (annee.statut === 'cloturee' || annee.statut === 'archivee')) {
      throw new BadRequestException(
        `L'année ${anneeScol} est déjà ${annee.statut === 'cloturee' ? 'clôturée' : 'archivée'}.`,
      );
    }
  }

  /**
   * Bascule de configuration après clôture des données métier :
   *  1. les années précédemment `cloturee` passent en `archivee` (une seule
   *     année reste consultable en statut clôturé — protocole d'archivage) ;
   *  2. l'année clôturée passe en `cloturee` + verrouillée (RG-EDU-06) ;
   *  3. l'année suivante (créée avec le calendrier par défaut si absente)
   *     devient `active` et déverrouillée (RG-EDU-05 : une seule active) ;
   *  4. `anneeScolaireActive` pointe sur la nouvelle année (RG-EDU-03).
   * Retourne la configuration normalisée + le code de la nouvelle année.
   */
  async basculerApresCloture(ecoleId: string, anneeCloturee: string) {
    await this.assertAnneeCloturable(ecoleId, anneeCloturee);

    const config = await this.getAnneesScolaires(ecoleId);
    const suivante = this.shiftSchoolYear(anneeCloturee, 1);
    const byCode = new Map(config.anneesScolaires.map((a) => [a.code, a]));

    for (const annee of byCode.values()) {
      if (annee.statut === 'cloturee') annee.statut = 'archivee';
    }
    const courante = byCode.get(anneeCloturee);
    if (courante) {
      courante.statut = 'cloturee';
      courante.verrouillee = true;
    }
    const prochaine =
      byCode.get(suivante) ?? this.defaultAnneeScolaire(suivante, 'active');
    prochaine.statut = 'active';
    prochaine.verrouillee = false;
    byCode.set(suivante, prochaine);

    const updated = await this.updateAnneesScolaires(ecoleId, {
      anneeScolaireActive: suivante,
      anneesScolaires: [...byCode.values()],
    });
    return { ...updated, anneeCloturee, anneeActivee: suivante };
  }

  async getPublicLoginBranding(id: string) {
    this.ensureValidObjectId(id);
    const school = await this.schoolModel.findById(id).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return this.brandingFromSchool(school);
  }

  /** Branding du portail de connexion résolu par slug (`/login/:slug`). */
  async getPublicLoginBrandingBySlug(slug: string) {
    const school = await this.schoolModel
      .findOne({ slug: slug.toLowerCase() })
      .lean()
      .exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return this.brandingFromSchool(school);
  }

  private async brandingFromSchool<T extends Record<string, any>>(school: T) {
    const enriched = await this.enrichSchool(school);
    return {
      _id: enriched._id,
      slug: (school.slug as string) ?? null,
      nom: enriched.nom,
      ville: enriched.ville,
      pays: enriched.pays,
      typeEtablissement: enriched.typeEtablissement,
      logoUrl: enriched.logoUrl ?? null,
      loginMarketingUrl: enriched.loginMarketingUrl ?? null,
      theme: enriched.theme ?? null,
      allowedThemePresets: this.normalizeAllowedThemePresets(
        school.allowedThemePresets,
        String(school._id),
      ),
    };
  }

  /**
   * Génère un slug d'URL lisible et unique à partir du nom de l'établissement
   * (ex. « EPV Les Collinettes » → « epv-les-collinettes »). En cas de collision,
   * suffixe incrémental. Écarte aussi les segments réservés par le routeur
   * (ex. une école nommée « Login ») — cf. `slug.util.ts`.
   */
  async genererSlugUnique(nom: string): Promise<string> {
    return genererSlugUniqueUtil(this.schoolModel, nom);
  }

  async getPublicManifest(id: string) {
    this.ensureValidObjectId(id);
    const school = await this.schoolModel.findById(id).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    const enriched = await this.enrichSchool(school);
    const appUrl = (process.env.APP_URL ?? 'http://localhost:4200').replace(
      /\/$/,
      '',
    );
    const iconUrl =
      enriched.logoUrl ?? `${appUrl}/assets/icons/doniso-icon-512.png`;
    const smallIconUrl =
      enriched.logoUrl ?? `${appUrl}/assets/icons/doniso-icon-192.png`;
    const schoolName = enriched.nom?.trim();
    const name = schoolName ? `DONISO — ${schoolName}` : 'DONISO';

    // URL de démarrage propre à l'établissement : c'est elle qui distingue les
    // installations lorsqu'un parent a des enfants dans PLUSIEURS écoles DONISO.
    const startUrl = `${appUrl}/login/ecole/${id}?audience=family`;

    return {
      name,
      short_name: this.shortAppName(name),
      description: schoolName
        ? `Espace famille et équipe de ${schoolName} sur DONISO.`
        : 'DONISO — La maison du savoir.',
      /**
       * Identité STABLE de l'application installée.
       *
       * En l'absence de `id`, la spécification retombe sur `start_url` : toute
       * évolution de cette URL (ajout d'un paramètre, changement de route de
       * connexion) ferait passer l'app pour une NOUVELLE application —
       * l'installation existante cesserait d'être mise à jour et une seconde
       * icône apparaîtrait sur le téléphone.
       *
       * On fige donc `id` sur la valeur que `start_url` a AUJOURD'HUI : les
       * installations déjà en place conservent leur identité (migration non
       * cassante), et `start_url` devient librement modifiable par la suite.
       * Ne jamais changer cette valeur : elle est la clé d'identité des PWA
       * déjà installées chez les familles.
       */
      id: startUrl,
      start_url: startUrl,
      scope: `${appUrl}/`,
      display: 'standalone',
      background_color:
        (school.theme as Record<string, string> | null)?.['background'] ??
        '#f8fafc',
      theme_color:
        (school.theme as Record<string, string> | null)?.['navBackground'] ??
        (school.theme as Record<string, string> | null)?.['primary'] ??
        '#0f766e',
      lang: 'fr',
      dir: 'ltr',
      categories: ['education'],
      orientation: 'portrait-primary',
      icons: [
        {
          src: smallIconUrl,
          sizes: '192x192',
          type: this.iconMimeType(smallIconUrl),
          purpose: 'any',
        },
        {
          src: iconUrl,
          sizes: '512x512',
          type: this.iconMimeType(iconUrl),
          purpose: 'maskable',
        },
      ],
      shortcuts: [
        {
          name: 'Journal de vie',
          short_name: 'Journal',
          description: 'Voir le journal de vie',
          url: `${appUrl}/journal-de-vie`,
          icons: [
            {
              src: smallIconUrl,
              sizes: '192x192',
              type: this.iconMimeType(smallIconUrl),
            },
          ],
        },
        {
          name: 'Galerie',
          short_name: 'Galerie',
          description: 'Voir les photos de l ecole',
          url: `${appUrl}/galerie`,
          icons: [
            {
              src: smallIconUrl,
              sizes: '192x192',
              type: this.iconMimeType(smallIconUrl),
            },
          ],
        },
        {
          name: 'Messages',
          short_name: 'Messages',
          description: 'Ouvrir la messagerie',
          url: `${appUrl}/messages`,
          icons: [
            {
              src: smallIconUrl,
              sizes: '192x192',
              type: this.iconMimeType(smallIconUrl),
            },
          ],
        },
      ],
      prefer_related_applications: false,
    };
  }

  async searchPublicDirectory(query: string) {
    const normalizedQuery = query.trim();
    if (normalizedQuery.length < 2) return [];

    const schools = await this.schoolModel
      .find({
        adminCompteActif: true,
        statut: { $in: ['active', 'trial'] },
        $or: [
          { nom: { $regex: normalizedQuery, $options: 'i' } },
          { ville: { $regex: normalizedQuery, $options: 'i' } },
        ],
      })
      .sort({ nom: 1, ville: 1 })
      .limit(8)
      .lean()
      .exec();

    const enriched = await Promise.all(
      schools.map((school) => this.enrichSchool(school)),
    );
    return enriched.map((school) => ({
      _id: school._id,
      nom: school.nom,
      ville: school.ville,
      typeEtablissement: school.typeEtablissement,
      logoUrl: school.logoUrl ?? null,
    }));
  }

  /**
   * Met à jour les informations descriptives de l'école par son directeur.
   * Les champs sensibles (adminEmail, statut, tokens) ne sont pas exposés
   * via le DTO et sont donc protégés naturellement.
   */
  async updateMonEcole(
    ecoleId: string,
    dto: UpdateMonEcoleDto,
  ): Promise<SchoolDocument> {
    return this.updateSchool(ecoleId, dto, false);
  }

  /**
   * Mise à jour d'un établissement par le SUPER_ADMIN.
   * Identité et compte direction sont coordonnés dans une transaction.
   * Les abonnements et l’année active restent gérés par leurs routes dédiées.
   */
  async updateById(
    ecoleId: string,
    dto: UpdateSchoolDto,
  ): Promise<SchoolDocument> {
    if (dto.slug !== undefined) {
      assertSchoolSlug(dto.slug);
      if (
        await this.schoolModel.exists({ slug: dto.slug, _id: { $ne: ecoleId } })
      )
        throw new ConflictException(
          'Ce lien est déjà utilisé par une autre école.',
        );
    }
    const {
      adminEmail,
      adminPassword,
      adminNom,
      adminPrenom,
      isDemo,
      cycles,
      ...profile
    } = dto;
    if (
      [adminEmail, adminPassword, adminNom, adminPrenom, isDemo, cycles].every(
        (v) => v === undefined,
      )
    )
      return this.updateSchool(ecoleId, profile, true);
    if (adminPassword && Buffer.byteLength(adminPassword) > 72)
      throw new BadRequestException(
        'Le mot de passe doit comporter au plus 72 octets.',
      );
    const passwordHash = adminPassword
      ? await hash(adminPassword, SALT_ROUNDS)
      : undefined;
    const session = await this.schoolModel.db.startSession();
    let result: SchoolDocument | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.schoolModel
          .findById(ecoleId)
          .session(session)
          .lean()
          .exec();
        if (!current) throw new NotFoundException('Établissement introuvable');
        const email = (adminEmail ?? current.adminEmail).trim().toLowerCase();
        if (
          (passwordHash || email !== current.adminEmail) &&
          current.invitationLeaseUntil &&
          current.invitationLeaseUntil > new Date()
        )
          throw new ConflictException(
            'Une invitation est en cours d’envoi. Réessayez la modification dans quelques instants.',
          );
        const owner = await this.userModel
          .findOne({
            email: current.adminEmail,
            ecoleId,
            roles: { $in: [Role.ADMIN, Role.DIRECTEUR] },
          })
          .session(session)
          .lean()
          .exec();
        const duplicateSchool = await this.schoolModel
          .findOne({ adminEmail: email, _id: { $ne: current._id } })
          .session(session)
          .lean()
          .exec();
        const duplicateUser = await this.userModel
          .findOne({
            email,
            ecoleId,
            ...(owner ? { _id: { $ne: owner._id } } : {}),
          })
          .session(session)
          .lean()
          .exec();
        if (duplicateSchool || duplicateUser)
          throw new ConflictException(
            'Cet email est déjà utilisé par une autre école ou un autre compte.',
          );
        if (passwordHash && owner)
          throw new ConflictException(
            'Le compte direction existe déjà. Gérez son mot de passe dans Utilisateurs.',
          );
        if (
          (adminNom !== undefined || adminPrenom !== undefined) &&
          !passwordHash
        )
          throw new BadRequestException(
            'Le nom et le prénom concernent uniquement la création du compte direction.',
          );
        const type = profile.typeEtablissement ?? current.typeEtablissement;
        const selectedCycles =
          cycles ??
          (current.cycles?.length ? current.cycles : cyclesForSchool(type));
        this.assertCycles(type, selectedCycles, current.pays);
        const excludedLevels =
          current.pays === 'ML'
            ? []
            : Object.entries(NIVEAU_TO_CYCLE)
                .filter(([, cycle]) => !selectedCycles.includes(cycle))
                .map(([level]) => level as NiveauSection);
        if (
          await this.sectionModel
            .findOne({ ecoleId: current._id, niveau: { $in: excludedLevels } })
            .session(session)
            .lean()
            .exec()
        )
          throw new BadRequestException(
            'Un cycle contient déjà des classes. Conservez-le ou gérez les classes avant de le retirer.',
          );
        const extra: Record<string, unknown> = {
          adminEmail: email,
          cycles: selectedCycles,
        };
        if (isDemo !== undefined) extra.isDemo = isDemo;
        if (passwordHash) {
          await this.creerCompteDirection(
            session,
            ecoleId,
            email,
            passwordHash,
            adminNom,
            adminPrenom,
          );
          Object.assign(extra, {
            adminCompteActif: true,
            invitationStatus: null,
            invitationLeaseUntil: null,
            setupToken: null,
            setupTokenExpiresAt: null,
          });
        } else if (owner && email !== current.adminEmail) {
          await this.userModel.updateOne(
            { _id: owner._id },
            { $set: { email } },
            { session },
          );
        } else if (!owner && email !== current.adminEmail) {
          // Un ancien lien d'activation ne doit plus créer le compte de l'ancienne adresse.
          Object.assign(extra, {
            setupToken: null,
            setupTokenExpiresAt: null,
            invitationStatus: current.invitationStatus === 'deferred' ? 'deferred' : 'pending',
            invitationLeaseUntil: null,
          });
        }
        if (
          current.pays === 'CI' &&
          JSON.stringify(selectedCycles) !== JSON.stringify(current.cycles)
        )
          await this.programmes.bootstrap(
            ecoleId,
            { cycles: selectedCycles as CycleScolaire[] },
            session,
          );
        result = await this.updateSchool(
          ecoleId,
          profile,
          true,
          session,
          extra,
        );
      });
      return result!;
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw conflitIdentifiant(error);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  private async updateSchool(
    ecoleId: string,
    dto: UpdateMonEcoleDto,
    canValidateGeolocation: boolean,
    session?: ClientSession,
    extraFields: Record<string, unknown> = {},
  ): Promise<SchoolDocument> {
    assertSchoolAssetPath(dto.logoMinioPath, ecoleId, 'logo');
    assertSchoolAssetPath(
      dto.loginMarketingMinioPath,
      ecoleId,
      'login-marketing',
    );
    // Ne pousser que les clés réellement fournies — évite d'écraser un champ
    // existant avec `undefined` quand le directeur n'a modifié qu'une partie
    // du formulaire.
    const $set: Record<string, unknown> = { ...extraFields };
    if (dto.logoMinioPath !== undefined) $set.logoCatalogue = null;
    const countryFields = [
      'codeEtablissementMinisteriel',
      'codeStatmen',
      'numeroAgrement',
    ] as const;
    const needsCountryProfile =
      dto.whatsappNumero !== undefined ||
      countryFields.some((field) => dto[field] !== undefined);
    let currentCountry: string | undefined;
    if (needsCountryProfile) {
      const current = await (
        session
          ? this.schoolModel.findById(ecoleId).session(session)
          : this.schoolModel.findById(ecoleId)
      )
        .lean()
        .exec();
      if (!current) throw new NotFoundException('Établissement introuvable');
      currentCountry = (current.pays ?? 'CI').trim().toUpperCase();
      const countryProfile = countryProfileFor(currentCountry);
      if (!countryProfile)
        throw new BadRequestException(
          `Aucun profil pays n’est configuré pour ${currentCountry}.`,
        );
      if (dto.whatsappNumero !== undefined) {
        $set['whatsappNumero'] = normaliserWhatsAppEcole(
          dto.whatsappNumero,
          currentCountry,
        );
      }
    }
    for (const [k, v] of Object.entries(dto)) {
      if (
        [
          'latitude',
          'longitude',
          'statutGeolocalisation',
          'sourceGeolocalisation',
          'theme',
          'allowedThemePresets',
        ].includes(k)
      )
        continue;
      if (['mfaRequiredRoles', 'slug'].includes(k) && !canValidateGeolocation)
        continue;
      if (
        currentCountry !== undefined &&
        currentCountry !== 'CI' &&
        countryFields.includes(k as (typeof countryFields)[number])
      )
        continue;
      if (k === 'whatsappNumero') continue;
      if (v !== undefined) $set[k] = v;
    }

    if (
      dto.ieppId !== undefined ||
      dto.drenaId !== undefined ||
      dto.codeIepp !== undefined ||
      dto.regionDrena !== undefined
    ) {
      if (
        (dto.ieppId !== undefined || dto.drenaId !== undefined) &&
        !canValidateGeolocation
      )
        throw new BadRequestException(
          'Le rattachement au référentiel est géré depuis la supervision.',
        );
      const current = await (
        session
          ? this.schoolModel.findById(ecoleId).session(session)
          : this.schoolModel.findById(ecoleId)
      )
        .lean()
        .exec();
      if (!current) throw new NotFoundException('Établissement introuvable');
      const ieppId =
        dto.ieppId !== undefined
          ? dto.ieppId
          : dto.drenaId && dto.drenaId !== current.drenaId
            ? null
            : current.ieppId;
      if (ieppId) {
        const territory = await this.referentiel.resoudreRattachement(ieppId);
        if (dto.drenaId && dto.drenaId !== territory.drenaId)
          throw new BadRequestException('IEPP et DRENA incompatibles');
        Object.assign($set, territory, { ieppId });
      } else if (dto.drenaId !== undefined ? dto.drenaId : current.drenaId) {
        Object.assign(
          $set,
          await this.referentiel.resoudreDrena(
            (dto.drenaId !== undefined ? dto.drenaId : current.drenaId)!,
          ),
          { ieppId: null, codeIepp: null },
        );
      } else if (dto.ieppId !== undefined || dto.drenaId !== undefined) {
        Object.assign($set, {
          ieppId: null,
          drenaId: null,
          codeIepp: null,
          regionDrena: null,
        });
      }
    }

    if (dto.allowedThemePresets !== undefined && !canValidateGeolocation) {
      throw new BadRequestException(
        'Les styles activés sont gérés par la supervision.',
      );
    }
    if (dto.theme !== undefined || dto.allowedThemePresets !== undefined) {
      const current = await (
        session
          ? this.schoolModel.findById(ecoleId).session(session)
          : this.schoolModel.findById(ecoleId)
      )
        .lean()
        .exec();
      if (!current) throw new NotFoundException('Établissement introuvable');
      Object.assign(
        $set,
        this.normalizeThemeConfiguration(
          dto.theme === undefined
            ? (current.theme as SchoolThemeConfig | null | undefined)
            : dto.theme,
          dto.allowedThemePresets ??
            (current.allowedThemePresets as SchoolThemePreset[] | undefined),
          ecoleId,
        ),
      );
    }

    const geolocation = this.geolocationFields(
      dto.latitude,
      dto.longitude,
      dto.sourceGeolocalisation ??
        (canValidateGeolocation ? 'saisie_supervision' : 'saisie_ecole'),
    );
    Object.assign($set, geolocation);

    if (canValidateGeolocation) {
      if (dto.statutGeolocalisation !== undefined)
        $set['statutGeolocalisation'] = dto.statutGeolocalisation;
      if (dto.sourceGeolocalisation !== undefined)
        $set['sourceGeolocalisation'] = dto.sourceGeolocalisation;
    }

    if (Object.keys($set).length === 0) {
      return this.findByEcoleId(ecoleId);
    }
    try {
      const school = await this.schoolModel
        .findByIdAndUpdate(
          ecoleId,
          { $set },
          {
            returnDocument: 'after',
            ...(session ? { session, runValidators: true } : {}),
          },
        )
        .lean()
        .exec();
      if (!school) throw new NotFoundException('Établissement introuvable');
      return this.enrichSchool(school);
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException(
          (error as { keyPattern?: Record<string, number> }).keyPattern
            ?.codeEtablissementMinisteriel
            ? 'Ce code ministériel est déjà attribué à une école de ce pays.'
            : 'Ce lien est déjà utilisé par une autre école.',
        );
      throw error;
    }
  }

  private geolocationFields(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
    source: string,
  ): Record<string, unknown> {
    if (latitude === undefined && longitude === undefined) return {};
    if (latitude === null && longitude === null)
      return {
        latitude: null,
        longitude: null,
        statutGeolocalisation: 'non_renseignee',
        sourceGeolocalisation: '',
      };
    if (latitude == null || longitude == null) {
      throw new BadRequestException(
        'La latitude et la longitude doivent être renseignées ensemble.',
      );
    }
    return {
      latitude,
      longitude,
      statutGeolocalisation: 'a_valider',
      sourceGeolocalisation: source,
    };
  }

  private normalizeThemeConfiguration(
    theme: SchoolThemeConfig | null | undefined,
    allowedThemePresets: SchoolThemePreset[] | undefined,
    schoolId?: string,
  ): {
    theme: SchoolThemeConfig;
    allowedThemePresets: SchoolThemePreset[];
  } {
    const allowed = this.normalizeAllowedThemePresets(
      allowedThemePresets,
      schoolId,
    );
    const requestedTheme = theme ?? { preset: 'standard-doniso' as const };
    const preset = requestedTheme.preset ?? 'standard-doniso';
    if (!allowed.includes(preset)) {
      throw new BadRequestException(
        'Le style par défaut doit faire partie des styles activés pour cette école.',
      );
    }
    return {
      theme: {
        ...Object.fromEntries(
          Object.entries(requestedTheme).filter(
            ([key, value]) =>
              key === 'preset' ||
              (THEME_COLOR_KEYS.has(key) &&
                typeof value === 'string' &&
                /^#[0-9a-f]{6}$/i.test(value)),
          ),
        ),
        preset,
      },
      allowedThemePresets: allowed,
    };
  }

  private normalizeAllowedThemePresets(
    value: unknown,
    schoolId?: string,
  ): SchoolThemePreset[] {
    const input = Array.isArray(value) ? value : DEFAULT_ALLOWED_THEME_PRESETS;
    const allowed = input.filter((preset): preset is SchoolThemePreset =>
      SCHOOL_THEME_PRESETS.includes(preset as SchoolThemePreset),
    );
    const owned = privateThemesForSchool(schoolId);
    const unique = [...new Set([...allowed, ...owned])];
    if (unique.length === 0) {
      throw new BadRequestException('Au moins un style doit rester activé.');
    }
    return unique;
  }

  private resolveAnneesScolaires<T extends Record<string, any>>(
    school: T,
  ): {
    anneeScolaireActive: string;
    anneesScolaires: AnneeScolaireConfig[];
  } {
    const configured = Array.isArray(school['anneesScolaires'])
      ? (school['anneesScolaires'] as AnneeScolaireConfig[])
      : [];
    if (configured.length > 0) {
      return this.normalizeAnneesScolaires(
        configured,
        (school['anneeScolaireActive'] as string | null) ?? undefined,
      );
    }
    const active = currentSchoolYear();
    return {
      anneeScolaireActive: active,
      anneesScolaires: [
        this.defaultAnneeScolaire(active, 'active'),
        this.defaultAnneeScolaire(
          this.shiftSchoolYear(active, 1),
          'preparation',
        ),
        this.defaultAnneeScolaire(this.shiftSchoolYear(active, -1), 'archivee'),
      ].sort((a, b) => b.code.localeCompare(a.code)),
    };
  }

  private normalizeAnneesScolaires(
    input: AnneeScolaireConfig[],
    requestedActive?: string,
  ): { anneeScolaireActive: string; anneesScolaires: AnneeScolaireConfig[] } {
    const byCode = new Map<string, AnneeScolaireConfig>();
    for (const item of input) {
      this.assertSchoolYearCode(item.code);
      this.assertDateOrder(item.dateDebut, item.dateFin, item.code);
      const normalized: AnneeScolaireConfig = {
        code: item.code,
        statut: item.statut,
        dateDebut: item.dateDebut,
        dateFin: item.dateFin,
        verrouillee:
          item.statut === 'cloturee' || item.statut === 'archivee'
            ? true
            : !!item.verrouillee,
        periodes: (item.periodes ?? []).map((periode) => {
          this.assertDateOrder(periode.dateDebut, periode.dateFin, item.code);
          return {
            code: periode.code.trim(),
            libelle: periode.libelle.trim(),
            dateDebut: periode.dateDebut,
            dateFin: periode.dateFin,
          };
        }),
      };
      byCode.set(normalized.code, normalized);
    }
    if (byCode.size === 0) {
      throw new BadRequestException('Au moins une année scolaire est requise.');
    }

    const activeCode =
      requestedActive ??
      [...byCode.values()].find((a) => a.statut === 'active')?.code;
    if (!activeCode) {
      throw new BadRequestException('Une année scolaire active est requise.');
    }
    if (!byCode.has(activeCode)) {
      throw new BadRequestException(
        "L'année scolaire active doit exister dans la liste.",
      );
    }

    const anneesScolaires = [...byCode.values()]
      .map((annee): AnneeScolaireConfig => {
        const statut: AnneeScolaireConfig['statut'] =
          annee.code === activeCode
            ? 'active'
            : annee.statut === 'active'
              ? 'preparation'
              : annee.statut;
        return {
          ...annee,
          statut,
          verrouillee:
            annee.code === activeCode
              ? false
              : annee.statut === 'cloturee' || annee.statut === 'archivee'
                ? true
                : annee.verrouillee,
        };
      })
      .sort((a, b) => b.code.localeCompare(a.code));

    return { anneeScolaireActive: activeCode, anneesScolaires };
  }

  private defaultAnneeScolaire(
    code: string,
    statut: AnneeScolaireConfig['statut'],
  ): AnneeScolaireConfig {
    const [start, end] = code.split('-').map(Number);
    return {
      code,
      statut,
      dateDebut: `${start}-09-01`,
      dateFin: `${end}-07-31`,
      verrouillee: statut === 'cloturee' || statut === 'archivee',
      periodes: [
        {
          code: 'T1',
          libelle: 'Trimestre 1',
          dateDebut: `${start}-09-01`,
          dateFin: `${start}-12-31`,
        },
        {
          code: 'T2',
          libelle: 'Trimestre 2',
          dateDebut: `${end}-01-01`,
          dateFin: `${end}-03-31`,
        },
        {
          code: 'T3',
          libelle: 'Trimestre 3',
          dateDebut: `${end}-04-01`,
          dateFin: `${end}-07-31`,
        },
      ],
    };
  }

  private shiftSchoolYear(code: string, delta: number): string {
    const [start, end] = code.split('-').map(Number);
    return `${start + delta}-${end + delta}`;
  }

  private assertCycles(
    type: CreateSchoolDto['typeEtablissement'],
    cycles: readonly string[],
    pays = 'CI',
  ): void {
    if (pays === 'ML') {
      validerReferentielMl(cycles, []);
      return;
    }
    const allowed: readonly string[] = cyclesForSchool(type);
    if (!cycles.length || cycles.some((cycle) => !allowed.includes(cycle)))
      throw new BadRequestException(
        'Cycle incompatible avec le type d’établissement',
      );
  }

  private assertSchoolYearCode(code: string): void {
    const match = ANNEE_SCOLAIRE_RE.exec(code);
    if (!match || Number(match[2]) !== Number(match[1]) + 1) {
      throw new BadRequestException(
        `Année scolaire invalide "${code}". Format attendu : 2026-2027.`,
      );
    }
  }

  private assertDateOrder(
    dateDebut: string,
    dateFin: string,
    label: string,
  ): void {
    if (new Date(dateDebut).getTime() > new Date(dateFin).getTime()) {
      throw new BadRequestException(
        `Dates incohérentes pour ${label} : début après fin.`,
      );
    }
  }

  async uploadBrandingAsset(
    ecoleId: string,
    kind: 'logo' | 'login-marketing',
    file: Express.Multer.File,
  ) {
    const school = await this.schoolModel.findById(ecoleId).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath =
      kind === 'logo'
        ? `schools/${ecoleId}/branding/logo.${randomUUID()}.${ext}`
        : `schools/${ecoleId}/branding/login-visual.${randomUUID()}.${ext}`;
    const field = kind === 'logo' ? 'logoMinioPath' : 'loginMarketingMinioPath';
    const uploadedPath = await this.uploadService.uploadFile(
      objectPath,
      file.buffer,
      file.mimetype,
    );

    const updated = await this.schoolModel
      .findByIdAndUpdate(
        ecoleId,
        { $set: { [field]: uploadedPath } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Établissement introuvable');
    const url = await this.uploadService
      .getSignedUrl(uploadedPath)
      .catch(() => null);
    return {
      field,
      path: uploadedPath,
      url,
      school: await this.enrichSchool(updated),
    };
  }

  // ── Gestion du statut ────────────────────────────────────────────────────
  async updateStatut(id: string, statut: StatutEcole): Promise<SchoolDocument> {
    const school = await this.schoolModel
      .findByIdAndUpdate(
        id,
        {
          statut,
          suspensionReason: statut === 'suspended' ? 'manual' : null,
          suspensionNote: null,
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return school;
  }

  async activate(id: string): Promise<SchoolDocument> {
    const existing = await this.findById(id);
    if (existing.archivedAt)
      throw new BadRequestException('Restaurez d’abord cette école archivée.');
    return this.updateStatut(id, 'active');
  }

  async suspend(id: string): Promise<SchoolDocument> {
    return this.updateStatut(id, 'suspended');
  }

  /** Lease MongoDB inter-processus ; aucune opération commerciale concurrente par école. */
  async archive(id: string, restore = false): Promise<SchoolDocument> {
    const school = await this.schoolModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            archivedAt: restore ? null : new Date(),
            statut: 'suspended',
            suspensionReason: 'manual',
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return school;
  }

  async deletePermanently(
    id: string,
    confirmationName: unknown,
  ): Promise<{
    schoolName: string;
    documentsDeleted: number;
    filesDeleted: number;
  }> {
    if (!/^[a-f\d]{24}$/i.test(id))
      throw new NotFoundException('Établissement introuvable');
    const objectId = new Types.ObjectId(id);
    const schoolId = objectId.toString();
    const database = this.schoolModel.db.db;
    if (!database)
      throw new ServiceUnavailableException(
        'Base de données indisponible. Réessayez ultérieurement.',
      );

    return this.withCommercialLock(schoolId, async () => {
      const school = await this.schoolModel.findById(objectId).lean().exec();
      if (!school) throw new NotFoundException('Établissement introuvable');
      if (!school.archivedAt)
        throw new BadRequestException(
          'Archivez cette école avant de la supprimer définitivement.',
        );
      if (
        typeof confirmationName !== 'string' ||
        confirmationName !== school.nom
      )
        throw new BadRequestException(
          'Le nom saisi ne correspond pas exactement à cette école.',
        );

      const tenantFilter = {
        $or: [
          { ecoleId: objectId },
          { ecoleId: schoolId },
          { schoolId: objectId },
          { schoolId },
        ],
      };
      const dossiers = await database
        .collection('dossiers_scolarite')
        .find(tenantFilter, { projection: { _id: 1 } })
        .toArray();
      const receiptPrefixes = dossiers.map(
        (dossier) => `justificatifs-versement/${String(dossier._id)}/`,
      );

      const filesDeleted = await this.uploadService.deleteSchoolObjects(
        schoolId,
        receiptPrefixes,
      );

      const collections = await database.listCollections().toArray();
      let documentsDeleted = 0;
      for (const { name } of collections) {
        if (
          name === 'admin_audit' ||
          name === this.schoolModel.collection.name ||
          name.startsWith('system.')
        )
          continue;

        const filter: Record<string, unknown> = { ...tenantFilter };
        if (name === 'counters') {
          filter.$or = [
            ...tenantFilter.$or,
            { _id: { $regex: `(^|:)${objectId.toString()}(:|$)` } },
          ];
        }
        const result = await database.collection(name).deleteMany(filter);
        documentsDeleted += result.deletedCount;
      }

      const schoolResult = await database
        .collection(this.schoolModel.collection.name)
        .deleteOne({ _id: objectId });
      if (schoolResult.deletedCount !== 1)
        throw new ConflictException(
          'La suppression est incomplète. Relancez-la depuis la supervision.',
        );

      return {
        schoolName: school.nom,
        documentsDeleted: documentsDeleted + schoolResult.deletedCount,
        filesDeleted,
      };
    });
  }

  async withCommercialLock<T>(
    id: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const lease = randomUUID();
    const now = new Date();
    const school = await this.schoolModel.findOneAndUpdate(
      {
        _id: id,
        $or: [
          { commercialLeaseUntil: null },
          { commercialLeaseUntil: { $lte: now } },
        ],
      },
      {
        $set: {
          commercialLease: lease,
          commercialLeaseUntil: new Date(now.getTime() + 120_000),
        },
      },
    );
    if (!school)
      throw new ConflictException(
        'Opération en cours pour cette école. Réessayez.',
      );
    try {
      return await operation();
    } finally {
      await this.schoolModel.updateOne(
        { _id: id, commercialLease: lease },
        {
          $set: { commercialLease: null, commercialLeaseUntil: null },
        },
      );
    }
  }

  async findEndedTrials(): Promise<SchoolDocument[]> {
    return this.schoolModel
      .find({
        statut: 'trial',
        trialEndsAt: { $lte: new Date() },
        adminCompteActif: true,
      })
      .select('_id')
      .lean()
      .exec();
  }

  async suspendForBilling(id: string): Promise<boolean> {
    const result = await this.schoolModel.updateOne(
      { _id: id, statut: { $ne: 'suspended' } },
      {
        $set: {
          statut: 'suspended',
          suspensionReason: 'billing',
          suspensionNote: 'Couverture commerciale échue',
        },
      },
    );
    return result.modifiedCount === 1;
  }

  async activateAfterPayment(id: string): Promise<void> {
    // Une suspension historique sans motif est considérée manuelle.
    await this.schoolModel.updateOne(
      {
        _id: id,
        archivedAt: null,
        $or: [
          { statut: 'trial' },
          { statut: 'suspended', suspensionReason: 'billing' },
        ],
      },
      {
        $set: {
          statut: 'active',
          suspensionReason: null,
          suspensionNote: null,
        },
      },
    );
  }

  // ── Renvoi du lien d'activation ─────────────────────────────────────────
  async resendSetupEmail(adminEmail: unknown, supervisionId?: string): Promise<{ message: string }> {
    const response = {
      message:
        'Si un compte en attente existe pour cet email, un nouveau lien de configuration a été envoyé.',
    };
    const normalizedEmail =
      typeof adminEmail === 'string' ? adminEmail.trim().toLowerCase() : '';
    if (!normalizedEmail) return response;

    const school = await this.schoolModel.findOne({
      adminEmail: normalizedEmail,
    });
    if (!school || school.adminCompteActif) return response;
    if (supervisionId && String(school._id) !== supervisionId) return response;
    if (!supervisionId && school.invitationStatus === 'deferred') return response;

    const pending = await this.schoolModel.updateOne(
      {
        _id: school._id,
        adminEmail: normalizedEmail,
        adminCompteActif: false,
        ...(!supervisionId ? { invitationStatus: { $ne: 'deferred' } } : {}),
        provisioningStatus: { $in: ['ready', null] },
      },
      { $set: { invitationStatus: 'pending' } },
    );
    if (pending.matchedCount)
      await this.deliverInvitation(school._id.toString());
    return response;
  }

  private async enrichSchool<T extends Record<string, any>>(
    school: T,
  ): Promise<T & { logoUrl: string | null; loginMarketingUrl: string | null }> {
    const [logoUrl, loginMarketingUrl] = await Promise.all([
      school.logoMinioPath
        ? this.brandingAssetUrl(
            school.logoMinioPath,
            String(school._id),
            'logo',
          )
        : Promise.resolve(schoolLogoUrl(school.logoCatalogue)),
      school.loginMarketingMinioPath
        ? this.brandingAssetUrl(
            school.loginMarketingMinioPath,
            String(school._id),
            'login-marketing',
          )
        : Promise.resolve(null),
    ]);
    const allowedThemePresets = this.normalizeAllowedThemePresets(
      school.allowedThemePresets,
      String(school._id),
    );
    // Un ancien style désactivé ne doit pas bloquer le portail ni l'annuaire.
    const theme =
      school.theme &&
      !allowedThemePresets.includes(school.theme.preset ?? 'standard-doniso')
        ? { preset: allowedThemePresets[0] }
        : school.theme;
    return {
      ...school,
      theme: theme
        ? this.normalizeThemeConfiguration(
            theme,
            allowedThemePresets,
            String(school._id),
          ).theme
        : null,
      ...this.resolveAnneesScolaires(school),
      allowedThemePresets,
      logoUrl,
      loginMarketingUrl,
    };
  }

  private async brandingAssetUrl(
    objectPath: string,
    schoolId: string,
    kind: SchoolAssetKind,
  ): Promise<string | null> {
    // Protège aussi les documents historiques avant correction des associations.
    if (!isSchoolAssetPath(objectPath, schoolId, kind)) return null;
    try {
      if (!(await this.uploadService.objectExists(objectPath))) return null;
      return await this.uploadService.getSignedUrl(objectPath);
    } catch {
      return null;
    }
  }

  private shortAppName(name: string): string {
    const cleaned = name
      .replace(
        /\b(abidjan|maternelle|primaire|college|lycee|ecole|école)\b/gi,
        '',
      )
      .replace(/\s+/g, ' ')
      .trim();
    return (cleaned || name).slice(0, 24);
  }

  private iconMimeType(url: string): string {
    const clean = url.split('?')[0].toLowerCase();
    if (clean.endsWith('.png')) return 'image/png';
    if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
    if (clean.endsWith('.webp')) return 'image/webp';
    if (clean.endsWith('.svg')) return 'image/svg+xml';
    return 'image/png';
  }
}
