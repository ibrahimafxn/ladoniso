import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { messageErreurApi } from '../../core/http/message-erreur';
import { ConfirmService } from '../../core/services/confirm.service';
import { Eleve } from '../../core/services/eleves-api.service';
import {
  InscriptionsApiService,
  TransfertClasse,
} from '../../core/services/inscriptions-api.service';
import { Section } from '../../core/services/sections-api.service';

@Component({
  selector: 'app-transfert-classe',
  standalone: true,
  imports: [DatePipe, FormsModule],
  templateUrl: './transfert-classe.component.html',
  styleUrl: './transfert-classe.component.scss',
})
export class TransfertClasseComponent {
  private readonly api = inject(InscriptionsApiService);
  private readonly confirmation = inject(ConfirmService);
  private readonly destroy = inject(DestroyRef);
  readonly eleve = input.required<Eleve>();
  readonly sections = input.required<Section[]>();
  readonly transfere = output<string>();
  readonly ouvert = signal(false);
  readonly occupe = signal(false);
  readonly lecture = signal(false);
  readonly erreur = signal('');
  readonly succes = signal('');
  readonly erreurLecture = signal(false);
  readonly historique = signal<TransfertClasse[]>([]);
  readonly cible = signal('');
  readonly motif = signal('');
  readonly source = computed(() =>
    this.sections().find(
      (s) => s._id === this.eleve().sectionId && s.ecoleId === this.eleve().ecoleId,
    ),
  );
  readonly destinations = computed(() =>
    this.sections()
      .filter(
        (s) =>
          s.active &&
          s.ecoleId === this.eleve().ecoleId &&
          s.anneeScol === this.source()?.anneeScol &&
          s._id !== this.eleve().sectionId,
      )
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })),
  );

  basculer() {
    this.ouvert.update((v) => !v);
    if (this.ouvert()) this.charger();
  }

  charger() {
    if (this.lecture()) return;
    this.lecture.set(true);
    this.erreurLecture.set(false);
    this.api
      .historiqueTransferts(this.eleve()._id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.lecture.set(false)),
      )
      .subscribe({
        next: (rows) => this.historique.set(rows),
        error: () => this.erreurLecture.set(true),
      });
  }

  async transferer() {
    const enfant = this.eleve();
    const depart = this.source();
    const arrivee = this.destinations().find((s) => s._id === this.cible());
    if (!enfant.actif || !depart || !arrivee || this.occupe() || this.lecture()) return;
    this.occupe.set(true);
    this.erreur.set('');
    this.succes.set('');
    const confirme = await this.confirmation.confirm({
      title: 'Confirmer le transfert de classe',
      message: `${enfant.prenom} ${enfant.nom} · ${depart.nom} → ${arrivee.nom} (${depart.anneeScol})`,
      details: [
        'La nouvelle classe prend effet immédiatement.',
        'Les notes, présences et paiements antérieurs sont conservés.',
      ],
      confirmLabel: 'Transférer',
      type: 'primary',
    });
    if (!confirme || this.destroy.destroyed) {
      this.occupe.set(false);
      return;
    }
    this.api
      .changerSection({
        eleveId: enfant._id,
        sourceId: depart._id,
        nouvelleSectionId: arrivee._id,
        motif: this.motif().trim() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.occupe.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.cible.set('');
          this.motif.set('');
          this.succes.set(result.message);
          this.transfere.emit(result.sectionId);
          this.charger();
        },
        error: (e) =>
          this.erreur.set(
            messageErreurApi(e, 'Transfert impossible. Vérifiez la classe puis réessayez.'),
          ),
      });
  }
}
