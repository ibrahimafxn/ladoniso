import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as ExcelJS from 'exceljs';
import { Eleve, EleveDocument } from './eleve.schema';
import { Section, SectionDocument } from '../sections/section.schema';

/** Colonnes attendues dans le fichier d'import, dans l'ordre. */
const COLONNES = [
  'Prénom',
  'Nom',
  'Date de naissance',
  'Genre',
  'Classe',
  'Nationalité',
] as const;

// Comparées par égalité stricte (pas de .includes() sensible à la casse) :
// le comptage des doublons ne doit pas dépendre du libellé exact du message.
const MSG_DEJA_EN_BASE = 'Élève déjà présent en base';
const MSG_DOUBLON_FICHIER = 'Doublon dans le fichier';

export interface LigneImport {
  ligne: number;
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: string;
  classe: string;
  nationalite: string;
  erreurs: string[];
  valide: boolean;
}

export interface ResultatImport {
  total: number;
  valides: number;
  enErreur: number;
  doublons: number;
  lignes: LigneImport[];
  committed: boolean;
  importes: number;
}

@Injectable()
export class ElevesImportService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
  ) {}

  /**
   * Génère le modèle de fichier Excel (en-têtes + 2 lignes d'exemple)
   * que les écoles téléchargent pour préparer leur import.
   */
  async genererTemplate(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'DONISO ENT';
    const ws = wb.addWorksheet('Élèves');

    ws.columns = COLONNES.map((c) => ({ header: c, key: c, width: 22 }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1B5E20' },
    };
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

    ws.addRow(['Aya', 'Koné', '12/03/2019', 'Fille', 'PS A', 'CI']);
    ws.addRow(['Yao', 'Kouamé', '05/09/2018', 'Garçon', 'MS Baobab', 'CI']);

    // Feuille d'instructions
    const help = wb.addWorksheet('Instructions');
    help.columns = [{ width: 90 }];
    [
      "IMPORT DES ÉLÈVES — Mode d'emploi",
      '',
      "1. Renseignez une ligne par élève dans l'onglet « Élèves ».",
      '2. Colonnes obligatoires : Prénom, Nom, Date de naissance, Genre.',
      '3. Date de naissance au format JJ/MM/AAAA (ex : 12/03/2019).',
      '4. Genre : « Garçon » ou « Fille » (G / F acceptés).',
      "5. Classe : nom EXACT d'une classe déjà créée (ex : « PS A »). Laissez vide si non affecté.",
      '6. Nationalité : code pays (CI par défaut).',
      "7. Ne modifiez pas la ligne d'en-tête.",
      '8. Enregistrez puis téléversez ce fichier dans DONISO.',
    ].forEach((line) => help.addRow([line]));

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  /**
   * Analyse un fichier importé. Si `commit` est faux, retourne uniquement
   * un aperçu validé (dry-run). Si vrai, insère les lignes valides.
   */
  async analyser(
    fileBuffer: Buffer,
    ecoleId: string,
    commit: boolean,
  ): Promise<ResultatImport> {
    const wb = new ExcelJS.Workbook();
    try {
      // Cast explicite : le Buffer générique de Node (Buffer<ArrayBufferLike>)
      // et la signature attendue par ExcelJS divergent au typage, pas au runtime.
      await wb.xlsx.load(
        fileBuffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0],
      );
    } catch {
      throw new BadRequestException(
        'Fichier illisible — utilisez le modèle Excel fourni.',
      );
    }
    const ws = wb.getWorksheet('Élèves') ?? wb.worksheets[0];
    if (!ws) throw new BadRequestException('Aucune feuille de calcul trouvée.');

    // Sections de l'école indexées par nom (insensible casse/espaces).
    const sections = await this.sectionModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .select('_id nom')
      .lean();
    const sectionParNom = new Map(
      sections.map((s) => [
        this.normaliser((s as { nom: string }).nom),
        (s as { _id: Types.ObjectId })._id,
      ]),
    );

    // Élèves existants (pour détecter les doublons) : prénom+nom+naissance.
    const existants = await this.eleveModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .select('prenom nom dateNaissance')
      .lean();
    const clesExistantes = new Set(
      existants.map((e) =>
        this.cleEleve(
          (e as { prenom: string }).prenom,
          (e as { nom: string }).nom,
          (e as { dateNaissance: Date }).dateNaissance,
        ),
      ),
    );

    const lignes: LigneImport[] = [];
    const clesFichier = new Set<string>();

    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // en-tête

      const prenom = this.cellText(row.getCell(1));
      const nom = this.cellText(row.getCell(2));
      const dateNaissance = this.cellText(row.getCell(3));
      const genreRaw = this.cellText(row.getCell(4));
      const classe = this.cellText(row.getCell(5));
      const nationalite = this.cellText(row.getCell(6)) || 'CI';

      // Ligne entièrement vide → on l'ignore.
      if (!prenom && !nom && !dateNaissance && !genreRaw && !classe) return;

      const erreurs: string[] = [];
      if (!prenom) erreurs.push('Prénom manquant');
      if (!nom) erreurs.push('Nom manquant');

      const dateIso = this.parseDate(dateNaissance);
      if (!dateNaissance) erreurs.push('Date de naissance manquante');
      else if (!dateIso) erreurs.push('Date invalide (attendu JJ/MM/AAAA)');

      const genre = this.normaliserGenre(genreRaw);
      if (!genreRaw) erreurs.push('Genre manquant');
      else if (!genre) erreurs.push('Genre invalide (Garçon ou Fille)');

      if (classe && !sectionParNom.has(this.normaliser(classe))) {
        erreurs.push(`Classe « ${classe} » introuvable dans l'établissement`);
      }

      // Doublons : déjà en base, ou répété dans le fichier.
      if (dateIso && prenom && nom) {
        const cle = this.cleEleve(prenom, nom, new Date(dateIso));
        if (clesExistantes.has(cle)) erreurs.push(MSG_DEJA_EN_BASE);
        else if (clesFichier.has(cle)) erreurs.push(MSG_DOUBLON_FICHIER);
        else clesFichier.add(cle);
      }

      lignes.push({
        ligne: rowNumber,
        prenom,
        nom,
        dateNaissance,
        genre: genreRaw,
        classe,
        nationalite,
        erreurs,
        valide: erreurs.length === 0,
      });
    });

    if (lignes.length === 0) {
      throw new BadRequestException(
        'Le fichier ne contient aucune ligne exploitable.',
      );
    }

    const valides = lignes.filter((l) => l.valide);
    const doublons = lignes.filter((l) =>
      l.erreurs.some(
        (e) => e === MSG_DEJA_EN_BASE || e === MSG_DOUBLON_FICHIER,
      ),
    ).length;

    let importes = 0;
    if (commit && valides.length > 0) {
      const docs = valides.map((l) => ({
        ecoleId: new Types.ObjectId(ecoleId),
        prenom: l.prenom,
        nom: l.nom,
        dateNaissance: new Date(this.parseDate(l.dateNaissance)!),
        genre: this.normaliserGenre(l.genre),
        nationalite: l.nationalite || 'CI',
        ...(l.classe && sectionParNom.has(this.normaliser(l.classe))
          ? { sectionId: sectionParNom.get(this.normaliser(l.classe)) }
          : {}),
        actif: true,
      }));
      const inserted = await this.eleveModel.insertMany(docs, {
        ordered: false,
      });
      importes = inserted.length;
    }

    return {
      total: lignes.length,
      valides: valides.length,
      enErreur: lignes.length - valides.length,
      doublons,
      lignes,
      committed: commit,
      importes,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  private cellText(cell: ExcelJS.Cell): string {
    const v = cell.value;
    if (v === null || v === undefined) return '';
    if (v instanceof Date) {
      const jj = String(v.getDate()).padStart(2, '0');
      const mm = String(v.getMonth() + 1).padStart(2, '0');
      return `${jj}/${mm}/${v.getFullYear()}`;
    }
    if (typeof v === 'object' && 'text' in v)
      return String((v as { text: string }).text).trim();
    return String(v).trim();
  }

  private normaliser(s: string): string {
    return s.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  private normaliserGenre(g: string): 'Garçon' | 'Fille' | null {
    const n = this.normaliser(g);
    if (['garçon', 'garcon', 'g', 'm', 'masculin'].includes(n)) return 'Garçon';
    if (['fille', 'f', 'féminin', 'feminin'].includes(n)) return 'Fille';
    return null;
  }

  /** Parse JJ/MM/AAAA (ou JJ-MM-AAAA) → ISO. Retourne null si invalide. */
  private parseDate(s: string): string | null {
    const m = s.trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
    if (!m) return null;
    const [, jj, mm, aaaa] = m;
    const d = new Date(Number(aaaa), Number(mm) - 1, Number(jj));
    if (
      d.getFullYear() !== Number(aaaa) ||
      d.getMonth() !== Number(mm) - 1 ||
      d.getDate() !== Number(jj)
    )
      return null;
    // Garde-fou : âge plausible (2 à 25 ans).
    const age = (Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
    if (age < 2 || age > 25) return null;
    return d.toISOString();
  }

  private cleEleve(prenom: string, nom: string, date: Date): string {
    const d = date instanceof Date ? date : new Date(date);
    return `${this.normaliser(prenom)}|${this.normaliser(nom)}|${d.toISOString().slice(0, 10)}`;
  }
}
