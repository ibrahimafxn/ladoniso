import { IsEmail, IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { IsStrongPassword } from '../../common/validators/strong-password.validator';

export class CreateParentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  prenom?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nom?: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @IsStrongPassword()
  password?: string;

  // Identifiant stable (`_id`) du responsable légal (père/mère) dans
  // `responsablesLegaux` auquel ce compte doit être rattaché. Un identifiant
  // qui ne correspond plus à aucun responsable (supprimé entre-temps par un
  // autre utilisateur) échoue naturellement en NotFoundException, sans avoir
  // besoin de revérifier une empreinte séparée.
  @IsString()
  @IsNotEmpty()
  responsableId: string;
}
