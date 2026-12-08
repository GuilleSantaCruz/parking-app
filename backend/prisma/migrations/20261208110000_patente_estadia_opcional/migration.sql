-- Una cámara puede no obtener ninguna patente; la estadía y la ocupación igual se registran.
ALTER TABLE `Estadia`
  MODIFY COLUMN `patente_vehiculo` VARCHAR(15) NULL;
