import {
  Injectable,
  OnModuleInit,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { SendMailOptions, Transporter } from 'nodemailer';

@Injectable()
export class MailService implements OnModuleInit {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly appUrlBrute: string;
  private readonly logger = new Logger(MailService.name);
  private readonly production: boolean;
  private readonly requireOnStartup: boolean;
  private deliveryAvailable: boolean | null = null;
  private deliveryError: string | null = null;
  private checkedAt: string | null = null;

  constructor(config: ConfigService) {
    this.production = config.get('NODE_ENV') === 'production';
    this.requireOnStartup = config.get('SMTP_REQUIRE_ON_STARTUP') === 'true';
    this.from = config.get<string>('SMTP_FROM', 'DONISO <noreply@doniso.ci>');
    this.appUrlBrute = config.get<string>('APP_URL', '');

    const user = config.get<string>('SMTP_USER', '');
    const pass = config.get<string>('SMTP_PASS', '');

    /*
     * Sans compte SMTP, chaque envoi échoue un par un : accusés de réception,
     * décisions d'admission et relances de paiement partent dans le vide, et
     * l'incident ne se lit qu'au fond des traces d'un dossier. Le dire au
     * démarrage évite qu'une école croie ses familles prévenues.
     *
     * Pas d'exception : un serveur qui refuserait de démarrer pour cela
     * priverait l'école de TOUT le logiciel à cause du courriel.
     */
    const authRequired = config.get('SMTP_AUTH_REQUIRED') !== 'false';
    if (authRequired && (!user || !pass)) {
      this.logger.warn(
        'SMTP_USER/SMTP_PASS absents : aucun courriel ne pourra être envoyé ' +
          '(accusés de réception, décisions, relances de paiement). ' +
          'Les échecs seront tracés sur les dossiers concernés.',
      );
    }

    this.transporter = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST', 'smtp.gmail.com'),
      port: config.get<number>('SMTP_PORT', 587),
      secure: Number(config.get('SMTP_PORT', 587)) === 465,
      ...(authRequired ? { auth: { user, pass } } : {}),
      connectionTimeout: config.get<number>(
        'SMTP_CONNECTION_TIMEOUT_MS',
        5_000,
      ),
      greetingTimeout: config.get<number>('SMTP_GREETING_TIMEOUT_MS', 5_000),
      socketTimeout: config.get<number>('SMTP_SOCKET_TIMEOUT_MS', 10_000),
    });
  }

  async onModuleInit(): Promise<void> {
    if (!this.production) return;
    try {
      await this.transporter.verify();
      this.recordDelivery(true);
    } catch (error) {
      this.recordDelivery(false, error);
      this.logger.warn(
        `Courriel indisponible (${this.deliveryError}). Le serveur reste accessible ; les envois échoueront explicitement jusqu’au rétablissement SMTP.`,
      );
      if (this.requireOnStartup)
        throw new Error(
          `SMTP_REQUIRE_ON_STARTUP=true : courriel indisponible (${this.deliveryError}).`,
        );
    }
  }

  deliveryStatus() {
    return {
      available: this.deliveryAvailable,
      error: this.deliveryError,
      checkedAt: this.checkedAt,
    };
  }

  private recordDelivery(available: boolean, error?: unknown): void {
    this.deliveryAvailable = available;
    this.checkedAt = new Date().toISOString();
    const details = error as
      | { responseCode?: number; code?: string }
      | undefined;
    this.deliveryError = available
      ? null
      : details?.responseCode === 525
        ? 'BREVO_IP_NON_AUTORISEE'
        : details?.responseCode === 535 || details?.code === 'EAUTH'
          ? 'AUTHENTIFICATION_SMTP_REFUSEE'
          : 'CONNEXION_SMTP_INDISPONIBLE';
  }

  private async sendMail(options: SendMailOptions): Promise<unknown> {
    try {
      const result: unknown = await this.transporter.sendMail(options);
      this.recordDelivery(true);
      return result;
    } catch (error) {
      this.recordDelivery(false, error);
      throw new ServiceUnavailableException(
        `Courriel non envoyé : ${this.deliveryError}.`,
      );
    }
  }

  async sendSetupInvitation(opts: {
    to: string;
    nomEcole: string;
    setupToken: string;
    typeEtablissement: string;
    strict?: boolean;
  }): Promise<void> {
    const setupUrl = `${this.baseApp()}/setup-compte?token=${opts.setupToken}`;
    const typeLabel =
      (
        {
          prescolaire: 'préscolaire',
          maternelle: 'maternelle',
          maternelle_primaire: 'maternelle et primaire',
          primaire: 'primaire',
          college: 'collège',
          lycee: 'lycée',
          mixte: 'établissement mixte',
        } as Record<string, string>
      )[opts.typeEtablissement] ?? opts.typeEtablissement;

    const html = `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 0">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">
        <!-- En-tête -->
        <tr><td style="background:#1565c0;padding:32px 40px;text-align:center">
          ${this.brandLogoHtml()}
          <p style="color:#90caf9;margin:8px 0 0;font-size:14px">Espace Numérique de Travail</p>
        </td></tr>
        <!-- Corps -->
        <tr><td style="padding:40px">
          <h2 style="color:#1565c0;margin:0 0 16px">Bienvenue, ${opts.nomEcole}&nbsp;!</h2>
          <p style="color:#333;line-height:1.6;margin:0 0 16px">
            Votre inscription en tant qu'établissement <strong>${typeLabel}</strong> sur DONISO a bien été reçue.
          </p>
          <p style="color:#333;line-height:1.6;margin:0 0 24px">
            Pour finaliser la création de votre compte directeur et activer votre espace, cliquez sur le bouton ci-dessous.
            Ce lien est valable <strong>24&nbsp;heures</strong>.
          </p>
          <div style="text-align:center;margin:32px 0">
            <a href="${setupUrl}" style="background:#1565c0;color:#ffffff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600;display:inline-block">
              Activer mon compte
            </a>
          </div>
          <p style="color:#666;font-size:13px;margin:24px 0 0">
            Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur&nbsp;:<br>
            <a href="${setupUrl}" style="color:#1565c0;word-break:break-all">${setupUrl}</a>
          </p>
        </td></tr>
        <!-- Pied -->
        <tr><td style="background:#f5f5f5;padding:24px 40px;text-align:center">
          <p style="color:#999;font-size:12px;margin:0">
            DONISO — ENT maternelle &amp; primaire, Côte d'Ivoire<br>
            Vous recevez cet email car votre adresse a été utilisée pour une inscription.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Activez votre compte DONISO — ${opts.nomEcole}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec envoi email à ${opts.to}: ${(err as Error).message}`,
      );
      if (opts.strict) throw err;
      // Le parcours public historique reste tolérant.
    }
  }

  async sendParentInvitation(opts: {
    to: string;
    nomEcole: string;
    invitationUrl: string;
    logoUrl?: string | null;
    firstName?: string;
    lastName?: string;
  }): Promise<void> {
    const nomParent = [opts.firstName, opts.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' ');
    const salutation = nomParent
      ? `Bonjour ${this.echapper(nomParent)},`
      : 'Bonjour,';
    const html = this.gabaritDossier(
      'Votre espace parent',
      `<p>${this.echapper(salutation)}</p>
       <p>${this.echapper(opts.nomEcole)} vous invite à créer votre espace parent.</p>
       <p>Depuis cet espace, vous pourrez suivre le dossier de votre enfant et recevoir les informations de l'école.</p>
       <div style="text-align:center;margin:32px 0">
         <a href="${this.echapper(opts.invitationUrl)}" style="background:#1565c0;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-weight:600">
           Créer mon espace parent
         </a>
       </div>
       <p style="color:#666;font-size:13px">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>
        <a href="${this.echapper(opts.invitationUrl)}" style="color:#1565c0;word-break:break-all">${this.echapper(opts.invitationUrl)}</a>
       </p>`,
      opts.logoUrl ?? null,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Invitation espace parent — ${opts.nomEcole}`,
      html,
    });
  }

  async sendCampaignInvitation(opts: {
    to: string;
    nomEcole: string;
    anneeScol: string;
    typesDemande: Array<'INSCRIPTION' | 'REINSCRIPTION'>;
    accessUrl: string;
    familyUrl: string;
    accountExists: boolean;
    logoUrl?: string | null;
  }): Promise<void> {
    const title =
      opts.typesDemande.length === 2
        ? 'Inscriptions et réinscriptions'
        : opts.typesDemande[0] === 'REINSCRIPTION'
          ? 'Réinscriptions'
          : 'Premières inscriptions';
    const instruction = opts.accountExists
      ? 'Connectez-vous avec votre compte parent habituel. Vos identifiants restent inchangés.'
      : 'Créez votre espace parent avec le lien personnel ci-dessous. Si vous avez déjà un compte, utilisez la connexion famille.';
    const actions = opts.typesDemande
      .map((type) =>
        type === 'INSCRIPTION'
          ? '<li>Première inscription : choisissez « Inscrire un enfant » dans votre espace famille.</li>'
          : '<li>Réinscription : sélectionnez votre enfant déjà scolarisé, sans créer de nouveau compte.</li>',
      )
      .join('');
    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `${title} ${opts.anneeScol} — ${opts.nomEcole}`,
      html: this.gabaritDossier(
        `${title} ${opts.anneeScol}`,
        `<p>Bonjour,</p><p>${this.echapper(opts.nomEcole)} ouvre sa campagne ${this.echapper(opts.anneeScol)}.</p><p>${instruction}</p><ul>${actions}</ul><p><a href="${this.echapper(opts.accessUrl)}">${opts.accountExists ? 'Ouvrir mon espace famille' : 'Créer mon espace parent'}</a></p><p>Connexion famille : <a href="${this.echapper(opts.familyUrl)}">${this.echapper(opts.familyUrl)}</a></p>`,
        opts.logoUrl ?? null,
        opts.nomEcole,
      ),
    });
  }

  // ── Dossiers d'inscription ─────────────────────────────────────────
  //
  // Ces trois messages, contrairement au reste du fichier, PROPAGENT l'échec
  // au lieu de le journaliser : la décision qu'ils transportent est tracée
  // sur le dossier, et la direction doit pouvoir lire « non transmis » plutôt
  // que de croire la famille prévenue.

  /**
   * Échappe ce qui vient d'une saisie libre.
   *
   * Un nom d'enfant et un motif de refus sont écrits par des humains et
   * atterrissent dans du HTML : sans cette précaution, une apostrophe typée
   * en chevron casse le message, et une balise s'y exécute.
   */
  private echapper(valeur: string): string {
    return valeur
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private brandLogoHtml(logoUrl?: string | null): string {
    const src = logoUrl || `${this.baseApp()}/assets/icons/doniso-logo.jpg`;
    return `<img src="${this.echapper(src)}" alt="${logoUrl ? "Logo de l'école" : 'DONISO'}" width="112" height="112" style="object-fit:contain;max-width:100%;border-radius:12px;">`;
  }

  private expediteurEcole(nomEcole: string): { name: string; address: string } {
    // Conserver l'adresse SMTP autorisée, personnaliser le nom affiché.
    const address = this.from.match(/<([^<>]+)>/)?.[1] ?? this.from.trim();
    return { name: nomEcole, address };
  }

  /** Gabarit commun : même en-tête, même pied, un seul corps à écrire. */
  private gabaritDossier(
    titre: string,
    corps: string,
    logoUrl: string | null,
    nomEcole: string,
  ): string {
    const logoHtml = logoUrl ? this.brandLogoHtml(logoUrl) : '';

    return `<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#1565c0;padding:32px;text-align:center">
      ${logoHtml}
      <p style="color:#fff;font-size:22px;font-weight:600;margin:16px 0 0">${this.echapper(nomEcole)}</p>
    </div>
    <div style="padding:40px;color:#333;line-height:1.6">
      <h2 style="color:#1565c0;margin-top:0">${titre}</h2>
      ${corps}
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Bouton de suivi, que la famille ouvre sans compte.
   *
   * Rend une chaîne vide si l'école n'a pas de slug : un bouton menant à une
   * URL tronquée est pire que pas de bouton du tout.
   */
  /**
   * Bouton vers la connexion FAMILLE de l'école.
   *
   * Distinct du suivi de dossier : un parent qui a un compte n'a plus à
   * saisir numéro et date de naissance, et `audience=family` lui présente le
   * portail des familles plutôt que celui de l'établissement.
   */
  /**
   * Base des liens envoyés par courriel.
   *
   * Un courriel parti ne se rattrape pas : si `APP_URL` manque en
   * production, chaque accusé de réception, chaque décision d'admission et
   * chaque relance dirige les familles vers « localhost », c'est-à-dire vers
   * rien — et personne ne le voit, puisque l'envoi, lui, réussit.
   *
   * On refuse donc l'envoi plutôt que de diffuser un lien mort. L'appelant
   * trace l'échec sur le dossier concerné, où la direction le lit. Le
   * démarrage, lui, reste permis : le logiciel doit tourner même sans
   * courriel (voir l'avertissement du constructeur).
   */
  private baseApp(): string {
    const base = this.appUrlBrute.trim().replace(/\/+$/, '');
    const hoteLocal =
      /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i;

    if (
      (!base || hoteLocal.test(base)) &&
      process.env.NODE_ENV === 'production'
    ) {
      throw new ServiceUnavailableException(
        "Courriel non envoyé : la variable APP_URL n'est pas configurée sur " +
          'le serveur. Sans elle, le lien reçu par la famille pointerait sur ' +
          '« localhost ».',
      );
    }

    return base || 'http://localhost:4200';
  }

  private boutonEspaceParent(slug: string): string {
    if (!slug) return '';
    const url = `${this.baseApp()}/login/${encodeURIComponent(slug)}?audience=family`;
    return `<div style="text-align:center;margin:32px 0">
         <a href="${url}" style="background:#1565c0;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-weight:600">
           Accéder à mon espace
         </a>
       </div>`;
  }

  private urlSuivi(slug: string, numeroDossier?: string): string {
    const numero = numeroDossier?.trim();
    const query = numero ? `?numeroDossier=${encodeURIComponent(numero)}` : '';
    return `${this.baseApp()}/suivi-dossier/${encodeURIComponent(slug)}${query}`;
  }

  private boutonSuivi(
    slug: string,
    numeroDossier?: string,
    libelle = 'Suivre mon dossier',
  ): string {
    if (!slug) return '';
    const url = this.urlSuivi(slug, numeroDossier);
    return `<div style="text-align:center;margin:32px 0">
         <a href="${url}" style="background:#1565c0;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-weight:600">
           ${libelle}
         </a>
       </div>`;
  }

  /**
   * Accusé de réception, envoyé au dépôt.
   *
   * C'est le message le plus important de la chaîne : il porte le numéro de
   * dossier, qui n'était jusqu'ici affiché qu'une fois à l'écran de
   * confirmation. Une famille qui fermait l'onglet perdait l'accès au suivi
   * de sa propre demande et devait appeler l'école.
   *
   * Il liste aussi ce qu'il reste à fournir : la famille sait dès le premier
   * message ce qu'on attend d'elle, au lieu de l'apprendre des semaines plus
   * tard par une relance.
   */
  async sendDossierRecu(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    anneeScol: string;
    aFournir: string[];
    logoUrl: string | null;
  }): Promise<void> {
    const pieces = opts.aFournir.length
      ? `<p>Pour que le dossier puisse être instruit, il reste à fournir :</p>
       <ul>${opts.aFournir.map((p) => `<li>${this.echapper(p)}</li>`).join('')}</ul>
       <p>Vous pouvez déposer ces documents en ligne, sans créer de compte, depuis
        le suivi de votre dossier.</p>`
      : `<p>Aucune pièce complémentaire ne vous est demandée pour l'instant.</p>`;

    const html = this.gabaritDossier(
      'Votre dossier est bien reçu',
      `<p>${this.echapper(opts.nomEcole)} a bien reçu la demande d'inscription de
        <strong>${this.echapper(opts.enfant)}</strong> pour l'année
        ${this.echapper(opts.anneeScol)}.</p>
       <p style="font-size:18px">Votre numéro de dossier :
        <strong>${this.echapper(opts.numeroDossier)}</strong></p>
       <p>Conservez ce message : ce numéro, avec la date de naissance de l'enfant,
        vous permet de suivre l'avancement de la demande à tout moment.</p>
       ${pieces}
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Dossier bien reçu — ${opts.numeroDossier}`,
      html,
    });
  }

  async sendDossierPiecesManquantes(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    manquantes: string[];
    motif?: string | null;
    logoUrl: string | null;
  }): Promise<void> {
    // La direction peut placer un dossier en « pièces manquantes » à la main,
    // pour un document que le référentiel ne connaît pas. La liste est alors
    // vide, et c'est son motif qui porte l'information — sans ce repli, la
    // famille recevait un « Pièces attendues : » suivi de rien.
    const detail = opts.manquantes.length
      ? `<p>Pièces encore attendues :</p>
       <ul>${opts.manquantes.map((p) => `<li>${this.echapper(p)}</li>`).join('')}</ul>`
      : opts.motif?.trim()
        ? `<p>${this.echapper(opts.motif.trim())}</p>`
        : `<p>Contactez l'école pour savoir ce qu'il reste à fournir.</p>`;

    const html = this.gabaritDossier(
      'Il manque des pièces à votre dossier',
      `<p>Le dossier d'inscription de <strong>${this.echapper(opts.enfant)}</strong>
        (n° ${this.echapper(opts.numeroDossier)}) est bien arrivé à
        ${this.echapper(opts.nomEcole)}, mais il ne peut pas être instruit en l'état.</p>
       ${detail}
       <p>Vous pouvez déposer vos documents en ligne, sans créer de compte, depuis le
        suivi de votre dossier. Munissez-vous de votre numéro de dossier et de la
        date de naissance de l'enfant.</p>
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Pièces manquantes — dossier ${opts.numeroDossier}`,
      html,
    });
  }

  async sendDossierAccepte(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    logoUrl: string | null;
  }): Promise<void> {
    const html = this.gabaritDossier(
      'Votre dossier est accepté',
      `<p>Bonne nouvelle : la demande d'inscription de
        <strong>${this.echapper(opts.enfant)}</strong> (n° ${this.echapper(opts.numeroDossier)})
        a été acceptée par ${this.echapper(opts.nomEcole)}.</p>
       <p>La place est retenue sous réserve du règlement des frais de scolarité.
        Rapprochez-vous de la direction pour finaliser l'inscription et connaître
        la classe de votre enfant.</p>
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Dossier accepté — ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * Identifiants d'accès à l'espace parent.
   *
   * Le mot de passe provisoire n'est stocké nulle part : il n'existe qu'ici,
   * le temps de l'envoi. C'est aussi pourquoi le message insiste sur le
   * changement à la première connexion — un mot de passe qui dort dans une
   * boîte mail n'est un secret que jusqu'à ce que quelqu'un lise la boîte.
   *
   * Sans mot de passe (compte préexistant rattaché à l'enfant), le message
   * dit simplement que les identifiants habituels restent valables : envoyer
   * « votre mot de passe : (vide) » aurait fait croire à un incident.
   */
  async sendIdentifiantsParent(opts: {
    to: string;
    nomParent: string;
    enfant: string;
    nomEcole: string;
    slug: string;
    motDePasseTemporaire: string | null;
    logoUrl: string | null;
  }): Promise<void> {
    const acces = opts.motDePasseTemporaire
      ? `<p>Identifiant : <strong>${this.echapper(opts.to)}</strong><br>
          Mot de passe provisoire :
          <strong style="font-family:monospace">${this.echapper(opts.motDePasseTemporaire)}</strong></p>
         <p>Il vous sera demandé de choisir votre propre mot de passe à la
          première connexion.</p>`
      : `<p>Vous disposez déjà d'un compte : connectez-vous avec vos
          identifiants habituels, ils sont inchangés.</p>`;

    const html = this.gabaritDossier(
      'Votre accès à l’espace parent',
      `<p>Bonjour ${this.echapper(opts.nomParent)},</p>
       <p>${this.echapper(opts.nomEcole)} a ouvert votre accès à l'espace parent
        pour le suivi de <strong>${this.echapper(opts.enfant)}</strong>.</p>
       ${acces}
       ${this.boutonEspaceParent(opts.slug)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Votre accès à l'espace parent — ${opts.nomEcole}`,
      html,
    });
  }

  /**
   * Relance de paiement des frais d'inscription.
   *
   * Le ton compte autant que le contenu : une place est retenue, pas perdue.
   * Le message rappelle le montant quand l'école en a fixé un, et se garde
   * d'inventer une échéance que le logiciel ne connaît pas.
   */
  async sendDossierRelancePaiement(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    montantAttendu: number | null;
    logoUrl: string | null;
  }): Promise<void> {
    const montant =
      opts.montantAttendu !== null
        ? `<p>Montant attendu : <strong>${opts.montantAttendu.toLocaleString('fr-FR')} FCFA</strong>.</p>`
        : '<p>Rapprochez-vous de la direction pour connaître le montant exact.</p>';

    const html = this.gabaritDossier(
      'Frais d’inscription en attente',
      `<p>La place de <strong>${this.echapper(opts.enfant)}</strong>
        (dossier n° ${this.echapper(opts.numeroDossier)}) est retenue par
        ${this.echapper(opts.nomEcole)}, en attente du premier versement des
        frais d'inscription.</p>
       ${montant}
       <p>Vous pouvez régler auprès de la direction. Si le paiement a déjà été
        effectué, déposez la preuve depuis votre espace : l'école la vérifiera
        et enregistrera le versement.</p>
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Frais d'inscription en attente — ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * Un refus se lit une fois et reste. Le message est sobre, porte le motif
   * tel que la direction l'a écrit, et ne renvoie pas la famille vers un
   * bouton d'action qui n'a plus d'objet.
   */
  async sendDossierRefuse(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    motif: string | null;
    logoUrl: string | null;
  }): Promise<void> {
    const motif = opts.motif?.trim()
      ? `<p><strong>Motif :</strong> ${this.echapper(opts.motif.trim())}</p>`
      : '';
    const html = this.gabaritDossier(
      'Suite donnée à votre demande',
      `<p>Après instruction, ${this.echapper(opts.nomEcole)} ne peut pas donner
        suite à la demande d'inscription de
        <strong>${this.echapper(opts.enfant)}</strong> (n° ${this.echapper(opts.numeroDossier)}).</p>
       ${motif}
       <p>Pour toute question sur cette décision, contactez directement la direction
        de l'établissement.</p>`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Réponse à votre demande — dossier ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * Le dossier est pris en charge : la famille sait que sa demande n'est pas
   * restée lettre morte, sans s'attendre pour autant à une réponse immédiate.
   */
  async sendDossierEnInstruction(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    logoUrl: string | null;
  }): Promise<void> {
    const html = this.gabaritDossier(
      'Votre dossier est en cours d\u2019examen',
      `<p>Le dossier d\u2019inscription de <strong>${this.echapper(opts.enfant)}</strong>
        (n\u00b0\u00a0${this.echapper(opts.numeroDossier)}) est d\u00e9sormais en cours
        d\u2019examen par ${this.echapper(opts.nomEcole)}.</p>
       <p>Aucune action de votre part n\u2019est n\u00e9cessaire pour le moment.
        Vous serez inform\u00e9(e) d\u00e8s qu\u2019une d\u00e9cision sera prise.</p>
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Dossier en cours d\u2019examen \u2014 ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * L'enfant est en liste d'attente : la famille sait que la porte n'est pas
   * fermée et qu'elle sera prévenue si une place se libère.
   */
  async sendDossierListeAttente(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    motif: string | null;
    logoUrl: string | null;
  }): Promise<void> {
    const motif = opts.motif?.trim()
      ? `<p><strong>Pr\u00e9cision de la direction\u00a0:</strong> ${this.echapper(opts.motif.trim())}</p>`
      : '';
    const html = this.gabaritDossier(
      'Votre enfant est plac\u00e9(e) en liste d\u2019attente',
      `<p>Apr\u00e8s examen du dossier de <strong>${this.echapper(opts.enfant)}</strong>
        (n\u00b0\u00a0${this.echapper(opts.numeroDossier)}), ${this.echapper(opts.nomEcole)} a
        plac\u00e9 votre enfant en liste d\u2019attente.</p>
       ${motif}
       <p>Si une place se lib\u00e8re, vous serez imm\u00e9diatement pr\u00e9venu(e).
        Aucune d\u00e9marche suppl\u00e9mentaire n\u2019est n\u00e9cessaire de votre part.</p>
       ${this.boutonSuivi(opts.slug, opts.numeroDossier)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Liste d\u2019attente \u2014 dossier ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * Le dossier est annulé. Le ton reste factuel, le motif est montré quand la
   * direction en a donné un, et aucun bouton d'action n'est pertinent.
   */
  async sendDossierAnnule(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    motif: string | null;
    logoUrl: string | null;
  }): Promise<void> {
    const motif = opts.motif?.trim()
      ? `<p><strong>Motif\u00a0:</strong> ${this.echapper(opts.motif.trim())}</p>`
      : '';
    const html = this.gabaritDossier(
      'Dossier d\u2019inscription annul\u00e9',
      `<p>Le dossier d\u2019inscription de <strong>${this.echapper(opts.enfant)}</strong>
        (n\u00b0\u00a0${this.echapper(opts.numeroDossier)}) aupr\u00e8s de
        ${this.echapper(opts.nomEcole)} a \u00e9t\u00e9 annul\u00e9.</p>
       ${motif}
       <p>Si vous pensez qu\u2019il s\u2019agit d\u2019une erreur, veuillez contacter
        directement la direction de l\u2019\u00e9tablissement.</p>`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Dossier annul\u00e9 \u2014 ${opts.numeroDossier}`,
      html,
    });
  }

  /**
   * L'inscription est effective : c'est le premier message que la famille reçoit
   * avec le nom de la classe, et le dernier de la chaîne d'inscription.
   */
  async sendDossierInscrit(opts: {
    to: string;
    enfant: string;
    numeroDossier: string;
    nomEcole: string;
    slug: string;
    sectionNom: string;
    logoUrl: string | null;
  }): Promise<void> {
    const html = this.gabaritDossier(
      'Inscription confirm\u00e9e\u00a0!',
      `<p>F\u00e9licitations\u00a0! L\u2019inscription de
        <strong>${this.echapper(opts.enfant)}</strong>
        (n\u00b0\u00a0${this.echapper(opts.numeroDossier)}) \u00e0
        ${this.echapper(opts.nomEcole)} est confirm\u00e9e.</p>
       <p>Classe affect\u00e9e\u00a0: <strong>${this.echapper(opts.sectionNom)}</strong></p>
       <p>Un acc\u00e8s \u00e0 votre espace parent vous sera transmis s\u00e9par\u00e9ment.
        Vous y retrouverez le suivi scolaire, les \u00e9changes avec l\u2019\u00e9quipe
        p\u00e9dagogique et les informations pratiques de l\u2019\u00e9cole.</p>
       ${this.boutonEspaceParent(opts.slug)}`,
      opts.logoUrl,
      opts.nomEcole,
    );

    await this.sendMail({
      from: this.expediteurEcole(opts.nomEcole),
      to: opts.to,
      subject: `Inscription confirm\u00e9e \u2014 ${this.echapper(opts.enfant)} \u2014 ${opts.nomEcole}`,
      html,
    });
  }

  async sendWelcome(opts: {
    to: string;
    prenom: string;
    nomEcole: string;
  }): Promise<void> {
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#1565c0;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
    </div>
    <div style="padding:40px">
      <h2 style="color:#1565c0">Bonjour ${opts.prenom}&nbsp;!</h2>
      <p style="color:#333;line-height:1.6">
        Votre compte directeur pour <strong>${opts.nomEcole}</strong> est maintenant actif.
        Vous pouvez vous connecter à tout moment depuis votre navigateur ou l'application mobile.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.baseApp()}/connexion" style="background:#1565c0;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Se connecter
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Votre espace DONISO est prêt — ${opts.nomEcole}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email bienvenue à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }

  async sendPaiementConfirme(opts: {
    to: string;
    nomEcole: string;
    plan: string;
    montant: number;
    dateFin: Date;
    numeroFacture: string;
  }): Promise<void> {
    const dateFinStr = opts.dateFin.toLocaleDateString('fr-CI');
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#2e7d32;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
      <p style="color:#a5d6a7;margin:8px 0 0;font-size:14px">Paiement confirmé</p>
    </div>
    <div style="padding:40px">
      <h2 style="color:#2e7d32">Merci pour votre abonnement&nbsp;!</h2>
      <p style="color:#333;line-height:1.6">
        Le paiement de <strong>${opts.nomEcole}</strong> a été confirmé avec succès.
      </p>
      <table style="width:100%;border-collapse:collapse;margin:24px 0">
        <tr style="background:#e8f5e9">
          <td style="padding:12px 16px;font-weight:bold;color:#2e7d32">Plan</td>
          <td style="padding:12px 16px">DONISO ${opts.plan}</td>
        </tr>
        <tr>
          <td style="padding:12px 16px;font-weight:bold;color:#2e7d32">Montant</td>
          <td style="padding:12px 16px">${opts.montant.toLocaleString('fr-CI')} XOF</td>
        </tr>
        <tr style="background:#e8f5e9">
          <td style="padding:12px 16px;font-weight:bold;color:#2e7d32">Valable jusqu'au</td>
          <td style="padding:12px 16px">${dateFinStr}</td>
        </tr>
        <tr>
          <td style="padding:12px 16px;font-weight:bold;color:#2e7d32">N° Facture</td>
          <td style="padding:12px 16px">${opts.numeroFacture}</td>
        </tr>
      </table>
      <p style="color:#666;font-size:13px">Votre facture PDF est disponible dans votre espace DONISO.</p>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Paiement confirmé — DONISO ${opts.plan}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email paiement confirmé à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }

  async sendAbonnementSuspendu(opts: {
    to: string;
    nomEcole: string;
    plan: string;
  }): Promise<void> {
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#c62828;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
      <p style="color:#ef9a9a;margin:8px 0 0;font-size:14px">Abonnement suspendu</p>
    </div>
    <div style="padding:40px">
      <h2 style="color:#c62828">Accès suspendu</h2>
      <p style="color:#333;line-height:1.6">
        L'abonnement <strong>DONISO ${opts.plan}</strong> de <strong>${opts.nomEcole}</strong> a expiré.
        L'accès à la plateforme est temporairement suspendu.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.baseApp()}/abonnement" style="background:#c62828;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Renouveler mon abonnement
        </a>
      </div>
      <p style="color:#666;font-size:13px">
        Vos données sont conservées. Renouvelez votre abonnement pour retrouver immédiatement l'accès.
      </p>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Accès DONISO suspendu — ${opts.nomEcole}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email suspension à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }

  async sendExpirationAbonnement(opts: {
    to: string;
    nomEcole: string;
    joursRestants: number;
    plan: string;
    dateFin: Date;
  }): Promise<void> {
    const dateFinStr = opts.dateFin.toLocaleDateString('fr-CI');
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#f57c00;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
    </div>
    <div style="padding:40px">
      <h2 style="color:#f57c00">Abonnement expirant dans ${opts.joursRestants}&nbsp;jour${opts.joursRestants > 1 ? 's' : ''}</h2>
      <p style="color:#333;line-height:1.6">
        L'abonnement <strong>DONISO ${opts.plan}</strong> de <strong>${opts.nomEcole}</strong>
        expire le <strong>${dateFinStr}</strong>. Renouvelez avant cette date pour éviter toute interruption.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.baseApp()}/abonnement" style="background:#f57c00;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Renouveler maintenant
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Abonnement DONISO expire dans ${opts.joursRestants} jour${opts.joursRestants > 1 ? 's' : ''}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email expiration abonnement à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }

  async sendExpirationWarning(opts: {
    to: string;
    nomEcole: string;
    joursRestants: number;
  }): Promise<void> {
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#f57c00;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
    </div>
    <div style="padding:40px">
      <h2 style="color:#f57c00">Votre période d'essai expire dans ${opts.joursRestants}&nbsp;jour${opts.joursRestants > 1 ? 's' : ''}</h2>
      <p style="color:#333;line-height:1.6">
        La période d'essai gratuite de <strong>${opts.nomEcole}</strong> se termine bientôt.
        Pour continuer à utiliser DONISO sans interruption, souscrivez un abonnement.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.baseApp()}/abonnement" style="background:#f57c00;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Voir les offres
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject: `⚠️ Votre essai DONISO expire dans ${opts.joursRestants} jour${opts.joursRestants > 1 ? 's' : ''}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email expiration à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Alerte de violation de données (loi 2013-450, notification ARTCI sous
   * 72h). `kind: 'DECLARATION'` part au moment où l'incident est déclaré ;
   * `kind: 'ECHEANCE_DEPASSEE'` est l'escalade envoyée par le job planifié
   * si les 72h s'écoulent sans notification ARTCI enregistrée.
   */
  async sendBreachAlert(opts: {
    to: string;
    kind: 'DECLARATION' | 'ECHEANCE_DEPASSEE';
    incidentId: string;
    description: string;
    gravite: string;
    echeanceArtci: Date;
  }): Promise<void> {
    const echeanceStr = opts.echeanceArtci.toLocaleString('fr-CI');
    const isEscalade = opts.kind === 'ECHEANCE_DEPASSEE';
    const subject = isEscalade
      ? `🚨 Échéance ARTCI dépassée — incident ${opts.incidentId}`
      : `🚨 Violation de données déclarée — notification ARTCI sous 72h`;
    const html = `
<!DOCTYPE html>
<html lang="fr">
<body style="font-family:Arial,sans-serif;background:#f5f5f5;padding:40px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#c0392b;padding:32px;text-align:center">
      ${this.brandLogoHtml()}
      <p style="color:#f5b7b1;margin:8px 0 0;font-size:14px">${isEscalade ? 'Échéance de notification dépassée' : 'Violation de données déclarée'}</p>
    </div>
    <div style="padding:40px">
      <h2 style="color:#c0392b">${isEscalade ? "L'échéance ARTCI de 72h est dépassée" : 'Une violation de données a été déclarée'}</h2>
      <p style="color:#333;line-height:1.6"><strong>Incident :</strong> ${opts.incidentId}</p>
      <p style="color:#333;line-height:1.6"><strong>Gravité :</strong> ${opts.gravite}</p>
      <p style="color:#333;line-height:1.6"><strong>Description :</strong> ${opts.description}</p>
      <p style="color:#333;line-height:1.6"><strong>Échéance légale de notification ARTCI :</strong> ${echeanceStr}</p>
      <p style="color:#666;font-size:13px;margin-top:24px">
        Conformément à la loi ivoirienne n°2013-450, toute violation de données susceptible de présenter un risque
        pour les personnes concernées doit être notifiée à l'ARTCI sous 72 heures.
        ${isEscalade ? 'Ce délai est désormais dépassé sans notification enregistrée : traiter en urgence.' : ''}
      </p>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.sendMail({
        from: this.from,
        to: opts.to,
        subject,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec email alerte violation (${opts.incidentId}) à ${opts.to}: ${(err as Error).message}`,
      );
    }
  }
}
