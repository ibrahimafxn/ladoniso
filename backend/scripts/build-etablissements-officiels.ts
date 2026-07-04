/**
 * Construit le referentiel local des etablissements secondaires publies par le MENA.
 *
 * Sources officielles :
 * - https://www.education.gouv.ci/index.php/Reseaux/etablissement
 *
 * Usage :
 *   npx ts-node -r tsconfig-paths/register scripts/build-etablissements-officiels.ts
 *   npx ts-node -r tsconfig-paths/register scripts/build-etablissements-officiels.ts --download
 */
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'fs';
import { get } from 'https';
import { basename, dirname, resolve } from 'path';
import { spawnSync } from 'child_process';

type SourceKind = 'college_public' | 'lycee_public' | 'secondaire_prive';
type TypeEtablissement = 'college' | 'lycee' | 'mixte';
type TypeGestion = 'public' | 'prive';

interface SourceConfig {
  kind: SourceKind;
  label: string;
  sourceUrl: string;
  pdfPath: string;
  typeGestion: TypeGestion;
}

interface EtablissementOfficiel {
  id: string;
  codeDsps: string;
  anneeScolaire: string;
  nom: string;
  nomNormalise: string;
  categorieSource: SourceKind;
  typeEtablissement: TypeEtablissement;
  typeGestion: TypeGestion;
  statutSource: string;
  regimeSource: string;
  milieuSource: string;
  zoneImplantation: 'urbaine' | 'rurale' | null;
  regionAdministrative: string | null;
  regionDrena: string | null;
  codeDrena: string | null;
  localisationSource: string | null;
  source: {
    organisme: string;
    page: string;
    url: string;
    pdf: string;
    extraction: string;
  };
  qualite: {
    cleDedoublonnage: string;
    doublonCodeDsps: boolean;
    confiance: number;
    alertes: string[];
  };
}

const ROOT = resolve(__dirname, '..');
const DATA_DIR = resolve(__dirname, 'data/etablissements-officiels');
const RAW_DIR = resolve(DATA_DIR, 'raw');
const GENERATED_DIR = resolve(DATA_DIR, 'generated');
const SOURCE_PAGE = 'https://www.education.gouv.ci/index.php/Reseaux/etablissement';

const SOURCES: SourceConfig[] = [
  {
    kind: 'college_public',
    label: 'Liste des colleges publics',
    sourceUrl: 'https://www.education.gouv.ci/assets/pdf/Reseau/Etablissement/fichier_12.pdf',
    pdfPath: resolve(RAW_DIR, 'colleges-publics.pdf'),
    typeGestion: 'public',
  },
  {
    kind: 'lycee_public',
    label: 'Liste des lycees publics',
    sourceUrl: 'https://www.education.gouv.ci/assets/pdf/Reseau/Etablissement/fichier_13.pdf',
    pdfPath: resolve(RAW_DIR, 'lycees-publics.pdf'),
    typeGestion: 'public',
  },
  {
    kind: 'secondaire_prive',
    label: 'Liste des etablissements prives',
    sourceUrl: 'https://www.education.gouv.ci/assets/pdf/Reseau/Etablissement/fichier_11.pdf',
    pdfPath: resolve(RAW_DIR, 'etablissements-prives.pdf'),
    typeGestion: 'prive',
  },
];

