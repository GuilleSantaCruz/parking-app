-- Guarda el presupuesto y el plazo de pago de la seña con cada reserva.
ALTER TABLE `Reserva`
  ADD COLUMN `monto_estimado` DECIMAL(10, 2) NULL,
  ADD COLUMN `porcentaje_sena` DECIMAL(5, 2) NULL,
  ADD COLUMN `vence_pago_sena` DATETIME(3) NULL;

-- Una estadía de visitante puede no pertenecer a una cuenta ni a un vehículo
-- del perfil. Se conserva la patente como dato operativo de la estadía.
ALTER TABLE `Estadia`
  ADD COLUMN `patente_vehiculo` VARCHAR(15) NULL;

UPDATE `Estadia` AS e
JOIN `Vehiculo` AS v ON v.`id_vehiculo` = e.`id_vehiculo`
SET e.`patente_vehiculo` = v.`patente`;

ALTER TABLE `Estadia`
  MODIFY COLUMN `patente_vehiculo` VARCHAR(15) NOT NULL,
  MODIFY COLUMN `id_usuario` INTEGER NULL,
  MODIFY COLUMN `id_vehiculo` INTEGER NULL;
