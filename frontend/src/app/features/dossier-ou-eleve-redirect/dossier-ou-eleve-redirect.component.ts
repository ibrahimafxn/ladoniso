/**
 * ÉCRAN RETIRÉ — ne pas remettre en service en l'état.
 *
 * Ce composant occupait la route `inscriptions/:id` et redirigeait vers la
 * fiche élève dès que le dossier portait un `eleveId`. Deux conséquences :
 *
 *  1. l'écran d'instruction du dossier — pièces, entretien, décision,
 *     versement — devenait inatteignable pour tout dossier ayant créé un
 *     élève, c'est-à-dire tous les dossiers inscrits ;
 *  2. la fiche élève renvoie au dossier quand l'enfant n'est PAS encore
 *     inscrit ; les deux écrans se relançaient donc l'un l'autre, sans fin,
 *     sur un enfant créé mais non affecté.
 *
 * L'aiguillage « fiche ou dossier » se décide du côté de l'ÉLÈVE, là où le
 * parcours commence (la liste des élèves), et une seule fois — voir
 * `EleveDetailComponent`. Le fichier est conservé vide plutôt que supprimé
 * pour que cette explication survive à la recherche de son nom.
 */
export {};
