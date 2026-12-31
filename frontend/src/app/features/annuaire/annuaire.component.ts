import { classLabel } from '../../shared/class-picker/class-label.pipe';
import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ProfilePhotoService } from '../../core/services/profile-photo.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

export type CardType = 'eleve' | 'staff';

export interface AnnuaireCard {
  id: string;
  type: CardType;
  prenom: string;
  nom: string;
  role: string;
  roleLabel: string;
  detail?: string; // section name for students, email for staff
  /** true si un autre `type` identique partage le même prénom+nom (accents/casse ignorés). */
  homonyme: boolean;
  color: string;
  photoUrl: string | null;
}

const AVATAR_COLORS = [
  '#E91E63',
  '#9C27B0',
  '#3F51B5',
  '#2196F3',
  '#009688',
  '#FF5722',
  '#795548',
  '#607D8B',
  '#F44336',
  '#4CAF50',
  '#FF9800',
  '#00BCD4',
];

function colorFor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

@Component({
  selector: 'app-annuaire',
  standalone: true,
  imports: [ClassLabelPipe, ModuleBarComponent, CommonModule, FormsModule, RouterLink, ActionButtonDirective],
  templateUrl: './annuaire.component.html',
  styleUrls: ['./annuaire.component.scss'],
})
export class AnnuaireComponent implements OnInit {
  private auth = inject(AuthService);
  readonly ts = inject(TranslationService);

  private elevesApi = inject(ElevesApiService);
  private utilisateursApi = inject(UtilisateursApiService);
  private sectionsApi = inject(SectionsApiService);
  private profilePhoto = inject(ProfilePhotoService);

  roleLabel(role: string): string {
    if (role === 'all') return this.ts.t('annuaire.tous');

    const map: Record<string, string> = {
      ENSEIGNANT: this.ts.t('roles.enseignant'),
      ATSEM: this.ts.t('roles.atsem'),
      SURVEILLANT: this.ts.t('roles.surveillant'),
      DIRECTEUR: this.ts.t('roles.directeur'),
      ADMIN: this.ts.t('roles.admin'),
      PARENT: this.ts.t('roles.parent'),
      ELEVE: this.ts.t('roles.eleve'),
    };
    return map[role] ?? role;
  }

  search = signal('');
  filterRole = signal<string>('all');
  filterSection = signal<string>('all');
  loading = signal(true);

  sections = signal<Section[]>([]);
  private allCards = signal<AnnuaireCard[]>([]);

  readonly roleOptions = [
    { value: 'all' },
    { value: 'ELEVE' },
    { value: 'PARENT' },
    { value: 'ENSEIGNANT' },
    { value: 'SURVEILLANT' },
    { value: 'DIRECTEUR' },
    { value: 'ATSEM' },
  ];

  filtered = computed(() => {
    const q = this.search().toLowerCase().trim();
    const r = this.filterRole();
    const s = this.filterSection();
    return this.allCards().filter((c) => {
      const matchRole = r === 'all' || c.role === r;
      const matchSection = s === 'all' || c.detail === s;
      const matchQ =
        !q ||
        c.prenom.toLowerCase().includes(q) ||
        c.nom.toLowerCase().includes(q) ||
        (c.detail ?? '').toLowerCase().includes(q);
      return matchRole && matchSection && matchQ;
    });
  });

  hasActiveFilter = computed(
    () => this.search() !== '' || this.filterRole() !== 'all' || this.filterSection() !== 'all',
  );

  resetFilters(): void {
    this.search.set('');
    this.filterRole.set('all');
    this.filterSection.set('all');
  }

  get isParent(): boolean {
    return this.auth.hasRole('PARENT');
  }

  /** DIRECTEUR/ADMIN peuvent changer la photo de n'importe quel membre du personnel. */
  get canEditStaffPhoto(): boolean {
    return this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
  }

  /**
   * DIRECTEUR/ADMIN peuvent changer la photo de n'importe quelle carte staff ;
   * les autres rôles (ENSEIGNANT/ATSEM…) ne peuvent changer que la leur.
   */
  canEditPhoto(card: AnnuaireCard): boolean {
    if (card.type !== 'staff') return false;
    if (this.canEditStaffPhoto) return true;
    return card.id === this.auth.currentUser()?.userId;
  }

  /** Erreur d'upload affichée transitoirement sur la carte concernée. */
  uploadError = signal<{ cardId: string; message: string } | null>(null);
  /** Carte en cours d'upload (pour spinner / désactivation). */
  uploadingId = signal<string | null>(null);

