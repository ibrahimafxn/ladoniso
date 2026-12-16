import {
  IsEnum,
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsEmail,
} from 'class-validator';
import { TypeResponsable } from '../../eleves/eleve.schema';

export class ResponsableLegalDto {
  @IsOptional()
  @IsString()
  versionCompte?: string;

  // Identifiant stable du responsable. Renseigné par le backend (GET),
  // restitué tel quel par le front lors des mises à jour. Absent pour un
  // responsable nouvellement ajouté : Mongoose lui attribuera un `_id`.
  @IsOptional()
  @IsString()
  id?: string | null;

  @IsEnum(TypeResponsable)
  type: TypeResponsable;

  @IsString()
  @IsNotEmpty()
  prenom: string;

  @IsString()
  @IsNotEmpty()
  nom: string;

  @IsOptional()
  @IsString()
  telephone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  adresse?: string;

  @IsOptional()
  @IsString()
  situationFamiliale?: string;

  @IsOptional()
  @IsBoolean()
  autoriteParentale?: boolean;

  // Renseigné par le backend, restitué tel quel par le front lors des
  // mises à jour (ajout/suppression d'un autre responsable) pour ne pas
  // perdre le lien vers le compte utilisateur déjà associé.
  @IsOptional()
  @IsString()
  userId?: string | null;
}
