import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import {
  DossierDetail,
  DossierPatch,
  DossiersApiService,
} from '../../../core/services/dossiers-api.service';
import {
  ElevesApiService,
  FicheEleve,
  FichePatch,
  Vulnerabilite,
} from '../../../core/services/eleves-api.service';
import {
  SanteApiService,
  SanteDirectionPayload,
  SanteDto,
} from '../../../core/services/sante-api.service';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Où la saisie atterrit.
 *
 * Avant l'admission, l'écran écrit sur le DOSSIER : c'est le seul objet qui
 * existe. Après, il écrit sur la FICHE ÉLÈVE, devenue la source de vérité —
 * le dossier redevient l'archive de ce qui a été décidé, et le rouvrir à
 * l'écriture ferait diverger deux copies du même enfant sans qu'on sache
 * laquelle fait foi.
 */
export type CibleSaisie = 'DOSSIER' | 'ELEVE';

/**
 * Points de complétude que ce formulaire porte à tout stade du dossier.
 *
 * Doit rester aligné avec les attributs `data-ancre` du gabarit — un test
 * échoue si l'un des deux dérive (`fiche-edition.component.spec.ts`).
 */
const ANCRES_TOUJOURS: ReadonlySet<string> = new Set([
  'IDENTITE_LIEU_NAISSANCE',
  'IDENTITE_PAYS_NAISSANCE',
  'ENTOURAGE_RESPONSABLE',
  'ENTOURAGE_RETRAIT',
  'CRECHE_BIBERONS',
  'CRECHE_EAU',
  'CRECHE_REGIMES',
  'CRECHE_COUCHES',
  'CRECHE_TOILETTES',
]);

/**
 * Points que le formulaire ne porte qu'une fois l'enfant admis, parce qu'ils
 * s'écrivent sur la fiche élève et non sur le dossier.
 *
 * ATTENTION — le référentiel de complétude en réclame une partie DÈS le stade
 * dossier (vaccinations, Doliprane, les quatre consentements ARTCI). Ces
 * points apparaissent donc dans « À faire ensuite » avant l'admission, sans
 * que cet écran offre où les saisir : ils y restent volontairement non
 * cliquables, plutôt que d'ouvrir un volet où la donnée est absente.
 */
const ANCRES_APRES_ADMISSION: ReadonlySet<string> = new Set([
  'SANTE_VACCINATIONS',
  'SANTE_DOLIPRANE',
  'SANTE_ALLERGIES',
  'SANTE_PATHOLOGIES',
  'SANTE_TRAITEMENTS',
  'SANTE_MEDECIN',
  'SANTE_ASSURANCE',
  'SANTE_MESURES',
  'ARTCI_REGLEMENT',
  'ARTCI_RETRAIT_TIERS',
  'ARTCI_SORTIES',
  'ARTCI_INITIATION',
  'VULNERABILITE_EXAMINEE',
]);

/** Tous les points que ce formulaire sait montrer, stades confondus. */
export const CODES_ANCRES_FICHE: ReadonlySet<string> = new Set([
  ...ANCRES_TOUJOURS,
  ...ANCRES_APRES_ADMISSION,
]);

/**
 * Ce formulaire peut-il vraiment montrer ce point, à ce stade ?
 *
 * Les codes absents (photo, droit à l'image, accès des parents) ne se règlent
 * pas sur cet écran : les rendre cliquables promettrait un saut sans
 * destination.
 */
export function ficheSertPoint(code: string, cible: CibleSaisie): boolean {
  if (ANCRES_TOUJOURS.has(code)) return true;
  return cible === 'ELEVE' && ANCRES_APRES_ADMISSION.has(code);
}

/** Contrôles vers lesquels porter le focus une fois l'ancre atteinte. */
const SELECTEUR_SAISIE = 'input, select, textarea, button';
/** Le volet s'ouvre puis se peuple : l'ancre n'existe pas au premier essai. */
const ESSAIS_ANCRE = 12;
const DELAI_ESSAI_MS = 40;
/** Durée du halo qui désigne le champ atteint. */
const DUREE_HALO_MS = 2200;

/** Réponse à trois états : oui, non, ou personne n'a posé la question. */
type TroisEtats = 'oui' | 'non' | '';

/**
 * Personne de l'entourage, dans une forme unique.
 *
 * Le dossier nomme en un champ (`nomComplet`), la fiche élève en deux
 * (`prenom`/`nom`). Une seule forme à l'écran, convertie à l'enregistrement :
 * deux formulaires jumeaux auraient divergé au premier correctif.
 */
interface PersonneSaisie {
  _id?: string;
  nomComplet: string;
  lien: string;
  telephone: string;
  email: string;
}

