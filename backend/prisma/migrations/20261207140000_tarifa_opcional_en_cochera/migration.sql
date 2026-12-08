-- Las nuevas cocheras toman la tarifa vigente por tipo de vehículo y horario.
-- Se conserva el vínculo antiguo cuando existe, para no perder datos históricos.
ALTER TABLE `Cochera`
  MODIFY `id_tarifa` INTEGER NULL;
