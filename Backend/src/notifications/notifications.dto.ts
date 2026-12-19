import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, MaxLength } from 'class-validator';

export class NotificationSettingsDto {
  @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) @MaxLength(254, { each: true }) recipients!: string[];
  @IsBoolean() enabled!: boolean;
}
