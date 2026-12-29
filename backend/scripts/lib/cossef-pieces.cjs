'use strict';
const { anneeScol, sourceDemo } = require('./cossef.cjs');
async function piecesDossiers(dossiers, ctx, medias) {
  const {construirePiecesAttendues,referentielDeCampagne} = require('../../src/inscriptions/pieces-referentiel');
  const {specimen} = require('../seed-clair-de-lune-classe.cjs');
  const sharp = require('sharp');
  const referentiel = referentielDeCampagne(ctx.piecesRequises,'INSCRIPTION','COLLEGE');
  for (const d of dossiers) {
    const pieces = construirePiecesAttendues({ typeDemande:'INSCRIPTION',categorie:'COLLEGE',referentiel,
      responsables:d.responsables.map(p=>({nomComplet:p.prenom+' '+p.nom})),personnesAutorisees:[] });
    const manque = pieces.findIndex(p=>p.obligatoire);
    if (d.statut==='PIECES_MANQUANTES' && manque<0) throw Error('Aucune pièce obligatoire dans la campagne');
    for (const [k,p] of pieces.entries()) {
      const absent = d.statut==='PIECES_MANQUANTES' && k===manque;
      const valide = !absent && d.statut!=='EN_INSTRUCTION';
      const fichiers = [];
      if (!absent) {
        const avatar = p.code==='PHOTO_IDENTITE';
        const mimeType = avatar?'image/webp':'application/pdf';
        const buffer = avatar ? await sharp(Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360"><rect width="300" height="360" fill="#144875"/>'+
          '<circle cx="150" cy="112" r="63" fill="#ddf3f5"/><path fill="#ddf3f5" d="M35 292 Q150 60 265 292Z"/>'+
          '<text x="150" y="338" text-anchor="middle" fill="white" font-size="26">DÉMO '+d.numeroDossier.slice(-3)+'</text></svg>')).webp().toBuffer()
          : await specimen(p.libelle,d.numeroDossier,'COSSEF',d.niveauDemande+' · Démo');
        for (let i=0;i<p.quantiteAttendue;i++) {
          const nomOriginal = sourceDemo+'-'+k+'-'+i+(avatar?'.webp':'.pdf');
          const path = ctx.ecoleId+'/dossiers/'+d._id+'/'+nomOriginal;
          medias.push({path,buffer,mimeType});
          fichiers.push({nomOriginal,mimeType,minioPath:path,tailleOctets:buffer.length,deposeLe:d.createdAt});
        }
      }
      ctx.ajouter('PieceJustificative','piece-'+d.numeroDossier+'-'+k,{
        ...p, dossierId:d._id,eleveId:d.eleveId,anneeScol,fichiers,
        statut:absent?'ATTENDUE':valide?'VALIDEE':'DEPOSEE',
        deposeeLe:absent?null:d.createdAt, valideeLe:valide?d.historique[1].le:null,
        valideePar:valide?String(ctx.direction):null, createdAt:d.createdAt });
    }
  }
}
module.exports = {piecesDossiers};
