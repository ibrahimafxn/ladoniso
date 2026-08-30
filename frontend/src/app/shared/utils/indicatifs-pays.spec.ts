import {
  indicatifPourPays,
  placeholderTelephonePourPays,
  placeholderTelephonePourSlugOuPays,
} from './indicatifs-pays';

describe('indicatifs-pays', () => {
  it('retourne le format téléphone malien', () => {
    expect(indicatifPourPays('Mali')).toBe('+223');
    expect(placeholderTelephonePourPays('Mali')).toBe('+223 XX XX XX XX');
  });

  it("retourne le format téléphone ivoirien", () => {
    expect(indicatifPourPays("Côte d'Ivoire")).toBe('+225');
    expect(placeholderTelephonePourPays("Côte d'Ivoire")).toBe(
      '+225 XX XX XX XX XX',
    );
  });

  it('utilise le slug connu quand le pays manque', () => {
    expect(placeholderTelephonePourSlugOuPays('ladoniso')).toBe(
      '+223 XX XX XX XX',
    );
  });
});
