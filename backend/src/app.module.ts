import { OfflineOperationsModule } from './offline-operations/offline-operations.module';
import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuditInterceptor } from './logs/audit.interceptor';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { AcquisModule } from './acquis/acquis.module';
import { CarnetNumeriqueModule } from './carnet-numerique/carnet-numerique.module';
import { ConsentsModule } from './consentements/consentements.module';
import { CryptoModule } from './crypto/crypto.module';
import { ElevesModule } from './eleves/eleves.module';
import { ExportModule } from './export/export.module';
import { FamilleModule } from './famille/famille.module';
import { LogsModule } from './logs/logs.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { PresencesModule } from './presences/presences.module';
import { SanteModule } from './sante/sante.module';
import { UploadModule } from './upload/upload.module';
import { MessagesModule } from './messages/messages.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RgpdModule } from './rgpd/rgpd.module';
import { PurgeModule } from './purge/purge.module';
import { SectionsModule } from './sections/sections.module';
import { AgendaModule } from './agenda/agenda.module';
import { CalendrierScolaireModule } from './calendrier-scolaire/calendrier-scolaire.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { InscriptionsModule } from './inscriptions/inscriptions.module';
import { InvitationsModule } from './invitations/invitations.module';
import { CompletudeModule } from './completude/completude.module';
import { HealthModule } from './health/health.module';
import { MetricsModule } from './metrics/metrics.module';
import { MetricsInterceptor } from './metrics/metrics.interceptor';
import { ReferentielModule } from './referentiel/referentiel.module';
import { AppreciationsModule } from './appreciations/appreciations.module';
import { EmploiDuTempsModule } from './emploi-du-temps/emploi-du-temps.module';
import { GalerieModule } from './galerie/galerie.module';
import { VieQuotidienneModule } from './vie-quotidienne/vie-quotidienne.module';
import { AnimationsModule } from './animations/animations.module';
import { SchoolsModule } from './schools/schools.module';
import { AdminModule } from './admin/admin.module';
import { MailModule } from './mail/mail.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { PostsDuJourModule } from './posts-du-jour/posts-du-jour.module';
import { PointageModule } from './pointage/pointage.module';
import { DevicesModule } from './devices/devices.module';
import { SmsModule } from './sms/sms.module';
import { FraisModule } from './frais/frais.module';
import { TeacherProfileModule } from './teacher-profile/teacher-profile.module';
import { FacilityModule } from './facility/facility.module';
import { StatmenModule } from './statmen/statmen.module';
import { EvaluationsModule } from './evaluations/evaluations.module';
import { ReferentielCiModule } from './referentiel-ci/referentiel-ci.module';
import { PilotageTerritorialModule } from './pilotage-territorial/pilotage-territorial.module';
import { PilotageNationalModule } from './pilotage-national/pilotage-national.module';
import { ConnecteurSigeModule } from './connecteur-sige/connecteur-sige.module';
import { ReferentielTerritorialModule } from './referentiel-territorial/referentiel-territorial.module';
import { ParentModule } from './parent/parent.module';
import { AlertingModule } from './alerting/alerting.module';
import { PaiementsMobileModule } from './paiements-mobile/paiements-mobile.module';
import { CantineModule } from './cantine/cantine.module';
import { AideMaisonModule } from './aide-maison/aide-maison.module';
import { EwsModule } from './ews/ews.module';
import { RegistreIaModule } from './registre-ia/registre-ia.module';
import { DataResidencyModule } from './data-residency/data-residency.module';
import { DsarModule } from './dsar/dsar.module';
import { InstitutionnelModule } from './institutionnel/institutionnel.module';
import { PushModule } from './push/push.module';
import { PoliciesModule } from './policies/policies.module';
import { BackupModule } from './backup/backup.module';
import { BreachNotificationModule } from './breach-notification/breach-notification.module';
import { ExtraScolaireModule } from './extra-scolaire/extra-scolaire.module';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { loadLocalSupervisionEnv } from './config/local-supervision-env';

