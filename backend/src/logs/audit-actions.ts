import { ActionLog as A } from './journal-acces.schema';

type Rule = { methods: string[]; resource: RegExp; action: A };
const rules: Rule[] = [];
// Les chemins sont exclusivement définis ici, jamais construits à partir des filtres HTTP.
function route(methods: string, path: string, action: A) {
  rules.push({
    methods: methods.split('|'),
    resource: new RegExp('^/(?:api/v[12]/)?' + path + '/?(?:[?].*)?$'),
    action,
  });
}

const id = '[^/?]+';
function crud(path: string, create: A, update: A | null, remove: A | null) {
  route('POST', path, create);
  if (update) route('PATCH|PUT', path + '/' + id, update);
  if (remove) route('DELETE', path + '/' + id, remove);
}

crud(
  '(?:users|utilisateurs)',
  A.CREATE_UTILISATEUR,
  A.UPDATE_UTILISATEUR,
  A.DELETE_UTILISATEUR,
);
route(
  'PATCH|PUT',
  '(?:users|utilisateurs)/' + id + '/reset-password',
  A.UPDATE_UTILISATEUR,
);
route('POST', '(?:users|utilisateurs)/' + id + '/photo', A.UPDATE_UTILISATEUR);
route('POST', 'auth/register', A.CREATE_UTILISATEUR);
route('POST', 'users/enseignants/import', A.CREATE_UTILISATEUR);
route('POST', 'invitations/create', A.CREATE_UTILISATEUR);
route('POST', 'invitations/revoke/' + id, A.DELETE_UTILISATEUR);
crud('eleves', A.CREATE_ELEVE, A.UPDATE_ELEVE, A.DELETE_ELEVE);
route('POST', 'eleves/import', A.CREATE_ELEVE);
route(
  'PATCH|PUT|POST',
  'eleves/' +
    id +
    '/(?:fiche|cantine|photo|vulnerabilite|personnes-autorisees)',
  A.UPDATE_ELEVE,
);
crud(
  '(?:sections|classes)',
  A.CREATE_SECTION,
  A.UPDATE_SECTION,
  A.DELETE_SECTION,
);
route('POST', '(?:sections|classes)/reconduire', A.CREATE_SECTION);
route('POST', '(?:sections|classes)/affectations', A.UPDATE_SECTION);
crud(
  '(?:facilities|infrastructures)',
  A.CREATE_INFRASTRUCTURE,
  A.UPDATE_INFRASTRUCTURE,
  A.DELETE_INFRASTRUCTURE,
);
crud('presences', A.CREATE_PRESENCE, A.UPDATE_PRESENCE, A.DELETE_PRESENCE);
route('POST', 'presences/(?:bulk|qr/scan)', A.CREATE_PRESENCE);
route(
  'POST',
  'presences/justifications(?:/' + id + '/(?:accepter|rejeter))?',
  A.UPDATE_PRESENCE,
);
crud('inscriptions', A.CREATE_INSCRIPTION, null, A.DELETE_INSCRIPTION);
route('PUT', 'inscriptions/' + id + '/section', A.UPDATE_INSCRIPTION);
crud('messages', A.CREATE_MESSAGE, null, A.DELETE_MESSAGE);
route('POST', 'messages/vocal', A.CREATE_MESSAGE);
route('PATCH', 'messages/' + id + '/lu', A.UPDATE_MESSAGE);
crud('agenda', A.CREATE_AGENDA, A.UPDATE_AGENDA, A.DELETE_AGENDA);
route(
  'POST',
  'inscriptions/(?:cloture-annee|reinscriptions/' +
    id +
    '/(?:valider|rejeter))',
  A.UPDATE_INSCRIPTION,
);
route(
  'POST',
  'dossiers/' +
    id +
    '/(?:statut|entretien|versement|justificatifs/' +
    id +
    '/refus)',
  A.UPDATE_INSCRIPTION,
);
route(
  'PATCH',
  'portail-famille/dossiers/' + id + '(?:/autorisations)?',
  A.UPDATE_INSCRIPTION,
);
route(
  'POST',
  'referentiel/(?:repair-domaines|apply|reset-seed-mena-ci)',
  A.UPDATE_COMPETENCE,
);
route('POST', 'referentiel/seed', A.CREATE_COMPETENCE);
route('POST|DELETE', 'referentiel/' + id + '/photo', A.UPDATE_COMPETENCE);
crud('acquis', A.CREATE_ACQUIS, A.UPDATE_ACQUIS, A.DELETE_ACQUIS);
crud(
  '(?:portfolio|journal-vie)',
  A.CREATE_PORTFOLIO,
  A.UPDATE_PORTFOLIO,
  A.DELETE_PORTFOLIO,
);
route(
  'PATCH',
  '(?:portfolio|journal-vie)/' + id + '/validation',
  A.UPDATE_PORTFOLIO,
);
route('POST', 'sante', A.CREATE_SANTE);
route('PATCH|PUT', 'sante(?:/[^?]+)?', A.UPDATE_SANTE);
route('POST|PATCH|PUT', 'famille(?:/[^?]+)?', A.UPDATE_FAMILLE);
route(
  'POST|DELETE',
  'eleves/' + id + '/famille/parents(?:/' + id + ')?',
  A.UPDATE_FAMILLE,
);
crud(
  'referentiel',
  A.CREATE_COMPETENCE,
  A.UPDATE_COMPETENCE,
  A.DELETE_COMPETENCE,
);
crud('galerie', A.CREATE_GALERIE, null, A.DELETE_GALERIE);
crud(
  'emploi-du-temps',
  A.CREATE_EMPLOI_DU_TEMPS,
  A.UPDATE_EMPLOI_DU_TEMPS,
  A.DELETE_EMPLOI_DU_TEMPS,
);
route(
  'PATCH',
  'emploi-du-temps/(?:reglages/mode|propositions/' + id + ')',
  A.UPDATE_EMPLOI_DU_TEMPS,
);
route('PATCH', '(?:auth|parent-profile)/me', A.UPDATE_UTILISATEUR);
route('POST', 'auth/change-password', A.UPDATE_UTILISATEUR);
route('POST', 'dossiers/' + id + '/inscrire', A.CREATE_INSCRIPTION);
route('PATCH', 'dossiers/' + id + '/fiche', A.UPDATE_INSCRIPTION);
route('DELETE', 'dossiers/' + id, A.DELETE_INSCRIPTION);
route('POST', 'consentements/' + id + '/revoke', A.REVOKE_CONSENTEMENT);
crud('cantine', A.CREATE_CANTINE, A.UPDATE_CANTINE, A.DELETE_CANTINE);
route('PATCH|PUT', 'cantine/repas/' + id, A.SAISIE_REPAS_CANTINE);
route('POST', 'export(?:/[^?]+)?', A.EXPORT);
route('GET', 'eleves/' + id + '/export(?:-acquis)?', A.EXPORT);
route(
  'GET',
  '(?:rapports|statmen|connecteur-sige)/export(?:-sige-locaux)?',
  A.EXPORT,
);
route(
  'GET',
  '(?:evaluations/bulletin|carnet-numerique/bulletin|carnet-numerique/eleve)/' +
    id +
    '(?:/dossier)?/pdf',
  A.EXPORT,
);

