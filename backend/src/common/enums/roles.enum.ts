export enum Role {
  PARENT = 'PARENT',
  ENSEIGNANT = 'ENSEIGNANT',
  ATSEM = 'ATSEM',
  SURVEILLANT = 'SURVEILLANT',
  DIRECTEUR = 'DIRECTEUR',
  ADMIN = 'ADMIN',

  // Gestion de la cantine scolaire — menus, saisie journalière des repas
  // pris par les élèves. Cloisonné au périmètre cantine (voir CantineModule),
  // sans accès aux autres modules (notes, finances, dossier santé...).
  GESTIONNAIRE_CANTINE = 'GESTIONNAIRE_CANTINE',

  // Responsable d'UNE activité extra-scolaire (sport, club, atelier...),
  // affecté par la direction (voir ActiviteExtraScolaire.responsableId).
  // Cloisonné à sa seule activité : voit ses élèves inscrits, l'historique
  // de présence, et signe la présence par séance — sans accès au reste de
  // l'ENT ni aux autres activités, même de la même école.
  RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE = 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',

  // Concepteur / éditeur SaaS DONISO — accès console multi-écoles, gestion
  // abonnements, création/suspension d'écoles, audit de la plateforme.
  // Distinct de Role.ADMIN (qui n'est que l'administrateur d'UNE école).
  SUPER_ADMIN = 'SUPER_ADMIN',

  // Autorités de tutelle (CI) — accès consolidé multi-écoles, lecture seule.
  // SUPERVISEUR_IEPP   : Inspecteur de l'Enseignement Préscolaire et Primaire (échelle locale)
  // SUPERVISEUR_DRENA  : Direction Régionale de l'Éducation Nationale et de l'Alphabétisation
  // SUPERVISEUR_MENA   : Cabinet Ministériel / Cellule de Pilotage National (échelle nationale)
  //                      → accès Pilotage National (toutes les écoles, lecture seule)
  SUPERVISEUR_IEPP = 'SUPERVISEUR_IEPP',
  SUPERVISEUR_DRENA = 'SUPERVISEUR_DRENA',
  SUPERVISEUR_MENA = 'SUPERVISEUR_MENA',

  // Rôles institutionnels V2 explicites (MENET-FP). Ils complètent les
  // rôles historiques SUPERVISEUR_* pour coller au vocabulaire ministère.
  MINISTRE = 'MINISTRE',
  DGPE = 'DGPE',
  DPS = 'DPS',
  DISI = 'DISI',
  DREN = 'DREN',

  // Directions centrales MENET-FP — profils fonctionnels institutionnels.
  DRH = 'DRH',
  DAFP = 'DAFP',
  DESPS = 'DESPS',
  DPFC = 'DPFC',
  DECO = 'DECO',
  DELC = 'DELC',
  DOB = 'DOB',
  DMOSS = 'DMOSS',
  DVS = 'DVS',
  DTSI = 'DTSI',
}
