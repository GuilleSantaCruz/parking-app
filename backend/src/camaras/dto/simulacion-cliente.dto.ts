import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class SimulacionIngresoClienteDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  vehiculoId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cocheraId: number;
}

export class SimulacionEgresoClienteDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  vehiculoId: number;
}