  private get ecoleId(): string {
    return this.auth.currentUser()?.ecoleId ?? '';
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    const ecoleId = this.ecoleId;
    if (!ecoleId) {
      this.loading.set(false);
      return;
    }

    // Load sections for section name mapping
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (sections) => {
        this.sections.set(sections);
        const sectionMap = new Map<string, string>(
          sections.map((s) => [s._id, classLabel(s)]),
        );
        this.loadCards(sectionMap);
      },
      error: () => this.loadCards(new Map()),
    });
  }

  private loadCards(sectionMap: Map<string, string>): void {
    const ecoleId = this.ecoleId;
    const cards: AnnuaireCard[] = [];
    let pending = 2;

    const done = () => {
      if (--pending === 0) {
        this.allCards.set(this.marquerHomonymes(cards));
        this.loading.set(false);
      }
    };

    // Students (for parents: auto-filtered to their children)
    this.elevesApi.getEleves(ecoleId).subscribe({
      next: (eleves) => {
        for (const e of eleves) {
          cards.push({
            id: e._id,
            type: 'eleve',
            prenom: e.prenom,
            nom: e.nom,
            role: 'ELEVE',
            roleLabel: this.roleLabel('ELEVE'),
            detail: e.sectionId ? (sectionMap.get(e.sectionId) ?? '—') : '—',
            homonyme: false,
            color: colorFor(e._id),
            photoUrl: e.photoUrl ?? null,
          });
        }
        done();
      },
      error: () => done(),
    });

    // Staff : parents ne voient que les enseignants, le reste voit tout
    const staffObs = this.isParent
      ? this.utilisateursApi.listEnseignants()
      : this.utilisateursApi.list();

    staffObs.subscribe({
      next: (staff) => {
        for (const u of staff) {
          const mainRole = u.roles.find((r) => r !== 'ADMIN') ?? u.roles[0] ?? 'STAFF';
          cards.push({
            id: u._id,
            type: 'staff',
            prenom: u.prenom ?? '',
            nom: u.nom ?? '',
            role: mainRole,
            roleLabel: this.roleLabel(mainRole),
            detail: u.email,
            homonyme: false,
            color: colorFor(u._id),
            photoUrl: u.photoUrl ?? null,
          });
        }
        done();
      },
      error: () => done(),
    });
  }

  /**
   * Marque `homonyme: true` sur les cartes dont le prénom+nom (accents/casse
   * ignorés) est partagé par au moins une autre carte du même type — c'est
   * uniquement dans ce cas que la classe/l'email est affichée sur la carte,
   * pour ne pas alourdir l'annuaire quand ce n'est pas nécessaire.
   */
  private marquerHomonymes(cards: AnnuaireCard[]): AnnuaireCard[] {
    const counts = new Map<string, number>();
    const keyOf = (c: AnnuaireCard) => `${c.type}:${this.normaliserNom(`${c.prenom} ${c.nom}`)}`;
    for (const c of cards) {
      const key = keyOf(c);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return cards.map((c) => ({ ...c, homonyme: (counts.get(keyOf(c)) ?? 0) > 1 }));
  }

  private normaliserNom(nom: string): string {
    return nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  }

  initiales(card: AnnuaireCard): string {
    const p = card.prenom.charAt(0).toUpperCase();
    const n = card.nom.charAt(0).toUpperCase();
    return p || n ? `${p}${n}` : '?';
  }

  badgeClass(role: string): string {
    if (role === 'ELEVE') return 'badge-eleve';
    if (role === 'ENSEIGNANT') return 'badge-enseignant';
    if (role === 'DIRECTEUR') return 'badge-directeur';
    if (role === 'ATSEM') return 'badge-atsem';
    if (role === 'SURVEILLANT') return 'badge-atsem';
    return 'badge-default';
  }

  eleveRouterLink(id: string): string[] {
    return ['/eleves', id];
  }

  /**
   * Déclenche la boîte de dialogue OS de sélection de fichier pour un membre
   * du personnel. Appelée par le bouton 📷 sur la carte (DIRECTEUR/ADMIN, ou
   * l'intéressé lui-même sur sa propre carte).
   */
  triggerPhotoUpload(card: AnnuaireCard, ev: Event): void {
    ev.preventDefault();
    ev.stopPropagation();
    if (!this.canEditPhoto(card)) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) this.uploadStaffPhoto(card, file);
    };
    input.click();
  }

  private uploadStaffPhoto(card: AnnuaireCard, file: File): void {
    if (file.size > 5 * 1024 * 1024) {
      this.uploadError.set({ cardId: card.id, message: this.ts.t('annuaire.photoTropGrande') });
      return;
    }
    this.uploadingId.set(card.id);
    this.uploadError.set(null);
    this.utilisateursApi.uploadPhoto(card.id, file).subscribe({
      next: ({ photoUrl }) => {
        this.allCards.update((cards) =>
          cards.map((c) => (c.id === card.id ? { ...c, photoUrl } : c)),
        );
        // Si l'utilisateur vient de changer sa propre photo, on met aussi à
        // jour le header (staff-hero) et la page Profil sans rechargement.
        if (card.id === this.auth.currentUser()?.userId) {
          this.profilePhoto.set(photoUrl);
        }
        this.uploadingId.set(null);
      },
      error: () => {
        this.uploadingId.set(null);
        this.uploadError.set({ cardId: card.id, message: this.ts.t('annuaire.photoErreur') });
      },
    });
  }
}
