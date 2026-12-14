import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { PageDto } from '../common/api';
import { ApiProperty } from '@nestjs/swagger';

export const methods = ['CASH_ON_DELIVERY', 'VODAFONE_CASH', 'INSTAPAY'] as const;
export const statuses = ['PENDING_CONFIRMATION','CONFIRMED','PREPARING','SHIPPED','DELIVERED','CANCELLED','EXPIRED'] as const;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
export class CheckoutItemDto {
  @IsUUID() variant_id!: string;
  @IsInt() @Min(1) @Max(100) quantity!: number;
}
export class CheckoutDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CheckoutItemDto) items!: CheckoutItemDto[];
  @ApiProperty({ example: 'Example Guest' }) @Transform(trim) @IsString() @MinLength(2) @MaxLength(150) customer_name!: string;
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    return value.replace(/[\s()-]/g, '').replace(/^(?:\+20|0020)/, '0');
  })
  @IsString() @Matches(/^01[0125][0-9]{8}$/) phone!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString() @Matches(/^[A-Z0-9_-]{2,20}$/) governorate_code!: string;
  // Missing city is accepted for checkouts already in flight before this field existed.
  @ValidateIf((_object, value) => value !== undefined) @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) city?: string;
  @ApiProperty({ example: '10 Example Street, Cairo' }) @Transform(trim) @IsString() @MinLength(10) @MaxLength(1000) address!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) notes?: string;
  @IsIn(methods) payment_method!: typeof methods[number];
  // Accept old in-flight checkout payloads so their idempotency hashes still match; messaging is removed.
  @IsOptional() @IsBoolean() whatsapp_opt_in?: boolean;
}
export class PhoneOrdersDto extends PageDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.replace(/[\s()-]/g, '').replace(/^(?:\+20|0020)/, '0') : value)
  @IsString() @Matches(/^01[0125][0-9]{8}$/) phone!: string;
}
export class TrackOrderDto {
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const reference = value.trim().toUpperCase();
    return /^\d+$/.test(reference) ? `ZEN-${reference}` : reference;
  })
  @IsString() @Matches(/^ZEN-(?:[0-9]{6,16}|[A-F0-9]{32})$/) reference!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.replace(/[\s()-]/g, '').replace(/^(?:\+20|0020)/, '0') : value)
  @IsString() @Matches(/^01[0125][0-9]{8}$/) phone!: string;
}
export class TransitionDto {
  @IsIn(['CONFIRMED','PREPARING','SHIPPED','DELIVERED','CANCELLED']) status!: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(3) @MaxLength(1000) reason?: string;
  @IsOptional() @IsString() @MaxLength(100) courier_name?: string;
  @IsOptional() @IsString() @MaxLength(150) tracking_reference?: string;
}
export class OrderListDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(40) reference?: string;
  @IsOptional() @IsIn(statuses) status?: string;
  @IsOptional() @IsIn(methods) payment_method?: string;
  @IsOptional() @IsIn(['UNPAID','AWAITING_TRANSFER','AWAITING_REVIEW','REJECTED','APPROVED','REFUND_REQUIRED','REFUNDED','COLLECTED','SETTLED']) payment_status?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
