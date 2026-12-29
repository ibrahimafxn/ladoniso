import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../../core/services/translation.service';
import { PaginationComponent } from './pagination.component';

describe('Pagination', () => {
  function render(total: number) {
    TestBed.configureTestingModule({
      imports: [PaginationComponent],
      providers: [{ provide: TranslationService, useValue: { t: (key: string) => key } }],
    });
    const fixture = TestBed.createComponent(PaginationComponent);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('pageSize', 8);
    fixture.componentInstance.pageChange.subscribe((page) => {
      fixture.componentRef.setInput('page', page);
    });
    fixture.detectChanges();
    return fixture;
  }

  it('masque la navigation pour une liste tenant sur une page', () => {
    expect(render(8).nativeElement.querySelector('nav')).toBeNull();
  });

  it('annonce la plage et la page courante après navigation dans les 21 événements', () => {
    const fixture = render(21);
    const el: HTMLElement = fixture.nativeElement;
    const steps = el.querySelectorAll<HTMLButtonElement>('.pg-step');
    expect(steps[0].disabled).toBe(true);
    expect(el.querySelector('[aria-live]')?.textContent).toContain('1–8 / 21');
    el.querySelectorAll<HTMLButtonElement>('.pg-number')[2].click();
    fixture.detectChanges();
    expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('3');
    expect(el.querySelector('[aria-live]')?.textContent).toContain('17–21 / 21');
    expect(steps[1].disabled).toBe(true);
    expect(el.querySelector('button:not([type="button"])')).toBeNull();
  });

  it('suit la dernière page disponible quand la liste rétrécit', () => {
    const fixture = render(21);
    const view = fixture.componentInstance;
    fixture.componentRef.setInput('page', 3);
    fixture.detectChanges();
    fixture.componentRef.setInput('total', 12);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[aria-live]')?.textContent).toContain('9–12 / 12');
    expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
    view.prev();
    expect(view.page).toBe(1);
    view.go(0);
    view.go(3);
    view.go('…');
    expect(view.page).toBe(1);
  });
});
