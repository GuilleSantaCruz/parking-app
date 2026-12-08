import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  IsNumber,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ActualizarPlayaDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  @Transform(trim)
  nombre?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  @Transform(trim)
  direccion?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Transform(trim)
  ciudad?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,20}$/)
  @Transform(trim)
  telefono?: string;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaApertura?: string;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaCierre?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  capacidad?: number;

  @IsOptional()
  @IsBoolean()
  permiteReservas?: boolean;

  @IsOptional() @IsBoolean()
  abierta24Horas?: boolean;
  @IsOptional() @IsBoolean()
  requiereSena?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100)
  porcentajeSena?: number;
  @IsOptional() @IsInt() @Min(0) @Max(525600)
  anticipacionMinimaMinutos?: number;
  @IsOptional() @IsInt() @Min(1) @Max(365)
  anticipacionMaximaDias?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1440)
  duracionMinimaMinutos?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10080)
  duracionMaximaMinutos?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1440)
  toleranciaLlegadaMinutos?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1440)
  margenReservasMinutos?: number;
}
