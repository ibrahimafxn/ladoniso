import { IsISO8601, IsOptional } from 'class-validator';

export class PointageEventDto {
  @IsOptional()
  @IsISO8601({ strict: true })
  occurredAt?: string;
}
