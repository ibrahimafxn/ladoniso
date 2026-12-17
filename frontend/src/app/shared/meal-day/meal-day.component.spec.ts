import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { ConfirmService } from '../../core/services/confirm.service';
import { CantineRepasApiService } from '../../core/services/cantine-repas-api.service';
import { MealDayComponent } from './meal-day.component';

describe('Validation de la journée', () => {
  function render(manager = true) {
    const api = {
      status: jest.fn(() => of({ closed: false })),
      changeDay: jest.fn((_date: string, closed: boolean) => of({ closed })),
      journal: jest.fn(),
    };
    const confirm = jest.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [MealDayComponent],
      providers: [
        { provide: AuthService, useValue: { hasRole: () => manager } },
        { provide: TranslationService, useValue: translationStub() },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: CantineRepasApiService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(MealDayComponent);
    fixture.componentRef.setInput('date', '2026-12-17');
    fixture.detectChanges();
    return { fixture, c: fixture.componentInstance, api, confirm };
  }
  it('protège les brouillons et demande confirmation avant clôture et réouverture', async () => {
    const { fixture, c, api, confirm } = render();
    fixture.componentRef.setInput('blocked', true);
    await c.change();
    expect(confirm).not.toHaveBeenCalled();
    fixture.componentRef.setInput('blocked', false);
    confirm.mockResolvedValueOnce(false);
    await c.change();
    expect(api.changeDay).not.toHaveBeenCalled();
    await c.change();
    expect(c.closed()).toBe(true);
    await c.change();
    expect(api.changeDay.mock.calls).toEqual([
      ['2026-12-17', true],
      ['2026-12-17', false],
    ]);
  });
  it('interdit la validation et la consultation du journal au personnel', async () => {
    const { c, api } = render(false);
    await c.change();
    c.readJournal();
    expect(api.changeDay).not.toHaveBeenCalled();
    expect(api.journal).not.toHaveBeenCalled();
  });
});
