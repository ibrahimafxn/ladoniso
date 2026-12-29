/**
 * Démonstration isolée de Clair de Lune. Simulation par défaut.
 * npm run seed:clair-de-lune -- --apply
 * Ne jamais lancer le nettoyage du seed général sur cette école.
 */
require('ts-node/register/transpile-only');
require('../src/config/application-env').loadApplicationEnv();
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { hash } = require('bcryptjs');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { ObjectId } = mongoose.Types;
const PDFDocument = require('pdfkit');
const sharp = require('sharp');
const { ConfigService } = require('@nestjs/config');
const { CryptoService } = require('../src/crypto/crypto.service');
const { UploadService } = require('../src/upload/upload.service');
const { chiffrerDossier } = require('../src/inscriptions/dossier-chiffrement');
const {
  construirePiecesAttendues,
  referentielDeCampagne,
} = require('../src/inscriptions/pieces-referentiel');
const { calculerCompletude } = require('../src/completude/completude.calcul');
const {
  calculerEcheancierLadoniso,
} = require('../src/frais/tarification-ladoniso');
const {
  TYPES_CONSENTEMENT,
} = require('../src/consentements/consentement.schema');
const { PRENOMS_F, PRENOMS_M, NOMS } = require('./lib/noms-ivoiriens');

const ecoleId = new ObjectId('6b19e6a83e4bb8ed148fda2f');
const anneeScol = '2026-2027';
const sourceDemo = 'clair-de-lune-tps-demo-' + anneeScol;
const classe = 'TPS Démo';
const effectif = 8;
const jour = new Date();
const rentree = new Date('2026-09-01T08:00:00Z');
const id = (key) =>
  new ObjectId(
    createHash('sha256')
      .update(sourceDemo + '/' + key)
      .digest('hex')
      .slice(0, 24),
  );
