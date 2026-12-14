import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class SubmitReviewDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) customer_name!: string;
  @Transform(trim) @IsString() @MinLength(10) @MaxLength(1000) text!: string;
  @IsInt() @Min(1) @Max(5) rating!: number;
}

export class CustomerReviewDto {
  @IsString() @MaxLength(100) customer_name!: string;
  @IsString() @MaxLength(1000) text!: string;
  @IsOptional() @IsUUID() upload_id?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number | null;
  @IsOptional() @IsUUID() poster_upload_id?: string | null;
  @IsBoolean() active!: boolean;
  @IsInt() @Min(0) @Max(1000) display_order!: number;
}
