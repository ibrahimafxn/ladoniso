import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MailService } from '../mail/mail.service';
import { School, SchoolDocument } from '../schools/school.schema';
import { CryptoService } from '../crypto/crypto.service';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import {
  DossierScolarite,
  DossierScolariteDocument,
  MomentNotificationFamille,
} from './dossier-scolarite.schema';
import { dechiffrerDossier } from './dossier-chiffrement';
import { nomAffichage } from './dossier-eleve.mapper';
import { UploadService } from '../upload/upload.service';

/**
 * Information de la famille aux moments qui la concernent.
 *
 * Deux canaux, pour une raison structurelle et non par goût du choix :
 *
 *  - avant l'inscription, la famille n'a AUCUN compte — le dossier est
 *    déposé sur le portail public et le compte parent n'existe qu'à
 *    l'inscription effective. La notification interne, qui vise des
 *    `userId`, n'a donc personne à viser : reste l'adresse portée par le
 *    dossier ;
 *  - à l'inscription, le compte vient d'être ouvert : la notification
 *    interne devient possible, et c'est elle qui fait foi dans l'application.
 *
 * Rien ici ne lève. Une décision est prise et enregistrée avant que ce
 * service soit appelé : un serveur SMTP injoignable ne doit pas annuler un
 * refus ni une acceptation. L'échec est consigné SUR le dossier, pour que la
 * direction lise « non transmis » au lieu de supposer la famille prévenue.
 */
@Injectable()
export class NotificationsFamilleService {
  private readonly logger = new Logger(NotificationsFamilleService.name);

  constructor(
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private mail: MailService,
    private crypto: CryptoService,
    private notificationRules: NotificationRulesService,
    private uploadService: UploadService,
  ) {}

  /**
   * Informe la famille d'un changement d'état, par courriel.
   *
   * `manquantes` n'a de sens que pour `PIECES_MANQUANTES` : le message liste
   * ce qui reste à fournir, sans quoi il demanderait à la famille de deviner.
   */
  async surTransition(
    dossierId: Types.ObjectId,
    moment: Exclude<MomentNotificationFamille, 'INSCRIT'>,
    manquantes: string[] = [],
  ): Promise<void> {
    try {
      const contexte = await this.contexte(dossierId);
      if (!contexte) return;
      const { dossier, enfant, ecoleNom, slug, adresses, motif, logoUrl } =
        contexte;

      if (adresses.length === 0) {
        await this.tracer(dossierId, {
          moment,
          canal: 'email',
          destinataire: null,
          succes: false,
          erreur: 'Aucune adresse e-mail au dossier.',
        });
        return;
      }

      for (const to of adresses) {
        try {
          switch (moment) {
            case 'RECU':
              await this.mail.sendDossierRecu({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                anneeScol: dossier.anneeScol,
                aFournir: manquantes,
                logoUrl,
              });
              break;

            case 'EN_INSTRUCTION':
              await this.mail.sendDossierEnInstruction({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                logoUrl,
              });
              break;

            case 'PIECES_MANQUANTES':
              await this.mail.sendDossierPiecesManquantes({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                manquantes,
                motif,
                logoUrl,
              });
              break;

            case 'ACCEPTE':
              await this.mail.sendDossierAccepte({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                logoUrl,
              });
              break;

            case 'LISTE_ATTENTE':
              await this.mail.sendDossierListeAttente({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                motif,
                logoUrl,
              });
              break;

            case 'REFUSE':
              await this.mail.sendDossierRefuse({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                motif,
                logoUrl,
              });
              break;

            case 'ANNULE':
              await this.mail.sendDossierAnnule({
                to,
                enfant,
                numeroDossier: dossier.numeroDossier,
                nomEcole: ecoleNom,
                motif,
                logoUrl,
              });
              break;

            default:
              throw new Error(
                `Moment de notification non pris en charge par surTransition: ${String(moment)}`,
              );
          }

          await this.tracer(dossierId, {
            moment,
            canal: 'email',
            destinataire: to,
            succes: true,
            erreur: null,
          });
        } catch (erreur) {
          const message =
            erreur instanceof Error ? erreur.message : String(erreur);
          this.logger.warn(
            `Dossier ${dossier.numeroDossier} : ${moment} non transmis à ${to} — ${message}`,
          );
          await this.tracer(dossierId, {
            moment,
            canal: 'email',
            destinataire: to,
            succes: false,
            erreur: message,
          });
        }
      }
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Notification famille impossible pour le dossier ${dossierId.toString()} : ${message}`,
      );
    }
  }

  /**
   * Informe les parents de l'inscription et de la classe affectée.
   *
   * Ici seulement la notification interne : les comptes viennent d'être
   * ouverts par l'inscription, et c'est le premier contenu que la famille
   * trouvera en se connectant.
   */
  async surInscription(params: {
    ecoleId: Types.ObjectId;
    dossierId: Types.ObjectId;
    numeroDossier: string;
    parentIds: string[];
    enfant: string;
    sectionNom: string;
    eleveId: string;
  }): Promise<void> {
    /*
     * À l'inscription, les deux canaux ont une utilité différente :
     * - l'email confirme immédiatement la classe aux responsables du dossier ;
     * - la notification interne apparaît dans l'espace des comptes parents.
     *
     * Aucun des deux canaux ne doit empêcher l'inscription si l'autre échoue.
     */
    try {
      const contexte = await this.contexte(params.dossierId);

      if (contexte) {
        const { ecoleNom, slug, adresses, logoUrl } = contexte;

        if (adresses.length === 0) {
          await this.tracer(params.dossierId, {
            moment: 'INSCRIT',
            canal: 'email',
            destinataire: null,
            succes: false,
            erreur: 'Aucune adresse e-mail au dossier.',
          });
        } else {
          for (const to of adresses) {
            try {
              await this.mail.sendDossierInscrit({
                to,
                enfant: params.enfant,
                numeroDossier: params.numeroDossier,
                nomEcole: ecoleNom,
                slug,
                sectionNom: params.sectionNom,
                logoUrl,
              });

              await this.tracer(params.dossierId, {
                moment: 'INSCRIT',
                canal: 'email',
                destinataire: to,
                succes: true,
                erreur: null,
              });
            } catch (erreur) {
              const message =
                erreur instanceof Error ? erreur.message : String(erreur);
              this.logger.warn(
                `Dossier ${params.numeroDossier} : inscription non transmise par email à ${to} — ${message}`,
              );
              await this.tracer(params.dossierId, {
                moment: 'INSCRIT',
                canal: 'email',
                destinataire: to,
                succes: false,
                erreur: message,
              });
            }
          }
        }
      }
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Dossier ${params.numeroDossier} : email d'inscription impossible — ${message}`,
      );
    }

