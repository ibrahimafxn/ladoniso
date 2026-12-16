/** Complément transactionnel du scénario TPS existant. Aucun envoi ni appel à un prestataire. */
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const mongoose = require('mongoose');
const { acteurs, inscrits } = require('./clair-de-lune-vie.cjs');
const {
  calendrier,
  trimestre,
  iso,
  heure,
  present,
  bilans,
} = require('./clair-de-lune-trimestre.cjs');
const { chemin } = require('./clair-de-lune-images.cjs');
const lotDemo = 'historique-tps-t1-v1';
const somme = (lignes, champ) => lignes.reduce((s, l) => s + l[champ], 0);
const taux = (n, total) => (total ? Math.round((n * 100) / total) : 0);
const dateCle = (d) => (typeof d === 'string' ? d : iso(d));

function index(lignes, avecSession = false) {
  const parJour = new Map();
  for (const l of lignes) {
    const cle =
      l.eleveId + '-' + dateCle(l.date) + (avecSession ? l.session : '');
    assert(!parJour.has(cle), 'Doublon élève / jour / séance');
    parJour.set(cle, l);
  }
  return parJour;
}

function reglements({ id, ajouter, anneeScol }, frais, paiements) {
  const corrections = [];
  for (const [i, mois, date, modePaiement] of [
    [2, '11', '2026-12-07', 'ESPECES'],
    [1, '12', '2026-12-15', 'WAVE'],
  ]) {
    const eleveId = id('eleve' + i);
    const f = frais.find(
      (f) =>
        f.eleveId.equals(eleveId) &&
        f.type === 'MENSUALITE' &&
        iso(f.dateEcheance) === '2026-' + mois + '-05',
    );
    const numeroRecu = 'DEMO-CDL-2026-COMP-' + mois;
    assert(
      f &&
        f.anneeScol === anneeScol &&
        f.engagementId.equals(id('engagement' + i)) &&
        !f.cloturePlanLe &&
        !f.verrouPaiementId &&
        !f.creditReprise,
      'Échéance de démonstration inattendue',
    );
    const versements = paiements.filter((p) => p.fraisId.equals(f._id));
    assert(
      versements.length === 1 &&
        versements[0].montant === 42500 &&
        f.montantDu === 85000,
      'Versement initial inattendu',
    );
    ajouter('Paiement', 'solde-' + mois, {
      fraisId: f._id,
      eleveId,
      engagementId: f.engagementId,
      foyerId: f.foyerId,
      montant: 42500,
      statut: 'CONFIRME',
      modePaiement,
      canal: 'IMPORT',
      saisiPar: 'DEMO',
      numeroRecu,
      reference: 'DÉMO · Complément simulé ' + mois,
      date: heure(date, '10:10'),
    });
    if (f.statut === 'PARTIEL' && f.montantPaye === 42500) {
      corrections.push(f);
    } else
      assert(
        f.statut === 'SOLDE' && f.montantPaye === 85000,
        'Solde inattendu',
      );
  }
  return corrections;
}

function finances(frais, paiements, jour) {
  assert.equal(
    new Set(paiements.map((p) => p.numeroRecu)).size,
    paiements.length,
    'Reçu en double',
  );
  for (const p of paiements) {
    assert(
      p.statut === 'CONFIRME' &&
        p.montant > 0 &&
        p.date <= jour &&
        frais.some(
          (f) =>
            f._id.equals(p.fraisId) &&
            f.eleveId.equals(p.eleveId) &&
            f.engagementId.equals(p.engagementId),
        ),
      'Reçu incohérent',
    );
  }
  for (const f of frais) {
    const paye = somme(
      paiements.filter((p) => p.fraisId.equals(f._id)),
      'montant',
    );
    assert(
      paye === f.montantPaye && paye <= f.montantDu,
      'Écart entre les reçus et le montant enregistré',
    );
    assert.equal(
      f.statut,
      paye === f.montantDu ? 'SOLDE' : paye ? 'PARTIEL' : 'IMPAYE',
    );
  }
  const echus = frais.filter((f) => f.dateEcheance <= jour);
  const duEchu = somme(echus, 'montantDu'),
    payeEchu = somme(echus, 'montantPaye');
  const duAnnuel = somme(frais, 'montantDu'),
    encaisse = somme(paiements, 'montant');
  return {
    recus: paiements.length,
    duAnnuel,
    encaisse,
    tauxAnnuel: taux(encaisse, duAnnuel),
    duEchu,
    payeEchu,
    resteEchu: duEchu - payeEchu,
    tauxEchu: taux(payeEchu, duEchu),
    avance: encaisse - payeEchu,
  };
}

