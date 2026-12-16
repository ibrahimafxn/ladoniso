import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Eleve } from '../../core/services/eleves-api.service';

@Component({
  selector: 'app-child-switcher',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="p-child-switcher">
      @for (enfant of enfants; track enfant._id; let i = $index) {
        <button
          type="button"
          class="p-chip"
          [attr.aria-pressed]="enfant._id === selectedChildId"
          [attr.aria-label]="enfant.prenom + ' ' + enfant.nom"
          [class.p-chip--active]="enfant._id === selectedChildId"
          [style.--child-color]="colorFor(enfant, i)"
          (click)="selectChild(enfant._id)"
        >
          <span class="p-chip__avatar">{{ initials(enfant) }}</span>
          <span class="p-chip__name">{{ enfant.prenom }}</span>
          @if (badgeFor(enfant) > 0) {
            <span class="p-chip__badge">{{ badgeFor(enfant) }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      .p-chip:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
      .p-child-switcher {
        display: flex;
        gap: 0.55rem;
        max-width: 100%;
        min-width: 0;
        overflow-x: auto;
        padding: 0.25rem 0 1rem;
        scrollbar-width: none;
        scroll-snap-type: x proximity;
        -webkit-overflow-scrolling: touch;
      }

      .p-child-switcher::-webkit-scrollbar {
        display: none;
      }

      .p-chip {
        --child-color: var(--color-primary);
        min-height: 44px;
        border: 1.5px solid var(--color-border);
        border-radius: 999px;
        background: var(--color-surface-alt, var(--color-bg));
        color: var(--color-text-light);
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.35rem 0.75rem 0.35rem 0.4rem;
        font: inherit;
        font-size: 0.84rem;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        scroll-snap-align: start;
      }

      .p-chip--active {
        border-color: var(--child-color);
        color: var(--color-text);
        background: color-mix(
          in srgb,
          var(--child-color) 12%,
          var(--color-surface-alt, var(--color-bg))
        );
      }

      .p-chip__avatar {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background: var(--child-color);
        color: var(--dark-on-primary, #fff);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.72rem;
        font-weight: 800;
        flex: 0 0 auto;
      }

      .p-chip__name {
        max-width: 9rem;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .p-chip__badge {
        min-width: 20px;
        height: 20px;
        padding: 0 0.35rem;
        border-radius: 999px;
        background: var(--color-danger);
        color: var(--dark-on-primary, #fff);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.68rem;
        font-weight: 800;
      }
    `,
  ],
})
export class ChildSwitcherComponent {
  @Input() enfants: Eleve[] = [];
  @Input() selectedChildId: string | null = null;
  @Input() badges: Record<string, number> = {};
  @Output() selectedChildIdChange = new EventEmitter<string>();

  selectChild(id: string) {
    if (id !== this.selectedChildId) {
      this.selectedChildIdChange.emit(id);
    }
  }

  initials(enfant: Eleve): string {
    return `${enfant.prenom[0] ?? ''}${enfant.nom[0] ?? ''}`.toUpperCase();
  }

  /**
   * Renvoie une référence à une variable CSS (pas une couleur figée) : les
   * avatars restent alignés sur la palette active (Ivoire ou Aurore, clair
   * ou sombre) au lieu d'une teinte arc-en-ciel arbitraire et fixe.
   */
  colorFor(enfant: Eleve, index: number): string {
    const palette = ['var(--color-primary)', 'var(--color-secondary)', 'var(--color-accent)'];
    let hash = index;
    for (const char of enfant._id) hash = (hash + char.charCodeAt(0)) % palette.length;
    return palette[hash];
  }

  badgeFor(enfant: Eleve): number {
    return this.badges[enfant._id] || 0;
  }
}
