import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class SimularIngresoDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  confianza: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9 -]{6,15}$/)
  @Transform(({ value }) => typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value)
  patente: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  identificadorCamara: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cocheraId: number;
}

export class RevisarPatenteDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z0-9]{6,9}$/)
  @Transform(({ value }) => typeof value === 'string' ? value.toUpperCase() : value)
  patenteConfirmada?: string;
}
