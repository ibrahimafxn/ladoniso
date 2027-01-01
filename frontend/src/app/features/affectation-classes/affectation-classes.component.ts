import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { messageErreurApi } from '../../core/http/message-erreur';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import {
  codeTarif,
  EleveSansClasse,
  Section,
  SectionsApiService,
} from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { niveauDepuisDateNaissance } from '../inscription-ladoniso/inscription-ladoniso.rules';

/** Une ligne de l'écran : un enfant, et la classe qu'on lui propose. */
interface LigneAffectation {
  eleve: EleveSansClasse;
  sectionId: string | null;
  /** Vrai quand la classe vient de la proposition et non d'un choix humain. */
  propose: boolean;
}

/** Envois par paquets : le serveur plafonne à 300 lignes par requête. */
const TAILLE_LOT = 200;

/**
 * Affectation des élèves sans classe.
 *
 * La clôture d'année désaffecte tous les élèves, et un import en crée sans
 * classe : une école peut donc se retrouver avec deux cents enfants actifs
 * qu'aucune liste ne porte — invisibles au pointage, à l'appel et aux
 * bulletins, sans que rien ne le signale.
 *
 * L'écran PROPOSE une classe d'après la date de naissance, il ne décide pas :
 * un enfant qui redouble, qui saute une classe ou dont la date est approximative
 * relève du jugement de la direction. Chaque ligne reste modifiable, et celles
 * qu'on laisse vides ne sont tout simplement pas envoyées.
 */
@Component({
  selector: 'app-affectation-classes',
  standalone: true,
  imports: [ListSort, SortHeader, ClassLabelPipe, FormsModule, DatePipe],
  templateUrl: './affectation-classes.component.html',
  styleUrls: ['./affectation-classes.component.scss'],
})
export class AffectationClassesComponent {
  readonly triAffectations = {
    classe: (ligne: LigneAffectation) => this.sections().find(s => s._id === ligne.sectionId)?.nom,
  };
  private readonly api = inject(SectionsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly location = inject(Location);

  readonly chargement = signal(true);
  readonly enregistrement = signal(false);
  readonly sections = signal<Section[]>([]);
  readonly lignes = signal<LigneAffectation[]>([]);
  readonly refuses = signal<Array<{ eleve: string; motif: string }>>([]);

  readonly anneeScol = signal<string>('');

  constructor() {
    this.charger();
  }

  retour(): void {
    this.location.back();
  }

  private charger(): void {
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;

    this.chargement.set(true);
    this.api.getByEcole(ecoleId).subscribe({
      next: (sections) => {
        const actives = sections.filter((s) => s.active);
        this.sections.set(actives);
        this.anneeScol.set(actives[0]?.anneeScol ?? '');
        this.api.elevesSansClasse().subscribe({
          next: (eleves) => {
            this.lignes.set(eleves.map((eleve) => this.proposerPour(eleve)));
            this.chargement.set(false);
          },
          error: () => {
            this.chargement.set(false);
            this.toast.error('Impossible de charger les élèves sans classe.');
          },
        });
      },
      error: () => {
        this.chargement.set(false);
        this.toast.error('Impossible de charger les classes.');
      },
    });
  }

  /**
   * Classe proposée : la première du niveau attendu à cet âge qui a de la
   * place. Rien n'est proposé hors de toute cohorte — un enfant de douze ans
   * dans une école maternelle relève d'une décision, pas d'un calcul.
   */
  private proposerPour(eleve: EleveSansClasse): LigneAffectation {
    const annee = this.anneeScol();
    const niveau =
      eleve.dateNaissance && annee ? niveauDepuisDateNaissance(eleve.dateNaissance, annee, this.sections().map(s => codeTarif(s.niveau))) : null;
    const cible = niveau ? this.sections().find((s) => codeTarif(s.niveau) === niveau) : undefined;
    return {
      eleve,
      sectionId: cible?._id ?? null,
      propose: !!cible,
    };
  }

  changerSection(eleveId: string, sectionId: string): void {
    this.lignes.update((lignes) =>
      lignes.map((l) =>
        l.eleve._id === eleveId ? { ...l, sectionId: sectionId || null, propose: false } : l,
      ),
    );
  }

  readonly aAffecter = computed(() => this.lignes().filter((l) => l.sectionId !== null));

  readonly sansProposition = computed(() => this.lignes().filter((l) => l.sectionId === null));

  /** Effectif tel qu'il sera après enregistrement — capacité comprise. */
  effectifPrevu(sectionId: string): number {
    return this.aAffecter().filter((l) => l.sectionId === sectionId).length;
  }

  enregistrer(): void {
    const lignes = this.aAffecter();
    if (lignes.length === 0) return;

    this.enregistrement.set(true);
    this.refuses.set([]);

    // Découpage en paquets : le serveur refuse au-delà de 300 lignes, et une
    // requête unique de deux cents écritures expose à un délai d'attente.
    const lots: Array<Array<{ eleveId: string; sectionId: string }>> = [];
    for (let i = 0; i < lignes.length; i += TAILLE_LOT) {
      lots.push(
        lignes.slice(i, i + TAILLE_LOT).map((l) => ({
          eleveId: l.eleve._id,
          sectionId: l.sectionId as string,
        })),
      );
    }

    let affectes = 0;
    const refuses: Array<{ eleve: string; motif: string }> = [];
    const nomDe = new Map(lignes.map((l) => [l.eleve._id, `${l.eleve.prenom} ${l.eleve.nom}`]));

    const envoyer = (index: number): void => {
      if (index >= lots.length) {
        this.enregistrement.set(false);
        this.refuses.set(refuses);
        this.toast.success(
          `${affectes} élève${affectes > 1 ? 's' : ''} affecté${affectes > 1 ? 's' : ''}.` +
            (refuses.length ? ` ${refuses.length} en attente.` : ''),
        );
        this.charger();
        return;
      }
      this.api.affecterEnLot(lots[index]).subscribe({
        next: (bilan) => {
          affectes += bilan.affectes;
          for (const r of bilan.refuses) {
            refuses.push({
              eleve: nomDe.get(r.eleveId) ?? r.eleveId,
              motif: r.motif,
            });
          }
          envoyer(index + 1);
        },
        error: (e: { error?: { message?: string } }) => {
          this.enregistrement.set(false);
          this.toast.error(messageErreurApi(e, 'L’affectation n’a pas pu être enregistrée.'));
        },
      });
    };

    envoyer(0);
  }
}
