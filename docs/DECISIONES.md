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

## Base de datos y configuración

- MySQL se ejecuta mediante Docker.
- El puerto de ejemplo del equipo es `3308`; cada desarrollador puede usar otro puerto si existe un conflicto local, actualizando su `.env`.
- Las migraciones de Prisma son la fuente de verdad para modificar la estructura de la base de datos.
