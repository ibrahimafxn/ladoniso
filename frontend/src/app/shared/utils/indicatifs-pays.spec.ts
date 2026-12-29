import {
  indicatifPourPays,
  longueurNumeroPourPays,
  numeroWhatsAppPourPays,
  placeholderTelephonePourPays,
  placeholderTelephonePourSlugOuPays,
  whatsappValidePourPays,
} from './indicatifs-pays';

describe('indicatifs-pays', () => {
  it('retourne le format téléphone malien', () => {
    expect(indicatifPourPays('Mali')).toBe('+223');
    expect(indicatifPourPays('ML')).toBe('+223');
    expect(placeholderTelephonePourPays('Mali')).toBe('+223 XX XX XX XX');
  });

  it('retourne le format téléphone ivoirien', () => {
    expect(indicatifPourPays("Côte d'Ivoire")).toBe('+225');
    expect(indicatifPourPays('CI')).toBe('+225');
    expect(placeholderTelephonePourPays("Côte d'Ivoire")).toBe('+225 XX XX XX XX XX');
  });

  it('fournit les indicatifs ouest-africains des profils génériques', () => {
    expect(indicatifPourPays('SN')).toBe('+221');
    expect(indicatifPourPays('GH')).toBe('+233');
    expect(placeholderTelephonePourPays('NG')).toContain('+234');
  });

  it('utilise le slug connu quand le pays manque', () => {
    expect(placeholderTelephonePourSlugOuPays('ladoniso')).toBe('+223 XX XX XX XX');
  });

  it('convertit un numéro local malien avec +223 pour WhatsApp', () => {
    expect(numeroWhatsAppPourPays('76 12 34 56', 'Mali')).toBe('22376123456');
    expect(whatsappValidePourPays('78 04 50 50', 'ML', true)).toBe(true);
    expect(whatsappValidePourPays('+223 78 04 50 50', 'ML', true)).toBe(true);
    expect(longueurNumeroPourPays('ML')).toBe(8);
  });

  it('exige huit chiffres maliens et refuse les numéros d’un autre indicatif', () => {
    expect(whatsappValidePourPays('78 04 50 5', 'ML', true)).toBe(false);
    expect(whatsappValidePourPays('78 04 50 500', 'ML', true)).toBe(false);
    expect(whatsappValidePourPays('+225 07 07 07 07 07', 'ML', true)).toBe(false);
    expect(whatsappValidePourPays('', 'ML', true)).toBe(false);
    expect(whatsappValidePourPays('', 'ML')).toBe(true);
  });

  it('convertit un numéro local ivoirien avec +225 pour WhatsApp', () => {
    expect(numeroWhatsAppPourPays('07 07 07 07 07', "Côte d'Ivoire")).toBe('2250707070707');
  });

  it('préserve un numéro international explicite même si le parent est à l’étranger', () => {
    expect(numeroWhatsAppPourPays('+33 6 12 34 56 78', 'Mali')).toBe('33612345678');
    expect(numeroWhatsAppPourPays('00225 07 07 07 07 07', 'Mali')).toBe('2250707070707');
  });

  it('ne déduit plus le pays à partir de la seule longueur du numéro', () => {
    expect(numeroWhatsAppPourPays('07 07 07 07 07', 'Mali')).toBeNull();
    expect(numeroWhatsAppPourPays('76 12 34 56', "Côte d'Ivoire")).toBeNull();
  });

  it('refuse un numéro local quand le pays est inconnu', () => {
    expect(numeroWhatsAppPourPays('76123456', null)).toBeNull();
    expect(numeroWhatsAppPourPays('76123456', 'Sénégal')).toBeNull();
  });

  it('refuse les formats qui ne peuvent pas être utilisés par wa.me', () => {
    expect(numeroWhatsAppPourPays('76 ABC 34 56', 'Mali')).toBeNull();
    expect(numeroWhatsAppPourPays('+223 76 12', 'Mali')).toBeNull();
  });
});
