import { readViewportWidth } from './viewport.service';

describe('ViewportService', () => {
  it('utilise le mode mobile par défaut hors navigateur', () => {
    expect(readViewportWidth(undefined)).toBe(768);
  });

  it('classe un téléphone en mode mobile', () => {
    const width = readViewportWidth({
      innerWidth: 390,
      visualViewport: { width: 390 } as VisualViewport,
      screen: { width: 390 } as Screen,
    });

    expect(width).toBe(390);
  });
});
