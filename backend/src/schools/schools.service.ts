import {
  PRIVATE_SCHOOL_THEMES,
  privateThemesForSchool,
} from './school-theme-catalog';
import {
  Injectable,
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
import { cyclesForSchool, CI_PROFILE_VERSION } from './country-profile';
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
import { RegisterSchoolDto } from './dto/register-school.dto';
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

@Injectable()
export class SchoolsService {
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

  // ── Admin : création directe ─────────────────────────────────────────────
  /**
   * Crée un établissement. Si `dto.adminPassword` est fourni, crée
   * également le compte de connexion ADMIN rattaché à l'école dans la
   * foulée (email = adminEmail). L'opération est best-effort cohérente :
   * si le compte ne peut être créé, l'école est supprimée pour ne pas
   * laisser d'établissement orphelin.
   */
  async create(dto: CreateSchoolDto): Promise<SchoolDocument> {
    const adminEmail = dto.adminEmail.trim().toLowerCase();
    const {
      adminPassword,
      adminNom,
      adminPrenom,
      creationKey,
      anneeScolaire,
      initialClasses = [],
      trialDays = 30,
      ...ecoleFields
    } = dto;
    const cycles = dto.cycles ?? cyclesForSchool(dto.typeEtablissement);
    const year = anneeScolaire ?? this.currentSchoolYear();
    const [start, end] = year.split('-').map(Number);
    if (!ANNEE_SCOLAIRE_RE.test(year) || end !== start + 1)
      throw new BadRequestException('Année scolaire invalide');
    const allowed = cyclesForSchool(dto.typeEtablissement);
    if (cycles.some((c) => !allowed.includes(c)))
      throw new BadRequestException(
        'Cycle incompatible avec le type d’établissement',
      );
    for (const classe of initialClasses) {
      if (!cycles.includes(NIVEAU_TO_CYCLE[classe.niveau]))
        throw new BadRequestException('Classe hors des cycles sélectionnés');
      if (
        classe.serie &&
        ![NiveauSection.PREMIERE, NiveauSection.TERMINALE].includes(
          classe.niveau,
        )
      )
        throw new BadRequestException('Série réservée à la première/terminale');
    }
    if (
      new Set(initialClasses.map((c) => c.nom.trim().toLowerCase())).size !==
      initialClasses.length
    )
      throw new BadRequestException('Noms de classes dupliqués');
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          ...ecoleFields,
          adminEmail,
          cycles,
          year,
          initialClasses,
          trialDays,
        }),
      )
      .digest('hex');
    if (creationKey) {
      const existing = await this.schoolModel
        .findOne({ creationKey })
        .select('+creationFingerprint');
      if (existing) {
        if (existing.creationFingerprint !== fingerprint)
          throw new ConflictException(
            'Clé de création utilisée pour une autre demande',
          );
        return this.resumeProvisioning(existing._id.toString());
      }
    }
    if (await this.schoolModel.findOne({ adminEmail }))
      throw new ConflictException(
        'Un établissement existe déjà pour cet email admin',
      );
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
    const pays = (dto.pays ?? 'CI').trim().toUpperCase();
    const themeConfig = this.normalizeThemeConfiguration(
      ecoleFields.theme,
      ecoleFields.allowedThemePresets,
    );
    let ecole: SchoolDocument;
    try {
      ecole = await this.schoolModel.create({
        ...ecoleFields,
        ...themeConfig,
        ...this.geolocationFields(
          dto.latitude,
          dto.longitude,
          'saisie_enrolement',
        ),
        nom: dto.nom.trim(),
        ville: dto.ville.trim(),
        pays,
        adminEmail,
        slug: await this.genererSlugUnique(dto.nom),
        statut: 'trial',
        adminCompteActif: false,
        creationKey,
        creationFingerprint: fingerprint,
        provisioningStatus: 'pending',
        countryProfileVersion: pays === 'CI' ? CI_PROFILE_VERSION : null,
        cycles,
        initialClasses,
        anneeScolaireActive: year,
        anneesScolaires: [this.defaultAnneeScolaire(year, 'active')],
        calendarNeedsValidation: true,
        trialEndsAt: new Date(Date.now() + trialDays * 86_400_000),
        invitationStatus: 'pending',
      });
    } catch (error) {
      if (creationKey && (error as { code?: number }).code === 11000) {
        const existing = await this.schoolModel
          .findOne({ creationKey })
          .select('+creationFingerprint');
        if (existing?.creationFingerprint === fingerprint)
          return this.resumeProvisioning(existing._id.toString());
      }
      throw error;
    }
    if (adminPassword) {
      try {
        await this.userModel.create({
          email: adminEmail,
          passwordHash: await hash(adminPassword, SALT_ROUNDS),
          roles: [Role.ADMIN],
          ecoleId: ecole._id.toString(),
          nom: adminNom ?? null,
          prenom: adminPrenom ?? null,
          mfaSecret: null,
          mustChangePassword: true,
        });
        await this.schoolModel.updateOne(
          { _id: ecole._id },
          { $set: { adminCompteActif: true, invitationStatus: null } },
        );
      } catch {
        // L'école reste reprenable via une invitation ; aucun secret temporaire n'est conservé.
        await this.schoolModel.updateOne(
          { _id: ecole._id },
          {
            $set: {
              provisioningStatus: 'failed',
              provisioningError:
                'Création du compte direction interrompue ; reprendre la préparation.',
            },
          },
        );
        throw new ServiceUnavailableException(
          'École enregistrée ; reprendre sa préparation depuis la supervision.',
        );
      }
    }
    return this.resumeProvisioning(ecole._id.toString());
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
          school.anneeScolaireActive = this.currentSchoolYear();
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
                school.pays === 'CI' ? CI_PROFILE_VERSION : null,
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
        if (school.pays === 'CI')
          await this.programmes.bootstrap(id, {
            cycles: school.cycles as CycleScolaire[],
          });
        for (const classe of school.initialClasses ?? []) {
          await this.sectionModel.updateOne(
            {
              ecoleId: school._id,
              nom: classe.nom.trim(),
              anneeScol: school.anneeScolaireActive,
            },
            {
              $setOnInsert: {
                ecoleId: school._id,
                nom: classe.nom.trim(),
                anneeScol: school.anneeScolaireActive,
                niveau: classe.niveau,
                serie: classe.serie ?? null,
                capacite: classe.capacite,
                active: true,
              },
            },
            { upsert: true },
          );
        }
        await this.schoolModel.updateOne(
          { _id: school._id },
          { $set: { provisioningStatus: 'ready', provisioningError: null } },
        );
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
    const school = await this.schoolModel.findOneAndUpdate(
      {
        _id: id,
        provisioningStatus: 'ready',
        adminCompteActif: false,
        invitationStatus: { $in: ['pending', 'failed'] },
        $or: [
          { invitationLeaseUntil: null },
          { invitationLeaseUntil: { $lte: new Date() } },
        ],
      },
      {
        $set: {
          invitationLeaseUntil: new Date(Date.now() + 120_000),
          invitationLastAttempt: new Date(),
        },
      },
    );
    if (!school) return;
    try {
      // Une reprise d'envoi réutilise le lien non expiré.
      const token =
        school.setupToken &&
        school.setupTokenExpiresAt &&
        school.setupTokenExpiresAt > new Date()
          ? school.setupToken
          : randomUUID();
      await this.schoolModel.updateOne(
        { _id: id },
        {
          $set: {
            setupToken: token,
            setupTokenExpiresAt: new Date(Date.now() + SETUP_TOKEN_TTL_MS),
          },
        },
      );
      await this.mailService.sendSetupInvitation({
        to: school.adminEmail,
        nomEcole: school.nom,
        setupToken: token,
        typeEtablissement: school.typeEtablissement,
        strict: true,
      });
      await this.schoolModel.updateOne(
        { _id: id },
        { $set: { invitationStatus: 'sent' } },
      );
    } catch {
      await this.schoolModel.updateOne(
        { _id: id },
        { $set: { invitationStatus: 'failed' } },
      );
    } finally {
      await this.schoolModel.updateOne(
        { _id: id },
        { $set: { invitationLeaseUntil: null } },
      );
    }
  }

  @Cron('*/5 * * * *', { timeZone: 'Africa/Abidjan' })
  async retryPendingInvitations(): Promise<void> {
    const pending = await this.schoolModel
      .find({
        provisioningStatus: 'ready',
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

  // ── Inscription publique ─────────────────────────────────────────────────
  async register(dto: RegisterSchoolDto): Promise<{ message: string }> {
    const email = dto.adminEmail.toLowerCase();

    const exists = await this.schoolModel.findOne({ adminEmail: email });
    if (exists)
      throw new ConflictException(
        'Un établissement existe déjà pour cet email',
      );

    const setupToken = randomUUID();
    const setupTokenExpiresAt = new Date(Date.now() + SETUP_TOKEN_TTL_MS);

    await this.schoolModel.create({
      nom: dto.nom,
      ville: dto.ville,
      pays: dto.pays ?? 'CI',
      typeEtablissement: dto.typeEtablissement,
      typeGestion: dto.typeGestion ?? 'prive_laic',
      adminEmail: email,
      telephone: dto.telephone ?? null,
      adresse: dto.adresse ?? null,
      slug: await this.genererSlugUnique(dto.nom),
      statut: 'trial',
      setupToken,
      setupTokenExpiresAt,
      adminCompteActif: false,
    });

    await this.mailService.sendSetupInvitation({
      to: email,
      nomEcole: dto.nom,
      setupToken,
      typeEtablissement: dto.typeEtablissement,
    });

    return {
      message:
        'Inscription reçue. Vérifiez votre email pour activer votre compte.',
    };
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

    await this.userModel.create({
      email: school.adminEmail,
      passwordHash,
      roles: [Role.DIRECTEUR],
      ecoleId: school._id.toString(),
      nom: dto.nom,
      prenom: dto.prenom,
      mfaSecret: null,
    });

    await this.schoolModel.findByIdAndUpdate(school._id, {
      setupToken: null,
      setupTokenExpiresAt: null,
      adminCompteActif: true,
    });

    await this.mailService.sendWelcome({
      to: school.adminEmail,
      prenom: dto.prenom,
      nomEcole: school.nom,
    });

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
        'nom ville pays telephone adresse quartier commune logoMinioPath theme allowedThemePresets anneeScolaireActive anneesScolaires regionDrena numeroAgrement directeurNom planningActif pointageActif',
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
        const selectedCycles =
          cycles ??
          current.cycles ??
          cyclesForSchool(current.typeEtablissement);
        const allowed = cyclesForSchool(
          profile.typeEtablissement ?? current.typeEtablissement,
        );
        if (
          selectedCycles.some(
            (c) => !(allowed as readonly string[]).includes(c),
          )
        )
          throw new BadRequestException(
            'Les cycles ne correspondent pas au type d’établissement.',
          );
        const excludedLevels = Object.entries(NIVEAU_TO_CYCLE)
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
          await this.userModel.create(
            [
              {
                email,
                passwordHash,
                roles: [Role.ADMIN],
                ecoleId,
                nom: adminNom ?? null,
                prenom: adminPrenom ?? null,
                mustChangePassword: true,
                mfaSecret: null,
              },
            ],
            { session },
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
            invitationStatus: 'pending',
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
        throw new ConflictException(
          (error as { keyPattern?: { slug?: number } }).keyPattern?.slug
            ? 'Ce lien est déjà utilisé par une autre école.'
            : 'Cet email est déjà utilisé.',
        );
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
      if (v !== undefined) $set[k] = v;
    }

    if (
      dto.ieppId !== undefined ||
      dto.drenaId !== undefined ||
      dto.codeIepp !== undefined ||
      dto.regionDrena !== undefined
    ) {
      const current = await (
        session
          ? this.schoolModel.findById(ecoleId).session(session)
          : this.schoolModel.findById(ecoleId)
      )
        .lean()
        .exec();
      if (!current) throw new NotFoundException('Établissement introuvable');
      if (
        (dto.ieppId !== undefined || dto.drenaId !== undefined) &&
        !canValidateGeolocation
      )
        throw new BadRequestException(
          'Le rattachement au référentiel est géré depuis la supervision.',
        );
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
          'Ce lien est déjà utilisé par une autre école.',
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
    if (
      allowed.some(
        (preset) => PRIVATE_SCHOOL_THEMES[preset] && !owned.includes(preset),
      )
    ) {
      throw new BadRequestException(
        'Ce style est réservé à un autre établissement.',
      );
    }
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
    const active = this.currentSchoolYear();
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

  private currentSchoolYear(): string {
    const now = new Date();
    const year = now.getFullYear();
    return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
  }

  private shiftSchoolYear(code: string, delta: number): string {
    const [start, end] = code.split('-').map(Number);
    return `${start + delta}-${end + delta}`;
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
  async resendSetupEmail(adminEmail: unknown): Promise<{ message: string }> {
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

    if (school.provisioningStatus) {
      await this.schoolModel.updateOne(
        { _id: school._id },
        { $set: { invitationStatus: 'pending' } },
      );
      await this.deliverInvitation(school._id.toString());
      return response;
    }

    const setupToken = randomUUID();
    const setupTokenExpiresAt = new Date(Date.now() + SETUP_TOKEN_TTL_MS);

    await this.schoolModel.findByIdAndUpdate(school._id, {
      setupToken,
      setupTokenExpiresAt,
    });

    await this.mailService.sendSetupInvitation({
      to: school.adminEmail,
      nomEcole: school.nom,
      setupToken,
      typeEtablissement: school.typeEtablissement,
    });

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
        : Promise.resolve(null),
      school.loginMarketingMinioPath
        ? this.brandingAssetUrl(
            school.loginMarketingMinioPath,
            String(school._id),
            'login-marketing',
          )
        : Promise.resolve(null),
    ]);
    return {
      ...school,
      theme: school.theme
        ? this.normalizeThemeConfiguration(
            school.theme,
            school.allowedThemePresets,
            String(school._id),
          ).theme
        : null,
      ...this.resolveAnneesScolaires(school),
      allowedThemePresets: this.normalizeAllowedThemePresets(
        school.allowedThemePresets,
        String(school._id),
      ),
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
