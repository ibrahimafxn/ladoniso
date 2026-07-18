/**
 * Ouvre une fenêtre d'impression contenant `html`, avec tous les styles de la
 * page courante recopiés (les composants Angular ont des styles encapsulés).
 *
 * Les marges A4 sont portées par `@page` — et non par un padding sur `body` —
 * pour s'appliquer à CHAQUE page d'un document multi-pages.
 *
 * @param extraCss règles propres au document appelant (ex. sauts de page).
 * @returns `false` si la fenêtre a été bloquée (anti-popup) — à signaler.
 */
export function openPrintWindow(html: string, extraCss = ''): boolean {
  const styles = Array.from(document.styleSheets)
    .flatMap((ss) => {
      try {
        return Array.from(ss.cssRules).map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;

  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title></title>
  <style>
    ${styles}
    @page { margin: 12mm 15mm; size: A4; }
    body { background: white !important; margin: 0; padding: 0; }
    .no-print { display: none !important; }
    ${extraCss}
  </style>
</head>
<body>${html}
<script>window.onload = function () { window.print(); setTimeout(function () { window.close(); }, 500); };<\/script>
</body>
</html>`);
  win.document.close();
  return true;
}
