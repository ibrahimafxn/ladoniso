import { pageBounds } from '../utils/smart-filter';
import { inject, Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pagination.component.html',
})
export class PaginationComponent {
  readonly ts = inject(TranslationService);
  @Input() total = 0;
  @Input() page = 1;
  @Input() pageSize = 10;
  @Output() pageChange = new EventEmitter<number>();

  private get bounds() {
    return pageBounds(this.total, this.page, this.pageSize);
  }

  get currentPage(): number {
    return this.bounds.page;
  }
  get totalPages(): number {
    return this.bounds.totalPages;
  }
  get from(): number {
    const { start, end } = this.bounds;
    return end ? start + 1 : 0;
  }
  get to(): number {
    return this.bounds.end;
  }

  get pageNumbers(): (number | '…')[] {
    const t = this.totalPages;
    const p = this.currentPage;
    if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1);
    const pages: (number | '…')[] = [1];
    if (p > 3) pages.push('…');
    for (let i = Math.max(2, p - 1); i <= Math.min(t - 1, p + 1); i++) pages.push(i);
    if (p < t - 2) pages.push('…');
    pages.push(t);
    return pages;
  }

  go(p: number | '…'): void {
    if (typeof p !== 'number' || !Number.isInteger(p) || p < 1 || p > this.totalPages) return;
    if (p !== this.currentPage) this.pageChange.emit(p);
  }
  prev(): void {
    this.go(this.currentPage - 1);
  }
  next(): void {
    this.go(this.currentPage + 1);
  }
}
