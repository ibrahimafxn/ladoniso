import { PartialType } from '@nestjs/mapped-types';
import { CreatePeriodeFermetureDto } from './create-periode-fermeture.dto';

export class UpdatePeriodeFermetureDto extends PartialType(
  CreatePeriodeFermetureDto,
  { skipNullProperties: false },
) {}
