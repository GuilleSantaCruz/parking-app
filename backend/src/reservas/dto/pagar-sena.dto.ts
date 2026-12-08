import { IsEnum, IsOptional } from 'class-validator';
import { MetodoPago } from '@prisma/client';

export enum ResultadoPagoSimulado {
  Aprobado = 'Aprobado',
  Rechazado = 'Rechazado',
}

export class PagarSenaDto {
  @IsEnum(ResultadoPagoSimulado)
  resultado: ResultadoPagoSimulado;

  @IsOptional()
  @IsEnum(MetodoPago)
  metodo?: MetodoPago;
}
