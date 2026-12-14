import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PageDto } from '../common/api';
import { ApiProperty } from '@nestjs/swagger';

export const audiences = ['FOR_HER', 'FOR_HIM', 'UNISEX'] as const;
export const productTypes = ['PERFUME', 'MUSK'] as const;
export const formats = ['FULL_BOTTLE', 'TESTER'] as const;
export class ProductDto {
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(160) slug!: string;
  @ApiProperty({ example: 'Midnight Blue' }) @IsString() @MinLength(1) @MaxLength(200) name_en!: string;
  @ApiProperty({ example: 'ميدنايت بلو' }) @IsString() @MinLength(1) @MaxLength(200) name_ar!: string;
  @IsString() @MinLength(1) @MaxLength(10000) description_en!: string;
  @IsString() @MinLength(1) @MaxLength(10000) description_ar!: string;
  @IsOptional() @IsString() @MaxLength(250) inspired_by_en?: string;
  @IsOptional() @IsString() @MaxLength(250) inspired_by_ar?: string;
  @IsIn(audiences) audience!: typeof audiences[number];
  @IsIn(productTypes) product_type!: typeof productTypes[number];
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() featured?: boolean;
}
export class EditProductDto extends PartialType(ProductDto, { skipNullProperties: false }) {}
export class VariantDto {
  @ApiProperty({ example: 55 }) @IsInt() @Min(1) @Max(10000) volume_ml!: number;
  @IsIn(formats) format!: typeof formats[number];
  @ApiProperty({ example: 65000, description: 'Integer EGP piastres' }) @IsInt() @Min(1) @Max(100000000) price!: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
export class EditVariantDto extends PartialType(VariantDto, { skipNullProperties: false }) {}
export class StockDto {
  @IsInt() @Min(-1000000) @Max(1000000) delta!: number;
  @IsString() @MinLength(3) @MaxLength(1000) reason!: string;
}
export class CatalogDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() @MaxLength(4000)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:,[a-z0-9]+(?:-[a-z0-9]+)*)*$/)
  slugs?: string;
  @IsOptional() @IsIn(audiences) audience?: string;
  @IsOptional() @IsIn(productTypes) product_type?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) volume_ml?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000000) min_price?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000000) max_price?: number;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc']) sort: string = 'newest';
  @IsOptional() @Transform(({ value }: { value: unknown }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean() featured?: boolean;
}
export class ImageDto {
  @IsUUID() upload_id!: string;
  @IsInt() @Min(0) @Max(1000) display_order!: number;
}
export class NoteDto {
  @IsString() @MinLength(1) @MaxLength(100) name_en!: string;
  @IsString() @MinLength(1) @MaxLength(100) name_ar!: string;
  @IsOptional() @IsUUID() upload_id?: string | null;
  @IsInt() @Min(0) @Max(1000) display_order!: number;
}
