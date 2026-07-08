import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { PageLoadingService } from '../../core/services/page-loading.service';

@Component({
  selector: 'app-global-loading',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './global-loading.component.html',
  styleUrl: './global-loading.component.scss',
})
export class GlobalLoadingComponent {
  readonly loading = inject(PageLoadingService);
}
