import { assertProductionConfig } from './config/production-config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

const DEFAULT_ALLOWED_ORIGINS =
  'http://localhost:4200,http://localhost:4201,http://127.0.0.1:4200,http://127.0.0.1:4201';
const NATIVE_APP_ORIGINS = [
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
];

function getAllowedOrigins(): string[] {
  const configuredOrigins = (
    process.env.ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...configuredOrigins, ...NATIVE_APP_ORIGINS]));
}

async function bootstrap() {
  assertProductionConfig(process.env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  // ── Trust proxy ────────────────────────────────────────────────────────
  // Indispensable derrière un reverse proxy (Render, Cloudflare, Nginx) pour
  // que Express expose la vraie IP cliente via `X-Forwarded-For` plutôt que
  // celle du proxy. Sans cela, le throttler login (SEC-10) verrait tous les
  // appels arriver depuis la même IP et bloquerait des utilisateurs légitimes.
  app.set('trust proxy', 1);
  app.enableShutdownHooks();

  // ── Sécurité HTTP — Helmet ──────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"], // Swagger UI
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: [],
        },
      },
      crossOriginEmbedderPolicy: false, // requis pour Swagger UI
      hsts: {
        maxAge: 31_536_000, // 1 an
        includeSubDomains: true,
        preload: true,
      },
    }),
  );

  // ── CORS strict ────────────────────────────────────────────────────────
  const allowedOrigins = getAllowedOrigins();

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // autoriser les appels sans origin (scripts, Postman, curl)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'Idempotency-Key',
      'X-Doniso-Space',
    ],
    exposedHeaders: ['Content-Disposition'],
    credentials: true,
    maxAge: 86_400, // preflight mis en cache 24h
  });

  // ── Validation globale ──────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // ── Swagger / OpenAPI ───────────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('DONISO ENT — API')
      .setDescription(
        "API REST de l'ENT DONISO pour les établissements scolaires de Côte d'Ivoire. " +
          'Toutes les routes sont protégées par JWT Bearer. ' +
          'Données sensibles chiffrées AES-256-GCM. ' +
          'Conforme RGPD et loi ivoirienne 2013-450 (ARTCI).',
      )
      .setVersion('1.0')
      .setContact('Direction technique', '', 'admin@doniso.ci')
      .setLicense('Propriétaire', '')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', in: 'header' },
        'JWT',
      )
      .addTag('Auth', 'Authentification & MFA')
      .addTag('Élèves', 'Gestion des dossiers élèves')
      .addTag('Santé/PAI', 'Données de santé chiffrées')
      .addTag('Famille', 'Responsables légaux')
      .addTag('Consentements', "Droits à l'image")
      .addTag('Présences', 'Vie scolaire quotidienne')
      .addTag('Acquis', 'Suivi des compétences')
      .addTag('Portfolio', 'Fichiers pédagogiques')
      .addTag('Export', 'Export PDF dossier (Art.15 RGPD)')
      .addTag('Messages', 'Messagerie école-famille')
      .addTag('Notifications', 'Notifications in-app')
      .addTag('RGPD', 'Droits des personnes (Art.15/17/20/21/30)')
      .addTag('Sections', 'Classes PS/MS/GS')
      .addTag('Agenda', 'Événements partagés')
      .addTag('Dashboard', 'Statistiques directeur')
      .addTag('Inscriptions', 'Affectation sections & clôture année')
      .addTag('Logs', "Journal d'audit")
      .addTag('Health', 'Healthchecks infrastructure')
      .addTag('Métriques', 'Prometheus /metrics')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    });
  }

  const port = parseInt(
    process.env.PORT ?? process.env.NEST_PORT ?? '3000',
    10,
  );
  await app.listen(port, '0.0.0.0');
}

bootstrap();
