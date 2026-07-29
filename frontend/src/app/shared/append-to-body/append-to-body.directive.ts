import { Directive, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';

/**
 * Déplace l'élément hôte directement dans `document.body`.
 *
 * `.app-route-frame--authenticated` (app.scss) pose `overflow-x: clip` pour
 * son habillage carte arrondie — ce qui, dans tous les navigateurs, rogne
 * aussi le RENDU des descendants `position: fixed` (le positionnement reste
 * relatif au viewport, mais le clip de l'ancêtre s'applique quand même à
 * l'affichage). Un plein-écran (lightbox, rewind, modale) déclaré dans le
 * template d'une page routée se fait donc tronquer par le cadre de la page.
 * Sortir l'élément du DOM routé, directement sous `<body>`, l'échappe.
 */
@Directive({
  selector: '[appAppendToBody]',
  standalone: true,
})
export class AppendToBodyDirective implements OnInit, OnDestroy {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  ngOnInit(): void {
    document.body.appendChild(this.elementRef.nativeElement);
  }

  ngOnDestroy(): void {
    this.elementRef.nativeElement.remove();
  }
}