function indicateurs({ jours, jour }, lire) {
  const appels = lire('presences');
  const repas = lire('cantine_repas');
  const suivis = lire('vie_quotidienne');
  const pointages = index(lire('pointages'));
  const dejeuners = index(repas);
  const sessions = index(appels, true);
  const fiches = index(suivis);
  const presents = appels.filter(present).length;
  assert.equal(appels.length, jours.length * 16);
  assert.equal(repas.length, jours.length * 8);
  assert.equal(fiches.size, pointages.size);
  assert.equal(fiches.size, repas.filter((r) => r.etat !== 'absent').length);
  for (const [cle, r] of dejeuners) {
    const p = pointages.get(cle),
      v = fiches.get(cle);
    const matin = sessions.get(cle + 'matin'),
      apres = sessions.get(cle + 'apres_midi');
    assert(
      matin && apres && jours.includes(r.date),
      'Appel manquant ou hors calendrier',
    );
    const surPlace = present(matin) || present(apres);
    assert.equal(surPlace, r.etat !== 'absent');
    assert.equal(!!v, surPlace);
    assert.equal(!!p, surPlace);
    if (surPlace) {
      assert(p.heureArrivee < p.heureDepart && p.departRecueLe <= jour);
      assert(
        { mange: ['bien', 'tout'], partiel: ['peu'], non_mange: ['rien'] }[
          r.etat
        ].includes(v.repas),
      );
    }
  }
  const acquis = lire('acquis').filter((a) => a.periode === '2026-2027-T1');
  const valides = acquis.filter((a) => a.niveau === 'acquis').length;
  const evaluations = lire('evaluations');
  for (const e of evaluations) {
    assert(
      e.note <= e.bareme &&
        present(sessions.get(e.eleveId + '-' + iso(e.dateEval) + 'matin')),
    );
  }
  const seances = lire('presences_activites_extra_scolaires');
  for (const s of seances) {
    const cle = s.eleveId + '-' + iso(s.date);
    assert.equal(
      s.statut === 'present',
      present(sessions.get(cle + 'apres_midi')),
    );
    if (s.statut === 'present')
      assert(pointages.get(cle).heureDepart >= '16:00');
  }
  return {
    du: jours[0],
    au: jours.at(-1),
    jours: jours.length,
    appels: appels.length,
    presents,
    tauxPresence: taux(presents, appels.length),
    absents: appels.filter((p) => p.statut === 'absent').length,
    justifies: appels.filter((p) => p.statut === 'justifie').length,
    retards: appels.filter((p) => p.enRetard).length,
    arriveesEtDeparts: pointages.size,
    suivis: suivis.length,
    menus: lire('cantine_menus').length,
    repas: Object.fromEntries(
      ['mange', 'partiel', 'non_mange', 'absent'].map((k) => [
        k,
        repas.filter((r) => r.etat === k).length,
      ]),
    ),
    sorties: lire('evenements').filter(
      (e) => e.type === 'SORTIE' && e.dateFin <= jour,
    ).length,
    messages: lire('messages').length,
    ateliers: lire('activites_extra_scolaires').length,
    inscrits: lire('inscriptions_activites_extra_scolaires').filter(
      (i) => i.statut === 'inscrit',
    ).length,
    attente: lire('inscriptions_activites_extra_scolaires').filter(
      (i) => i.statut === 'liste_attente',
    ).length,
    appelsAteliers: seances.length,
    presentsAteliers: seances.filter(present).length,
    competences: acquis.length,
    valides,
    tauxAcquis: taux(valides, acquis.length),
    evaluations: evaluations.length,
    reperes: bilans.map((date) => {
      const mesures = evaluations.filter((e) => iso(e.dateEval) === date);
      assert.equal(mesures.length, 16, 'Bilan incomplet ' + date);
      return {
        date,
        gestesAutonomes: mesures.filter((e) => e.note >= 3).length,
        mesures: mesures.length,
      };
    }),
    finances: finances(lire('frais'), lire('paiements'), jour),
  };
}

