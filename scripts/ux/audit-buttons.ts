#!/usr/bin/env node
/**
 * Audit des boutons Doniso.
 *
 * Le script scanne les templates Angular et classe les controles cliquables
 * par intention metier (`save`, `validate`, `delete`...). La taxonomie reste
 * volontairement identique a `ActionButtonDirective`, mais elle est copiee ici
 * pour que le script tourne sans warning de module Node.
 *
 * Usage :
 *   node --experimental-strip-types scripts/ux/audit-buttons.ts
 *   node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md
 *   node --experimental-strip-types scripts/ux/audit-buttons.ts --format=json
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
type OutputFormat = "markdown" | "json";
type ButtonAction =
  | "new"
  | "import"
  | "export"
  | "save"
  | "edit"
  | "delete"
  | "validate"
  | "reject"
  | "cancel"
  | "back"
  | "view"
  | "open"
  | "send"
  | "pay"
  | "filter"
  | "load";
type ActionSource = "explicit" | "dynamic" | "class" | "label" | "unknown";

interface Args {
  root: string;
  format: OutputFormat;
  output?: string;
  check: boolean;
  failOnUnknown: boolean;
}

interface ButtonControl {
  file: string;
  line: number;
  tag: "button" | "a" | "label";
  label: string;
  classes: string[];
  actions: ButtonAction[];
  source: ActionSource;
}

interface Audit {
  generatedAt: string;
  root: string;
  totalControls: number;
  ignoredControls: number;
  classifiedControls: number;
  unknownControls: number;
  actionCounts: Record<ButtonAction, number>;
  classCounts: Array<[string, number]>;
  labelCounts: Array<[string, number]>;
  controls: ButtonControl[];
}

const REPO_ROOT = join(fileURLToPath(import.meta.url), "..", "..", "..");
const DEFAULT_SCAN_ROOT = join(REPO_ROOT, "frontend", "src", "app");
const ACTIONS: ButtonAction[] = [
  "new",
  "import",
  "export",
  "save",
  "edit",
  "delete",
  "validate",
  "reject",
  "cancel",
  "back",
  "view",
  "open",
  "send",
  "pay",
  "filter",
  "load",
];
const ACTION_SET = new Set<string>(ACTIONS);

const ACTION_CLASS_BY_TYPE: Record<ButtonAction, string> = {
  new: "btn-action--new",
  import: "btn-action--import",
  export: "btn-action--export",
  save: "btn-action--save",
  edit: "btn-action--edit",
  delete: "btn-action--delete",
  validate: "btn-action--validate",
  reject: "btn-action--reject",
  cancel: "btn-action--cancel",
  back: "btn-action--back",
  view: "btn-action--view",
  open: "btn-action--open",
  send: "btn-action--send",
  pay: "btn-action--pay",
  filter: "btn-action--filter",
  load: "btn-action--load",
};

const ACTION_LABELS: Record<ButtonAction, string> = {
  new: "Créer / ajouter",
  import: "Importer",
  export: "Exporter",
  save: "Enregistrer",
  edit: "Modifier",
  delete: "Supprimer",
  validate: "Valider / accepter",
  reject: "Refuser",
  cancel: "Annuler / fermer",
  back: "Retour",
  view: "Voir / consulter",
  open: "Ouvrir / accéder",
  send: "Envoyer / transmettre",
  pay: "Payer / encaisser",
  filter: "Filtrer",
  load: "Charger / actualiser",
};

const ACTION_GUIDANCE: Record<
  ButtonAction,
  { role: string; mobile: string; guardrail: string }
> = {
  new: {
    role: "Action de création visible, souvent en header ou fin de liste.",
    mobile: "Bouton pleine largeur ou FAB selon contexte, icône + obligatoire.",
    guardrail: "Ne pas utiliser pour une simple sauvegarde.",
  },
  import: {
    role: "Action administrative secondaire.",
    mobile: "Placer dans un menu ou une zone d’outils si l’espace manque.",
    guardrail: "Ne pas concurrencer l’action principale de saisie.",
  },
  export: {
    role: "Action non destructive de sortie de données.",
    mobile: "Autoriser bouton compact ou menu d’actions.",
    guardrail: "Libellé clair sur le format si plusieurs exports existent.",
  },
  save: {
    role: "Action principale de formulaire.",
    mobile:
      "Accessible au pouce, pleine largeur ou centrée en bas de formulaire.",
    guardrail: "État loading explicite, pas de couleur succès.",
  },
  edit: {
    role: "Entrée en modification d’une donnée existante.",
    mobile: "Bouton secondaire ou icône crayon avec aria-label.",
    guardrail: "Ne pas remplacer la sauvegarde finale.",
  },
  delete: {
    role: "Action destructive ou irréversible.",
    mobile: "Séparer des actions principales et demander confirmation.",
    guardrail: "Ne jamais utiliser pour un simple retrait annulable.",
  },
  validate: {
    role: "Validation métier positive.",
    mobile: "Position principale si la validation est l’objectif de l’écran.",
    guardrail: "Ne pas utiliser pour enregistrer un brouillon.",
  },
  reject: {
    role: "Décision négative ou refus métier.",
    mobile: "Séparer visuellement de valider/accepter.",
    guardrail:
      "Demander un motif si la décision impacte une famille ou un dossier.",
  },
  cancel: {
    role: "Abandon, fermeture ou retour d’état.",
    mobile: "Secondaire, sous l’action principale ou dans l’appbar.",
    guardrail: "Ne pas rendre plus dominant que save/validate.",
  },
  back: {
    role: "Navigation arrière dans un parcours.",
    mobile: "Appbar ou zone haute, cible tactile stable.",
    guardrail: "Ne pas styliser comme une action métier principale.",
  },
  view: {
    role: "Consultation sans mutation.",
    mobile: "Bouton discret ou lien de détail selon densité.",
    guardrail: "Ne doit pas ouvrir un mode édition.",
  },
  open: {
    role: "Accès à un module, espace ou document.",
    mobile: "Peut être principal si c’est le prochain geste naturel.",
    guardrail: "Éviter les libellés vagues si plusieurs destinations existent.",
  },
  send: {
    role: "Transmission de message, document ou identifiants.",
    mobile: "Bouton principal du bloc d’envoi avec état Envoi…",
    guardrail: "Confirmer si l’envoi est irréversible ou externe.",
  },
  pay: {
    role: "Action financière : paiement, encaissement ou versement.",
    mobile: "Afficher montant/contexte près du bouton, confirmation explicite.",
    guardrail:
      "Ne pas confondre avec validate : paiement a un risque métier propre.",
  },
  filter: {
    role: "Réduction ou changement de vue.",
    mobile: "Ouvrir un panneau ou bottom sheet si plusieurs filtres.",
    guardrail:
      "Marquer onglets et segments simples comme ignorés si non métier.",
  },
  load: {
    role: "Chargement, actualisation, vérification ou analyse.",
    mobile: "Bouton compact avec spinner ou libellé court.",
    guardrail: "Désactiver pendant l’opération pour éviter les doubles appels.",
  },
};

function parseArgs(argv: string[]): Args {
  const args: Args = {
    root: DEFAULT_SCAN_ROOT,
    format: "markdown",
    check: false,
    failOnUnknown: false,
  };

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const [name, inlineValue] = arg.split("=", 2);
    const value = inlineValue ?? argv[i + 1];

    if (name === "--root") {
      args.root = join(REPO_ROOT, value);
      if (!inlineValue) i += 1;
    } else if (name === "--format") {
      if (value !== "markdown" && value !== "json") {
        throw new Error(`Format non supporte : ${value}`);
      }
      args.format = value;
      if (!inlineValue) i += 1;
    } else if (name === "--output") {
      args.output = join(REPO_ROOT, value);
      if (!inlineValue) i += 1;
    } else if (arg === "--check") {
      args.check = true;
    } else if (arg === "--fail-on-unknown") {
      args.failOnUnknown = true;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Option inconnue : ${arg}`);
    }
  }

  return args;
}

function printHelp(): void {
  console.log(`Usage:
  node --experimental-strip-types scripts/ux/audit-buttons.ts [options]

Options:
  --root=frontend/src/app       Dossier a scanner
  --format=markdown|json        Format de sortie
  --output=chemin               Ecrit le rapport dans un fichier
  --check                       Echoue si --output differe du rapport genere
  --fail-on-unknown             Echoue si des controles restent non classes
`);
}

function walkHtmlFiles(dir: string): string[] {
  const files: string[] = [];
  if (!existsSync(dir)) return files;

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkHtmlFiles(path).forEach((file) => files.push(file));
    } else if (entry.isFile() && path.endsWith(".html")) {
      files.push(path);
    }
  }

  return files.sort((a, b) => a.localeCompare(b));
}

function lineAt(content: string, index: number): number {
  return content.slice(0, index).split("\n").length;
}

function stripHtml(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeActionText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function enrichTemplateLabel(label: string): string {
  return label
    .replace(/ts\.t\(['"]([^'"]+)['"]\)/g, " $1 ")
    .replace(/[._-]/g, " ");
}

function resolveButtonAction(label: string): ButtonAction | null {
  const text = normalizeActionText(enrichTemplateLabel(label));
  if (!text) return null;

  if (
    /^(?:[+＋]\s*)?(?:nouveau|nouvelle|nouvel|creer|ajouter|create|add|new)\b/.test(
      text,
    )
  )
    return "new";
  if (/\b(?:import|importer|importation)\b/.test(text)) return "import";
  if (/\b(?:export|exporter|csv|excel|pdf|download|telecharger)\b/.test(text))
    return "export";
  if (/\b(?:enregistrer|sauvegarder|publier|save|saving|submit)\b/.test(text))
    return "save";
  if (/\b(?:modifier|editer|edit|update)\b/.test(text)) return "edit";
  if (/\b(?:supprimer|reinitialiser|delete|remove|reset)\b/.test(text))
    return "delete";
  if (
    /\b(?:valider|confirmer|accepter|affecter|validate|confirm|accept)\b/.test(
      text,
    )
  )
    return "validate";
  if (/\b(?:refuser|rejeter|decliner|reject|deny)\b/.test(text))
    return "reject";
  if (/^(?:x|×|✕|✖)$/.test(text)) return "cancel";
  if (/\b(?:annuler|fermer|cancel|close)\b/.test(text)) return "cancel";
  if (/^(?:←|‹)$/.test(text)) return "back";
  if (/\b(?:retour|revenir|back)\b/.test(text)) return "back";
  if (/\b(?:voir|details|consulter|view|see)\b/.test(text)) return "view";
  if (/\b(?:ouvrir|acceder|open|access)\b/.test(text)) return "open";
  if (/\b(?:envoyer|transmettre|notifier|send|notify)\b/.test(text))
    return "send";
  if (
    /\b(?:payer|paiement|encaisser|versement|pay|payment|checkout)\b/.test(text)
  )
    return "pay";
  if (/\b(?:filtrer|filtre|filtres|filter|filters)\b/.test(text))
    return "filter";
  if (
    /\b(?:charger|actualiser|recharger|analyser|verifier|load|reload|refresh|check)\b/.test(
      text,
    )
  )
    return "load";

  return null;
}

function getStaticClasses(attrs: string): string[] {
  const match = attrs.match(/\bclass\s*=\s*"([^"]*)"/);
  if (!match) return [];
  return match[1].split(/\s+/).filter(Boolean);
}

function hasActionIgnore(attrs: string): boolean {
  return /\bdata-button-action-ignore\b/.test(attrs);
}

function hasButtonLikeClass(classes: string[]): boolean {
  return classes.some((className) =>
    /(?:^|[-_])(btn|button)(?:$|[-_])/.test(className),
  );
}

function isControl(
  tag: string,
  attrs: string,
  classes: string[],
): tag is ButtonControl["tag"] {
  if (tag === "button") return true;
  if (/\bdnActionButton\b|\[dnActionButton\]/.test(attrs)) return true;
  if (/\brole\s*=\s*"button"/.test(attrs)) return true;
  return hasButtonLikeClass(classes);
}

function explicitActionAttribute(attrs: string): string | undefined {
  const match = attrs.match(
    /(?:^|\s)\[?dnActionButton\]?(?:\s*=\s*"([^"]*)")?/,
  );
  if (!match) return undefined;
  return match[1] ?? "";
}

function extractActionsFromExpression(value: string): ButtonAction[] {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "auto") return [];
  if (ACTION_SET.has(trimmed)) return [trimmed as ButtonAction];

  const actions = new Set<ButtonAction>();
  const stringLiteral = /['"]([a-z_-]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = stringLiteral.exec(trimmed))) {
    if (ACTION_SET.has(match[1])) actions.add(match[1] as ButtonAction);
  }
  return [...actions];
}

function actionFromClasses(classes: string[]): ButtonAction | null {
  for (const action of ACTIONS) {
    if (classes.includes(ACTION_CLASS_BY_TYPE[action])) return action;
  }
  return null;
}

function classifyControl(
  label: string,
  attrs: string,
  classes: string[],
): Pick<ButtonControl, "actions" | "source"> {
  const explicit = explicitActionAttribute(attrs);
  if (explicit !== undefined) {
    const actions = extractActionsFromExpression(explicit);
    if (actions.length) {
      return {
        actions,
        source: ACTION_SET.has(explicit.trim()) ? "explicit" : "dynamic",
      };
    }
    const inferred = resolveButtonAction(label);
    return inferred
      ? { actions: [inferred], source: "label" }
      : { actions: [], source: "unknown" };
  }

  const classAction = actionFromClasses(classes);
  if (classAction) return { actions: [classAction], source: "class" };

  const labelAction = resolveButtonAction(label);
  if (labelAction) return { actions: [labelAction], source: "label" };

  return { actions: [], source: "unknown" };
}

function readControls(file: string): {
  controls: ButtonControl[];
  ignored: number;
} {
  const content = readFileSync(file, "utf8");
  const controls: ButtonControl[] = [];
  let ignored = 0;
  const controlRegex = /<(button|a|label)\b([^>]*)>([\s\S]*?)<\/\1>/g;
  let match: RegExpExecArray | null;

  while ((match = controlRegex.exec(content))) {
    const [, tag, attrs, inner] = match;
    const classes = getStaticClasses(attrs);
    if (!isControl(tag, attrs, classes)) continue;
    if (hasActionIgnore(attrs)) {
      ignored += 1;
      continue;
    }

    const label = stripHtml(inner);
    const { actions, source } = classifyControl(label, attrs, classes);
    controls.push({
      file: relative(REPO_ROOT, file),
      line: lineAt(content, match.index),
      tag,
      label,
      classes,
      actions,
      source,
    });
  }

  return { controls, ignored };
}

function increment(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

function topEntries(
  map: Map<string, number>,
  limit = 30,
): Array<[string, number]> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

function runAudit(root: string): Audit {
  const actionCounts = Object.fromEntries(
    ACTIONS.map((action) => [action, 0]),
  ) as Record<ButtonAction, number>;
  const classCounts = new Map<string, number>();
  const labelCounts = new Map<string, number>();
  const controls: ButtonControl[] = [];
  let ignoredControls = 0;

  for (const file of walkHtmlFiles(root)) {
    const result = readControls(file);
    ignoredControls += result.ignored;
    controls.push(...result.controls);

    for (const control of result.controls) {
      for (const action of control.actions) actionCounts[action] += 1;
      for (const className of control.classes) {
        if (/(?:^|[-_])(btn|button)(?:$|[-_])/.test(className))
          increment(classCounts, className);
      }
      if (control.label) {
        increment(labelCounts, normalizeActionText(control.label).slice(0, 90));
      }
    }
  }

  const unknownControls = controls.filter(
    (control) => control.actions.length === 0,
  ).length;

  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    root: relative(REPO_ROOT, root),
    totalControls: controls.length,
    ignoredControls,
    classifiedControls: controls.length - unknownControls,
    unknownControls,
    actionCounts,
    classCounts: topEntries(classCounts, 60),
    labelCounts: topEntries(labelCounts, 40),
    controls,
  };
}

function cell(value: string | number): string {
  return String(value).replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function renderMarkdown(audit: Audit): string {
  const unknown = audit.controls
    .filter((control) => control.actions.length === 0)
    .slice(0, 80);
  const multiAction = audit.controls
    .filter((control) => control.actions.length > 1)
    .slice(0, 40);

  let out = "";
  out += `---\n`;
  out += `id: AUDIT_BOUTONS_ACTIONS\n`;
  out += `titre: Audit des boutons d'action Donisô\n`;
  out += `date_generation: ${audit.generatedAt}\n`;
  out += `genere_par: scripts/ux/audit-buttons.ts\n`;
  out += `statut: AUTO-GENERATED\n`;
  out += `---\n\n`;
  out += `# Audit des boutons d'action Donisô\n\n`;
  out += `> Rapport généré depuis les templates Angular de \`${audit.root}\`. Ne pas corriger les chiffres à la main : relancer le script.\n\n`;
  out += `Commande :\n\n`;
  out += `\`\`\`bash\n`;
  out += `node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md\n`;
  out += `\`\`\`\n\n`;

  out += `## Synthèse\n\n`;
  out += `| Indicateur | Valeur |\n|------------|-------:|\n`;
  out += `| Contrôles métier analysés | ${audit.totalControls} |\n`;
  out += `| Contrôles classés | ${audit.classifiedControls} |\n`;
  out += `| Contrôles non classés | ${audit.unknownControls} |\n`;
  out += `| Contrôles explicitement ignorés | ${audit.ignoredControls} |\n\n`;

  out += `## Répartition par intention\n\n`;
  out += `| Intention | Code | Nombre |\n|-----------|------|-------:|\n`;
  for (const action of ACTIONS) {
    out += `| ${cell(ACTION_LABELS[action])} | \`${action}\` | ${audit.actionCounts[action]} |\n`;
  }

  out += `\n## Recommandations par intention\n\n`;
  out += `| Code | Rôle UI | Mobile-first | Garde-fou |\n|------|---------|--------------|-----------|\n`;
  for (const action of ACTIONS) {
    const guidance = ACTION_GUIDANCE[action];
    out += `| \`${action}\` | ${cell(guidance.role)} | ${cell(guidance.mobile)} | ${cell(guidance.guardrail)} |\n`;
  }

  out += `\n## Libellés fréquents\n\n`;
  out += `| Libellé normalisé | Nombre |\n|-------------------|-------:|\n`;
  for (const [label, count] of audit.labelCounts) {
    out += `| ${cell(label || "(vide)")} | ${count} |\n`;
  }

  out += `\n## Classes bouton fréquentes\n\n`;
  out += `| Classe | Nombre |\n|--------|-------:|\n`;
  for (const [className, count] of audit.classCounts) {
    out += `| \`${cell(className)}\` | ${count} |\n`;
  }

  if (multiAction.length) {
    out += `\n## Boutons à intention dynamique\n\n`;
    out += `| Fichier | Ligne | Intentions | Libellé |\n|---------|------:|------------|---------|\n`;
    for (const control of multiAction) {
      out += `| ${cell(control.file)} | ${control.line} | ${control.actions.map((a) => `\`${a}\``).join(", ")} | ${cell(control.label)} |\n`;
    }
  }

  if (unknown.length) {
    out += `\n## Contrôles à classifier\n\n`;
    out += `| Fichier | Ligne | Tag | Classes | Libellé |\n|---------|------:|-----|---------|---------|\n`;
    for (const control of unknown) {
      out += `| ${cell(control.file)} | ${control.line} | \`${control.tag}\` | ${cell(control.classes.join(" ") || "—")} | ${cell(control.label || "—")} |\n`;
    }
  }

  out += `\n## Règles de migration\n\n`;
  out += `- Ajouter \`dnActionButton=\"...\"\` sur chaque bouton métier lorsque l'intention n'est pas évidente dans le libellé.\n`;
  out += `- Marquer \`data-button-action-ignore\` sur pagination, onglets, lecteurs média, interrupteurs, choix segmentés et boutons purement techniques.\n`;
  out += `- Remplacer progressivement les familles locales (\`dos-btn\`, \`md-btn\`, \`np-btn\`, \`ed-btn\`) par \`.btn\` + variants fermés quand l'écran est repris.\n`;
  out += `- Vérifier mobile en premier : largeur tactile, retour à la ligne, bouton principal visible au pouce.\n`;

  return `${out}\n`;
}

function render(audit: Audit, format: OutputFormat): string {
  if (format === "json") return `${JSON.stringify(audit, null, 2)}\n`;
  return renderMarkdown(audit);
}

function writeOrCheck(args: Args, content: string): void {
  if (!args.output) {
    process.stdout.write(content);
    return;
  }

  if (args.check) {
    const existing = existsSync(args.output)
      ? readFileSync(args.output, "utf8")
      : "";
    if (existing !== content) {
      console.error(
        `❌ Rapport boutons désynchronisé : ${relative(REPO_ROOT, args.output)}`,
      );
      process.exit(1);
    }
    console.log(
      `✅ Rapport boutons à jour : ${relative(REPO_ROOT, args.output)}`,
    );
    return;
  }

  mkdirSync(dirname(args.output), { recursive: true });
  writeFileSync(args.output, content);
  console.log(
    `✅ Rapport boutons généré : ${relative(REPO_ROOT, args.output)}`,
  );
}

function main(): void {
  const args = parseArgs(process.argv);
  const audit = runAudit(args.root);
  const content = render(audit, args.format);
  writeOrCheck(args, content);

  if (args.failOnUnknown && audit.unknownControls > 0) {
    console.error(
      `❌ ${audit.unknownControls} contrôles bouton restent non classés.`,
    );
    process.exit(1);
  }
}

main();
