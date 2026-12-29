'use strict';
const {date, anneeScol, rentree} = require('./cossef.cjs');
const repas = [
  ['Poulet yassa','Riz et carottes','Papaye', ['Moutarde']],
  ['Haricots niébé','Mil et courgettes','Orange',[]],
  ['Poisson grillé','Fonio aux légumes','Banane',['Poisson']],
  ['Mafé de légumes','Riz','Pastèque',['Arachide']],
  ['Poulet rôti','Patate douce et salade','Mandarine',[]],
  ['Sauce gombo au bœuf','Tô de mil','Banane',[]],
  ['Lentilles aux légumes','Riz','Papaye',[]],
  ['Omelette aux herbes','Pommes de terre','Orange',['Œuf']],
  ['Ragoût de bœuf','Fonio et carottes','Pastèque',[]],
  ['Couscous aux légumes','Pois chiches','Mandarine',['Gluten']],
];
const club = 'Taekwondo · Démo';
const mercredi = jour => date(jour).getUTCDay() === 3;
function ecole(eleves,{ajouter, direction},animateur,gestion) {
  const horaires = {jour:'Mercredi',heureDebut:'15:00',heureFin:'16:00'};
  ajouter('ActiviteExtraScolaire','club',{ nom:club, categorie:'sport', statut:'active',
    description:'Atelier découverte offert au premier trimestre. Respect, équilibre et maîtrise du geste.',
    encadrant:'Salif Maïga (Démo)', responsableId:animateur, lieu:'Dojo du collège',
    capacite:18, cout:0, jours:[horaires.jour], creneaux:[horaires],
    heureDebut:horaires.heureDebut, heureFin:horaires.heureFin, createdBy:String(direction),createdAt:rentree });
  for (const [i,{jour}] of eleves[0].presences.entries()) {
    const [platPrincipal,accompagnement,dessert,allergenes] = repas[(i+2*Math.floor(i/5))%repas.length];
    const portions = eleves.filter(e=>e.cantine && e.presences[i].statut==='present').length;
    const at = date(jour,'07:00');
    ajouter('CantineMenu','menu'+jour,{ date:jour, titre:'Démo · '+platPrincipal, statut:'publie',
      menuCantine:[platPrincipal,accompagnement,dessert,'Eau'], platPrincipal, accompagnement, dessert,
      boisson:'Eau', allergenes, portions, actif:true, createdAt:at,
      notes:'Menu fictif du collège. Allergènes indicatifs, à vérifier avant tout service.',
      historique:[{action:'publish',at,auteurId:String(gestion)}] });
    if (mercredi(jour)) ajouter('Evenement','dojo'+jour,{
      titre:club, type:'ACTIVITE', description:'Dojo · Atelier du mercredi, sur inscription.',
      dateDebut:date(jour,'15:00'), dateFin:date(jour,'16:00'), creePar:direction, createdAt:rentree });
  }
}
function suivi(e,{ajouter,id,roland,direction,chiffrer},{eleveId,sectionId,parentId,animateur,gestion}) {
  const {n, enfant:{prenom}, presences} = e;
  const inscrit = n%12 < 3;
  const activiteId = id('club');
  if (inscrit || n===3 || n===15) ajouter('InscriptionActiviteExtraScolaire','club'+n,{
    activiteId,eleveId,statut:inscrit?'inscrit':'liste_attente',createdBy:String(direction),createdAt:rentree });
  for (const [j,{jour,statut}] of presences.entries()) {
    if (e.cantine) ajouter('CantineRepas','repas-'+n+'-'+j,{ eleveId,sectionId,date:jour,
      etat:statut!=='present'?'absent':(j+n)%8?'mange':'partiel',
      saisiParId:String(gestion),createdAt:date(jour,'12:45') });
    if (inscrit && mercredi(jour)) ajouter('PresenceActiviteExtraScolaire','dojo-'+n+'-'+j,{
      activiteId,eleveId,date:date(jour,'00:00'),statut,saisiPar:String(animateur),createdAt:date(jour,'15:10') });
  }
  const maths = e.notes.filter(x=>x.m===0);
  for (const x of maths) ajouter('Acquis','acquis-'+n+'-'+x.k,{
    eleveId, domaine:x.matiere, competence:x.commentaire, saisiPar:String(roland),
    niveau:x.note>=12?'acquis':'en_cours', commentaire:'Évaluation du '+x.jour+' : '+x.note+'/20.',
    periode:anneeScol+'-T1', createdAt:date(x.jour,'15:00') });
  const point = maths.find(x=>x.note<12);
  const conseil = point ? 'À revoir : '+point.commentaire+'. Refaire un exercice en expliquant chaque étape.' :
    'Les quatre objectifs sont atteints. Prochain défi : justifier une réponse de deux façons.';
  const synthese = prenom+' a obtenu '+maths.map(x=>x.note).join(', ')+' sur 20 en mathématiques. '+conseil;
  ajouter('Appreciation','app'+n,{eleveId,periode:anneeScol,auteurId:String(roland),
    texte:synthese,createdAt:date('2026-12-18','16:00')});
  ajouter('Observation','obs'+n,{ eleveId,periode:anneeScol+'-T1',auteurId:String(roland),
    auteurNom:'Roland · Mathématiques',cycle:'college',texteChiffre:chiffrer(synthese),
    visibleParent:true,valideePar:String(direction),valideeAt:date('2026-12-18','17:00'),
    createdAt:date('2026-12-18','16:10') });
  function message(key,jour,expediteurId,destinataireId,sujet,corps,lu=true) {
    ajouter('Message','msg-'+n+'-'+key,{ expediteurId,destinataireId,sujet:'[Démo] '+sujet,
      corps:chiffrer(corps),type:'texte',lu,createdAt:date(jour,'17:30'),
      expireAt:date(jour.replace('2026','2027'),'17:30') });
  }
  message('sante','2026-10-08',direction,parentId,'Santé et vie à l’école',
    'Bonjour, merci de vérifier les contacts d’urgence de '+prenom+
    '. En cas de changement, signalez-le à la direction par le canal confidentiel prévu. Pensez à la gourde nominative.'+
    (e.cantine?' Les menus et les allergènes indiqués sont consultables dans la rubrique Cantine.':''));
  message('travail','2026-11-09',roland,parentId,'Le premier devoir de '+prenom,
    'Bonjour, '+prenom+' a obtenu '+maths[1].note+'/20 sur le thème « '+maths[1].commentaire+
    ' ». Pouvez-vous lui demander de vous expliquer une correction avec ses propres mots ?');
  message('retour','2026-11-10',parentId,roland,'Re : Le premier devoir de '+prenom,
    'Merci Roland. Nous avons repris le devoir. '+prenom+' aimerait vérifier une étape du raisonnement au prochain cours.');
  if (inscrit) message('club','2026-11-16',direction,parentId,'Taekwondo du mercredi',
    prenom+' est inscrit au dojo de 15 h à 16 h. Merci de confirmer à la vie scolaire qui viendra après la séance.');
  message('bilan','2026-12-18',roland,parentId,'Bilan du trimestre de '+prenom,
    'Bonjour, '+synthese+' Le bulletin est disponible dans votre espace. Bonnes vacances !',n%4!==0);
}
module.exports = { ecole, suivi, club };
