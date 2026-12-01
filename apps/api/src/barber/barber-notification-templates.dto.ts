import {
  IsEmail,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class NotificationTemplateDto {
  @IsString()
  @Length(1, 180)
  @Matches(/^[^\r\n]+$/)
  subject!: string;

  @IsString()
  @Length(1, 10000)
  body!: string;
}

export class NotificationBrandingDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(512)
  logo?: string;
  @IsOptional() @Matches(/^#[\da-f]{6}$/i) color?: string;
  @IsOptional() @Matches(/^#[\da-f]{6}$/i) secondaryColor?: string;
  @IsOptional() @IsString() @MaxLength(500) introduction?: string;
  @IsOptional() @Matches(/^[+0-9 ()-]{1,40}$/) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(254) contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(260) address?: string;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(512)
  website?: string;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(512)
  social?: string;
  @IsOptional() @IsString() @MaxLength(500) footer?: string;
}
