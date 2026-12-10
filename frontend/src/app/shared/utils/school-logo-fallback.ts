/** Un lien privé expiré ne doit pas laisser une image cassée dans la supervision. */
export function schoolLogoFallback(event: Event): void {
  const image = event.target as HTMLImageElement | null;
  const fallback = 'assets/icons/doniso-logo.jpg';
  if (image && !image.src.endsWith(fallback)) image.src = fallback;
}
