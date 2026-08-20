import { Directive, HostListener, ElementRef } from '@angular/core';

@Directive({
  selector: '[appPhoneMask]',
  standalone: true,
})
export class PhoneMaskDirective {
  constructor(private el: ElementRef) {}

  @HostListener('input')
  onInputChange(): void {
    const initialValue = this.el.nativeElement.value;
    const a = initialValue
      .replace(/\D/g, '')
      .match(/(\d{0,2})(\d{0,2})(\d{0,2})(\d{0,2})(\d{0,2})/);
    this.el.nativeElement.value = !a[2]
      ? a[1]
      : a[1] +
        ' ' +
        a[2] +
        (a[3] ? ' ' + a[3] : '') +
        (a[4] ? ' ' + a[4] : '') +
        (a[5] ? ' ' + a[5] : '');
  }
}
