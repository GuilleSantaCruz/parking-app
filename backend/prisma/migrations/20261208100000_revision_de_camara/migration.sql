ALTER TABLE `Estadia`
  ADD COLUMN `confianza_patente` DECIMAL(5, 4) NULL,
  ADD COLUMN `requiere_revision` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `identificador_camara` VARCHAR(40) NULL;
