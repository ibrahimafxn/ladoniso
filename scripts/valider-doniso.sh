#!/usr/bin/env bash
# Contrôles de la copie de travail, sans publication.
set -euo pipefail
cd "$(dirname "$0")/.."
printf 'Révision %s\n' "$(git rev-parse --short HEAD)"
export CI=true
node --experimental-strip-types scripts/docs/check-docs-coherence.ts
for project in backend frontend; do
  (
    cd "$project"
    npm run build
    export NODE_ENV=test
    if [[ "$project" == backend ]]; then
      # Garde une destination injoignable tant que les tests n’ont pas créé leur propre base.
      export MONGO_URI=mongodb://127.0.0.1:1/doniso-test-uninitialized
      export REDIS_ENABLED=false SMS_ENABLED=false FCM_ENABLED=false
      export JWT_SECRET=ci-test-secret-256-bits-minimum-length-here
      export ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000
      export MINIO_ENDPOINT=localhost MINIO_PORT=9000 MINIO_USE_SSL=false
      export MINIO_ACCESS_KEY=minioadmin MINIO_SECRET_KEY=ci-test-secret MINIO_BUCKET_PHOTOS=ent-photos-test
      export VAULT_ADDR=http://localhost:8200 VAULT_TOKEN=ci-test-token
    fi
    npm test -- --runInBand
    if [[ "$project" == backend ]]; then
      npm run test:e2e:isolation -- --runInBand
      node scripts/bench-ecoles.cjs pilote
    else
      node --check e2e/parcours-ecole.cjs
    fi
  )
done
echo 'Builds, tests unitaires, isolation et mesure pilote terminés. Les parcours navigateur et le prévol de production restent séparés.'
