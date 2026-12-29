'use strict';
const assert = require('node:assert/strict');
const {sourceDemo} = require('./cossef.cjs');
// Les valeurs chiffrées et les identifiants de sous-documents changent entre deux simulations.
const champs = ('ecoleId sourceDemo isSynthetic eleveId sectionId campagneId enseignantId enseignants '+
  'parentIds sectionAffecteeId comptesFamille anneeScol niveau nom prenom numeroDossier typeDemande '+
  'dossierId statut actif active matiere coefficient bareme note dateEval trimestre saisiPar libelle '+
  'heureDebut heureFin semaine semainesAnnulees salle jour date montant montantDu montantPaye '+
  'dateEcheance numeroRecu fraisId type reference destinataireId expediteurId sujet activiteId '+
  'capacite responsableId competence periode etat portions menuCantine album minioPath dateDebut dateFin').split(' ');
function verifierLot(attendu, lu) {
  for (const [collection,rows] of attendu) {
    const found = lu.get(collection) || [];
    assert.equal(found.length,rows.length,'Lot incomplet : '+collection);
    const index = new Map(found.map(d=>[String(d._id),d]));
    for (const row of rows) {
      const current = index.get(String(row._id));
      assert(current && current.sourceDemo===sourceDemo && current.isSynthetic, 'Origine inattendue : '+collection);
      for (const k of champs) if (row[k] !== undefined)
        assert.equal(JSON.stringify(current[k]),JSON.stringify(row[k]),collection+' : '+k+' divergent');
    }
  }
}
function verifierFinances(frais,paiements) {
  const soldes = new Map(frais.map(f=>[String(f._id),{ f, paye:0 }]));
  const recus = new Set();
  for (const p of paiements) {
    assert(!recus.has(p.numeroRecu),'Reçu dupliqué');
    recus.add(p.numeroRecu);
    const ligne = soldes.get(String(p.fraisId));
    assert(ligne && String(ligne.f.eleveId)===String(p.eleveId),'Paiement sans échéance correspondante');
    assert.equal(p.statut,'CONFIRME');
    ligne.paye += p.montant;
  }
  for (const {f,paye} of soldes.values()) {
    assert.equal(f.montantPaye,paye,'Écart de caisse');
    assert(paye>=0 && paye<=f.montantDu);
    assert.equal(f.statut,!paye?'IMPAYE':paye===f.montantDu?'SOLDE':'PARTIEL');
  }
}
module.exports = { verifierLot, verifierFinances };
