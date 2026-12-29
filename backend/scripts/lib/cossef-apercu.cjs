'use strict';
// Cette vue ne lit ni MongoDB ni les variables d’environnement de DONISÔ.
const {construire,bilan,classes,creneaux,heures,disciplines} = require('./cossef.cjs');
const {peupler} = require('./cossef-documents.cjs');
const {galerie} = require('./cossef-galerie.cjs');
const money = n=>n.toLocaleString('fr-FR')+' F';
const table = (heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
async function apercu() {
  const db = {};
  const ctx = { ecoleId:'cossef',roland:'roland',direction:'direction',id:k=>k,
    motDePasse:async()=>null, proteger:d=>d, chiffrer:s=>s, ajouter:(nom,id,d)=>{
      const row = {...d,_id:id}; (db[nom]??=[]).push(row);return row;
    }};
  const eleves = construire(), stats = bilan(eleves);
  await peupler(eleves,ctx);
  const images = galerie(ctx).filter(x=>x.path.includes('/galerie/'));
  const indicateurs = [[stats.inscrits,'élèves inscrits'],[stats.notes,'notes saisies'],
    [money(stats.paye),'encaissés'],[money(stats.reste),'à recouvrer']];
  const planning = heures.map(([debut,fin])=>[debut+' – '+fin,...Array.from({length:5},(_,jour)=>{
    const x = creneaux.find(z=>z.heureDebut===debut && z.jour===jour && z.m===0);
    return classes[x.c].nom.split(' ·')[0]+' · '+x.salle;
  })]);
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DONISÔ · COSSEF | Le premier trimestre</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f5f8;color:#142e48;font:16px/1.55 system-ui,sans-serif}
main,header>div,nav{max-width:1120px;padding:24px;margin:auto}header{background:#0d3157;color:#fff}
header>div{padding-block:42px}h1{font-size:clamp(30px,5vw,58px);line-height:1.04;letter-spacing:-.04em;margin:19px 0}
h2{font-size:clamp(22px,3vw,32px);line-height:1.15;letter-spacing:-.035em;margin:10px 0 18px}
small{font-size:12px;letter-spacing:.11em;font-weight:800;text-transform:uppercase;color:#13625d}header small{color:#8ce5cd}
nav{display:flex;gap:12px;flex-wrap:wrap;padding-block:12px}a{color:#154f83;font-weight:700;text-decoration:none;padding:8px 0;border-bottom:2px solid #86bfb6}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:12px}
article,section,details{background:white;border:1px solid #d5e0ea;border-radius:16px;padding:clamp(14px,2.4vw,27px);min-width:0}
article b{display:block;color:#115e59;font-size:clamp(23px,3vw,30px);letter-spacing:-.04em}
section{margin:20px 0}details{margin:10px 0;padding:13px}summary{cursor:pointer;font-weight:700;padding:8px}
.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px;text-align:left;white-space:nowrap;font-variant-numeric:tabular-nums}
th,td{padding:10px;border-bottom:1px solid #e6ecf2}th{background:#edf4fa}tr:nth-child(even){background:#f8fafc}
strong{color:#0a665c}blockquote{margin:12px 0;border-left:4px solid #1d827a;background:#edf8f7;padding:15px}
svg{display:block;width:100%;height:auto;border-radius:9px}p{max-width:80ch}footer{padding:16px 0;color:#516779}
@media print{nav{display:none}section,article{break-inside:avoid}body{background:white}*{print-color-adjust:exact}}
</style>
<header><div><small>DONISÔ  /  COSSEF  ·  Bamako  /  Démonstration</small>
<h1>Le premier trimestre<br>du collège</h1>
5 octobre – 29 décembre 2026 · Année 2026–2027<br>Données fictives · Calendrier et tarifs illustratifs · Aperçu hors ligne</div></header>
<nav><a href="#direction">Direction</a><a href="#roland">Roland</a><a href="#famille">Famille</a><a href="#vie">Vie scolaire</a><a href="#galerie">Galerie</a></nav>
<main><div class="grid">${indicateurs.map(([n,t])=>'<article><b>'+n+'</b>'+t+'</article>').join('')}</div>
<section id="direction"><small>01 / Direction</small><h2>Qui est inscrit et que reste-t-il à encaisser ?</h2>
<p>75 dossiers, dont 72 inscriptions finalisées. Trois transferts sont en cours de traitement. Un dossier est en instruction, un attend des pièces et un figure en liste d’attente. Aucune de ces trois familles n’est facturée.</p>
${table(['Poste en FCFA','Dû','Encaissé','Solde'],['INSCRIPTION','MENSUALITE','CANTINE','TOTAL'].map((type,i)=>{
  const lignes=db.Frais.filter(f=>i===3||f.type===type), du=lignes.reduce((s,f)=>s+f.montantDu,0),paye=lignes.reduce((s,f)=>s+f.montantPaye,0);
  return [['Inscription','Scolarité','Cantine','Total'][i],money(du),money(paye),money(du-paye)];
}))}
<p><strong>${db.Paiement.length} reçus confirmés · ${(100*stats.paye/stats.du).toFixed(1).replace('.',',')} % encaissés.</strong> 36 familles ont un solde. Les montants couvrent les échéances d’octobre à décembre.</p>
<details><summary>Consulter les trois exemples de relance</summary>${table(['Dossier','Élève','Échéance','Solde'],db.Frais.filter(f=>f.montantPaye<f.montantDu).slice(0,4).map(f=>[db.DossierScolarite.find(d=>d._id===f.dossierId).numeroDossier,db.Eleve.find(e=>e._id===f.eleveId).prenom,f.libelle,money(f.montantDu-f.montantPaye)]))}</details></section>
<section id="roland"><small>02 / Roland · Mathématiques</small><h2>Six classes, vingt heures par semaine</h2>
<p>Semaine du 14 décembre. Le modèle hebdomadaire est suspendu les semaines du 21 et du 28 décembre. Aucun appel ni contrôle pendant les vacances.</p>
${table(['Heure','Lundi','Mardi','Mercredi','Jeudi','Vendredi'],planning)}
<h3>Comparer les groupes A et B</h3><p>Ouvrir une classe pour consulter les quatre notes de chaque élève. Les séries sont dans l’ordre chronologique.</p>
${stats.classes.map((cl,c)=>'<details><summary>'+cl.classe+' · '+cl.moyenneMaths.toFixed(2).replace('.',',')+'/20 · '+cl.sousDix+' sous 10/20</summary>'+table(['Élève','Interro','Devoir 1','Devoir 2','Composition','Moyenne'],eleves.filter(e=>e.c===c).map(e=>{
  const notes=e.notes.filter(x=>!x.m).map(x=>x.note);return [e.enfant.prenom+' '+e.enfant.nom,...notes,notes.reduce((s,x)=>s+x,0)/4];
}))+'</details>').join('')}</section>
<section id="famille"><small>03 / Un parcours de bout en bout</small><h2>Aïssata Traoré · 7e année A</h2>
<p>Du dossier DEMO-COS-26-001 au bilan de Roland. Ses quatre résultats donnent une moyenne de <strong>11,5/20</strong>. La progression de 8 à 15 montre ce que la moyenne seule ne dit pas.</p>
${table(['Compétence','Évaluation','État'],db.Acquis.slice(0,4).map(a=>[a.competence,a.commentaire,a.niveau==='acquis'?'Acquis':'En cours']))}
<details open><summary>Messages de la famille et de l’école</summary>${db.Message.filter(m=>[m.expediteurId,m.destinataireId].includes('parent0')).sort((a,b)=>a.createdAt-b.createdAt).map(m=>'<blockquote><strong>'+m.createdAt.toLocaleDateString('fr-FR')+' · '+({roland:'Roland',direction:'Direction',parent0:'Famille'})[m.expediteurId]+'</strong><br>'+m.corps+'</blockquote>').join('')}</details></section>
<section id="vie"><small>04 / Vie scolaire</small><h2>De la classe au dojo</h2>
<p>3 960 appels du matin, dont 3 858 présences. Pour les 48 élèves inscrits à la cantine, les portions suivent la feuille d’appel. Le taekwondo réunit 18 inscrits et deux élèves en attente. Onze séances du mercredi ont été suivies.</p>
<h3>Menus de la semaine du 14 décembre</h3>
${table(['Date','Plat','Accompagnement','Dessert','Portions'],db.CantineMenu.slice(-5).map(m=>[m.date,m.platPrincipal,m.accompagnement,m.dessert,m.portions]))}
<details><summary>Agenda du trimestre</summary>${table(['Date','Évènement'],db.Evenement.sort((a,b)=>a.dateDebut-b.dateDebut).map(x=>[x.dateDebut.toISOString().slice(0,10),x.titre]))}</details></section>
<section id="galerie"><small>05 / Galerie</small><h2>Six albums illustrés</h2><p>Chaque album contient une carte par classe. Les illustrations ne représentent aucun élève réel.</p>
${Array.from({length:6},(_,a)=>'<details '+(a===4?'open':'')+'><summary>'+db.GaleriePhoto[6*a].album+'</summary><div class="grid">'+images.slice(6*a,6*a+6).map(x=>x.svg).join('')+'</div></details>').join('')}</section>
<footer>DONISÔ · ADAMA SYSTEMS · Simulation indépendante de la base de l’école. Aucun message transmis.</footer></main></html>`;
}
module.exports = {apercu};
