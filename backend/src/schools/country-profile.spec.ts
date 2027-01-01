import { BadRequestException } from '@nestjs/common';
import {
  countryProfileFor,
  ML_PROFILE_VERSION,
  normaliserWhatsAppEcole,
} from './country-profile';
import { validerReferentielMl } from './education-profile-ml';
import { NiveauSection } from '../sections/section.schema';

describe('profil pays des établissements', () => {
  it('expose un profil Mali versionné et stable pour toutes les écoles du pays', () => {
    expect(countryProfileFor('ml')).toMatchObject({
      code: 'ML',
      version: ML_PROFILE_VERSION,
      locale: 'fr-ML',
      timeZone: 'Africa/Bamako',
      devise: 'XOF',
      indicatif: '+223',
      longueurNumeroNational: 8,
      whatsappObligatoire: true,
    });
  });

  it.each(['7804505', '780450500', '+223 78 04 50 5', '+225 07 07 07 07 07'])(
    'refuse le numéro WhatsApp malien invalide %s',
    (numero) => {
      expect(() => normaliserWhatsAppEcole(numero, 'ML')).toThrow(
        BadRequestException,
      );
    },
  );

  it('exige le numéro WhatsApp au profil Mali et normalise le format international', () => {
    expect(() => normaliserWhatsAppEcole(undefined, 'ML')).toThrow(
      /obligatoire/,
    );
    expect(normaliserWhatsAppEcole('78 04 50 50', 'ML')).toBe('+22378045050');
    expect(normaliserWhatsAppEcole('+223 78 04 50 50', 'ML')).toBe(
      '+22378045050',
    );
  });

  it('conserve les paramètres du profil ivoirien et refuse un profil absent', () => {
    expect(countryProfileFor('CI')).toMatchObject({
      locale: 'fr-CI',
      timeZone: 'Africa/Abidjan',
      devise: 'XOF',
      indicatif: '+225',
      longueurNumeroNational: 10,
    });

    expect(() => normaliserWhatsAppEcole('12345678', 'ZZ')).toThrow(
      /profil pays/,
    );
  });

  it('configure les pays ouest-africains avec un profil générique et sans champs WhatsApp/MENA', () => {
    for (const code of [
      'BJ',
      'BF',
      'CV',
      'GM',
      'GH',
      'GN',
      'GW',
      'LR',
      'MR',
      'NE',
      'NG',
      'SN',
      'SL',
      'TG',
    ]) {
      expect(countryProfileFor(code)).toMatchObject({
        code,
        whatsappVisible: false,
        whatsappObligatoire: false,
      });
      expect(() => normaliserWhatsAppEcole('12345678', code)).toThrow(
        /WhatsApp n’est pas configuré/,
      );
    }
    expect(countryProfileFor('SN')).toMatchObject({
      locale: 'fr-SN',
      timeZone: 'Africa/Dakar',
      devise: 'XOF',
      indicatif: '+221',
    });
    expect(countryProfileFor('NG')).toMatchObject({
      devise: 'NGN',
      indicatif: '+234',
    });
  });

  it('charge les niveaux Mali sans contaminer le référentiel ivoirien', () => {
    expect(() =>
      validerReferentielMl(
        ['fondamental_1', 'fondamental_2', 'secondaire_general'],
        [
          NiveauSection.ML_FOND1_1A,
          NiveauSection.ML_FOND1_2A,
          NiveauSection.ML_FOND2_9A,
          NiveauSection.ML_LYCEE_10,
        ],
      ),
    ).not.toThrow();
    expect(() =>
      validerReferentielMl(['fondamental_1'], [NiveauSection.ML_FOND2_7A]),
    ).toThrow(/hors des cycles/);
  });
});