// Le chiffrement comporte un IV aléatoire. Comparer les textes en mémoire, sans les journaliser.
function comparable(ligne, crypto) {
  const copie = { ...ligne };
  for (const cle of ['corps', 'texteChiffre'])
    if (copie[cle]) copie[cle] = crypto.decrypt(copie[cle]);
  delete copie.updatedAt;
  delete copie.__v;
  return copie;
}

async function preparer(ctx, session) {
  const {
    db,
    ecoleId,
    id,
    sourceDemo,
    anneeScol,
    jour,
    series,
    documents,
    crypto,
  } = ctx;
  // Le pilote MongoDB peut rejouer le callback d'une transaction.
  documents.length = 0;
  series.clear();
  const { enfants } = await acteurs(ctx, session);
  const ids = enfants.map((e) => e._id);
  const scope = { ecoleId, sourceDemo, isSynthetic: true };
  const lire = (nom, filtre) =>
    db.collection(nom).find(filtre, { session }).toArray();
  assert.equal(
    await db.collection('eleves').countDocuments(
      {
        ...scope,
        _id: { $in: ids },
        inscritCantine: true,
        'autorisations.activitesSorties': true,
        'autorisations.retraitParPersonnesAutorisees': true,
        'personnesAutorisees.0': { $exists: true },
      },
      { session },
    ),
    8,
    'Vérifier les autorisations et la cantine',
  );
  // Un contrôle reste reproductible le lendemain, même avant le prochain complément.
  const dernier =
    ctx.check &&
    (await db
      .collection('cantine_menus')
      .findOne(
        { ...scope, lotDemo },
        { session, sort: { date: -1 }, projection: { date: 1 } },
      ));
  const fin = dernier ? heure(dernier.date, '16:30') : jour;
  assert(fin <= jour);
  const jours = calendrier(
    fin,
    await lire('calendrier_scolaire', { ecoleId, excluPresences: true }),
  );
  assert(
    jours.includes('2026-12-16') && bilans.every((d) => jours.includes(d)),
    'Calendrier incompatible avec le scénario de décembre',
  );
  const collections = [
    'presences',
    'cantine_repas',
    'pointages',
    'vie_quotidienne',
    'cantine_menus',
    'evenements',
    'messages',
    'observations',
    'evaluations',
    'acquis',
    'activites_extra_scolaires',
    'inscriptions_activites_extra_scolaires',
    'presences_activites_extra_scolaires',
    'frais',
    'paiements',
  ];
  const initial = new Map(),
    installes = new Map();
  for (const nom of collections) {
    const lignes = await lire(nom, scope);
    assert(
      lignes.every(
        (l) =>
          (!l.eleveId || ids.some((x) => x.equals(l.eleveId))) &&
          (!l.lotDemo || l.lotDemo === lotDemo),
      ),
      'Périmètre inattendu ' + nom,
    );
    initial.set(
      nom,
      lignes.filter((l) => !l.lotDemo),
    );
    installes.set(
      nom,
      new Map(lignes.filter((l) => l.lotDemo).map((l) => [String(l._id), l])),
    );
  }
  const base = (nom) => initial.get(nom);
  assert(
    base('activites_extra_scolaires').some(
      (a) =>
        a._id.equals(id('initiation')) &&
        a.responsableId.equals(id('atelier')) &&
        a.statut === 'active',
    ),
    'Exécuter --vie-scolaire au préalable',
  );
  for (const i of inscrits) {
    assert(
      base('inscriptions_activites_extra_scolaires').some(
        (l) =>
          l.activiteId.equals(id('initiation')) &&
          l.eleveId.equals(id('eleve' + i)) &&
          l.statut === 'inscrit',
      ),
    );
  }
  assert.equal(
    await db.collection('consentements').countDocuments(
      {
        ...scope,
        type: 'INITIATION_RELIGIEUSE',
        accord: true,
        dateRetrait: null,
        eleveId: { $in: inscrits.map((i) => id('eleve' + i)) },
      },
      { session },
    ),
    inscrits.length,
  );
  assert.equal(base('frais').length, 88);
  assert.equal(base('paiements').length, 46);
  assert.equal(base('acquis').length, 48);
  assert.equal(base('messages').length, 17);
  assert.equal(base('presences').length, 162);
  assert.equal(base('cantine_repas').length, 80);
  assert.equal(base('presences_activites_extra_scolaires').length, 9);
  const anciens = {
    appels: index(base('presences'), true),
    repas: index(base('cantine_repas')),
    seances: index(base('presences_activites_extra_scolaires')),
  };
  const scenario = {
    ...ctx,
    jour: heure(jours.at(-1), '16:30'),
    jours,
    anciens,
    ajouter: (nom, cle, valeurs) => {
      const ligne = ctx.ajouter(nom, lotDemo + '/' + cle, valeurs);
      ligne.lotDemo = lotDemo;
      if (ligne.updatedAt) ligne.updatedAt = ligne.createdAt;
      return ligne;
    },
  };
  trimestre(scenario);
  const corrections = reglements(scenario, base('frais'), base('paiements'));
  for (const document of documents) await document.validate();

  const ajouts = new Map();
  const lus = new Map();
  for (const nom of series.keys())
    assert(initial.has(nom), 'Collection inattendue ' + nom);
  for (const nom of collections) {
    const manquants = [];
    const lignes = [];
    lus.set(nom, lignes);
    const deja = installes.get(nom);
    for (const ligne of series.get(nom) ?? []) {
      const cle = String(ligne._id);
      const existant = deja.get(cle);
      if (!existant) {
        manquants.push(ligne);
        lignes.push(ligne);
      } else {
        // La seconde étape peut avoir ajouté la couverture prévue pour ce jour.
        if (nom === 'evenements' && existant.coverMinioPath) {
          ligne.coverMinioPath = chemin(ecoleId, iso(ligne.dateDebut));
        }
        assert(
          isDeepStrictEqual(
            comparable(existant, crypto),
            comparable(ligne, crypto),
          ),
          'Ligne modifiée dans ' + nom + ' — contrôle manuel requis',
        );
        lignes.push(existant);
        deja.delete(cle);
      }
    }
    assert.equal(deja.size, 0, 'Lignes inattendues dans ' + nom);
    if (manquants.length) ajouts.set(nom, manquants);
  }
  assert.equal(
    corrections.length,
    ajouts.get('paiements')?.length ?? 0,
    'Règlements incomplets',
  );
  if (ajouts.has('evaluations') || ajouts.has('acquis'))
    assert(
      !(await db
        .collection('periodes_cloture')
        .findOne({ ecoleId, anneeScol, trimestre: 'T1' }, { session })),
      'Trimestre clôturé',
    );
  const autres = {
    $or: [{ isSynthetic: { $ne: true } }, { sourceDemo: { $ne: sourceDemo } }],
  };
  for (const nom of [
    'presences',
    'cantine_repas',
    'pointages',
    'vie_quotidienne',
    'cantine_menus',
    'evaluations',
    'acquis',
    'frais',
    'paiements',
  ]) {
    const cible =
      nom === 'cantine_menus'
        ? { date: { $in: jours } }
        : { eleveId: { $in: ids } };
    assert(
      !(await db
        .collection(nom)
        .findOne(
          { ecoleId, ...autres, ...cible },
          { session, projection: { _id: 1 } },
        )),
      'Données hors démonstration en conflit dans ' + nom,
    );
  }
  // Un règlement est indissociable de la modification de sa propre échéance.
  for (const p of ajouts.get('paiements') ?? [])
    assert(corrections.some((f) => f._id.equals(p.fraisId)));
  const projection = (nom) =>
    nom === 'frais'
      ? base(nom).map((f) =>
          corrections.includes(f)
            ? { ...f, montantPaye: f.montantDu, statut: 'SOLDE' }
            : f,
        )
      : [...base(nom), ...lus.get(nom)];
  const kpi = indicateurs(scenario, projection);
  return { ajouts, corrections, kpi, scope };
}

