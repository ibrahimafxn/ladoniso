'use strict';
const { anneeScol, date, rentree, vacances, disciplines, classes, creneaux, cle } = require('./cossef.cjs');

// Toutes les références sont déterministes, sauf les comptes et la campagne résolus en base.
async function peupler(eleves, ctx) {
  const { ajouter, id, roland, direction, campagneId, proteger, motDePasse } = ctx;
  const profs = [roland];
  async function compte(key, role, prenom, nom) {
    return ajouter('User', key, {
      ecoleId: String(ctx.ecoleId), roles: [role], prenom, nom,
      email: key + '.cossef26@example.invalid', passwordHash: await motDePasse(),
      isDemo: true, smsOptIn: false, createdAt: date('2026-09-01'),
    });
  }
  for (let m = 1; m < disciplines.length; m++) {
    const prof = await compte('prof' + m, 'ENSEIGNANT', ['','Awa','Issa','Nana','Adama','Sira'][m],
      ['','Traoré','Diarra','Sy','Kanté','Dia'][m] + ' (Démo)');
    profs.push(prof._id);
  }
  for (const [c, classe] of classes.entries()) {
    const section = ajouter('Section','classe'+c, {
      nom: classe.nom, niveau: classe.niveau, enseignantId: roland,
      capacite: 24, active: true, anneeScol, createdAt: date('2026-09-01'),
    });
    for (const [m,[libelle,coefficient]] of disciplines.entries()) {
      ajouter('Cours', 'cours-'+c+'-'+m, { sectionId: section._id, anneeScol,
        cle: cle(libelle), libelle, coefficient, enseignants: [profs[m]], createdAt: rentree });
    }
  }
  for (const [i,{c,m,...horaire}] of creneaux.entries()) {
    ajouter('EmploiDuTemps','edt'+i,{ ...horaire, sectionId: id('classe'+c),
      enseignantId: profs[m], matiere: disciplines[m][0], semaine: null,
      semainesAnnulees: vacances, createdAt: rentree,
      couleur: ['#1455a3','#873579','#00715d','#455a64','#8e4711','#5d3b99'][m] });
  }
  for (const [titre,debut,fin,type] of [
    ['Rentrée du collège','2026-10-05','2026-10-05','ACTIVITE'],
    ['Rencontre familles et professeurs','2026-11-13','2026-11-13','REUNION'],
    ['Conseil du premier trimestre','2026-12-18','2026-12-18','REUNION'],
    ['Vacances de Noël','2026-12-21','2027-01-03','CONGE'],
  ]) ajouter('Evenement','agenda'+debut,{ titre: 'Démo · '+titre, type, creePar: direction,
    dateDebut: date(debut,type === 'CONGE' ? '00:00' : '14:00'),
    dateFin: date(fin,type === 'CONGE' ? '23:59' : '16:00'), createdAt: date('2026-09-29'),
    destinataires:'ecole', visibleParents: type !== 'REUNION' || debut === '2026-11-13' });

  const animateur = await compte('coach','RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE','Salif','Maïga (Démo)');
  const gestion = await compte('repas','GESTIONNAIRE_CANTINE','Djeneba','Koné (Démo)');
  const vie = require('./cossef-vie.cjs');
  vie.ecole(eleves,ctx,animateur._id,gestion._id);
  // Trois demandes de transfert en décembre, sans élève actif ni dette.
  const transferts = ['EN_INSTRUCTION','PIECES_MANQUANTES','LISTE_ATTENTE'].map((statut,i) => ({
    n: eleves.length+i, classe: classes[i*2], statut,
    enfant: { ...eleves[i*12].enfant, prenom: ['Kadidia','Ramata','Assan'][i] },
  }));
  for (const e of [...eleves,...transferts]) {
    const { n, enfant, classe } = e;
    const numero = 'DEMO-COS-26-' + String(n+1).padStart(3,'0');
    const inscrit = !e.statut;
    const eleveId = inscrit ? id('eleve'+n) : null;
    const sectionId = inscrit ? id('classe'+e.c) : null;
    const parent = await compte('parent'+n,'PARENT',n%2 ? 'Moussa' : 'Sali',enfant.nom);
    const responsable = { userId:parent._id, prenom:parent.prenom, nom:parent.nom,
      type:n%2 ? 'pere':'mere', email:parent.email, autoriteParentale:true };
    const etapes = ['BROUILLON','SOUMIS','EN_INSTRUCTION'];
    if (inscrit) etapes.push('ACCEPTE_SOUS_RESERVE_PAIEMENT','INSCRIT');
    else if (e.statut !== 'EN_INSTRUCTION') etapes.push(e.statut);
    const dates = inscrit ? ['2026-09-07','2026-09-11','2026-09-21','2026-10-02'] :
      ['2026-12-14','2026-12-15','2026-12-17'];
    const historique = etapes.slice(1).map((vers,i) => ({ de:etapes[i], vers,
      par:String(i ? direction : parent._id), le:date(dates[i]), motif:'Démonstration COSSEF' }));
    const dossier = ajouter('DossierScolarite','dossier'+n,proteger({
      anneeScol, campagneId, numeroDossier:numero, comptesFamille:[parent._id],
      typeDemande:'INSCRIPTION', categorie:'COLLEGE', niveauDemande:classe.niveau,
      formuleHoraire:e.cantine ? 'journee_complete_cantine' : 'demi_journee_sans_cantine', enfant, responsables:[responsable],
      contactsUrgence:[], personnesAutorisees:[], eleveId, sectionAffecteeId:sectionId,
      statut:etapes.at(-1), historique, createdAt:historique[0].le,
      ...(inscrit ? { decidePar:String(direction), decideLe:historique.at(-1).le,
        financier:{ modePaiement:'mensuel', engagementAccepte:true,
          premierVersement:{ montant:e.frais[0].montantPaye, moyen:'virement',
            encaissePar:String(direction), recuLe:date(e.frais[0].jour), reference:numero+'-0' } } } : {}),
    }));
    if (!inscrit) continue;
    ajouter('Eleve','eleve'+n,{ ...enfant, lieuNaissance:'Bamako', sectionId, actif:true,
      inscritCantine:e.cantine, parentIds:[parent._id], responsablesLegaux:[responsable],
      createdAt:historique.at(-1).le });
    vie.suivi(e,ctx,{ eleveId, sectionId, parentId:parent._id, animateur:animateur._id, gestion:gestion._id });
    for (const [j,x] of e.presences.entries()) {
      ajouter('Presence','appel-'+n+'-'+j,{ eleveId, date:date(x.jour,'00:00'), session:'matin',
        statut:x.statut, enRetard:x.enRetard, saisiPar:String(direction), createdAt:date(x.jour,'08:10') });
    }
    for (const [j,{m,k,jour,heure,...note}] of e.notes.entries()) {
      ajouter('Evaluation','note-'+n+'-'+j,{ ...note, eleveId, sectionId, anneeScol, trimestre:'T1',
        dateEval:date(jour,heure), saisiPar:profs[m], createdAt:date(jour,'13:00') });
    }
    for (const [j,{jour,...ligne}] of e.frais.entries()) {
      const frais = ajouter('Frais','frais-'+n+'-'+j,{ ...ligne, eleveId, anneeScol,
        dossierId:dossier._id, libelle:'Démo · '+ligne.libelle, dateEcheance:date(jour),
        source:'IMPORT', createdAt:date(jour) });
      if (ligne.montantPaye) ajouter('Paiement','recu-'+n+'-'+j,{
        eleveId, fraisId:frais._id, montant:ligne.montantPaye, reference:numero+'-'+j,
        numeroRecu:numero+'-'+j, date:date(jour), modePaiement:j && n%2 ? 'ESPECES':'VIREMENT',
        statut:'CONFIRME', canal:'IMPORT', saisiPar:String(direction) });
    }
  }
}
module.exports = { peupler };
