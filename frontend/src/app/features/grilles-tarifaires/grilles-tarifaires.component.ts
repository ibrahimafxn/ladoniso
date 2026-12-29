import { AuthService } from '../../core/auth/auth.service';
import { niveauDansCycles, NIVEAU_TO_CYCLE, type NiveauSection } from '../../core/services/sections-api.service';
import { NIVEAUX_INSCRIPTION, SECONDAIRE } from '../../shared/utils/niveaux-inscription';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ConfirmService } from '../../core/services/confirm.service';
import {
  EditionGrille,
  Formule,
  GrillesTarifairesApiService,
  Plan,
  TarifNiveau,
} from '../../core/services/grilles-tarifaires-api.service';
import { messageErreurApi } from '../../core/http/message-erreur';
import { createRequestScope } from '../../shared/utils/request-scope';

const LIBELLES: Record<string, string> = {
  BEBE_MOINS_12_MOIS_SANS_CANTINE: 'Moins de 12 mois · sans cantine',
  BEBE_12_MOIS_PLUS_AVEC_CANTINE: 'Journée complète · avec cantine',
  DEMI_JOURNEE_SANS_CANTINE: 'Demi-journée · sans cantine',
  JOURNEE_COMPLETE_CANTINE: 'Journée complète · avec cantine',
  MOIS_JUIN: 'Juin',
  M09: 'Septembre',
  M10: 'Octobre',
  M11: 'Novembre',
  M12: 'Décembre',
  M01: 'Janvier',
  M02: 'Février',
  M03: 'Mars',
  M04: 'Avril',
  M05: 'Mai',
  T1: '1er trimestre',
  T2: '2e trimestre',
  T3: '3e trimestre',
  ANNUEL: 'Année',
  MENSUEL: 'Mensuel',
  TRIMESTRIEL: 'Trimestriel',
  BROUILLON: 'Brouillon',
  PUBLIEE: 'Publiée',
  ARCHIVEE: 'Archivée',
};

const montantValide = (val: number | null) => val !== null && Number.isInteger(val) && val >= 0 && val <= 999999999;

@Component({
  selector: 'app-grilles-tarifaires',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule, FormsModule, RouterLink, ActionButtonDirective],
  templateUrl: './grilles-tarifaires.component.html',
  styleUrl: './grilles-tarifaires.component.scss',
})
export class GrillesTarifairesComponent implements OnInit {
  private api = inject(GrillesTarifairesApiService);
  private annees = inject(AnneeScolaireActiveService);
  private confirmation = inject(ConfirmService);
  private auth = inject(AuthService);
  private params = inject(ActivatedRoute).snapshot.queryParamMap;
  private reads = createRequestScope();
  private destroy = inject(DestroyRef);
  readonly dossier = this.params.get('dossier')?.match(/^[a-f0-9]{24}$/i)?.[0];
  readonly niveauDemande = this.params.get('niveau');
  readonly retour = this.dossier ? ['../inscriptions', this.dossier] : ['../frais'];
  readonly plans: Plan[] = ['MENSUEL', 'TRIMESTRIEL', 'ANNUEL'];
  readonly libelle = LIBELLES;
  readonly modeleAnnonce =
    'Montants proposés par le modèle Ladoniso de juin 2026. Vérifiez les deux formules et chaque plan avant de publier.';
  readonly edition = signal<EditionGrille | null>(null);
  readonly chargement = signal(false);
  readonly enCours = signal(false);
  readonly erreur = signal('');
  readonly succes = signal('');
  readonly modifie = signal(false);
  readonly niveau = signal('');
  readonly formuleIndex = signal(0);
  readonly plan = signal<Plan>('MENSUEL');
  readonly utiliserExemples = signal(false);
  readonly exemples = new Set<string>();
  annee = '';
  choixAnnees: string[] = [];
  private nombre = new Intl.NumberFormat('fr-FR');

  ngOnInit() {
    const annee = this.params.get('anneeScol');
    if (annee && /^\d{4}-\d{4}$/.test(annee)) this.demarrer(annee);
    else
      this.annees
        .resolve()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe((a) => this.demarrer(a));
  }

  private demarrer(annee: string) {
    const debut = Number(annee.slice(0, 4));
    this.choixAnnees = Array.from({ length: 7 }, (_, i) => `${debut - 3 + i}-${debut - 2 + i}`);
    this.charger(annee);
  }

