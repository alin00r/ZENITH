import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
export class ReviewDto {
  @IsIn(['APPROVED','REJECTED']) decision!: 'APPROVED' | 'REJECTED';
  @IsOptional() @IsString() @MinLength(3) @MaxLength(1000) reason?: string;
  @IsOptional() @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/g, '').toLowerCase() : value)
  @IsString() @MinLength(1) @MaxLength(150) transaction_reference?: string;
}
export class MoneyRecordDto {
  @IsInt() @Min(1) @Max(2000000000) amount!: number;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(150) reference!: string;
  @IsDateString() @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/) occurred_at!: string;
  @IsString() @MinLength(3) @MaxLength(1000) note!: string;
}
