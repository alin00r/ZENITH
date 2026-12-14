import { IsBoolean, IsInt, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
export class ShippingDto {
  @IsString() @Matches(/^[A-Z0-9_-]{2,20}$/) code!: string;
  @IsString() @MinLength(1) @MaxLength(100) name_en!: string;
  @IsString() @MinLength(1) @MaxLength(100) name_ar!: string;
  @IsInt() @Min(0) @Max(10000000) fee!: number;
  @IsBoolean() enabled!: boolean;
}