  charger(annee: string, version?: number) {
    this.reads.cancel();
    this.annee = annee;
    this.chargement.set(true);
    this.edition.set(null);
    this.erreur.set('');
    this.exemples.clear();
    this.utiliserExemples.set(false);
    this.api
      .edition(annee, version)
      .pipe(
        this.reads.untilCancelled(),
        finalize(() => this.chargement.set(false)),
      )
      .subscribe({
        next: (data) => {
          const cycles = this.auth.currentUser()?.ecoleCycles;
          const proposes = data.niveauxProposes ??
            NIVEAUX_INSCRIPTION.filter(code => niveauDansCycles(code, cycles));
          const codes = new Set([...proposes, ...data.niveaux.map(n => n.niveau)]);
          const modele = Array.from(codes).flatMap(code => {
            const tarif = data.modele.find(n => n.niveau === code);
            if (tarif) return [tarif];
            const cycle = code.startsWith('ML_') ? NIVEAU_TO_CYCLE[code as NiveauSection] : null;
            if (!cycle && !SECONDAIRE.some(n => n === code)) return [];
            // Partager le calendrier de la catégorie sans importer les montants d'une autre école.
            const calendrier = data.modele.find(n => n.niveau === (cycle === 'maternelle' ? 'PS' : 'CM2'));
            if (!calendrier) return [];
            return [{
              niveau: code, inscription: null, reinscription: null,
              formules: calendrier.formules.map(formule => ({
                ...formule, echeances: formule.echeances.map(e => ({ ...e, montant: null })),
              })),
            }];
          });
          this.edition.set({ ...data, modele });
          this.modifie.set(false);
          const cible = this.niveauDemande ?? this.niveau();
          this.niveau.set(
            modele.some((n) => n.niveau === cible)
              ? cible
              : (data.niveaux[0]?.niveau ?? modele[0]?.niveau ?? ''),
          );
          this.formuleIndex.set(this.params.get('formule') === 'journee_complete_cantine' ? 1 : 0);
        },
        error: (e) =>
          this.erreur.set(messageErreurApi(e, 'Impossible de charger cette grille. Réessayez.')),
      });
  }

  peutQuitter() {
    if (this.enCours()) return false;
    return (
      !this.modifie() ||
      this.confirmation.confirm({
        title: 'Abandonner les modifications ?',
        message: 'Les tarifs non enregistrés seront perdus.',
        confirmLabel: 'Abandonner',
        type: 'danger',
      })
    );
  }

  async changer(annee: string, version?: number) {
    if (await this.peutQuitter()) {
      this.succes.set('');
      this.charger(annee, version);
    }
  }

  modifier() {
    this.modifie.set(true);
    this.succes.set('');
    this.erreur.set('');
  }

  niveauLabel(code: string): string {
    if (code === 'NIDO_PLUS') return 'NIDO+';
    const annee = /^ML_(?:FOND[12]|LYCEE)_(\d+)A?$/.exec(code)?.[1];
    if (annee) return annee + (annee === '1' ? 're année' : 'e année');
    return code.replace(/^ML_PRESC_/, '').replace(/^ML_TECH_/, '').replaceAll('_', ' ');
  }

  niveauxCouverts() {
    return this.edition()
      ?.niveaux.map((n) => this.niveauLabel(n.niveau))
      .join(', ');
  }

  statut() {
    const data = this.edition();
    return data?.historique.find((v) => v.version === data.version)?.statut ?? 'BROUILLON';
  }

  exempleDisponible(code?: string) {
    return this.edition()?.modele.some(n =>
      (!code || n.niveau === code) && n.inscription !== null && !this.actif(n.niveau));
  }

  actif(code: string) {
    return this.edition()?.niveaux.find((n) => n.niveau === code);
  }

  ajouter(tous = false) {
    const data = this.edition();
    if (!data || this.enCours()) return;
    const niveaux = [...data.niveaux];
    for (const n of data.modele) {
      if ((tous || n.niveau === this.niveau()) && !this.actif(n.niveau)) {
        niveaux.push({
          ...n,
          inscription: this.utiliserExemples() ? n.inscription : null,
          reinscription: this.utiliserExemples() ? n.reinscription : null,
          formules: n.formules.map((f) => ({
            ...f,
            echeances: f.echeances.map(e => ({ ...e, montant: this.utiliserExemples() ? e.montant : null })),
          })),
        });
        if (this.utiliserExemples() && n.inscription !== null) this.exemples.add(n.niveau);
      }
    }
    if (niveaux.length === data.niveaux.length) return;
    this.edition.set({ ...data, niveaux });
    this.modifier();
  }

