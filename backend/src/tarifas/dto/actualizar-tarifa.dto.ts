import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { TipoVehiculo } from '@prisma/client';

export class ActualizarTarifaDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  descripcion?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/)
  precioHora?: string;

  @IsOptional() @IsEnum(TipoVehiculo)
  tipoVehiculo?: TipoVehiculo;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaInicio?: string;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaFin?: string;
  @IsOptional() @IsString() @Matches(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/)
  precioFraccion15?: string;
}
