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

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }
  get from(): number {
    return Math.min(this.total, (this.page - 1) * this.pageSize + 1);
  }
  get to(): number {
    return Math.min(this.total, this.page * this.pageSize);
  }

  get pageNumbers(): (number | '…')[] {
    const t = this.totalPages;
    const p = this.page;
    if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1);
    const pages: (number | '…')[] = [1];
    if (p > 3) pages.push('…');
    for (let i = Math.max(2, p - 1); i <= Math.min(t - 1, p + 1); i++) pages.push(i);
    if (p < t - 2) pages.push('…');
    pages.push(t);
    return pages;
  }

  go(p: number | '…'): void {
    if (typeof p === 'number' && p !== this.page) this.pageChange.emit(p);
  }
  prev(): void {
    if (this.page > 1) this.pageChange.emit(this.page - 1);
  }
  next(): void {
    if (this.page < this.totalPages) this.pageChange.emit(this.page + 1);
  }
}