  async retirer(tarif: TarifNiveau) {
    if (
      !(await this.confirmation.confirm({
        title: `Retirer le niveau ${this.niveauLabel(tarif.niveau)} ?`,
        message:
          'Après publication, les nouvelles inscriptions avec engagement financier seront bloquées pour ce niveau.',
        confirmLabel: 'Retirer',
        type: 'danger',
      }))
    )
      return;
    const data = this.edition()!;
    this.edition.set({ ...data, niveaux: data.niveaux.filter(n => n !== tarif) });
    this.exemples.delete(tarif.niveau);
    this.modifier();
  }

  lignes(f: Formule, plan: Plan) {
    const prefixe = { MENSUEL: 'M', TRIMESTRIEL: 'T', ANNUEL: 'A' }[plan];
    return f.echeances.filter((e) => e.code.startsWith(prefixe));
  }

  total(f: Formule, plan: Plan) {
    const lignes = this.lignes(f, plan);
    return lignes.every((e) => montantValide(e.montant))
      ? this.nombre.format(lignes.reduce((s, e) => s + (e.montant ?? 0), 0)) + ' F'
      : 'À compléter';
  }

  private validation(data: EditionGrille, publier: boolean) {
    if (!data.niveaux.length) return 'Ajoutez au moins un niveau.';
    if (publier && this.dossier && this.niveauDemande && !this.actif(this.niveauDemande))
      return `Ajoutez le niveau ${this.niveauDemande} pour finaliser ce dossier.`;
    for (const n of data.niveaux) {
      if (!montantValide(n.inscription) || !montantValide(n.reinscription))
        return `${this.niveauLabel(n.niveau)} · Vérifiez les deux droits d’entrée.`;
      for (const f of n.formules) {
        for (const e of f.echeances) {
          if (!montantValide(e.montant) || !e.dateLimite)
            return `${this.niveauLabel(n.niveau)} · ${LIBELLES[f.formule]} · ${LIBELLES[e.code]} · Indiquez un montant entier et une date.`;
        }
      }
    }
    const { remiseFratrie: r, penaliteRetard: p } = data;
    if (
      !Number.isInteger(r.seuilEnfants) ||
      r.seuilEnfants < 2 ||
      r.seuilEnfants > 100 ||
      !this.plans.every((plan) => montantValide(r.montantParPlan[plan]))
    )
      return 'Vérifiez le seuil et les montants des remises fratrie.';
    if (
      !montantValide(p.montant) ||
      !p.heureLimite ||
      !Number.isInteger(p.toleranceMinutes) ||
      p.toleranceMinutes < 0 ||
      p.toleranceMinutes > 1440
    )
      return 'Vérifiez les paramètres de retard.';
    return '';
  }

  async enregistrer(publier: boolean) {
    const data = this.edition();
    if (!data || this.enCours()) return;
    const erreur = this.validation(data, publier);
    if (erreur) {
      this.erreur.set(erreur);
      return;
    }
    this.enCours.set(true);
    const niveaux = this.niveauxCouverts();
    const ok = await this.confirmation.confirm({
      title: publier ? `Publier la grille ${data.anneeScol} ?` : 'Enregistrer un brouillon ?',
      message: `Version ${data.versionBase + 1} · ${niveaux}`,
      details: publier
        ? [
            'Cette grille remplace le tarif publié pour toute l’école pour cette année. Seuls les niveaux listés seront couverts.',
            'Les engagements existants conservent leurs montants.',
            ...(this.exemples.size
              ? ['Vérifiez les tarifs préremplis à partir du modèle Ladoniso.']
              : []),
          ]
        : ['Le tarif publié reste inchangé. Le brouillon sera conservé dans l’historique.'],
      confirmLabel: publier ? 'Publier la grille' : 'Enregistrer',
    });
    if (!ok || this.destroy.destroyed) {
      this.enCours.set(false);
      return;
    }
    this.api
      .enregistrer(data, publier)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.enCours.set(false)),
      )
      .subscribe({
        next: (v) => {
          this.modifie.set(false);
          this.succes.set(
            publier
              ? `Grille ${data.anneeScol} publiée · version ${v.version}. Les nouveaux engagements utilisent ces tarifs.`
              : `Brouillon v${v.version} enregistré. Publiez-le pour l’utiliser lors des inscriptions.`,
          );
          this.charger(data.anneeScol, v.version);
        },
        error: (e) =>
          this.erreur.set(
            messageErreurApi(
              e,
              'Enregistrement impossible. Vos modifications restent disponibles.',
            ),
          ),
      });
  }
}
