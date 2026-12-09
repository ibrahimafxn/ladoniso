# ============================================================
# Dockerfile — Doniso (NestJS)
# Build multi-stage : builder → production
# Usage : docker build --target production -t ent-backend .
# ============================================================

# ── Stage 1 : builder ────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Copie des manifestes en premier (cache layer)
COPY package*.json ./
RUN npm install -g npm@11.16.0
RUN npm ci --ignore-scripts

# Copie des sources et compilation TypeScript
COPY tsconfig*.json nest-cli.json ./
COPY src/ ./src/
RUN npm run build

# Pruning : ne conserver que les dépendances de production
RUN npm ci --omit=dev --ignore-scripts


# ── Stage 2 : production ─────────────────────────────────────
FROM node:22-alpine AS production

# Métadonnées OCI
LABEL org.opencontainers.image.title="Doniso — Backend"
LABEL org.opencontainers.image.description="API NestJS — ENT scolaire, Côte d'Ivoire"
LABEL org.opencontainers.image.source="https://github.com/ibrahimafxn/ladoniso"

# Sécurité : utilisateur non-root
RUN addgroup -S ent && adduser -S ent -G ent

WORKDIR /app
RUN mkdir -p /app/backups /var/data/doniso-backups && chown -R ent:ent /app/backups /var/data

# Copie uniquement le nécessaire depuis le builder
COPY --from=builder --chown=ent:ent /app/dist/      ./dist/
COPY --from=builder --chown=ent:ent /app/node_modules/ ./node_modules/
COPY --chown=ent:ent package.json ./

# Ne pas exposer de port en dur — configuré via NEST_PORT
EXPOSE 3000

USER ent

# Healthcheck interne (utilisé aussi par Docker/Kubernetes)
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${NEST_PORT:-3000}/api/health/liveness || exit 1

CMD ["node", "dist/main"]
