import {
  AfterViewInit,
  Directive,
  ElementRef,
  Input,
  OnChanges,
  Renderer2,
  SimpleChanges,
  inject,
} from '@angular/core';
import {
  ACTION_CLASSES,
  ACTION_CLASS_BY_TYPE,
  ButtonAction,
  resolveButtonAction,
} from './action-button.util';

@Directive({
  selector: '[dnActionButton]',
  standalone: true,
})
export class ActionButtonDirective implements AfterViewInit, OnChanges {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);

  @Input() dnActionButton: ButtonAction | 'auto' | '' = 'auto';

  ngAfterViewInit(): void {
    this.apply();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['dnActionButton'] && !changes['dnActionButton'].firstChange) {
      this.apply();
    }
  }

  private apply(): void {
    const element = this.elementRef.nativeElement;
    const action = this.resolveAction(element);
    this.renderer.setAttribute(element, 'data-button-action-source', 'directive');
    if (!action) {
      this.clearAction(element);
      return;
    }

    ACTION_CLASSES.forEach((className) => this.renderer.removeClass(element, className));
    this.renderer.addClass(element, ACTION_CLASS_BY_TYPE[action]);
    this.renderer.setAttribute(element, 'data-button-action', action);

    if (action === 'new') {
      this.ensureNewIcon(element);
      return;
    }

    element.querySelector('[data-generated-action-icon="new"]')?.remove();
  }

  private clearAction(element: HTMLElement): void {
    ACTION_CLASSES.forEach((className) => this.renderer.removeClass(element, className));
    this.renderer.removeAttribute(element, 'data-button-action');
    element.querySelector('[data-generated-action-icon="new"]')?.remove();
  }

  private resolveAction(element: HTMLElement): ButtonAction | null {
    if (this.dnActionButton && this.dnActionButton !== 'auto') {
      return this.dnActionButton;
    }
    return resolveButtonAction(element.textContent ?? '');
  }

  private ensureNewIcon(element: HTMLElement): void {
    if (element.querySelector('.btn-action__icon')) return;

    const textNodeType = element.ownerDocument.defaultView?.Node.TEXT_NODE ?? 3;
    const firstText = Array.from(element.childNodes).find(
      (node) => node.nodeType === textNodeType && node.textContent?.trim(),
    );
    if (firstText?.textContent?.trim().startsWith('+')) {
      firstText.textContent = firstText.textContent.replace(/^\s*[+＋]\s*/, '');
    }

    const icon = this.renderer.createElement('span') as HTMLElement;
    this.renderer.addClass(icon, 'btn-action__icon');
    this.renderer.setAttribute(icon, 'data-generated-action-icon', 'new');
    this.renderer.setAttribute(icon, 'aria-hidden', 'true');
    this.renderer.setProperty(icon, 'textContent', '+');
    this.renderer.insertBefore(element, icon, element.firstChild);
  }
}
