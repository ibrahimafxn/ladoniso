import { Component } from '@angular/core';
import { DossiersComponent } from '../dossiers/dossiers.component';

@Component({
  selector: 'app-dossiers-kanban',
  standalone: true,
  imports: [DossiersComponent],
  template: '<app-dossiers />',
})
export class DossiersKanbanComponent {}
