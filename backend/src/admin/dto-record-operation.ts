import {
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import type { SnpeOperationCode } from './admin.service';
export class RecordOperationDto {
  @IsEnum(['pai_purge', 'tenant_isolation', 'backup', 'restore'])
  operation: SnpeOperationCode;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @IsOptional() @IsISO8601({ strict: true }) executedAt?: string;
  @IsOptional() @IsInt() @Min(0) count?: number;
}
