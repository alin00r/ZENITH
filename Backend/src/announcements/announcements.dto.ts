import { IsBoolean, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class AnnouncementDto {
  @IsString() @MinLength(1) @MaxLength(1200) @Matches(/\S/) announcement_ar!: string;
  @IsString() @MinLength(1) @MaxLength(1200) @Matches(/\S/) announcement_en!: string;
  @IsBoolean() enabled!: boolean;
}
