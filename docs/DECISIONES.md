# Decisiones del proyecto

## Identidad y autenticación

- Se conservan `Usuario`, `Empleado` y `Dueno`; no se agrega una entidad `Cuenta` por el momento.
- El inicio de sesión requiere `tipoCuenta`: `Cliente`, `Empleado` o `Dueno`.
- El JWT identifica el tipo de cuenta y su ID mediante `tipoCuenta`, `idCuenta`, `sub`, `email` y `rol`.
- Los emails se normalizan quitando espacios y convirtiéndolos a minúsculas.
- Las cuentas inactivas no pueden iniciar sesión y los tokens se validan contra el estado actual de la cuenta.
- El inicio de sesión limita los intentos fallidos durante un período de tiempo.
- El secreto JWT debe permanecer en `.env` y no debe subirse a Git.

## Roles y permisos

- Los roles son `Cliente`, `Empleado` y `Dueno`.
- No se utiliza `Administrador` como alias de `Dueno`; el dueño representa al administrador del parking.
- Las rutas protegidas validan autenticación y permisos según el rol y el recurso solicitado.
- Cada dueño administra únicamente sus playas.
- Un cliente solo puede consultar y modificar sus propios datos y vehículos.

## Reservas y cocheras

- Una reserva futura no modifica el estado operativo de la cochera ni aparece en el mapa general.
- Durante el proceso de reserva, el sistema debe impedir seleccionar una cochera reservada en el período elegido y mostrarla como no disponible para ese período.
- Los estados operativos de la cochera son `Disponible`, `Ocupado` y `FueraDeServicio`.
- La capacidad de la playa limita las cocheras registradas. Una cochera que deja de operar se conserva en el historial y pasa a `FueraDeServicio`; no se elimina físicamente.
- Cada playa puede operar 24 horas o definir sus horarios, incluyendo turnos que cruzan la medianoche. El margen entre reservas es configurable por el dueño.
- El dueño configura anticipación, duración máxima, tolerancia de llegada y si exige una seña. Las reservas confirmadas conservan las condiciones y el presupuesto mostrados al crearlas.
- Si se exige seña, su importe es un porcentaje del presupuesto estimado. La reserva mantiene la cochera bloqueada durante 10 minutos mientras se simula el pago; al acreditarse, pasa a `Confirmada`; si vence, se marca `Vencida` y libera el intervalo. Sin seña, se confirma directamente.
- El cliente puede cancelar sin devolución. Si cancela el parking, corresponde devolución completa. El empleado puede gestionar o cancelar una reserva confirmada.
- La tarifa depende del tipo de vehículo y de la franja horaria configurada por el dueño. Para cada tramo facturado se usa la tarifa vigente al inicio de ese tramo.
- Las cocheras nuevas no requieren una tarifa fija asociada: conservan solo el tipo de vehículo. El vínculo previo con una tarifa queda opcional para preservar registros existentes.
- Las franjas de una misma playa y tipo de vehículo no pueden superponerse; se permiten franjas que cruzan la medianoche.
- Fraccionamiento acordado: hasta 30 minutos se cobra media tarifa horaria; más de 30 y hasta 60 minutos se cobra una hora; luego se cobran fracciones de hasta 15 minutos, cada una con precio configurable que no supere un cuarto de la tarifa horaria.
- El vehículo debe permanecer detectado dentro de la zona de una cochera antes de iniciar la estadía. La cámara identifica patente y cochera; el backend registra el ingreso pendiente y actualiza la ocupación. Eventos de cámara simulados se implementan antes de integrar hardware.
- Si la cámara identifica la patente con confianza de al menos el 80 %, el ingreso se confirma automáticamente, se vincula al usuario registrado si corresponde y se utiliza la reserva coincidente. Si no logra identificar la patente con claridad, la cochera se marca ocupada y el empleado debe ingresar o corregir la patente para confirmar la estadía.
- Al detectar una salida confiable, el sistema finaliza la estadía, calcula el importe con la misma tarifa por horario y libera la cochera. El cliente con cuenta puede pagar digitalmente mediante una interfaz simulada; el visitante sin cuenta paga en efectivo y el empleado registra el pago.
- Para patentes no asociadas a una cuenta, se crea la estadía con la patente registrada en ella, sin crear Usuario ni Vehiculo de perfil. El visitante paga al empleado al egresar, y el empleado registra el pago.
- La lectura y la confirmación de ingreso quedan registradas junto con el identificador de cámara. La ocupación detectada debe reflejarse en el mapa mientras el ingreso está pendiente. La interfaz siempre debe advertir al personal que verifique físicamente las cocheras, porque la cámara puede equivocarse.
- La pasarela de pago será inicialmente una interfaz simulada para pruebas, no una conexión con un proveedor real.
- Se generan notificaciones por los eventos operativos acordados y un recordatorio 48 horas antes de cada reserva confirmada vigente.

## Base de datos y configuración

- MySQL se ejecuta mediante Docker.
- El puerto de ejemplo del equipo es `3308`; cada desarrollador puede usar otro puerto si existe un conflicto local, actualizando su `.env`.
- Las migraciones de Prisma son la fuente de verdad para modificar la estructura de la base de datos.