// Ces modules écrivent une entrée métier lors du succès. Leur ancienne
// trace HTTP ne doit pas compter comme une seconde action dans les filtres.
const dedicated: Rule[] = [];
function domain(method: string, path: string, action: A) {
  dedicated.push({
    methods: [method],
    resource: new RegExp('^/(?:api/v[12]/)?' + path + '/?$'),
    action,
  });
}
domain('POST', 'auth/logout', A.LOGOUT);
domain('GET', 'eleves/' + id + '/sante', A.ACCESS_SANTE);
domain('PUT', 'eleves/' + id + '/sante', A.UPDATE_SANTE);
domain(
  'POST',
  'eleves/' +
    id +
    '/sante/(?:proposition-parent|demande-parent/(?:accepter|rejeter))',
  A.UPDATE_SANTE,
);
domain('GET', 'eleves/' + id + '/famille', A.ACCESS_FAMILLE);
domain('PUT', 'eleves/' + id + '/famille', A.UPDATE_FAMILLE);
domain('GET', 'messages/[a-fA-F0-9]{24}', A.ACCESS_MESSAGE);
domain(
  'GET',
  '(?:registre-)?consentements/[a-fA-F0-9]{24}',
  A.ACCESS_CONSENTEMENT,
);
domain('POST', '(?:registre-)?consentements', A.CREATE_CONSENTEMENT);
domain(
  'DELETE',
  '(?:consentements/' + id + '|registre-consentements/' + id + '/' + id + ')',
  A.REVOKE_CONSENTEMENT,
);
domain('POST', 'carnet-numerique/observations', A.CREATE_OBSERVATION);
domain(
  'PATCH',
  'carnet-numerique/observations/' + id + '/validation',
  A.VALIDATE_OBSERVATION,
);
domain('DELETE', 'carnet-numerique/observations/' + id, A.DELETE_OBSERVATION);
domain('GET', 'logs/' + id + '/export', A.EXPORT);
domain('GET', 'rgpd/export/' + id + '(?:/pdf)?', A.EXPORT);
domain('DELETE', 'rgpd/effacement/' + id, A.DELETE);
domain('POST', 'rgpd/rectification', A.UPDATE_ELEVE);

