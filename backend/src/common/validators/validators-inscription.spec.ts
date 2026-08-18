import { estTelephoneAfriqueOuest } from './telephone-afrique-ouest.validator';
import { estDateNaissancePlausible } from './date-naissance.validator';

describe('estTelephoneAfriqueOuest', () => {
  it('accepte les formats réellement saisis par les familles', () => {
    expect(estTelephoneAfriqueOuest('+22376123456')).toBe(true);
    // Espaces, points et tirets : une famille n'a pas à soigner sa mise en
    // page pour être jointe.
    expect(estTelephoneAfriqueOuest('+223 76 12 34 56')).toBe(true);
    expect(estTelephoneAfriqueOuest('76.12.34.56')).toBe(true);
    expect(estTelephoneAfriqueOuest('76-12-34-56')).toBe(true);
    // Côte d'Ivoire : 10 chiffres depuis la réforme de 2021.
    expect(estTelephoneAfriqueOuest('+2250712345678')).toBe(true);
  });

  it('refuse ce qui ne permet pas d’appeler', () => {
    expect(estTelephoneAfriqueOuest('à demander à la maman')).toBe(false);
    expect(estTelephoneAfriqueOuest('12345')).toBe(false);
    expect(estTelephoneAfriqueOuest('')).toBe(false);
    expect(estTelephoneAfriqueOuest(null)).toBe(false);
    expect(estTelephoneAfriqueOuest('+223 76 12 34')).toBe(false);
  });

  it('refuse un indicatif malien de mauvaise longueur', () => {
    // 7 chiffres après +223 : un numéro tronqué, très courant à la saisie.
    expect(estTelephoneAfriqueOuest('+2237612345')).toBe(false);
    expect(estTelephoneAfriqueOuest('+223761234567')).toBe(false);
  });
});

describe('estDateNaissancePlausible', () => {
  const enfantDe3Ans = () => {
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - 3);
    return d.toISOString().slice(0, 10);
  };

  it('accepte une date réelle et passée', () => {
    expect(estDateNaissancePlausible(enfantDe3Ans())).toBe(true);
    expect(estDateNaissancePlausible('2023-04-12')).toBe(true);
  });

  /** Le format seul acceptait un jour qui n'existe pas au calendrier. */
  it('refuse un jour inexistant', () => {
    expect(estDateNaissancePlausible('2023-02-31')).toBe(false);
    expect(estDateNaissancePlausible('2023-13-01')).toBe(false);
    expect(estDateNaissancePlausible('2023-00-10')).toBe(false);
  });

  it('refuse une date à venir', () => {
    const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect(estDateNaissancePlausible(demain)).toBe(false);
    expect(estDateNaissancePlausible('2099-01-01')).toBe(false);
  });

  it('refuse un âge hors de portée d’un élève', () => {
    expect(estDateNaissancePlausible('1970-01-01')).toBe(false);
  });

  it('refuse ce qui n’est pas une date', () => {
    expect(estDateNaissancePlausible('12/04/2023')).toBe(false);
    expect(estDateNaissancePlausible('')).toBe(false);
    expect(estDateNaissancePlausible(undefined)).toBe(false);
  });
});