    if (params.parentIds.length === 0) {
      await this.tracer(params.dossierId, {
        moment: 'INSCRIT',
        canal: 'interne',
        destinataire: null,
        succes: false,
        erreur: 'Aucun compte parent rattaché à l’élève.',
      });
      return;
    }

    try {
      const { requested } = await this.notificationRules.dispatch({
        ecoleId: params.ecoleId.toString(),
        eventId: `dossier-inscrit:${params.numeroDossier}`,
        type: NotificationBusinessEventType.DOSSIER_INSCRIT,
        recipients: { parents: params.parentIds },
        ressourceId: params.eleveId,
        message: `${params.enfant} est inscrit(e) en ${params.sectionNom}. Bienvenue !`,
      });

      if (requested === 0) {
        throw new Error(
          'Aucun destinataire retenu : la règle de diffusion ne vise pas les parents.',
        );
      }

      await this.tracer(params.dossierId, {
        moment: 'INSCRIT',
        canal: 'interne',
        destinataire: params.parentIds.join(', '),
        succes: true,
        erreur: null,
      });
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Dossier ${params.numeroDossier} : inscription non notifiée — ${message}`,
      );
      await this.tracer(params.dossierId, {
        moment: 'INSCRIT',
        canal: 'interne',
        destinataire: params.parentIds.join(', '),
        succes: false,
        erreur: message,
      });
    }
  }

  /**
   * Contexte d'envoi : identité de l'enfant, école, et adresses des
   * responsables — déchiffrées, puisque les coordonnées le sont en base.
   */
  /**
   * Relance de paiement des frais d'inscription.
   *
   * Même machinerie que les transitions — contexte déchiffré, envoi par
   * adresse, trace sur le dossier — mais déclenchée par le temps et non par
   * une décision. La trace vaut aussi garde-fou : c'est elle qui empêche de
   * relancer la même famille toutes les semaines.
   */
  async relancerPaiement(
    dossierId: Types.ObjectId,
    montantAttendu: number | null,
  ): Promise<{ envoyes: number }> {
    let envoyes = 0;
    try {
      const contexte = await this.contexte(dossierId);
      if (!contexte) return { envoyes };
      const { dossier, enfant, ecoleNom, slug, adresses, logoUrl } = contexte;

      if (adresses.length === 0) {
        await this.tracer(dossierId, {
          moment: 'RELANCE_PAIEMENT',
          canal: 'email',
          destinataire: null,
          succes: false,
          erreur: 'Aucune adresse e-mail au dossier.',
        });
        return { envoyes };
      }

      for (const to of adresses) {
        try {
          await this.mail.sendDossierRelancePaiement({
            to,
            enfant,
            numeroDossier: dossier.numeroDossier,
            nomEcole: ecoleNom,
            slug,
            montantAttendu,
            logoUrl,
          });
          envoyes += 1;
          await this.tracer(dossierId, {
            moment: 'RELANCE_PAIEMENT',
            canal: 'email',
            destinataire: to,
            succes: true,
            erreur: null,
          });
        } catch (erreur) {
          const message =
            erreur instanceof Error ? erreur.message : String(erreur);
          this.logger.warn(
            `Dossier ${dossier.numeroDossier} : relance de paiement non transmise à ${to} — ${message}`,
          );
          await this.tracer(dossierId, {
            moment: 'RELANCE_PAIEMENT',
            canal: 'email',
            destinataire: to,
            succes: false,
            erreur: message,
          });
        }
      }
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Relance de paiement impossible pour le dossier ${dossierId.toString()} : ${message}`,
      );
    }
    return { envoyes };
  }

  /**
   * Identifiants d'accès à l'espace parent, par courriel.
   *
   * Placé ici et non dans `DossiersService` : le courriel, le logo de l'école
   * et sa résolution y sont déjà branchés. Lève en cas d'échec — l'appelant
   * rend un verdict par destinataire, et un envoi silencieusement raté ferait
   * croire à la direction que la famille a reçu ses accès.
   */
  async envoyerIdentifiantsParent(opts: {
    ecoleId: Types.ObjectId;
    to: string;
    nomParent: string;
    enfant: string;
    motDePasseTemporaire: string | null;
  }): Promise<void> {
    const ecole = await this.schoolModel
      .findById(opts.ecoleId)
      .select('nom slug logoMinioPath')
      .lean()
      .exec();

    const logoUrl = ecole?.logoMinioPath
      ? await this.uploadService
          .getSignedUrl(ecole.logoMinioPath)
          .catch(() => null)
      : null;

    await this.mail.sendIdentifiantsParent({
      to: opts.to,
      nomParent: opts.nomParent,
      enfant: opts.enfant,
      nomEcole: ecole?.nom ?? 'Votre établissement',
      slug: ecole?.slug ?? '',
      motDePasseTemporaire: opts.motDePasseTemporaire,
      logoUrl,
    });
  }

  private async contexte(dossierId: Types.ObjectId) {
    const brut = await this.dossierModel.findById(dossierId).lean().exec();
    if (!brut) return null;

    const dossier = dechiffrerDossier(
      brut as unknown as Record<string, unknown>,
      this.crypto,
    ) as Record<string, unknown>;

    const ecole = await this.schoolModel
      .findById(brut.ecoleId)
      .select('nom slug logoMinioPath')
      .lean()
      .exec();

    const logoUrl = ecole?.logoMinioPath
      ? await this.uploadService
          .getSignedUrl(ecole.logoMinioPath)
          .catch(() => null)
      : null;

    const responsables =
      (dossier.responsables as Array<{ email?: string | null }>) ?? [];
    // Une adresse de foyer saisie deux fois ne fait pas deux envois.
    const adresses = [
      ...new Set(
        responsables
          .map((r) => r.email?.trim().toLowerCase())
          .filter((e): e is string => !!e),
      ),
    ];

    return {
      dossier: brut,
      enfant: nomAffichage(
        (dossier.enfant as { prenom?: string; nom?: string }) ?? {},
      ),
      ecoleNom: ecole?.nom ?? 'votre établissement',
      slug: ecole?.slug ?? '',
      adresses,
      motif: brut.motifDecision ?? null,
      logoUrl,
    };
  }

  private async tracer(
    dossierId: Types.ObjectId,
    trace: {
      moment: MomentNotificationFamille;
      canal: string;
      destinataire: string | null;
      succes: boolean;
      erreur: string | null;
    },
  ): Promise<void> {
    try {
      await this.dossierModel
        .updateOne(
          { _id: dossierId },
          {
            $push: {
              notificationsFamille: {
                ...trace,
                // Même traitement que `responsables[].email`, dont c'est une
                // copie : la trace ne doit pas être la porte dérobée du
                // chiffrement. `detail()` la rend lisible à la direction.
                destinataire: this.crypto.encryptIfPresent(trace.destinataire),
                le: new Date(),
              },
            },
          },
        )
        .exec();
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Trace de notification non enregistrée (dossier ${dossierId.toString()}) : ${message}`,
      );
    }
  }
}