const DRENA = [
  ['DRENA-ABG', 'Abengourou'],
  ['DRENA-ABJ-1', 'Abidjan 1'],
  ['DRENA-ABJ-2', 'Abidjan 2'],
  ['DRENA-ABJ-3', 'Abidjan 3'],
  ['DRENA-ABJ-4', 'Abidjan 4'],
  ['DRENA-ABS', 'Aboisso'],
  ['DRENA-ADZ', 'Adzope'],
  ['DRENA-AGB', 'Agboville'],
  ['DRENA-BDK', 'Bondoukou'],
  ['DRENA-BNG', 'Bongouanou'],
  ['DRENA-BFL', 'Bouafle'],
  ['DRENA-BKE-1', 'Bouake 1'],
  ['DRENA-BKE-2', 'Bouake 2'],
  ['DRENA-BNA', 'Bouna'],
  ['DRENA-BND', 'Boundiali'],
  ['DRENA-DAB', 'Dabou'],
  ['DRENA-DLA', 'Daloa'],
  ['DRENA-DAN', 'Danane'],
  ['DRENA-DAO', 'Daoukro'],
  ['DRENA-DMK', 'Dimbokro'],
  ['DRENA-DIV', 'Divo'],
  ['DRENA-DUE', 'Duekoue'],
  ['DRENA-FER', 'Ferkessedougou'],
  ['DRENA-GGN', 'Gagnoa'],
  ['DRENA-GBS', 'Grand-Bassam'],
  ['DRENA-GUI', 'Guiglo'],
  ['DRENA-ISS', 'Issia'],
  ['DRENA-KAT', 'Katiola'],
  ['DRENA-KOR', 'Korhogo'],
  ['DRENA-MAN', 'Man'],
  ['DRENA-MNK', 'Mankono'],
  ['DRENA-MIN', 'Minignan'],
  ['DRENA-ODN', 'Odienne'],
  ['DRENA-SP', 'San-Pedro'],
  ['DRENA-SAS', 'Sassandra'],
  ['DRENA-SEG', 'Seguela'],
  ['DRENA-SIN', 'Sinfra'],
  ['DRENA-SOU', 'Soubre'],
  ['DRENA-TIA', 'Tiassale'],
  ['DRENA-TOU', 'Touba'],
  ['DRENA-YKR', 'Yamoussoukro'],
] as const;

const DRENA_ALIASES: Record<string, string[]> = {
  'DRENA-ABG': ['ABENGOUR OU'],
  'DRENA-BDK': ['BONDOUKO U'],
  'DRENA-BNG': ['BONGOUAN OU'],
  'DRENA-FER': ['FERKESSEDO UGOU', 'FERKESSEDOUG OU'],
  'DRENA-GBS': ['GRAND- BASSAM'],
  'DRENA-SP': ['SAN- PEDRO'],
  'DRENA-YKR': ['YAMOUSSO UKRO', 'YAMOUSSOUKR O'],
};

const REGIONS = [
  'ABIDJAN',
  'AGNEBY-TIASSA',
  'BAFING',
  'BAGOUE',
  'BELIER',
  'BERE',
  'BOUNKANI',
  'CAVALLY',
  'FOLON',
  'GBEKE',
  'GBOKLE',
  'GOH',
  'GONTOUGO',
  'GRANDS-PONTS',
  'GUEMON',
  'HAMBOL',
  'HAUT-SASSANDRA',
  'IFFOU',
  'INDENIE-DJUABLIN',
  'KABADOUGOU',
  'LA ME',
  'LOH-DJIBOUA',
  'MARAHOUE',
  'MORONOU',
  'NAWA',
  'NZI',
  'PORO',
  'SAN-PEDRO',
  'SUD-COMOE',
  'TCHOLOGO',
  'TONKPI',
  'WORODOUGOU',
  'YAMOUSSOUKRO',
];

const SCHOOL_NAME_START =
  /^(ACADEMIE|C\.E\.G\.|CEG|CEST|CENTRE|C0LLEGE|COLEGE|COLLEGE|COLLÈGE|COLLGE|COLLLEGE|COLLECE|COMEF|COMPLEXE|COOLEGE|COPESS|COURS|ECOLE|EESGTP|EPC|ETABLISSEMENTS|GOLLEGE|GROUP|GROUPE|IEGT|IFED|IMEX|INSTITUT|INSTITUTION|INSTIUT|INSTUTUT|IRFT|ISTG|LYCEE|LYCÉE|PENSIONNAT|SEMINAIRE|SECONDAIRE)(\b|\.|\s|$)/;

