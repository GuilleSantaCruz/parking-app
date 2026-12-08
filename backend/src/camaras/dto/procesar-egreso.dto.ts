import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { MetodoPago } from '@prisma/client';
import { ResultadoPagoSimulado } from '../../reservas/dto/pagar-sena.dto';

export class SimularEgresoDto {
  @Type(() => Number) @IsInt() @Min(1)
  cocheraId: number;

  @IsString()
  @Matches(/^[A-Za-z0-9 -]{6,15}$/)
  @Transform(({ value }) => typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value)
  patente: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1)
  confianza: number;

  @IsString() @MaxLength(40)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  identificadorCamara: string;
}

export class PagarEstadiaDto {
  @IsEnum(ResultadoPagoSimulado)
  resultado: ResultadoPagoSimulado;

  @IsEnum(MetodoPago)
  metodo: MetodoPago;
}
