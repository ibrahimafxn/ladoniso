import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { hash } from 'bcryptjs';
import { randomInt } from 'crypto';
import * as ExcelJS from 'exceljs';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import {
  isStrongPassword,
  STRONG_PASSWORD_MIN_LENGTH,
} from '../common/validators/strong-password.validator';

const COLONNES = [
  'Prénom',
  'Nom',
  'Email',
  'Téléphone',
  'Mot de passe',
] as const;
const SALT_ROUNDS = 12;

export interface LigneImportEnseignant {
  ligne: number;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  /** Mot de passe à communiquer — rempli uniquement après import effectif. */
  motDePasse: string | null;
  motDePasseGenere: boolean;
  erreurs: string[];
  valide: boolean;
}

export interface ResultatImportEnseignants {
  total: number;
  valides: number;
  enErreur: number;
  lignes: LigneImportEnseignant[];
  committed: boolean;
  importes: number;
}

@Injectable()
export class EnseignantsImportService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  /** Génère le modèle Excel d'import des enseignants. */
  async genererTemplate(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'DONISO ENT';
    const ws = wb.addWorksheet('Enseignants');
    ws.columns = COLONNES.map((c) => ({ header: c, key: c, width: 24 }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1B5E20' },
    };

    ws.addRow([
      'Awa',
      'Traoré',
      'awa.traore@ecole.ci',
      '+225 07 00 00 00 01',
      '',
    ]);
    ws.addRow([
      'Koffi',
      'Bamba',
      'kofi.bamba@ecole.ci',
      '+225 07 00 00 00 02',
      'MotDePasse123',
    ]);

    const help = wb.addWorksheet('Instructions');
    help.columns = [{ width: 95 }];
    [
      "IMPORT DES ENSEIGNANTS — Mode d'emploi",
      '',
      "1. Une ligne par enseignant dans l'onglet « Enseignants ».",
      '2. Colonnes obligatoires : Prénom, Nom, Email.',
      "3. L'email sert d'identifiant de connexion — il doit être unique dans cette école.",
      "4. Mot de passe : laissez VIDE pour qu'il soit généré automatiquement.",
      '   Si rempli : 8 caractères minimum.',
      "5. Après import, la liste des mots de passe s'affiche : communiquez-les",
      '   à chaque enseignant de manière sécurisée.',
      '6. À sa première connexion, chaque enseignant devra activer la MFA.',
      "7. Ne modifiez pas la ligne d'en-tête.",
    ].forEach((l) => help.addRow([l]));

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  /**
   * Analyse un fichier d'enseignants. `commit=false` → aperçu validé sans
   * création de compte ; `commit=true` → crée les comptes User ENSEIGNANT
   * et renvoie les mots de passe à distribuer.
   */
  async analyser(
    fileBuffer: Buffer,
    ecoleId: string,
    commit: boolean,
  ): Promise<ResultatImportEnseignants> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(
        fileBuffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0],
      );
    } catch {
      throw new BadRequestException(
        'Fichier illisible — utilisez le modèle Excel fourni.',
      );
    }
    const ws = wb.getWorksheet('Enseignants') ?? wb.worksheets[0];
    if (!ws) throw new BadRequestException('Aucune feuille de calcul trouvée.');

    // Un email ne doit être unique que dans cet établissement.
    const emailsExistants = new Set(
      (await this.userModel.find({ ecoleId }).select('email').lean()).map((u) =>
        String((u as { email: string }).email).toLowerCase(),
      ),
    );

    const lignes: LigneImportEnseignant[] = [];
    const emailsFichier = new Set<string>();

    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;

      const prenom = this.cellText(row.getCell(1));
      const nom = this.cellText(row.getCell(2));
      const email = this.cellText(row.getCell(3)).toLowerCase();
      const telephone = this.cellText(row.getCell(4));
      const pwdSaisi = this.cellText(row.getCell(5));

      if (!prenom && !nom && !email && !telephone && !pwdSaisi) return;

      const erreurs: string[] = [];
      if (!prenom) erreurs.push('Prénom manquant');
      if (!nom) erreurs.push('Nom manquant');

      if (!email) {
        erreurs.push('Email manquant');
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        erreurs.push('Email invalide');
      } else if (emailsExistants.has(email)) {
        erreurs.push('Un compte existe déjà avec cet email');
      } else if (emailsFichier.has(email)) {
        erreurs.push('Email en doublon dans le fichier');
      } else {
        emailsFichier.add(email);
      }

      if (pwdSaisi && !isStrongPassword(pwdSaisi)) {
        erreurs.push(
          `Mot de passe trop faible (${STRONG_PASSWORD_MIN_LENGTH} caractères min., avec majuscule, minuscule et chiffre)`,
        );
      }

      lignes.push({
        ligne: rowNumber,
        prenom,
        nom,
        email,
        telephone,
        motDePasse: null,
        motDePasseGenere: !pwdSaisi,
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
    let importes = 0;

    if (commit && valides.length > 0) {
      for (const ligne of valides) {
        // Mot de passe : valeur saisie ou génération automatique lisible.
        const row = ws.getRow(ligne.ligne);
        const pwdSaisi = this.cellText(row.getCell(5));
        const motDePasse = pwdSaisi || this.genererMotDePasse();

        const passwordHash = await hash(motDePasse, SALT_ROUNDS);
        await this.userModel.create({
          email: ligne.email,
          passwordHash,
          roles: [Role.ENSEIGNANT],
          ecoleId,
          nom: ligne.nom,
          prenom: ligne.prenom,
          telephone: ligne.telephone || null,
          mfaSecret: null,
          // Mot de passe saisi dans le fichier ou généré automatiquement,
          // jamais choisi par l'enseignant : changement forcé à la 1ère connexion.
          mustChangePassword: true,
        });
        ligne.motDePasse = motDePasse;
        importes++;
      }
    }

    return {
      total: lignes.length,
      valides: valides.length,
      enErreur: lignes.length - valides.length,
      lignes,
      committed: commit,
      importes,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  private cellText(cell: ExcelJS.Cell): string {
    const v = cell.value;
    if (v === null || v === undefined) return '';
    if (typeof v === 'object' && 'text' in v)
      return String((v as { text: string }).text).trim();
    return String(v).trim();
  }

  /**
   * Génère un mot de passe initial lisible et conforme à la politique de
   * complexité (majuscule + minuscules + chiffres, 10 caractères min.) :
   * 1 majuscule + 3 lettres + tiret + 5 chiffres (ex : "Kfra-73920").
   * Accès temporaire — l'enseignant activera la MFA dès la première
   * connexion (SEC-08).
   */
  private genererMotDePasse(): string {
    const majuscules = 'ABCDEFGHJKMNPQRSTUVWXYZ';
    const lettres = 'abcdefghjkmnpqrstuvwxyz';
    const partMajuscule = majuscules[randomInt(majuscules.length)];
    let partLettres = '';
    for (let i = 0; i < 3; i++)
      partLettres += lettres[randomInt(lettres.length)];
    const partChiffres = String(randomInt(10000, 100000));
    return `${partMajuscule}${partLettres}-${partChiffres}`;
  }
}