loadEnv({ path: resolve(process.cwd(), '.env') });
loadEnv({ path: resolve(process.cwd(), 'backend', '.env') });
loadLocalSupervisionEnv(resolve(__dirname, '../../.env.render'));

function envFlag(name: string): boolean {
  return process.env[name]?.trim().toLowerCase() === 'true';
}

const redisQueuesEnabled = envFlag('REDIS_ENABLED') && envFlag('SMS_ENABLED');

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Fonctionne aussi bien depuis `backend/` que depuis la racine du dépôt.
      // Le fichier backend garde la priorité, le fichier racine complète les
      // variables d'infrastructure partagées (notamment REDIS_URL).
      envFilePath: [
        resolve(__dirname, '../.env'),
        resolve(__dirname, '../../.env'),
      ],
    }),
    ScheduleModule.forRoot(),
    OfflineOperationsModule,
    ...(redisQueuesEnabled
      ? [
          BullModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
              const url = config.get<string>('REDIS_URL');
              if (url) {
                return { redis: url };
              }

              return {
                redis: {
                  host: config.get<string>('REDIS_HOST', 'localhost'),
                  port: Number(config.get<string>('REDIS_PORT', '6379')),
                  password: config.get<string>('REDIS_PASSWORD'),
                },
              };
            },
          }),
        ]
      : []),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGO_URI'),
      }),
    }),
    // Rate-limit multi-niveaux : throttler global (default) + throttler dédié.
    // Le throttler « login » est strict, mais doit s’appliquer uniquement aux
    // routes d’authentification sensibles, pas à toutes les requêtes de l’API.
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: 600 }, // SPA authentifiée : 600 req/min/IP
      {
        name: 'login',
        ttl: 60_000,
        limit: 5,
        skipIf: (context) => {
          const req = context.switchToHttp().getRequest();
          const path = req.path ?? req.url ?? '';
          return (
            path !== '/api/v1/auth/login' && path !== '/api/v1/auth/mfa/verify'
          );
        },
      },
    ]),
    AuthModule,
    AcquisModule,
    CarnetNumeriqueModule,
    ConsentsModule,
    CryptoModule,
    ElevesModule,
    ExportModule,
    FamilleModule,
    LogsModule,
    PortfolioModule,
    PresencesModule,
    SanteModule,
    UploadModule,
    MessagesModule,
    NotificationsModule,
    RgpdModule,
    PurgeModule,
    SectionsModule,
    AgendaModule,
    CalendrierScolaireModule,
    DashboardModule,
    InscriptionsModule,
    InvitationsModule,
    CompletudeModule,
    HealthModule,
    MetricsModule,
    ReferentielModule,
    AppreciationsModule,
    EmploiDuTempsModule,
    GalerieModule,
    VieQuotidienneModule,
    AnimationsModule,
    SchoolsModule,
    AdminModule,
    MailModule,
    SubscriptionsModule,
    PostsDuJourModule,
    PointageModule,
    DevicesModule,
    SmsModule,
    FraisModule,
    TeacherProfileModule,
    FacilityModule,
    StatmenModule,
    EvaluationsModule,
    ReferentielCiModule,
    PilotageTerritorialModule,
    PilotageNationalModule,
    ConnecteurSigeModule,
    ReferentielTerritorialModule,
    ParentModule,
    AlertingModule,
    PaiementsMobileModule,
    CantineModule,
    AideMaisonModule,
    EwsModule,
    RegistreIaModule,
    DataResidencyModule,
    DsarModule,
    InstitutionnelModule,
    PushModule,
    PoliciesModule,
    BackupModule,
    BreachNotificationModule,
    ExtraScolaireModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    // Active le ThrottlerGuard pour toutes les routes — sans cela les
    // limites ci-dessus ne s'appliquent pas. SEC-10.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
