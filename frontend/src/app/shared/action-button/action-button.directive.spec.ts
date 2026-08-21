import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActionButtonDirective } from './action-button.directive';

@Component({
  standalone: true,
  imports: [ActionButtonDirective],
  template: `
    <button dnActionButton="new">Nouveau dossier</button>
    <button dnActionButton="delete">Action technique</button>
    <button dnActionButton>Export CSV</button>
    <button dnActionButton>Ajouter une matière</button>
    <button dnActionButton>Refuser</button>
    <button dnActionButton>Retour</button>
    <button dnActionButton>Envoyer les identifiants</button>
  `,
})
class HostComponent {}

describe('ActionButtonDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it("applique l'intention explicite et l'icône des créations", () => {
    const buttons = fixture.nativeElement.querySelectorAll(
      'button',
    ) as NodeListOf<HTMLButtonElement>;

    expect(buttons[0]).toHaveClass('btn-action--new');
    expect(buttons[0].querySelector('.btn-action__icon')?.textContent).toBe('+');
    expect(buttons[0].getAttribute('data-button-action-source')).toBe('directive');
    expect(buttons[1]).toHaveClass('btn-action--delete');
    expect(buttons[1].querySelector('.btn-action__icon')).toBeNull();
  });

  it("déduit l'intention quand la directive est en mode auto", () => {
    const buttons = fixture.nativeElement.querySelectorAll(
      'button',
    ) as NodeListOf<HTMLButtonElement>;

    expect(buttons[2]).toHaveClass('btn-action--export');
    expect(buttons[2].getAttribute('data-button-action')).toBe('export');
    expect(buttons[3]).toHaveClass('btn-action--new');
    expect(buttons[4]).toHaveClass('btn-action--reject');
    expect(buttons[5]).toHaveClass('btn-action--back');
    expect(buttons[6]).toHaveClass('btn-action--send');
  });
});
