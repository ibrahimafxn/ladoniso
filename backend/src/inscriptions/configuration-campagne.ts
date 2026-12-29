import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ClientSession, Model, Types } from 'mongoose';
import { estAnneeScolaire } from '../common/validators/annee-scolaire.validator';
import type {
  CampagneInscription,
  CampagneInscriptionDocument,
} from './campagne-inscription.schema';

// Compatibilité avec les écoles ayant plusieurs anciennes campagnes ouvertes.
// La dernière décision de la direction prime, y compris un retour en arrière.
export const ordreCampagne = { updatedAt: -1, anneeScol: -1 } as const;

export async function enregistrerCampagne(
  campagnes: Model<CampagneInscriptionDocument>,
  ecoleId: Types.ObjectId,
  anneeScol: string,
  patch: Partial<CampagneInscription>,
) {
  if (!estAnneeScolaire(anneeScol))
    throw new BadRequestException('Année scolaire invalide.');
  const niveaux = patch.niveauxOuverts;
  if (niveaux?.includes('CP') && (niveaux.includes('CP1') || niveaux.includes('CP2')))
    throw new BadRequestException('Choisissez le CP unique ou le parcours CP1/CP2.');
  const types = patch.typesDemandeOuverts;
  if (
    types !== undefined &&
    (!types?.length || new Set(types).size !== types.length)
  )
    throw new BadRequestException(
      'Sélectionnez au moins un type de demande, sans doublon.',
    );

  const enregistrer = async (session?: ClientSession) => {
    const filtre = { ecoleId, anneeScol };
    if (
      patch.dateOuverture !== undefined ||
      patch.dateFermeture !== undefined
    ) {
      const current = await campagnes
        .findOne(filtre, 'dateOuverture dateFermeture', { session })
        .lean()
        .exec();
      const debut =
        patch.dateOuverture === undefined
          ? current?.dateOuverture
          : patch.dateOuverture;
      const fin =
        patch.dateFermeture === undefined
          ? current?.dateFermeture
          : patch.dateFermeture;
      if (debut && fin && new Date(fin) < new Date(debut))
        throw new BadRequestException('La fermeture doit suivre l’ouverture.');
    }
    if (session) {
      // Deux ouvertures simultanées d'années différentes doivent écrire sur
      // un document commun, même quand aucune campagne n'existe encore.
      const ecole = await campagnes.db
        .collection('schools')
        .updateOne({ _id: ecoleId }, { $inc: { __v: 1 } }, { session });
      if (!ecole.matchedCount)
        throw new NotFoundException('Établissement introuvable');
      await campagnes
        .updateMany(
          { ecoleId, ouverte: true, anneeScol: { $ne: anneeScol } },
          { $set: { ouverte: false } },
          { session },
        )
        .exec();
    }
    return campagnes
      .findOneAndUpdate(
        filtre,
        { $set: { ...patch, ...filtre } },
        { returnDocument: 'after', upsert: true, runValidators: true, session },
      )
      .lean()
      .exec();
  };
  return patch.ouverte === true
    ? campagnes.db.transaction(enregistrer)
    : enregistrer();
}