interface ResponsableSaisi {
  _id?: string;
  type: 'pere' | 'mere' | 'tuteur';
  prenom: string;
  nom: string;
  telephone: string;
  email: string;
  adresse: string;
  situationFamiliale: string;
  autoriteParentale: boolean;
}

interface EnfantSaisi {
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: 'Fille' | 'Garçon';
  villeNaissance: string;
  paysNaissance: string;
  nationalite: string;
}

interface CrecheSaisie {
  nombreBiberons: string;
  quantiteEauMl: string;
  regimesParticuliers: string;
  couches: string;
  toilettes: string;
}

interface SanteSaisie {
  allergies: string;
  pathologies: string;
  traitements: string;
  medecinContact: string;
  numeroAssuranceMaladie: string;
  poids: string;
  taille: string;
  vaccinationsAJour: TroisEtats;
  autorisationDoliprane: TroisEtats;
  seuilTemperatureDoliprane: string;
  asthme: TroisEtats;
  eczema: TroisEtats;
}

interface AutorisationsSaisies {
  initiationIslamique: TroisEtats;
  activitesSorties: TroisEtats;
  retraitParPersonnesAutorisees: TroisEtats;
  reglementInterieurAccepte: TroisEtats;
}

/** Classes servies par l'école, dans l'ordre de la scolarité. */
const NIVEAUX: Array<{ code: string; libelle: string }> = [
  { code: 'NIDO', libelle: 'NIDO' },
  { code: 'NIDO_PLUS', libelle: 'NIDO+' },
  { code: 'TPS', libelle: 'TPS' },
  { code: 'PS', libelle: 'Petite Section' },
  { code: 'MS', libelle: 'Moyenne Section' },
  { code: 'GS', libelle: 'Grande Section' },
  { code: 'CP', libelle: 'CP' },
  { code: 'CE1', libelle: 'CE1' },
  { code: 'CE2', libelle: 'CE2' },
  { code: 'CM1', libelle: 'CM1' },
  { code: 'CM2', libelle: 'CM2' },
];

const FORMULES: Array<{ code: string; libelle: string }> = [
  { code: 'journee_complete_cantine', libelle: 'Journée complète avec cantine' },
  { code: 'demi_journee_sans_cantine', libelle: 'Demi-journée sans cantine' },
  {
    code: 'journee_complete_sans_cantine_bebe',
    libelle: 'Journée complète sans cantine (bébé)',
  },
];

/** Niveaux où les habitudes de crèche & petite enfance ont un sens. */
const NIVEAUX_PETITE_ENFANCE = ['NIDO', 'NIDO+', 'NIDO_PLUS', 'TPS', 'PS', 'MS', 'GS'];

const RESPONSABLE_VIERGE = (): ResponsableSaisi => ({
  type: 'tuteur',
  prenom: '',
  nom: '',
  telephone: '',
  email: '',
  adresse: '',
  situationFamiliale: '',
  autoriteParentale: true,
});

const PERSONNE_VIERGE = (): PersonneSaisie => ({
  nomComplet: '',
  lien: '',
  telephone: '',
  email: '',
});

/**
 * Saisie de la fiche de l'enfant par la direction.
 *
 * Cet écran n'existait pas : le dossier arrivait du portail public et
 * personne ne pouvait plus y toucher. Une famille qui saisit son numéro à un
 * chiffre près, une ville mal orthographiée, une mère enregistrée comme père,
 * un champ crèche laissé vide — tout cela se propageait jusqu'à la fiche
 * élève, et la complétude réclamait indéfiniment des points que la direction
 * n'avait aucun moyen de renseigner.
 *
 * Le formulaire est le MÊME avant et après l'admission ; seule sa cible
 * change. C'est délibéré : la direction saisit une fiche d'enfant, elle n'a
 * pas à savoir quelle collection la reçoit.
 */
