import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly appUrl: string;
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {
    this.from = config.get<string>('SMTP_FROM', 'Donisô <noreply@doniso.ci>');
    this.appUrl = config.get<string>('APP_URL', 'http://localhost:4200');

    this.transporter = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST', 'smtp.gmail.com'),
      port: config.get<number>('SMTP_PORT', 587),
      secure: config.get<number>('SMTP_PORT', 587) === 465,
      auth: {
        user: config.get<string>('SMTP_USER', ''),
        pass: config.get<string>('SMTP_PASS', ''),
      },
    });
  }

  async sendSetupInvitation(opts: {
    to: string;
    nomEcole: string;
    setupToken: string;
    typeEtablissement: string;
  }): Promise<void> {
    const setupUrl = `${this.appUrl}/setup-compte?token=${opts.setupToken}`;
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
          <h1 style="color:#ffffff;margin:0;font-size:28px;font-weight:700">Donisô</h1>
          <p style="color:#90caf9;margin:8px 0 0;font-size:14px">Espace Numérique de Travail</p>
        </td></tr>
        <!-- Corps -->
        <tr><td style="padding:40px">
          <h2 style="color:#1565c0;margin:0 0 16px">Bienvenue, ${opts.nomEcole}&nbsp;!</h2>
          <p style="color:#333;line-height:1.6;margin:0 0 16px">
            Votre inscription en tant qu'établissement <strong>${typeLabel}</strong> sur Donisô a bien été reçue.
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
            Donisô — ENT maternelle &amp; primaire, Côte d'Ivoire<br>
            Vous recevez cet email car votre adresse a été utilisée pour une inscription.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Activez votre compte Donisô — ${opts.nomEcole}`,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Échec envoi email à ${opts.to}: ${(err as Error).message}`,
      );
      // Ne pas bloquer l'inscription si l'email échoue — on log et on continue
    }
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
    </div>
    <div style="padding:40px">
      <h2 style="color:#1565c0">Bonjour ${opts.prenom}&nbsp;!</h2>
      <p style="color:#333;line-height:1.6">
        Votre compte directeur pour <strong>${opts.nomEcole}</strong> est maintenant actif.
        Vous pouvez vous connecter à tout moment depuis votre navigateur ou l'application mobile.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.appUrl}/connexion" style="background:#1565c0;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Se connecter
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Votre espace Donisô est prêt — ${opts.nomEcole}`,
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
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
          <td style="padding:12px 16px">Donisô ${opts.plan}</td>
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
      <p style="color:#666;font-size:13px">Votre facture PDF est disponible dans votre espace Donisô.</p>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Paiement confirmé — Donisô ${opts.plan}`,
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
      <p style="color:#ef9a9a;margin:8px 0 0;font-size:14px">Abonnement suspendu</p>
    </div>
    <div style="padding:40px">
      <h2 style="color:#c62828">Accès suspendu</h2>
      <p style="color:#333;line-height:1.6">
        L'abonnement <strong>Donisô ${opts.plan}</strong> de <strong>${opts.nomEcole}</strong> a expiré.
        L'accès à la plateforme est temporairement suspendu.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.appUrl}/abonnement" style="background:#c62828;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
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
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Accès Donisô suspendu — ${opts.nomEcole}`,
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
    </div>
    <div style="padding:40px">
      <h2 style="color:#f57c00">Abonnement expirant dans ${opts.joursRestants}&nbsp;jour${opts.joursRestants > 1 ? 's' : ''}</h2>
      <p style="color:#333;line-height:1.6">
        L'abonnement <strong>Donisô ${opts.plan}</strong> de <strong>${opts.nomEcole}</strong>
        expire le <strong>${dateFinStr}</strong>. Renouvelez avant cette date pour éviter toute interruption.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.appUrl}/abonnement" style="background:#f57c00;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Renouveler maintenant
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `Abonnement Donisô expire dans ${opts.joursRestants} jour${opts.joursRestants > 1 ? 's' : ''}`,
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
    </div>
    <div style="padding:40px">
      <h2 style="color:#f57c00">Votre période d'essai expire dans ${opts.joursRestants}&nbsp;jour${opts.joursRestants > 1 ? 's' : ''}</h2>
      <p style="color:#333;line-height:1.6">
        La période d'essai gratuite de <strong>${opts.nomEcole}</strong> se termine bientôt.
        Pour continuer à utiliser Donisô sans interruption, souscrivez un abonnement.
      </p>
      <div style="text-align:center;margin:32px 0">
        <a href="${this.appUrl}/abonnement" style="background:#f57c00;color:#fff;padding:14px 32px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:600">
          Voir les offres
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: opts.to,
        subject: `⚠️ Votre essai Donisô expire dans ${opts.joursRestants} jour${opts.joursRestants > 1 ? 's' : ''}`,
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
      <h1 style="color:#fff;margin:0">Donisô</h1>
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
      await this.transporter.sendMail({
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