const sectionId = id('section');
const enseignantId = id('enseignant');
const config = new ConfigService();
const crypto = new CryptoService(config);
const chiffrer = (s) => crypto.encrypt(s);
const ecole = {
  _id: ecoleId,
  slug: 'groupe-scolaire-clair-de-lune',
  anneeScolaireActive: anneeScol,
};
const modeles = {
  CampagneInscription: 'inscriptions/campagne-inscription',
  GaleriePhoto: 'galerie/galerie-photo',
  Cours: 'evaluations/cours',
  EmploiDuTemps: 'emploi-du-temps/emploi-du-temps',
  Section: 'sections/section',
  User: 'auth/user',
  Eleve: 'eleves/eleve',
  DossierScolarite: 'inscriptions/dossier-scolarite',
  PieceJustificative: 'inscriptions/piece-justificative',
  Consentement: 'consentements/consentement',
  Presence: 'presences/presence',
  CantineMenu: 'cantine/cantine',
  VieQuotidienne: 'vie-quotidienne/vie-quotidienne',
  Pointage: 'pointage/pointage',
  Evaluation: 'evaluations/evaluation',
  CantineRepas: 'cantine/cantine-repas',
  Acquis: 'acquis/acquis',
  Appreciation: 'appreciations/appreciation',
  Observation: 'carnet-numerique/observation',
  PortfolioItem: 'portfolio/portfolio-item',
  PostDuJour: 'posts-du-jour/post-du-jour',
  Foyer: 'frais/foyer',
  EngagementFinancier: 'frais/engagement-financier',
  Frais: 'frais/frais',
  Paiement: 'frais/paiement',
  Evenement: 'agenda/evenement',
  Message: 'messages/message',
  AbsenceJustification: 'presences/absence-justification',
  ActiviteExtraScolaire: 'extra-scolaire/extra-scolaire',
  InscriptionActiviteExtraScolaire: 'extra-scolaire/extra-scolaire',
  PresenceActiviteExtraScolaire: 'extra-scolaire/presence-activite',
};
const fichiers = new Map();
const model = new Map();
function modele(nom) {
  if (!model.has(nom)) {
    const schema = require('../src/' + modeles[nom] + '.schema')[
      nom + 'Schema'
    ];
    assert(schema, nom);
    model.set(nom, mongoose.model(nom, schema));
  }
  return model.get(nom);
}
// Un lot indépendant par scénario, même validation et même marquage de provenance.
function creerLot({ ecoleId, sourceDemo, jour, id }) {
  const documents = [];
  const series = new Map();
  function ajouter(nom, cle, valeurs) {
    const Modele = modele(nom);
    const ligne = new Modele({ _id: id(cle), ecoleId, ...valeurs });
    documents.push(ligne);
    const collection = Modele.collection.name;
    if (!series.has(collection)) series.set(collection, []);
    const doc = { ...ligne.toObject(), sourceDemo, isSynthetic: true, __v: 0 };
    if (nom !== 'Paiement') {
      doc.createdAt = valeurs.createdAt ?? jour;
      if (nom !== 'Message') doc.updatedAt = jour;
    }
    series.get(collection).push(doc);
    return doc;
  }
  return { ajouter, documents, series };
}
const { ajouter, documents, series } = creerLot({ ecoleId, sourceDemo, jour, id });
function fichier(path, buffer, mimeType) {
  assert(path.startsWith(String(ecoleId) + '/'));
  assert(!fichiers.has(path));
  fichiers.set(path, { buffer, mimeType });
  return path;
}
async function specimen(titre, numero, etablissement = 'CLAIR DE LUNE', niveau = 'TPS Démo') {
  const pdf = new PDFDocument({ size: 'A5', margin: 32 });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const fin = new Promise((ok, ko) => {
    pdf.on('end', () => ok(Buffer.concat(chunks)));
    pdf.on('error', ko);
  });
  pdf.rect(0, 0, 420, 104).fill('#0c455a');
  pdf
    .fillColor('white')
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(etablissement, 32, 32)
    .font('Helvetica')
    .fontSize(12)
    .text(niveau + '   /   2026–2027', 32, 65);
  pdf
    .fillColor('#ac341b')
    .font('Helvetica-Bold')
    .fontSize(18)
    .text('DÉMONSTRATION', 32, 145)
    .fillColor('#0c455a')
    .fontSize(20)
    .text(titre, 32, 200, { width: 340 })
    .font('Helvetica')
    .fontSize(12)
    .text(numero, 32, 294, { width: 340 })
    .text(
      'Document fictif sans valeur administrative ou financière. Aucune opération réelle.',
      32,
      445,
      { width: 330 },
    );
  pdf.end();
  return fin;
}
function joursDeClasse() {
  const dates = [];
  const curseur = new Date(
    Math.min(jour.getTime(), Date.parse('2027-06-30T00:00:00Z')),
  );
  curseur.setUTCHours(0, 0, 0, 0);
  while (dates.length < 10 && curseur >= rentree) {
    if (![0, 6].includes(curseur.getUTCDay())) dates.push(new Date(curseur));
    curseur.setUTCDate(curseur.getUTCDate() - 1);
  }
  assert(dates.length, 'Date hors année de démonstration');
  return dates;
}
async function compte(cle, role, prenom, nom, profil = {}) {
  // Aucun mot de passe partagé ou communiqué et aucun destinataire réel.
  return ajouter('User', cle, {
    ecoleId: String(ecoleId),
    roles: [role],
    prenom,
    nom,
    email: cle + '.cdl26@example.invalid',
    passwordHash: await hash(randomBytes(32).toString('hex'), 10),
    smsOptIn: false,
    ...profil,
  });
}
function finances(i, grille, eleveId, dossierId, parent, numero) {
  const param = {
    niveauCode: 'TPS',
    typeDemande: 'INSCRIPTION',
    formule: 'BEBE_12_MOIS_PLUS_AVEC_CANTINE',
    planPaiement: 'MENSUEL',
    dateInscription: rentree,
  };
  const calcul = calculerEcheancierLadoniso(grille, param);
  const foyer = ajouter('Foyer', 'foyer' + i, {
    nomAffichage: 'DÉMO · ' + parent.nom,
    responsableIds: [parent._id],
    eleveIds: [eleveId],
    creeDepuisDossierId: dossierId,
  });
  const commun = {
    eleveId,
    foyerId: foyer._id,
    dossierId,
    anneeScol,
    grilleTarifaireId: grille._id,
  };
  const engagementId = id('engagement' + i);
  const echeancier = calcul.lignes.map((ligne, j) => {
    const libelle = 'DÉMO · ' + ligne.libelle;
    const montantDu = ligne.montantNet;
    const date = ligne.dateEcheance ?? rentree;
    const passe = date <= jour;
    const montantPaye =
      j === 0 || i === 0 || (passe && j <= 5 - (i % 5))
        ? montantDu
        : passe && j === 6 - (i % 5)
          ? Math.floor(montantDu / 2)
          : 0;
    const frais = ajouter('Frais', 'frais' + i + '-' + j, {
      ...commun,
      engagementId,
      libelle,
      type: ligne.typeFrais,
      montantDu,
      montantPaye,
      statut:
        montantPaye === montantDu
          ? 'SOLDE'
          : montantPaye
            ? 'PARTIEL'
            : 'IMPAYE',
      dateEcheance: date,
      periodeDebut: ligne.periodeDebut,
      periodeFin: ligne.periodeFin,
      planPaiement: param.planPaiement,
      echeanceCode: ligne.code,
      source: 'ENGAGEMENT_FINANCIER',
    });
    if (montantPaye)
      ajouter('Paiement', 'paiement' + i + '-' + j, {
        fraisId: frais._id,
        eleveId,
        engagementId,
        foyerId: foyer._id,
        montant: montantPaye,
        statut: 'CONFIRME',
        modePaiement: 'VIREMENT',
        canal: 'IMPORT',
        saisiPar: 'DEMO',
        reference: 'DÉMO · ' + numero + '-' + j,
        numeroRecu: numero + '-' + String(j + 1).padStart(2, '0'),
        date: passe ? date : rentree,
      });
    return {
      ...ligne,
      libelle,
      genererFrais: true,
      fraisId: frais._id,
      montantAPayer: montantDu,
    };
  });
  const montant = echeancier[0].montantNet;
  ajouter('EngagementFinancier', 'engagement' + i, {
    ...commun,
    ...param,
    categorie: calcul.categorie,
    grilleVersion: grille.version,
    planPaiementInitial: param.planPaiement,
    payeurPrincipalId: parent._id,
    totalBrut: calcul.totalBrut,
    totalNet: calcul.totalNet,
    totalRemises: calcul.totalRemises,
    echeancier,
    signature: {
      signePar: parent._id,
      signataireNom: parent.prenom + ' ' + parent.nom,
      signeLe: rentree,
    },
    premierVersementReprisMontant: montant,
    premierVersementReference: 'DÉMO · ' + numero + '-0',
    statut: 'GENERE',
  });
  return {
    montant,
    moyen: 'virement',
    encaissePar: 'DEMO',
    recuLe: rentree,
    reference: 'DÉMO · ' + numero + '-0',
    justificatifIndex: 0,
  };
}
function pedagogie(i, eleveId, dates) {
  const saisiPar = String(enseignantId);
  for (const [j, date] of dates.entries()) {
    const absent = j > 0 && (i + j * 2) % 13 === 0;
    for (const session of ['matin', 'apres_midi']) {
      if (
        j === 0 &&
        date.toISOString().slice(0, 10) === jour.toISOString().slice(0, 10) &&
        session === 'apres_midi' &&
        jour.getUTCHours() < 13
      )
        continue;
      ajouter('Presence', 'presence' + i + '-' + j + session, {
        eleveId,
        sectionId,
        date,
        session,
        saisiPar,
        statut: absent ? 'justifie' : 'present',
        enRetard: !absent && session === 'matin' && j === i + 1,
        note: absent ? 'DÉMO · absence signalée par la famille' : null,
      });
    }
    ajouter('CantineRepas', 'repas' + i + '-' + j, {
      eleveId,
      sectionId,
      date: date.toISOString().slice(0, 10),
      etat: absent ? 'absent' : (i + j) % 4 ? 'mange' : 'partiel',
      saisiParId: saisiPar,
      notes: 'DÉMO · suivi du déjeuner',
    });
  }
  const competences = [
    ['Langage', 'Nommer des objets du quotidien'],
    ['Motricité', 'Franchir un obstacle bas'],
    ['Autonomie', 'Ranger son matériel'],
    ['Vie de classe', 'Attendre son tour'],
    ['Découverte du monde', 'Trier les objets par couleur'],
    ['Activités artistiques', 'Explorer les empreintes'],
  ];
  for (const [k, [domaine, competence]] of competences.entries())
    ajouter('Acquis', 'acquis' + i + '-' + k, {
      eleveId,
      competence,
      domaine,
      saisiPar,
      periode: anneeScol + '-T1',
      niveau: (i + k) % 3 ? 'acquis' : 'en_cours',
    });
  const texte = [
    'Participe aux comptines et reconnaît les couleurs.',
    'Prend confiance pendant les jeux de motricité.',
    'Range son matériel après les ateliers.',
    'Attend son tour et partage les jouets.',
  ][i % 4];
  ajouter('Appreciation', 'appreciation' + i, {
    eleveId,
    periode: anneeScol,
    auteurId: saisiPar,
    texte: 'DÉMO · ' + texte,
  });
  ajouter('Observation', 'observation' + i, {
    eleveId,
    periode: anneeScol + '-T1',
    auteurId: saisiPar,
    auteurNom: 'Enseignante Démo',
    cycle: 'maternelle',
    texteChiffre: chiffrer('DÉMO · ' + texte),
    visibleParent: true,
    valideeAt: jour,
  });
}
async function profil(i, grille, campagne, dates, atelier) {
  const eleveId = id('eleve' + i),
    dossierId = id('dossier' + i);
  const numero = 'DEMO-CDL-2026-' + String(i + 1).padStart(2, '0');
  const nom = NOMS[i * 7] + ' (Démo)',
    prenom = (i % 2 ? PRENOMS_M : PRENOMS_F)[i * 3];
  const telephone = '00000000' + String(i + 1).padStart(2, '0');
  const type = ['mere', 'pere', 'tuteur'][i % 3];
  const adresse = 'Maison ' + (i + 1) + ', quartier Démo';
  const situationFamiliale = i % 2 ? 'Marié(e)' : 'Célibataire';
  const parent = await compte(
    'parent' + i,
    'PARENT',
    (type === 'pere' ? PRENOMS_M : PRENOMS_F)[i + 12],
    nom,
    {
      telephone,
      profilParent: {
        qualite: type,
        adresseChiffree: chiffrer(adresse),
        situationFamilialeChiffree: chiffrer(situationFamiliale),
        autoriteParentale: true,
      },
    },
  );
  const responsable = {
    _id: id('resp' + i),
    type,
    nom,
    prenom: parent.prenom,
    telephone,
    email: parent.email,
    userId: parent._id,
    adresse,
    situationFamiliale,
    autoriteParentale: true,
  };
  const contact = {
    nomComplet: PRENOMS_F[i + 22] + ' ' + nom,
    lien: 'Tante',
    telephone: '000000010' + i,
    email: 'tiers' + i + '@example.invalid',
  };
  const enfant = {
    nom,
    prenom,
    dateNaissance: '2024-0' + (i + 1) + '-12',
    genre: i % 2 ? 'Garçon' : 'Fille',
    villeNaissance: 'Abidjan',
    paysNaissance: 'CI',
    nationalite: 'CI',
  };
  const autorisations = {
    initiationIslamique: false,
    activitesSorties: true,
    retraitParPersonnesAutorisees: true,
    reglementInterieurAccepte: true,
    droitImage: true,
    autorisationDoliprane: false,
    vaccinationsAJour: true,
  };
  const creche = {
    nombreBiberons: 'Aucun',
    quantiteEauMl: 'Eau à température ambiante',
    regimesParticuliers: 'Aucun',
    couches: 'Sieste',
    toilettes: 'Avec aide',
  };
  const premierVersement = finances(
    i,
    grille,
    eleveId,
    dossierId,
    parent,
    numero,
  );
  const prefix = ecoleId + '/dossiers/' + dossierId + '/';
  const cheminObjet = fichier(
    prefix + 'demo-versement.pdf',
    await specimen(
      'Versement simulé de ' + premierVersement.montant + ' FCFA',
      numero,
    ),
    'application/pdf',
  );
  ajouter(
    'DossierScolarite',
    'dossier' + i,
    chiffrerDossier(
      {
        ecoleId,
        anneeScol,
        eleveId,
        sectionAffecteeId: sectionId,
        campagneId: campagne._id,
        comptesFamille: [parent._id],
        numeroDossier: numero,
        typeDemande: 'INSCRIPTION',
        categorie: 'CRECHE',
        niveauDemande: 'TPS',
        formuleHoraire: 'journee_complete_cantine',
        enfant,
        creche,
        responsables: [responsable],
        contactsUrgence: [contact],
        personnesAutorisees: [contact],
        entretien: {
          faitLe: rentree,
          faitPar: 'DEMO',
          signataireNom: parent.prenom + ' ' + nom,
        },
        autorisations,
        financier: {
          engagementAccepte: true,
          modePaiement: 'mensuel',
          premierVersement,
        },
        justificatifsVersement: [
          {
            cheminObjet,
            nomOriginal: 'DEMO-versement.pdf',
            mimeType: 'application/pdf',
            deposeLe: rentree,
          },
        ],
        statut: 'INSCRIT',
        decideLe: rentree,
        decidePar: 'DEMO',
        createdAt: rentree,
        historique: [
          {
            de: 'SOUMIS',
            vers: 'INSCRIT',
            par: 'DEMO',
            motif: 'Dossier fictif de démonstration',
            le: rentree,
          },
        ],
      },
      crypto,
    ),
  );
  const avatar = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><rect width="320" height="320" fill="' +
        ['#146382', '#874779', '#215b4b', '#923e29'][i % 4] +
        '"/><g text-anchor="middle" fill="white" font-family="DejaVu Sans"><text x="160" y="185" font-size="108">' +
        prenom[0] +
        nom[0] +
        '</text><text x="160" y="260" font-size="28">DÉMO</text></g></svg>',
    ),
  )
    .webp()
    .toBuffer();
  const photoMinioPath = fichier(
    ecoleId + '/eleves/' + eleveId + '/demo.webp',
    avatar,
    'image/webp',
  );
  const pieces = construirePiecesAttendues({
    typeDemande: 'INSCRIPTION',
    categorie: 'CRECHE',
    referentiel: referentielDeCampagne(
      campagne.piecesRequises,
      'INSCRIPTION',
      'CRECHE',
    ),
    responsables: [{ nomComplet: parent.prenom + ' ' + nom }],
    personnesAutorisees: [contact],
  });
  for (const [k, piece] of pieces.entries()) {
    const photo = piece.code === 'PHOTO_IDENTITE';
    const buffer = photo ? avatar : await specimen(piece.libelle, numero);
    const mimeType = photo ? 'image/webp' : 'application/pdf';
    const documents = Array.from(
      { length: piece.quantiteAttendue },
      (_, rang) => {
        const nomOriginal =
          'DEMO-' +
          piece.code +
          '-' +
          k +
          '-' +
          rang +
          (photo ? '.webp' : '.pdf');
        return {
          nomOriginal,
          mimeType,
          minioPath: fichier(prefix + nomOriginal, buffer, mimeType),
          tailleOctets: buffer.length,
          deposeLe: rentree,
        };
      },
    );
    ajouter('PieceJustificative', 'piece' + i + '-' + k, {
      ...piece,
      dossierId,
      eleveId,
      anneeScol,
      statut: 'VALIDEE',
      valideeLe: rentree,
      valideePar: 'DEMO',
      deposeeLe: rentree,
      fichiers: documents,
    });
  }
  const eleve = ajouter('Eleve', 'eleve' + i, {
    ...enfant,
    lieuNaissance: enfant.villeNaissance,
    nombreFreresSoeurs: i % 3,
    sectionId,
    photoMinioPath,
    parentIds: [parent._id],
    responsablesLegaux: [
      { ...responsable, situationFamiliale: chiffrer(situationFamiliale) },
    ],
    contactsUrgence: [contact],
    personnesAutorisees: [
      {
        nom,
        prenom: PRENOMS_F[i + 22],
        telephone: contact.telephone,
        lienAvecEnfant: contact.lien,
      },
    ],
    autorisations: { ...autorisations, dateSignature: rentree },
    consentementImage: { accord: true, dateSignature: rentree },
    creche,
    sante: {
      allergies: chiffrer('Aucune signalée'),
      pathologies: chiffrer('Aucune signalée'),
      traitements: chiffrer('Aucun'),
      medecinContact: chiffrer('Cabinet Démo'),
      numeroAssuranceMaladie: chiffrer(numero),
      poids: 12 + (i % 3) + ' kg',
      taille: 86 + i + ' cm',
      asthme: false,
      eczema: false,
      vaccinationsAJour: true,
      autorisationDoliprane: false,
      dateMesures: rentree,
      updatedAt: rentree,
    },
    attentesObjectifs: 'Développer l’autonomie et le langage.',
    vulnerabilite: { miseAJour: rentree },
    actif: true,
    inscritCantine: true,
  });
  const { score, bloquants, manquants } = calculerCompletude({
    stade: 'ELEVE',
    eleve,
    niveau: 'TPS',
    pieces: pieces
      .filter((p) => p.obligatoire)
      .map((p) => ({ libelle: p.libelle, validee: true })),
  });
  assert.equal(score, 100, JSON.stringify(manquants.map((m) => m.code)));
  eleve.completude = { score, bloquants, calculeLe: jour };
  for (const cle of TYPES_CONSENTEMENT)
    ajouter('Consentement', 'consentement' + i + cle, {
      eleveId,
      dossierId,
      type: cle,
      accord: !['INITIATION_RELIGIEUSE', 'ADMINISTRATION_DOLIPRANE'].includes(
        cle,
      ),
      signataireResponsableId: responsable._id,
      signataireNom: parent.prenom + ' ' + nom,
      dateSignature: rentree,
      preuve: 'DÉMO · simulation',
    });
  pedagogie(i, eleveId, dates);
  ajouter('PortfolioItem', 'atelier' + i, {
    eleveId,
    titre: 'DÉMO · Atelier des couleurs',
    typeFichier: 'image',
    minioPath: fichier(
      ecoleId + '/portfolio/' + eleveId + '/demo.webp',
      atelier,
      'image/webp',
    ),
    ajoutePar: String(enseignantId),
    domaine: 'Activités artistiques',
    statutValidation: 'valide',
    dateValidation: jour,
    description: 'Illustration fictive de l’atelier de tri des couleurs.',
  });
}
async function verifierClasse(db, grille, campagne) {
  const trouver = (nom) =>
    db.collection(nom).find({ ecoleId, sourceDemo }).toArray();
  const [eleves, dossiers, pieces, frais, paiements, engagements, parents] =
    await Promise.all([
      ...[
        'eleves',
        'dossiers_scolarite',
        'pieces_justificatives',
        'frais',
        'paiements',
        'engagements_financiers',
      ].map(trouver),
      db
        .collection('users')
        .find(
          { ecoleId: String(ecoleId), sourceDemo, roles: 'PARENT' },
          { projection: { _id: 1, email: 1 } },
        )
        .toArray(),
    ]);
  assert.equal(eleves.length, effectif);
  assert.equal(parents.length, effectif);
  assert.equal(dossiers.length, effectif);
  assert.equal(engagements.length, effectif);
  for (const eleve of eleves) {
    const correspond = (ligne) => ligne.eleveId.equals(eleve._id);
    const dossier = dossiers.find(correspond);
    const engagement = engagements.find(correspond);
    assert(
      dossier?.campagneId.equals(campagne._id) &&
        dossier.anneeScol === anneeScol,
    );
    assert(
      dossier.sectionAffecteeId.equals(sectionId) &&
        eleve.sectionId.equals(sectionId),
    );
    assert.equal(eleve.completude.score, 100);
    const [parent] = eleve.responsablesLegaux;
    assert.equal(eleve.parentIds.length, 1);
    assert(
      parent.userId.equals(eleve.parentIds[0]) &&
        dossier.comptesFamille[0].equals(parent.userId),
    );
    assert(
      parents.some(
        (p) => p._id.equals(parent.userId) && p.email === parent.email,
      ),
    );
    assert(crypto.decrypt(dossier.responsables[0].email) === parent.email);
    assert(crypto.decrypt(eleve.sante.allergies));
    assert(
      engagement?.grilleTarifaireId.equals(grille._id) &&
        engagement.dossierId.equals(dossier._id),
    );
    const lignes = frais.filter(correspond);
    assert.equal(lignes.length, engagement.echeancier.length);
    assert.equal(
      lignes.reduce((sum, f) => sum + f.montantDu, 0),
      engagement.totalNet,
    );
    for (const f of lignes) {
      assert(
        f.engagementId.equals(engagement._id) && f.libelle.startsWith('DÉMO'),
      );
      assert.equal(
        paiements
          .filter((p) => correspond(p) && p.fraisId.equals(f._id))
          .reduce((sum, p) => sum + p.montant, 0),
        f.montantPaye,
      );
    }
    const justificatifs = pieces.filter(correspond);
    assert(
      justificatifs.length &&
        justificatifs.every(
          (p) =>
            p.dossierId.equals(dossier._id) &&
            p.statut === 'VALIDEE' &&
            p.fichiers.length === p.quantiteAttendue,
        ),
    );
  }
  console.log({
    dossiers: dossiers.length,
    parents: parents.length,
    pieces: pieces.length,
    elevesComplets: eleves.length,
    du: frais.reduce((sum, f) => sum + f.montantDu, 0),
    paye: paiements.reduce((sum, p) => sum + p.montant, 0),
    exempleEleve: String(eleves[0]._id),
    exempleDossier: String(
      dossiers.find((d) => d.eleveId.equals(eleves[0]._id))._id,
    ),
  });
}