export function domainAction(method: string, resource: string) {
  return dedicated.find(
    (r) => r.methods.includes(method) && r.resource.test(resource),
  )?.action;
}

export function resolveAction(
  method: string,
  resource: string,
  result?: unknown,
): A {
  const action =
    rules.find((r) => r.methods.includes(method) && r.resource.test(resource))
      ?.action ?? fallback(method);
  // POST /acquis effectue un upsert. Mongoose date la création et la
  // modification du même instant uniquement lors de l’insertion.
  if (
    action === A.CREATE_ACQUIS &&
    result &&
    typeof result === 'object' &&
    'createdAt' in result &&
    'updatedAt' in result &&
    result.createdAt instanceof Date &&
    result.updatedAt instanceof Date &&
    result.updatedAt > result.createdAt
  )
    return A.UPDATE_ACQUIS;
  return action;
}

function fallback(method: string): A {
  return method === 'GET'
    ? A.READ
    : method === 'DELETE'
      ? A.DELETE
      : A.MUTATION;
}

// Réinterpréter les anciens codes génériques sans toucher aux données signées.
// Le même prédicat Mongo est utilisé pour le comptage et la pagination.
export function actionFilter(action: string) {
  if ([A.READ, A.MUTATION, A.DELETE].includes(action as A)) {
    const exclusions = rules.flatMap((r) =>
      r.methods
        .filter((m) => fallback(m) === action)
        .map((method) => ({ method, ressource: r.resource })),
    );
    return { action, $nor: exclusions };
  }
  const aliases = rules
    .filter((r) => r.action === action)
    .flatMap((r) =>
      r.methods.map((method) => ({
        action: fallback(method),
        method,
        ressource: r.resource,
      })),
    );
  return aliases.length ? { $or: [{ action }, ...aliases] } : { action };
}

export function displayEntry<
  T extends { action: string; method?: string | null; ressource: string },
>(entry: T) {
  if (!entry.method || entry.action !== fallback(entry.method)) return entry;
  const resolvedAction = resolveAction(entry.method, entry.ressource);
  return resolvedAction === entry.action ? entry : { ...entry, resolvedAction };
}
