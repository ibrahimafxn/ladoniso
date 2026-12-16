/**
 * Mesure exploratoire de deux builds de production, sur une session fictive.
 * Node >= 22 et Chromium requis. Aucune API distante n'est appelée : les requêtes
 * métier sont interceptées avec une latence fixe de 250 ms, tout autre accès
 * distant est bloqué. Chaque scénario utilise un profil temporaire distinct.
 * stdout contient les mesures et le JSON complet ; les builds sont lus seulement.
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const os = require('node:os');
const args = process.argv.slice(2);
const beforeDir = args[0],
  afterDir = args[1];
const chrome = process.env.CHROME_BIN;
if (!beforeDir || !afterDir || !chrome) {
  console.error(
    'Usage: CHROME_BIN=/chemin/chrome node scripts/benchmark-startup.cjs AVANT/browser APRES/browser',
  );
  process.exit(1);
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const school = 'aaaaaaaaaaaaaaaaaaaaaaaa',
  slug = 'groupe-scolaire-clair-de-lune';
const brand = {
  _id: school,
  slug,
  nom: 'Clair de lune',
  ville: 'Abidjan',
  typeEtablissement: 'maternelle_primaire',
  allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
  theme: { preset: 'standard-doniso' },
  logoUrl: null,
  loginMarketingUrl: null,
};
const config = {
  anneeScolaireActive: '2026-2027',
  anneesScolaires: [{ code: '2026-2027', statut: 'active', periodes: [], verrouillee: false }],
};
const overview = {
  compteurs: { elevesActifs: 3, messagesNonLus: 0 },
  presencesAujourdhui: {
    date: '2026-12-13',
    present: 3,
    absent: 0,
    justifie: 0,
    cantine: 0,
    total: 3,
    tauxPresence: 100,
    jourFerme: false,
  },
  acquis: { periode: '2026-2027', total: 0, parNiveau: {}, tauxAcquis: 0 },
  presences7jours: [],
  elevesParSection: [],
  elevesArchives: 0,
  prochainsEvenements: [],
  inscriptionsRecentes: [],
  pointageJour: { nbPointes: 0, nbPresents: 0, nbPartis: 0 },
  alertesSecurite: { avecAllergie: 0, avecTraitement: 0, sansSortieAutorisee: 0 },
  elevesSansClasse: 0,
  reinscriptionsEnAttente: 0,
  integrite: { effectifsFiables: true, elevesOrphelins: 0 },
};
async function run(directory, label, options = {}) {
  const server = http.createServer((req, res) => {
    let file = path.join(directory, new URL(req.url, 'http://local').pathname);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory())
      file = path.join(directory, 'index.html');
    const ext = path.extname(file);
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.woff2': 'font/woff2',
      }[ext] || 'application/octet-stream',
    );
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'doniso-bench-profile-'));
  const browser = spawn(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let ws;
  try {
    const active = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 200 && !fs.existsSync(active); i++) await pause(100);
    if (!fs.existsSync(active)) throw Error('Navigateur indisponible');
    const port = fs.readFileSync(active, 'utf8').split('\n')[0];
    const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    ws = new WebSocket(pages.find((x) => x.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    let id = 0;
    const waiting = new Map();
    const requests = [],
      errors = [];
    const started = Date.now();
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const key = ++id;
        waiting.set(key, { resolve, reject });
        ws.send(JSON.stringify({ id: key, method, params }));
      });
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const job = waiting.get(message.id);
        if (job) {
          waiting.delete(message.id);
          message.error ? job.reject(message.error) : job.resolve(message.result);
        }
        return;
      }
      if (message.method === 'Runtime.exceptionThrown')
        errors.push(
          message.params.exceptionDetails.text +
            ' ' +
            (message.params.exceptionDetails.exception?.description || ''),
        );
      if (message.method === 'Fetch.requestPaused')
        void (async () => {
          const { requestId, request } = message.params;
          const url = new URL(request.url);
          if (request.url.startsWith(origin)) return send('Fetch.continueRequest', { requestId });
          if (!url.pathname.includes('/api/v1/'))
            return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
          const endpoint = url.pathname.split('/api/v1')[1];
          requests.push({ method: request.method, path: endpoint, at: Date.now() - started });
          if (
            options.failBranding &&
            endpoint.endsWith('login-branding') &&
            request.method !== 'OPTIONS'
          )
            return send('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' });
          let body = [];
          if (endpoint.endsWith('login-branding')) body = brand;
          else if (endpoint.endsWith('/annees-scolaires')) body = config;
          else if (endpoint.endsWith('/profil') || endpoint === '/schools/mon-ecole')
            body = { ...brand, ...config };
          else if (endpoint.endsWith('/vue-ensemble')) body = overview;
          else if (endpoint.endsWith('/required/me')) body = { allAccepted: true, required: [] };
          else if (endpoint.endsWith('/non-lus')) body = { nonLus: 0, nonLusVocaux: 0 };
          else if (endpoint.endsWith('/non-lues')) body = { nonLues: 0 };
          if (request.method !== 'OPTIONS') await pause(250);
          await send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 200,
            responseHeaders: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Access-Control-Allow-Origin', value: origin },
              { name: 'Access-Control-Allow-Headers', value: 'Authorization,Content-Type' },
              { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PATCH,OPTIONS' },
            ],
            body: Buffer.from(JSON.stringify(body)).toString('base64'),
          });
        })().catch(() => {});
    };
    await send('Emulation.setDeviceMetricsOverride', {
      width: options.mobile ? 390 : 1280,
      height: options.mobile ? 844 : 900,
      deviceScaleFactor: 1,
      mobile: !!options.mobile,
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['wss://*', 'ws://*'] });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'benchmark-user',
        email: 'benchmark@invalid.test',
        prenom: 'Démo',
        realm_access: { roles: ['ADMIN'] },
        ecole_id: school,
        ecole_slug: slug,
        mfa_required: false,
        mfa_verified: true,
        must_change_password: false,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    const setup = `try{delete Navigator.prototype.serviceWorker;}catch(_){};localStorage.setItem('ent_access_token','header.${payload}.signature');localStorage.setItem('doniso-pwa-school-id','${school}');localStorage.setItem('doniso-login-branding',JSON.stringify(${JSON.stringify(options.cold ? {} : { [school]: brand, [slug]: brand })}));localStorage.setItem('doniso.uiPreferences.${school}.benchmark-user',JSON.stringify({theme:'light',palette:'clair-de-lune',density:'standard',fontSize:'normal'}));window.__bench={themes:[],dataAt:null};function sample(){const root=document.querySelector('.app-body');if(root){const theme=root.dataset.schoolTheme||'none';if(window.__bench.themes.at(-1)?.theme!==theme)window.__bench.themes.push({theme,primary:getComputedStyle(root).getPropertyValue('--color-primary'),at:performance.now()})}if(window.__bench.dataAt===null&&document.querySelector('.d-hero__stat-value'))window.__bench.dataAt=performance.now();if(performance.now()<4000)requestAnimationFrame(sample)}requestAnimationFrame(sample);`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: setup });
    await send('Page.navigate', { url: `${origin}/${slug}/logiciel/dashboard` });
    await pause(4000);
    const result = await send('Runtime.evaluate', {
      expression:
        'JSON.stringify({...window.__bench,url:location.pathname,loader:!!document.querySelector("app-global-loading")})',
      returnByValue: true,
    });
    const metrics = JSON.parse(result.result.value);
    return {
      label,
      ...metrics,
      requests: requests.filter((x) => x.method !== 'OPTIONS' && !x.path.includes('manifest')),
      errors,
    };
  } finally {
    ws?.close();
    browser.kill('SIGTERM');
    server.close();
    await pause(500);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
(async () => {
  const results = [];
  const runs = [];
  for (let i = 0; i < 3; i++) {
    runs.push([beforeDir, 'avant-' + i, {}]);
    runs.push([afterDir, 'après-' + i, {}]);
  }
  runs.push(
    [afterDir, 'sans-cache', { cold: true }],
    [afterDir, 'branding-indisponible', { failBranding: true }],
    [afterDir, 'mobile', { mobile: true }],
  );
  for (const [directory, label, options] of runs) {
    const result = await run(directory, label, options);
    results.push(result);
    console.log(
      JSON.stringify({
        label,
        themes: result.themes,
        dataAt: result.dataAt,
        loader: result.loader,
        requests: result.requests.length,
        errors: result.errors,
      }),
    );
  }
  console.log(JSON.stringify({ results }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
