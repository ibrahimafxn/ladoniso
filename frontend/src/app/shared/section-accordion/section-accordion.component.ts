import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, TemplateRef, signal, inject } from '@angular/core';
import { TranslationService } from '../../core/services/translation.service';

export interface SectionAccordionBadge {
  label: string;
  tone?: 'neutral' | 'info' | 'warning' | 'danger' | 'success';
}

export interface SectionAccordionGroup<T = unknown> {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  badges?: SectionAccordionBadge[];
  data: T;
}

@Component({
  selector: 'app-section-accordion',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './section-accordion.component.html',
  styleUrl: './section-accordion.component.scss',
})
export class SectionAccordionComponent<T = unknown> implements OnChanges {
  readonly ts = inject(TranslationService);
  @Input({ required: true }) groups: SectionAccordionGroup<T>[] = [];
  @Input({ required: true }) contentTemplate!: TemplateRef<{ $implicit: SectionAccordionGroup<T> }>;
  @Input() storageKey = 'section-accordion-open';
  @Input() initiallyOpenFirst = true;
  @Input() controlsLabel = '';

  get resolvedControlsLabel(): string {
    return this.controlsLabel || this.ts.t('nav.sections');
  }

  readonly openIds = signal<Set<string>>(new Set());

  ngOnChanges(): void {
    const validIds = new Set(this.groups.map((group) => group.id));
    const restored = this.restore(validIds);
    if (restored) {
      this.openIds.set(restored);
      return;
    }

    const initial = new Set<string>();
    if (this.initiallyOpenFirst && this.groups[0]) {
      initial.add(this.groups[0].id);
    }
    this.openIds.set(initial);
    this.persist(initial);
  }

  isOpen(id: string): boolean {
    return this.openIds().has(id);
  }

  toggle(id: string): void {
    const next = new Set(this.openIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.openIds.set(next);
    this.persist(next);
  }

  expandAll(): void {
    const next = new Set(this.groups.map((group) => group.id));
    this.openIds.set(next);
    this.persist(next);
  }

  collapseAll(): void {
    const next = new Set<string>();
    this.openIds.set(next);
    this.persist(next);
  }

  private restore(validIds: Set<string>): Set<string> | null {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) return null;
    try {
      const ids = JSON.parse(raw) as string[];
      return new Set(ids.filter((id) => validIds.has(id)));
    } catch {
      return null;
    }
  }

  private persist(ids: Set<string>): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.storageKey, JSON.stringify([...ids]));
  }
}
