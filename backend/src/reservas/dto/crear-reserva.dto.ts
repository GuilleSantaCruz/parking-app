import { Type } from 'class-transformer';
import { IsDateString, IsInt, Min } from 'class-validator';

export class CrearReservaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  vehiculoId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cocheraId: number;

  @IsDateString({ strict: true })
  ingreso: string;

  @IsDateString({ strict: true })
  salidaEstimada: string;
}