async function historiqueTps(ctx) {
  const { db, apply, check } = ctx;
  assert(!(apply && check));
  const plan = await mongoose.connection.transaction(
    async (session) => {
      const plan = await preparer(ctx, session);
      const { ajouts, corrections, scope } = plan;
      if (check)
        assert.equal(
          ajouts.size,
          0,
          'Historique incomplet, lancer la simulation',
        );
      if (apply) {
        for (const f of corrections) {
          const resultat = await db.collection('frais').updateOne(
            {
              ...scope,
              _id: f._id,
              eleveId: f.eleveId,
              engagementId: f.engagementId,
              statut: 'PARTIEL',
              montantPaye: 42500,
              montantDu: 85000,
              verrouPaiementId: null,
              cloturePlanLe: null,
            },
            {
              $set: {
                montantPaye: 85000,
                statut: 'SOLDE',
                updatedAt: ctx.jour,
              },
            },
            { session },
          );
          assert.equal(
            resultat.modifiedCount,
            1,
            'Échéance modifiée pendant la préparation',
          );
        }
        for (const [nom, lignes] of ajouts)
          await db.collection(nom).insertMany(lignes, { session });
      }
      return plan;
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
  console.log(
    apply ? 'Application' : 'Lecture seule',
    Object.fromEntries(
      [...plan.ajouts].map(([nom, lignes]) => [nom, lignes.length]),
    ),
    { echeancesSoldees: plan.corrections.length },
  );
  if (apply) {
    const relu = await mongoose.connection.transaction((session) =>
      preparer(ctx, session),
    );
    assert.equal(relu.ajouts.size, 0);
    assert.deepEqual(relu.kpi, plan.kpi);
  }
  console.log(
    check || apply ? 'KPI vérifiés · TPS Démo' : 'Projection · TPS Démo',
    JSON.stringify(plan.kpi, null, 2),
  );
  if (check) await verifierTableaux(ctx, plan.kpi);
  return plan.kpi;
}

// Contrôle indépendant sur le périmètre école utilisé par les écrans de direction.
async function verifierTableaux({ db, ecoleId, anneeScol, modele }, kpi) {
  const { DashboardService } = require('../../src/dashboard/dashboard.service');
  const { FraisService } = require('../../src/frais/frais.service');
  const {
    ExtraScolaireService,
  } = require('../../src/extra-scolaire/extra-scolaire.service');
  const { CantineService } = require('../../src/cantine/cantine.service');
  const ecole = String(ecoleId);
  const dashboard = new DashboardService(
    modele('Eleve'),
    modele('Presence'),
    modele('Acquis'),
  );
  const frais = new FraisService(modele('Frais'), modele('Paiement'));
  const extra = new ExtraScolaireService(
    modele('ActiviteExtraScolaire'),
    modele('InscriptionActiviteExtraScolaire'),
  );
  const cantine = new CantineService(modele('CantineMenu'));
  const [appel, acquis, ateliers, historique, anomalies, [annuel]] =
    await Promise.all([
      dashboard.getPresencesJour(ecole, '2026-12-11'),
      dashboard.getSyntheseAcquis(ecole, anneeScol + '-T1'),
      extra.dashboard(ecole),
      cantine.historique(ecole, { dateDebut: kpi.du, dateFin: kpi.au }),
      // Sans année, le service calcule les écarts sans mettre à jour le cache.
      frais.verifyFraisIntegrity(ecole),
      db
        .collection('frais')
        .aggregate([
          { $match: { ecoleId, anneeScol } },
          {
            $group: {
              _id: null,
              du: { $sum: '$montantDu' },
              encaisse: { $sum: '$montantPaye' },
            },
          },
        ])
        .toArray(),
    ]);
  console.log(
    'École entière · contrôles direction',
    JSON.stringify(
      {
        appel,
        acquis,
        ateliers,
        actionsMenus: historique.length,
        duAnnuel: annuel.du,
        encaisse: annuel.encaisse,
        tauxAnnuel: taux(annuel.encaisse, annuel.du),
        anomaliesFinancieresToutesAnnees: anomalies.length,
      },
      null,
      2,
    ),
  );
  assert.equal(
    anomalies.length,
    0,
    'Écart de paiement dans le périmètre école',
  );
  assert.equal(historique.length, kpi.menus * 2);
  assert(
    acquis.total >= kpi.competences && ateliers.inscritsCount >= kpi.inscrits,
  );
  if (acquis.total === kpi.competences)
    assert.equal(acquis.tauxAcquis, kpi.tauxAcquis);
  assert(
    annuel.du >= kpi.finances.duAnnuel &&
      annuel.encaisse >= kpi.finances.encaisse,
  );
}

module.exports = { historiqueTps };
