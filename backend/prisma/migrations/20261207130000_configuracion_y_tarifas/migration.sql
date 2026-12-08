ALTER TABLE `PlayaEstacionamiento`
  ADD COLUMN `abierta_24_horas` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `requiere_sena` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `porcentaje_sena` DECIMAL(5, 2) NULL,
  ADD COLUMN `anticipacion_minima_minutos` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `anticipacion_maxima_dias` INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN `duracion_minima_minutos` INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN `duracion_maxima_minutos` INTEGER NOT NULL DEFAULT 1440,
  ADD COLUMN `tolerancia_llegada_minutos` INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN `margen_reservas_minutos` INTEGER NOT NULL DEFAULT 15;

ALTER TABLE `Tarifa`
  ADD COLUMN `tipo_vehiculo` ENUM('Auto', 'Moto', 'Camioneta') NULL,
  ADD COLUMN `hora_inicio` TIME(0) NULL,
  ADD COLUMN `hora_fin` TIME(0) NULL,
  ADD COLUMN `precio_fraccion_15` DECIMAL(10, 2) NULL;
