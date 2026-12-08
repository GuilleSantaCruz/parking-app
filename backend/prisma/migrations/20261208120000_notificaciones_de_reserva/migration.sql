ALTER TABLE `Notificacion`
  ADD COLUMN `id_reserva` INTEGER NULL;

CREATE UNIQUE INDEX `Notificacion_id_reserva_tipo_key`
  ON `Notificacion`(`id_reserva`, `tipo`);

ALTER TABLE `Notificacion`
  ADD CONSTRAINT `Notificacion_id_reserva_fkey`
  FOREIGN KEY (`id_reserva`) REFERENCES `Reserva`(`id_reserva`)
  ON DELETE SET NULL ON UPDATE CASCADE;