function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true });
}

function download(url: string, target: string): Promise<void> {
  ensureDir(dirname(target));

  return new Promise((resolvePromise, reject) => {
    const file = createWriteStream(target);
    get(url, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        file.close();
        download(response.headers.location, target).then(resolvePromise).catch(reject);
        return;
      }
      if (response.statusCode !== 200) {
        file.close();
        reject(new Error(`Telechargement impossible ${url} : HTTP ${response.statusCode}`));
        return;
      }
      response.pipe(file);
      file.on('finish', () => file.close(() => resolvePromise()));
    }).on('error', (error) => {
      file.close();
      reject(error);
    });
  });
}

function extractPdfText(pdfPath: string): string {
  const result = spawnSync('pdftotext', ['-raw', pdfPath, '-'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`pdftotext a echoue pour ${pdfPath}: ${result.stderr}`);
  }
  return result.stdout;
}

function compact(value: string): string {
  return value
    .replace(/\f/g, ' ')
    .replace(/\u0000/g, '')
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/\s+([,;:])/g, '$1')
    .trim();
}

function sansAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normaliseRecherche(value: string): string {
  return sansAccents(compact(value)).replace(/[’']/g, "'").toUpperCase();
}

function normaliseNom(value: string): string {
  return normaliseRecherche(value)
    .replace(/\bC0LLEGE\b/g, 'COLLEGE')
    .replace(/\bCOLEGE\b/g, 'COLLEGE')
    .replace(/\bCOLLGE\b/g, 'COLLEGE')
    .replace(/\bCOLLLEGE\b/g, 'COLLEGE')
    .replace(/\bCOLLECE\b/g, 'COLLEGE')
    .replace(/\bCOOLEGE\b/g, 'COLLEGE')
    .replace(/\bGOLLEGE\b/g, 'COLLEGE')
    .replace(/\bGROUP\b/g, 'GROUPE')
    .replace(/\bMODRENE\b/g, 'MODERNE')
    .replace(/\s*-\s*/g, '-');
}

function slug(value: string): string {
  return normaliseRecherche(value)
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function inferTypeEtablissement(kind: SourceKind, nom: string): TypeEtablissement {
  if (kind === 'college_public') return 'college';
  if (kind === 'lycee_public') return 'lycee';

  const normalized = normaliseRecherche(nom);
  if (/\bLYCEE\b/.test(normalized)) return 'lycee';
  if (/\bCOLLEGE\b/.test(normalized)) return 'college';
  return 'mixte';
}

function inferRegionAdministrative(localisation: string): string | null {
  const normalized = normaliseRecherche(localisation);
  const region = REGIONS
    .sort((a, b) => b.length - a.length)
    .find((candidate) => normalized.startsWith(candidate));
  return region ?? null;
}

function findDrena(body: string): { code: string; nom: string; start: number; end: number } | null {
  const normalizedBody = normaliseRecherche(body);
  const candidates: Array<{ code: string; nom: string; start: number; end: number; score: number }> = [];

  for (const [code, nom] of DRENA) {
    const names = [nom, ...(DRENA_ALIASES[code] ?? [])];
    for (const name of names) {
      const normalizedName = normaliseRecherche(name);
      let from = 0;
      while (from < normalizedBody.length) {
        const start = normalizedBody.indexOf(normalizedName, from);
        if (start === -1) break;

        const end = start + normalizedName.length;
        const after = normalizedBody.slice(end).trimStart();
        const score = SCHOOL_NAME_START.test(after) ? 10 : 0;
        candidates.push({ code, nom, start, end, score });
        from = end;
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || b.start - a.start);
  return candidates[0] ?? null;
}

function parseRecord(source: SourceConfig, rawRecord: string, index: number): EtablissementOfficiel | null {
  const alertes: string[] = [];
  const record = compact(rawRecord);
  const codeMatch = record.match(/\b2021_2022\s+(\d{6})\b/);
  if (!codeMatch) {
    return null;
  }

  const codeDsps = codeMatch[1];
  let body = record.slice((codeMatch.index ?? 0) + codeMatch[0].length).trim();

  const tailMatch = body.match(/\s+(Urbain|Rural)\s+(Public|Privé|Prive)\s+(Mixte|Fille|Garçon|Garcon)\s*$/i);
  const milieuSource = tailMatch ? titleCase(tailMatch[1]) : '';
  const statutSource = tailMatch ? titleCase(tailMatch[2]).replace('Prive', 'Privé') : '';
  const regimeSource = tailMatch ? titleCase(tailMatch[3]).replace('Garcon', 'Garçon') : '';
  if (tailMatch) {
    body = body.slice(0, tailMatch.index).trim();
  } else {
    alertes.push('milieu_statut_regime_introuvable');
  }

  const drena = findDrena(body);
  let localisationSource: string | null = null;
  let nom = body;
  if (drena) {
    localisationSource = compact(body.slice(0, drena.start));
    nom = compact(body.slice(drena.end));
  } else {
    alertes.push('drena_introuvable');
  }

  if (!SCHOOL_NAME_START.test(normaliseNom(nom))) {
    alertes.push('nom_etablissement_a_verifier');
  }

  const nomNormalise = normaliseNom(nom);
  const confiance = Math.max(
    0.2,
    1
      - (alertes.includes('drena_introuvable') ? 0.25 : 0)
      - (alertes.includes('milieu_statut_regime_introuvable') ? 0.2 : 0)
      - (alertes.includes('nom_etablissement_a_verifier') ? 0.15 : 0),
  );

  return {
    id: `CI-MENA-${codeDsps}`,
    codeDsps,
    anneeScolaire: '2021_2022',
    nom,
    nomNormalise,
    categorieSource: source.kind,
    typeEtablissement: inferTypeEtablissement(source.kind, nom),
    typeGestion: source.typeGestion,
    statutSource,
    regimeSource,
    milieuSource,
    zoneImplantation: milieuSource === 'Urbain' ? 'urbaine' : milieuSource === 'Rural' ? 'rurale' : null,
    regionAdministrative: localisationSource ? inferRegionAdministrative(localisationSource) : null,
    regionDrena: drena?.nom ?? null,
    codeDrena: drena?.code ?? null,
    localisationSource,
    source: {
      organisme: 'Ministere de l Education Nationale et de l Alphabetisation - Cote d Ivoire',
      page: SOURCE_PAGE,
      url: source.sourceUrl,
      pdf: basename(source.pdfPath),
      extraction: `${source.label} - ligne source approx. ${index + 1}`,
    },
    qualite: {
      cleDedoublonnage: `${codeDsps}:${slug(nomNormalise)}`,
      doublonCodeDsps: false,
      confiance,
      alertes,
    },
  };
}

function titleCase(value: string): string {
  const lower = sansAccents(value).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function parseSource(source: SourceConfig): EtablissementOfficiel[] {
  const text = extractPdfText(source.pdfPath);
  return text
    .split(/(?=\b2021_2022\b)/g)
    .map((chunk, index) => parseRecord(source, chunk, index))
    .filter((item): item is EtablissementOfficiel => item !== null);
}

function markDuplicates(items: EtablissementOfficiel[]): EtablissementOfficiel[] {
  const byCode = new Map<string, EtablissementOfficiel[]>();
  for (const item of items) {
    const bucket = byCode.get(item.codeDsps) ?? [];
    bucket.push(item);
    byCode.set(item.codeDsps, bucket);
  }

  for (const bucket of byCode.values()) {
    if (bucket.length <= 1) continue;
    bucket.forEach((item, index) => {
      item.id = `${item.id}-${index + 1}`;
      item.qualite.doublonCodeDsps = true;
      item.qualite.alertes.push('code_dsps_duplique');
      item.qualite.confiance = Math.max(0.2, item.qualite.confiance - 0.2);
    });
  }

  return items;
}

function toCsv(items: EtablissementOfficiel[]): string {
  const headers = [
    'id',
    'codeDsps',
    'anneeScolaire',
    'nom',
    'nomNormalise',
    'categorieSource',
    'typeEtablissement',
    'typeGestion',
    'statutSource',
    'regimeSource',
    'milieuSource',
    'zoneImplantation',
    'regionAdministrative',
    'regionDrena',
    'codeDrena',
    'localisationSource',
    'cleDedoublonnage',
    'doublonCodeDsps',
    'confiance',
    'alertes',
    'sourcePdf',
    'sourceUrl',
  ];

  const rows = items.map((item) => [
    item.id,
    item.codeDsps,
    item.anneeScolaire,
    item.nom,
    item.nomNormalise,
    item.categorieSource,
    item.typeEtablissement,
    item.typeGestion,
    item.statutSource,
    item.regimeSource,
    item.milieuSource,
    item.zoneImplantation ?? '',
    item.regionAdministrative ?? '',
    item.regionDrena ?? '',
    item.codeDrena ?? '',
    item.localisationSource ?? '',
    item.qualite.cleDedoublonnage,
    item.qualite.doublonCodeDsps ? 'true' : 'false',
    item.qualite.confiance.toFixed(2),
    item.qualite.alertes.join('|'),
    item.source.pdf,
    item.source.url,
  ]);

  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

function csvCell(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function buildReport(items: EtablissementOfficiel[]) {
  const bySource = countBy(items, (item) => item.categorieSource);
  const byDrena = countBy(items.filter((item) => item.regionDrena), (item) => item.regionDrena!);
  const byType = countBy(items, (item) => item.typeEtablissement);
  const byGestion = countBy(items, (item) => item.typeGestion);
  const alerts = countBy(
    items.flatMap((item) => item.qualite.alertes),
    (item) => item,
  );

  return {
    generatedAt: new Date().toISOString(),
    sourcePage: SOURCE_PAGE,
    total: items.length,
    bySource,
    byType,
    byGestion,
    byDrena,
    alerts,
    confidence: {
      min: Math.min(...items.map((item) => item.qualite.confiance)),
      average: Number((items.reduce((sum, item) => sum + item.qualite.confiance, 0) / items.length).toFixed(3)),
    },
  };
}

function countBy<T>(items: T[], keyFn: (item: T) => string): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const key = keyFn(item);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
}

async function main(): Promise<void> {
  ensureDir(RAW_DIR);
  ensureDir(GENERATED_DIR);

  const shouldDownload = process.argv.includes('--download');
  for (const source of SOURCES) {
    if (shouldDownload || !existsSync(source.pdfPath)) {
      console.log(`Telechargement ${source.label}...`);
      await download(source.sourceUrl, source.pdfPath);
    }
  }

  const items = markDuplicates(
    SOURCES.flatMap((source) => {
      console.log(`Extraction ${source.label}...`);
      return parseSource(source);
    }),
  ).sort((a, b) => a.codeDsps.localeCompare(b.codeDsps) || a.nom.localeCompare(b.nom));

  const jsonPath = resolve(GENERATED_DIR, 'etablissements-officiels.json');
  const csvPath = resolve(GENERATED_DIR, 'etablissements-officiels.csv');
  const reportPath = resolve(GENERATED_DIR, 'rapport-etablissements-officiels.json');

  writeFileSync(jsonPath, JSON.stringify(items, null, 2) + '\n');
  writeFileSync(csvPath, toCsv(items));
  writeFileSync(reportPath, JSON.stringify(buildReport(items), null, 2) + '\n');

  console.log(`\nReferentiel genere : ${items.length} etablissements`);
  console.log(`- ${jsonPath}`);
  console.log(`- ${csvPath}`);
  console.log(`- ${reportPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
