import { IsMongoId, IsNotEmpty, IsString } from 'class-validator';

export class UpsertAppreciationDto {
  @IsMongoId()
  eleveId: string;

  // Utilisé tel quel comme valeur de filtre Mongo (`findOneAndUpdate({
  // eleveId, periode }, ...)`) : doit être une chaîne, jamais un objet
  // (injection d'opérateur, ex. `{"$ne": null}` matchant n'importe quelle
  // période existante de l'élève et l'écrasant).
  @IsString()
  @IsNotEmpty()
  periode: string;

  @IsString()
  texte: string;
}