async function transfererFichiers() {
  const stockage = new UploadService(config);
  const entrees = [...fichiers];
  for (let i = 0; i < entrees.length; i += 5) {
    await Promise.all(
      entrees.slice(i, i + 5).map(async ([chemin, { buffer, mimeType }]) => {
        if (!(await stockage.objectExists(chemin)))
          await stockage.uploadFile(chemin, buffer, mimeType);
        assert(
          await stockage.objectExists(chemin),
          'Objet absent après transfert',
        );
      }),
    );
  }
}

async function main() {
  assert.equal(process.env.NODE_ENV, 'development');
  const apply = process.argv.includes('--apply');
  assert(!apply || !process.argv.includes('--dry-run'));
  await mongoose.connect(process.env.MONGO_URI, {
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 10000,
  });
  const db = mongoose.connection.db;
  const verifier = async (session) => {
    const school = await db
      .collection('schools')
      .findOne(ecole, { session, projection: { _id: 1 } });
    assert(school, 'École ou année active incorrecte');
    const ouvertes = await db
      .collection('campagnes_inscription')
      .find({ ecoleId, ouverte: true }, { session })
      .toArray();
    assert.equal(ouvertes.length, 1);
    assert.equal(ouvertes[0].anneeScol, anneeScol);
    const grille = await db
      .collection('grilles_tarifaires')
      .findOne({ ecoleId, anneeScol, statut: 'PUBLIEE' }, { session });
    assert(grille, 'Aucune grille publiée');
    return { grille, campagne: ouvertes[0] };
  };
  const { grille, campagne } = await verifier();
  const existante = await db
    .collection('sections')
    .findOne({ ecoleId, anneeScol, nom: classe });
  const vie = process.argv.includes('--vie-scolaire');
  const historique = process.argv.includes('--historique');
  const images = process.argv.includes('--images');
  assert(!images || (!vie && !historique), 'Exécuter les images séparément');
  const check = process.argv.includes('--check');
  const fiche = process.argv.includes('--fiche');
  assert(!fiche || check, 'La fiche requiert le contrôle en lecture seule');
  assert(!check || (historique && !apply), 'Contrôle en lecture seule');
  assert(!(vie && historique), 'Exécuter les deux étapes séparément');
  if (vie || historique || images)
    assert(existante, 'Créer la classe de démonstration au préalable');
  if (existante) {
    assert(
      existante._id.equals(sectionId) && existante.sourceDemo === sourceDemo,
      'Classe homonyme existante',
    );
    await verifierClasse(db, grille, campagne);
    if (images) {
      return require('./lib/clair-de-lune-images.cjs').illustrer({
        db,
        ecoleId,
        sourceDemo,
        sectionId,
        enseignantId,
        verifier,
        id,
        apply,
        modele,
        stockage: new UploadService(config),
      });
    }
    if (historique) {
      const { historiqueTps } = require('./lib/clair-de-lune-historique.cjs');
      const kpi = await historiqueTps({
        db,
        apply,
        check,
        modele,
        verifier,
        ecoleId,
        sourceDemo,
        sectionId,
        enseignantId,
        id,
        ajouter,
        crypto,
        documents,
        series,
        anneeScol,
        jour,
      });
      if (fiche) {
        const exportDemo = require('./lib/clair-de-lune-fiche.cjs');
        await exportDemo.fiche(kpi);
        await exportDemo.presentation(kpi);
      }
      return;
    }
    if (vie) {
      const { enrichir } = require('./lib/clair-de-lune-vie.cjs');
      return enrichir({
        db,
        apply,
        verifier,
        ecoleId,
        sourceDemo,
        sectionId,
        enseignantId,
        id,
        compte,
        ajouter,
        fichier,
        specimen,
        crypto,
        documents,
        series,
        transfererFichiers,
        stockage: new UploadService(config),
      });
    }
    console.log('Classe de démonstration déjà créée. Aucune écriture.');
    return;
  }
  const dates = joursDeClasse();
  const atelier = await readFile(
    resolve(__dirname, '../assets/clair-de-lune-gallery/atelier-couleurs.webp'),
  );
  await compte('enseignant', 'ENSEIGNANT', 'Aminata', 'Enseignante (Démo)');
  ajouter('Section', 'section', {
    nom: classe,
    anneeScol,
    niveau: 'TPS',
    active: true,
    capacite: 25,
    enseignantId,
  });
  ajouter('PostDuJour', 'journal', {
    sectionId,
    auteurId: String(enseignantId),
    date: dates[0].toISOString().slice(0, 10),
    minioPath: fichier(
      ecoleId + '/posts/' + sectionId + '/demo.webp',
      atelier,
      'image/webp',
    ),
    legende: 'DÉMO · Nous avons trié les couleurs ce matin.',
  });
  for (let i = 0; i < effectif; i++)
    await profil(i, grille, campagne, dates, atelier);
  for (const document of documents) await document.validate();
  const somme = (collection, champ) =>
    series.get(collection).reduce((total, ligne) => total + ligne[champ], 0);
  assert.equal(somme('frais', 'montantPaye'), somme('paiements', 'montant'));
  assert.equal(
    somme('frais', 'montantDu'),
    somme('engagements_financiers', 'totalNet'),
  );
  console.log(
    Object.fromEntries([...series.entries()].map(([k, v]) => [k, v.length])),
  );
  console.log({
    classe,
    anneeScol,
    fichiers: fichiers.size,
    du: somme('frais', 'montantDu'),
    paye: somme('paiements', 'montant'),
  });
  if (!apply) return console.log('Simulation terminée sans écriture.');
  await transfererFichiers();
  await mongoose.connection.transaction(async (session) => {
    const actuel = await verifier(session);
    assert.equal(String(actuel.grille._id), String(grille._id));
    assert.equal(String(actuel.grille.updatedAt), String(grille.updatedAt));
    assert.equal(String(actuel.campagne._id), String(campagne._id));
    // Un conflit d’identifiant ou de nom annule l’ensemble. Aucun remplacement.
    for (const [collection, lignes] of series)
      await db.collection(collection).insertMany(lignes, { session });
  });
  for (const [collection, lignes] of series) {
    const n = await db
      .collection(collection)
      .countDocuments({ sourceDemo, _id: { $in: lignes.map((l) => l._id) } });
    assert.equal(n, lignes.length, collection);
  }
  await verifierClasse(db, grille, campagne);
  console.log('Données de démonstration ajoutées et vérifiées.');
}

// Le test d’intégration réutilise la même fabrique Mongoose, sans connexion.
module.exports = {
  creerLot,
  specimen,
  modele,
  ecoleId,
  sourceDemo,
  sectionId,
  enseignantId,
  id,
  ajouter,
  crypto,
  documents,
  series,
  anneeScol,
};
if (require.main === module)
  main()
    .catch((e) => {
      console.error(
        e.name,
        e.message?.slice(0, 380),
        e.stack?.split('\n').slice(1, 4).join('\n'),
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