@Component({
  selector: 'app-fiche-edition',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './fiche-edition.component.html',
  styleUrl: './fiche-edition.component.scss',
  /*
   * `OnPush` — même raison que sur l'écran qui l'héberge (voir
   * `dossier-detail.component.ts`). Ce volet compte une centaine de champs
   * liés : le laisser en `Default` faisait re-vérifier la saisie en cours
   * à chaque battement d'horloge.
   */
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FicheEditionComponent {
  private readonly dossiersApi = inject(DossiersApiService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly santeApi = inject(SanteApiService);
  private readonly toast = inject(ToastService);

  readonly dossier = input.required<DossierDetail>();

  /** Émis après un enregistrement : la page recharge dossier ET score. */
  readonly enregistre = output<void>();

  readonly niveaux = NIVEAUX;
  readonly formules = FORMULES;

  readonly ouvert = signal(false);

  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly enCours = signal(false);
  /** Fiche élève chargée après l'admission — nulle avant. */
  readonly fiche = signal<FicheEleve | null>(null);

  readonly cible = computed<CibleSaisie>(() => (this.dossier().eleveId ? 'ELEVE' : 'DOSSIER'));

  /**
   * Les habitudes de petite enfance (biberon, sieste, couches) sont éditables
   * pour la crèche et la maternelle (NIDO, TPS, PS, MS, GS).
   */
  readonly crecheApplicable = computed(() => {
    const d = this.dossier();
    return (
      d.categorie === 'CRECHE' ||
      d.categorie === 'MATERNELLE' ||
      NIVEAUX_PETITE_ENFANCE.includes(d.niveauDemande) ||
      NIVEAUX_PETITE_ENFANCE.includes(this.niveauDemande())
    );
  });

  // ── Brouillons ───────────────────────────────────────────────────────

  readonly enfant = signal<EnfantSaisi>({
    prenom: '',
    nom: '',
    dateNaissance: '',
    genre: 'Fille',
    villeNaissance: '',
    paysNaissance: '',
    nationalite: '',
  });
  readonly niveauDemande = signal('');
  readonly formuleHoraire = signal('');
  readonly responsables = signal<ResponsableSaisi[]>([]);
  readonly contacts = signal<PersonneSaisie[]>([]);
  readonly personnes = signal<PersonneSaisie[]>([]);
  readonly creche = signal<CrecheSaisie>({
    nombreBiberons: '',
    quantiteEauMl: '',
    regimesParticuliers: '',
    couches: '',
    toilettes: '',
  });
  readonly sante = signal<SanteSaisie>({
    allergies: '',
    pathologies: '',
    traitements: '',
    medecinContact: '',
    numeroAssuranceMaladie: '',
    poids: '',
    taille: '',
    vaccinationsAJour: '',
    autorisationDoliprane: '',
    seuilTemperatureDoliprane: '',
    asthme: '',
    eczema: '',
  });
  readonly autorisations = signal<AutorisationsSaisies>({
    initiationIslamique: '',
    activitesSorties: '',
    retraitParPersonnesAutorisees: '',
    reglementInterieurAccepte: '',
  });

  /**
   * Situation de l'enfant. Nulle tant que personne n'y a touché — et c'est ce
   * qui décide de l'écriture : envoyer un objet vide horodaterait un examen
   * qui n'a pas eu lieu, et ferait passer au vert un point de complétude sans
   * qu'aucune question n'ait été posée.
   */
  readonly situation = signal<Partial<Vulnerabilite> | null>(null);

  /**
   * Ce qui a déjà été recopié dans le brouillon, identifié par ce qui décide
   * de la CIBLE de la saisie. L'identifiant du dossier seul ne suffirait
   * pas : à l'inscription, c'est le MÊME dossier qui se met à porter un
   * élève, et le formulaire doit alors basculer sur sa fiche.
   */
  private dossierReflete: string | null = null;

  constructor() {
    // Le dossier arrive de façon asynchrone, et il change après l'inscription :
    // le brouillon se réaligne à chaque fois plutôt que de garder à l'écran
    // l'état d'avant l'admission.
    effect(() => {
      const d = this.dossier();
      const cible = `${d._id}:${d.eleveId ?? ''}`;
      /*
       * …mais JAMAIS pendant une saisie sur la même cible. La page recharge
       * le dossier à chaque pièce validée ou refusée : sans cette garde,
       * valider une pièce dans le volet d'à côté reprenait le formulaire sous
       * les doigts de la direction et effaçait ce qu'elle venait de taper.
       *
       * Un changement de CIBLE, lui, passe toujours. C'est le cas de
       * l'inscription faite panneau ouvert : sans cela, la fiche élève
       * n'était jamais chargée, les responsables perdaient leur identifiant,
       * et l'enregistrement suivant recréait des sous-documents neufs — donc
       * coupait aux parents l'accès à leur propre enfant.
       *
       * `untracked` évite au passage que l'ouverture du volet ne redéclenche
       * l'effet elle-même.
       */
      if (cible === this.dossierReflete && untracked(this.ouvert)) return;

      this.dossierReflete = cible;
      this.refleterDossier(d);

      /*
       * La fiche élève ne se lit QUE si le volet est déplié.
       *
       * La page recharge le dossier après chaque geste d'instruction — pièce
       * validée, pièce refusée, entretien enregistré, décision prise — et cet
       * effet repart à chaque fois. Volet replié, la requête ramenait une
       * fiche que personne ne regardait : sur un dossier de huit pièces, huit
       * allers-retours pour rien, en concurrence avec ceux qui, eux, peignent
       * l'écran. `basculer()` et `ciblerPoint()` relisent déjà la fiche au
       * moment de déplier, qui est le seul moment où elle est lue.
       *
       * `untracked` sur l'appel : partir en requête ne doit pas abonner cet
       * effet à ce que la couche HTTP touche au passage. Un intercepteur qui
       * lirait un signal — l'indicateur de chargement le faisait — rendrait
       * l'effet dépendant d'un compteur que sa propre requête incrémente,
       * donc relançable par lui-même. La boucle est silencieuse et fatale :
       * elle mange la mémoire du processus de rendu jusqu'à ce que l'onglet
       * meure.
       */
      const eleveId = d.eleveId;
      if (eleveId && untracked(this.ouvert)) {
        untracked(() => this.chargerFicheEleve(eleveId));
      }
    });
  }

  /**
   * Amène à l'écran la donnée qui manque, depuis « À faire ensuite ».
   *
   * Ouvre le volet s'il est replié : sans cela le clic ne produirait rien de
   * visible, le champ n'étant pas dans le document. On ne passe pas par
   * `basculer()`, qui refermerait un volet déjà ouvert.
   */
  ciblerPoint(code: string): void {
    if (!ficheSertPoint(code, this.cible())) return;
    if (!this.ouvert()) {
      const eleveId = this.dossier().eleveId;
      if (eleveId) this.chargerFicheEleve(eleveId);
      this.ouvert.set(true);
    }
    this.viser(code, 0);
  }

  /**
   * Le volet vient peut-être d'être déplié : on retente quelques trames le
   * temps que le gabarit soit rendu, plutôt que de parier sur un délai fixe.
   */
  private viser(code: string, essai: number): void {
    const cible = this.hote.nativeElement.querySelector<HTMLElement>(`[data-ancre="${code}"]`);
    if (!cible) {
      if (essai >= ESSAIS_ANCRE) return;
      setTimeout(() => this.viser(code, essai + 1), DELAI_ESSAI_MS);
      return;
    }

    cible.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    // `preventScroll` : le focus ne doit pas contrarier le défilement doux.
    const champ = cible.matches(SELECTEUR_SAISIE)
      ? cible
      : cible.querySelector<HTMLElement>(SELECTEUR_SAISIE);
    champ?.focus?.({ preventScroll: true });

    // Un halo temporaire : après un défilement, l'œil a besoin qu'on lui
    // désigne le champ, surtout quand le bloc en contient une dizaine.
    cible.classList.add('fe-vise');
    setTimeout(() => cible.classList.remove('fe-vise'), DUREE_HALO_MS);
  }

  formulesPourNiveau(): Array<{ code: string; libelle: string }> {
    const creche = ['NIDO', 'NIDO_PLUS', 'TPS'].includes(this.niveauDemande());
    return FORMULES.filter((formule) =>
      creche
        ? formule.code !== 'demi_journee_sans_cantine'
        : formule.code !== 'journee_complete_sans_cantine_bebe',
    );
  }

  basculer(): void {
    const ouvrir = !this.ouvert();
    // À l'ouverture, on relit la fiche : elle a pu bouger depuis le dernier
    // chargement (santé saisie ailleurs, personne habilitée ajoutée), et
    // enregistrer un brouillon périmé écraserait ce travail.
    const eleveId = this.dossier().eleveId;
    if (ouvrir && eleveId) this.chargerFicheEleve(eleveId);
    this.ouvert.set(ouvrir);
  }

  // ── Chargement ───────────────────────────────────────────────────────

  private refleterDossier(d: DossierDetail): void {
    this.niveauDemande.set(d.niveauDemande);
    this.formuleHoraire.set(d.formuleHoraire);
    this.enfant.set({
      prenom: d.enfant.prenom ?? '',
      nom: d.enfant.nom ?? '',
      dateNaissance: (d.enfant.dateNaissance ?? '').slice(0, 10),
      genre: d.enfant.genre,
      villeNaissance: d.enfant.villeNaissance ?? '',
      paysNaissance: d.enfant.paysNaissance ?? '',
      nationalite: d.enfant.nationalite ?? '',
    });
    this.responsables.set(
      (d.responsables ?? []).map((r) => ({
        type: (r.type as ResponsableSaisi['type']) ?? 'tuteur',
        prenom: r.prenom ?? '',
        nom: r.nom ?? '',
        telephone: r.telephone ?? '',
        email: r.email ?? '',
        adresse: '',
        situationFamiliale: '',
        autoriteParentale: true,
      })),
    );
    this.contacts.set(
      (d.contactsUrgence ?? []).map((c) => ({
        nomComplet: c.nomComplet ?? '',
        lien: c.lien ?? '',
        telephone: c.telephone ?? '',
        email: '',
      })),
    );
    this.personnes.set(
      (d.personnesAutorisees ?? []).map((p) => ({
        nomComplet: p.nomComplet ?? '',
        lien: p.lien ?? '',
        telephone: p.telephone ?? '',
        email: '',
      })),
    );
    this.creche.set({
      nombreBiberons: this.texte(d.creche?.['nombreBiberons']),
      quantiteEauMl: this.texte(d.creche?.['quantiteEauMl']),
      regimesParticuliers: this.texte(d.creche?.['regimesParticuliers']),
      couches: this.texte(d.creche?.['couches']),
      toilettes: this.texte(d.creche?.['toilettes']),
    });
    const a = d.autorisations;
    this.autorisations.set({
      initiationIslamique: this.versTroisEtats(a?.['initiationIslamique']),
      activitesSorties: this.versTroisEtats(a?.['activitesSorties']),
      retraitParPersonnesAutorisees: this.versTroisEtats(a?.['retraitParPersonnesAutorisees']),
      reglementInterieurAccepte: this.versTroisEtats(a?.['reglementInterieurAccepte']),
    });
  }

  /**
   * Après l'admission, la fiche élève prime sur le dossier : elle a pu être
   * corrigée depuis, et c'est elle que le score de complétude lit.
   */
  private chargerFicheEleve(eleveId: string): void {
    this.elevesApi.getFiche(eleveId).subscribe({
      next: (f) => {
        this.fiche.set(f);
        this.appliquerFiche(f);
      },
      // Non bloquant pour la lecture — mais l'enregistrement, lui, est
      // interdit tant que la fiche n'a pas été relue : le brouillon contient
      // alors la photographie FIGÉE du dossier, et l'enregistrer écraserait
      // sur la fiche vivante tout ce que l'équipe y a mis depuis l'admission.
      error: () => this.fiche.set(null),
    });
    this.santeApi.getSante(eleveId).subscribe({
      next: (s) => this.appliquerSante(s),
      error: () => undefined,
    });
  }

  private appliquerFiche(f: FicheEleve): void {
    this.enfant.set({
      prenom: f.prenom ?? '',
      nom: f.nom ?? '',
      dateNaissance: (f.dateNaissance ?? '').slice(0, 10),
      genre: f.genre === 'Garçon' ? 'Garçon' : 'Fille',
      villeNaissance: f.lieuNaissance ?? '',
      paysNaissance: f.paysNaissance ?? '',
      nationalite: f.nationalite ?? '',
    });
    this.responsables.set(
      (f.responsablesLegaux ?? []).map((r) => ({
        _id: r._id,
        type: r.type ?? 'tuteur',
        prenom: r.prenom ?? '',
        nom: r.nom ?? '',
        telephone: r.telephone ?? '',
        email: r.email ?? '',
        adresse: r.adresse ?? '',
        situationFamiliale: r.situationFamiliale ?? '',
        autoriteParentale: r.autoriteParentale ?? true,
      })),
    );
    this.contacts.set(
      (f.contactsUrgence ?? []).map((c) => ({
        _id: c._id,
        nomComplet: c.nomComplet ?? '',
        lien: c.lien ?? '',
        telephone: c.telephone ?? '',
        email: c.email ?? '',
      })),
    );
    this.personnes.set(
      (f.personnesAutorisees ?? []).map((p) => ({
        _id: p._id,
        nomComplet: `${p.prenom ?? ''} ${p.nom ?? ''}`.trim(),
        lien: p.lienAvecEnfant ?? '',
        telephone: p.telephone ?? '',
        email: '',
      })),
    );
    this.creche.set({
      nombreBiberons: this.texte(f.creche?.['nombreBiberons']),
      quantiteEauMl: this.texte(f.creche?.['quantiteEauMl']),
      regimesParticuliers: this.texte(f.creche?.['regimesParticuliers']),
      couches: this.texte(f.creche?.['couches']),
      toilettes: this.texte(f.creche?.['toilettes']),
    });
    const a = f.autorisations;
    this.autorisations.set({
      initiationIslamique: this.versTroisEtats(a?.initiationIslamique),
      activitesSorties: this.versTroisEtats(a?.activitesSorties),
      retraitParPersonnesAutorisees: this.versTroisEtats(a?.retraitParPersonnesAutorisees),
      reglementInterieurAccepte: this.versTroisEtats(a?.reglementInterieurAccepte),
    });
    // Rechargée telle qu'elle est en base : rouvrir l'écran ne doit pas faire
    // croire à un examen qui n'a pas eu lieu, ni en effacer un qui a eu lieu.
    this.situation.set(f.vulnerabilite ? { ...f.vulnerabilite } : null);
  }

  private appliquerSante(s: SanteDto | null): void {
    this.sante.set({
      allergies: s?.allergies ?? '',
      pathologies: s?.pathologies ?? '',
      traitements: s?.traitements ?? '',
      medecinContact: s?.medecinContact ?? '',
      numeroAssuranceMaladie: s?.numeroAssuranceMaladie ?? '',
      poids: s?.poids ?? '',
      taille: s?.taille ?? '',
      vaccinationsAJour: this.versTroisEtats(s?.vaccinationsAJour),
      autorisationDoliprane: this.versTroisEtats(s?.autorisationDoliprane),
      seuilTemperatureDoliprane:
        s?.seuilTemperatureDoliprane != null ? String(s.seuilTemperatureDoliprane) : '',
      asthme: this.versTroisEtats(s?.asthme),
      eczema: this.versTroisEtats(s?.eczema),
    });
  }

  // ── Édition des listes ───────────────────────────────────────────────

  ajouterResponsable(): void {
    this.responsables.update((liste) => [...liste, RESPONSABLE_VIERGE()]);
  }

  retirerResponsable(index: number): void {
    this.responsables.update((liste) => liste.filter((_, i) => i !== index));
  }

  majResponsable(index: number, champ: keyof ResponsableSaisi, valeur: unknown): void {
    this.responsables.update((liste) =>
      liste.map((r, i) => (i === index ? { ...r, [champ]: valeur } : r)),
    );
  }

  ajouterContact(): void {
    this.contacts.update((liste) => [...liste, PERSONNE_VIERGE()]);
  }

  retirerContact(index: number): void {
    this.contacts.update((liste) => liste.filter((_, i) => i !== index));
  }

  majContact(index: number, champ: keyof PersonneSaisie, valeur: string): void {
    this.contacts.update((liste) =>
      liste.map((c, i) => (i === index ? { ...c, [champ]: valeur } : c)),
    );
  }

  ajouterPersonne(): void {
    this.personnes.update((liste) => [...liste, PERSONNE_VIERGE()]);
  }

  retirerPersonne(index: number): void {
    this.personnes.update((liste) => liste.filter((_, i) => i !== index));
  }

  majPersonne(index: number, champ: keyof PersonneSaisie, valeur: string): void {
    this.personnes.update((liste) =>
      liste.map((p, i) => (i === index ? { ...p, [champ]: valeur } : p)),
    );
  }

  majEnfant(champ: keyof EnfantSaisi, valeur: string): void {
    this.enfant.update((e) => ({ ...e, [champ]: valeur }));
  }

  majCreche(champ: keyof CrecheSaisie, valeur: string): void {
    this.creche.update((c) => ({ ...c, [champ]: valeur }));
  }

  majSante(champ: keyof SanteSaisie, valeur: string): void {
    this.sante.update((s) => ({ ...s, [champ]: valeur }));
  }

  majAutorisation(champ: keyof AutorisationsSaisies, valeur: string): void {
    this.autorisations.update((a) => ({ ...a, [champ]: valeur as TroisEtats }));
  }

  /** Valeur courante d'un marqueur de situation, pour les contrôles. */
  valeurSituation(champ: keyof Vulnerabilite): unknown {
    return this.situation()?.[champ];
  }

  /**
   * Toucher un marqueur vaut examen : la date de mise à jour est écrite par
   * le serveur, et c'est elle — pas les valeurs par défaut des champs — qui
   * atteste que quelqu'un a regardé.
   */
  majSituation(champ: keyof Vulnerabilite, valeur: unknown): void {
    this.situation.update((s) => ({ ...(s ?? {}), [champ]: valeur }));
  }

  // ── Enregistrement ───────────────────────────────────────────────────

  enregistrer(): void {
    if (this.enCours()) return;
    const incomplet = this.premierChampObligatoireVide();
    if (incomplet) {
      // Le serveur refuserait de toute façon ; le dire ici évite un
      // aller-retour et laisse la correction là où elle doit se faire.
      this.toast.info(incomplet);
      return;
    }
    this.enCours.set(true);
    if (this.cible() === 'DOSSIER') this.enregistrerDossier();
    else this.enregistrerFicheEleve();
  }

  private enregistrerDossier(): void {
    const e = this.enfant();
    const patch: DossierPatch = {
      niveauDemande: this.niveauDemande(),
      formuleHoraire: this.formuleHoraire(),
      enfant: {
        prenom: e.prenom.trim(),
        nom: e.nom.trim(),
        dateNaissance: e.dateNaissance,
        genre: e.genre,
        villeNaissance: e.villeNaissance.trim() || null,
        paysNaissance: e.paysNaissance.trim() || null,
        nationalite: e.nationalite.trim() || null,
      },
      responsables: this.responsables()
        .filter((r) => r.prenom.trim() || r.nom.trim())
        .map((r) => ({
          type: r.type,
          prenom: r.prenom.trim(),
          nom: r.nom.trim(),
          telephone: r.telephone.trim() || null,
          email: r.email.trim() || null,
          adresse: r.adresse.trim() || null,
          situationFamiliale: r.situationFamiliale.trim() || null,
          autoriteParentale: r.autoriteParentale,
        })),
      contactsUrgence: this.personnesPourDossier(this.contacts()),
      personnesAutorisees: this.personnesPourDossier(this.personnes()),
    };
    // Le bloc crèche n'est accepté que sur un dossier de crèche : l'envoyer
    // ailleurs vaut refus côté serveur, à juste titre.
    if (this.crecheApplicable()) patch.creche = this.crechePatch();

    this.dossiersApi.mettreAJourFiche(this.dossier()._id, patch).subscribe({
      next: () => this.succes('Fiche du dossier enregistrée.'),
      error: (err: { error?: { message?: string | string[] } }) => this.echec(err),
    });
  }

  private enregistrerFicheEleve(): void {
    const eleveId = this.dossier().eleveId;
    if (!eleveId) {
      this.enCours.set(false);
      return;
    }
    // La fiche n'a pas pu être relue : le brouillon à l'écran vient alors du
    // DOSSIER, figé au jour de la décision. L'enregistrer écraserait santé,
    // entourage et habitudes tenus à jour depuis l'admission — une perte
    // silencieuse, et sur les données les plus sensibles de l'enfant.
    if (!this.fiche()) {
      this.enCours.set(false);
      this.toast.error(
        'La fiche de l’élève n’a pas pu être relue : rouvrez le volet avant d’enregistrer.',
      );
      return;
    }
    const e = this.enfant();
    const a = this.autorisations();

    const patch: FichePatch = {
      prenom: e.prenom.trim(),
      nom: e.nom.trim(),
      genre: e.genre,
      ...(e.dateNaissance ? { dateNaissance: e.dateNaissance } : {}),
      lieuNaissance: e.villeNaissance.trim() || null,
      paysNaissance: e.paysNaissance.trim() || null,
      nationalite: e.nationalite.trim() || null,
      responsablesLegaux: this.responsables()
        .filter((r) => r.prenom.trim() || r.nom.trim())
        .map((r) => ({
          ...(r._id ? { _id: r._id } : {}),
          type: r.type,
          prenom: r.prenom.trim() || 'Non renseigné',
          nom: r.nom.trim() || 'Non renseigné',
          telephone: r.telephone.trim() || null,
          email: r.email.trim() || null,
          adresse: r.adresse.trim() || null,
          situationFamiliale: r.situationFamiliale.trim() || null,
          autoriteParentale: r.autoriteParentale,
        })),
      contactsUrgence: this.contacts()
        .filter((c) => c.nomComplet.trim())
        .map((c) => ({
          ...(c._id ? { _id: c._id } : {}),
          nomComplet: c.nomComplet.trim(),
          lien: c.lien.trim() || null,
          telephone: c.telephone.trim() || null,
          email: c.email.trim() || null,
        })),
      personnesAutorisees: this.personnes()
        .filter((p) => p.nomComplet.trim() && p.lien.trim())
        .map((p) => {
          const { prenom, nom } = this.decouper(p.nomComplet);
          return {
            ...(p._id ? { _id: p._id } : {}),
            prenom,
            nom,
            lienAvecEnfant: p.lien.trim(),
            telephone: p.telephone.trim() || null,
          };
        }),
      autorisations: {
        initiationIslamique: this.depuisTroisEtats(a.initiationIslamique),
        activitesSorties: this.depuisTroisEtats(a.activitesSorties),
        retraitParPersonnesAutorisees: this.depuisTroisEtats(a.retraitParPersonnesAutorisees),
        reglementInterieurAccepte: this.depuisTroisEtats(a.reglementInterieurAccepte),
      },
    };
    if (this.crecheApplicable()) patch.creche = this.crechePatch();

    const situation = this.situation();

    /*
     * Trois écritures, trois routes, et c'est voulu : la santé est chiffrée
     * et journalisée (ACCESS_SANTE / UPDATE_SANTE), la situation de l'enfant
     * est horodatée à part. Les fondre en une seule route aurait contourné
     * cette traçabilité sans que rien ne le signale — précisément ce que le
     * dossier ARTCI ne pardonne pas.
     */
    forkJoin({
      fiche: this.elevesApi.mettreAJourFiche(eleveId, patch),
      sante: this.santeApi.updateSante(eleveId, this.santePatch()),
      situation: situation ? this.elevesApi.updateVulnerabilite(eleveId, situation) : of(null),
    }).subscribe({
      next: () => this.succes('Fiche de l’élève enregistrée.'),
      error: (err: { error?: { message?: string | string[] } }) => this.echec(err),
    });
  }

  private succes(message: string): void {
    this.enCours.set(false);
    this.toast.success(message);
    this.enregistre.emit();
  }

  private echec(err: { error?: { message?: string | string[] } }): void {
    this.enCours.set(false);
    const brut = err?.error?.message;
    const message = Array.isArray(brut) ? brut[0] : brut;
    this.toast.error(message ?? 'La fiche n’a pas pu être enregistrée.');
  }

  // ── Conversions ──────────────────────────────────────────────────────

  private premierChampObligatoireVide(): string | null {
    const e = this.enfant();
    if (!e.prenom.trim() || !e.nom.trim()) {
      return 'Le prénom et le nom de l’enfant sont obligatoires.';
    }
    if (!e.dateNaissance) return 'La date de naissance est obligatoire.';
    if (this.personnes().some((p) => p.nomComplet.trim() && !p.lien.trim())) {
      return 'Indiquez ce que chaque personne autorisée est pour l’enfant.';
    }
    if (
      this.responsables().some(
        (r) => (r.prenom.trim() || r.nom.trim()) && !(r.prenom.trim() && r.nom.trim()),
      ) &&
      this.cible() === 'DOSSIER'
    ) {
      return 'Chaque responsable légal doit porter un prénom et un nom.';
    }
    return null;
  }

  private personnesPourDossier(liste: PersonneSaisie[]) {
    return liste
      .filter((p) => p.nomComplet.trim())
      .map((p) => ({
        nomComplet: p.nomComplet.trim(),
        lien: p.lien.trim() || null,
        telephone: p.telephone.trim() || null,
        email: p.email.trim() || null,
      }));
  }

  private crechePatch(): Record<string, string | null> {
    const c = this.creche();
    return {
      nombreBiberons: c.nombreBiberons.trim() || null,
      quantiteEauMl: c.quantiteEauMl.trim() || null,
      regimesParticuliers: c.regimesParticuliers.trim() || null,
      couches: c.couches || null,
      toilettes: c.toilettes || null,
    };
  }

  private santePatch(): SanteDirectionPayload {
    const s = this.sante();
    const seuil = Number.parseFloat(s.seuilTemperatureDoliprane);
    return {
      allergies: s.allergies.trim(),
      pathologies: s.pathologies.trim(),
      traitements: s.traitements.trim(),
      medecinContact: s.medecinContact.trim(),
      numeroAssuranceMaladie: s.numeroAssuranceMaladie.trim(),
      poids: s.poids.trim(),
      taille: s.taille.trim(),
      vaccinationsAJour: this.depuisTroisEtats(s.vaccinationsAJour),
      autorisationDoliprane: this.depuisTroisEtats(s.autorisationDoliprane),
      asthme: this.depuisTroisEtats(s.asthme),
      eczema: this.depuisTroisEtats(s.eczema),
      // Un seuil non saisi n'est pas 0 °C : la clé sort du corps de requête.
      ...(Number.isFinite(seuil) ? { seuilTemperatureDoliprane: seuil } : {}),
    };
  }

  /**
   * Découpe un « Prénom Nom » saisi en un seul champ — même règle qu'au
   * serveur, pour que la liste relue corresponde à la liste saisie.
   */
  private decouper(nomComplet: string): { prenom: string; nom: string } {
    const parts = nomComplet.trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) {
      return { prenom: parts[0] ?? 'Non renseigné', nom: 'Non renseigné' };
    }
    return { prenom: parts.slice(0, -1).join(' '), nom: parts[parts.length - 1] };
  }

  private texte(v: unknown): string {
    return v === null || v === undefined ? '' : String(v);
  }

  private versTroisEtats(v: boolean | null | undefined): TroisEtats {
    if (v === true) return 'oui';
    if (v === false) return 'non';
    return '';
  }

  private depuisTroisEtats(v: TroisEtats): boolean | null {
    if (v === 'oui') return true;
    if (v === 'non') return false;
    return null;
  }
}
