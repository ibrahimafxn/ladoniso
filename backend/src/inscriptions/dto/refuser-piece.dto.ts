import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Le motif est OBLIGATOIRE et il est lu par la famille : c'est lui qui
 * transforme un rejet en action réalisable. « Photo trop sombre, merci de la
 * reprendre » se corrige ; « pièce refusée » ne se corrige pas.
 */
export class RefuserPieceDto {
  @IsString()
  @IsNotEmpty({
    message: 'Un motif est requis : la famille doit savoir quoi corriger.',
  })
  @MaxLength(500)
  motif: string;
}
