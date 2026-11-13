# Plan de trabajo paralelo — Parking App

**Desarrollador A: Guillermo. Desarrollador B: Compañero.**

Revisión del 6 de octubre de 2026, sobre la copia local de `feature/backend-base`, commit `3951a33`, incluyendo sus modificaciones locales. Este documento organiza trabajo futuro: no cambia la arquitectura ni implementa las tareas. Los endpoints marcados como propuestos todavía no existen.

## 1. Diagnóstico del proyecto actual

Hay una base de backend pequeña sobre un modelo de datos bastante más amplio. Está implementado el código de alta de usuarios, login y autorización por rol, pero todavía no constituye un circuito completo de estacionamiento ni una base con regresiones cubiertas. Conviene estabilizar ese núcleo y repartir módulos; dividir por «uno hace controladores y el otro servicios» obligaría a coordinar cada funcionalidad.

### Estructura y separación

| Ubicación | Estado observado |
| --- | --- |
| `backend/src/main.ts` | Arranque de Nest; `ValidationPipe` global con whitelist, rechazo de propiedades extra y transformación. Lee `PORT`, predeterminado 3000. |
| `backend/src/app.module.ts` | Conecta Config, Prisma, Health, Usuarios y Auth. Principal punto de integración de módulos nuevos. |
| `backend/src/auth/` | Login, JWT, guard de autenticación, guard de roles y decorador `@Roles`. No hay middleware propio de autenticación. |
| `backend/src/usuarios/` | Alta pública y listado protegido. DTO de creación y hash de contraseña. |
| `backend/src/prisma/` | Servicio global de Prisma; conecta al iniciar y desconecta al destruir módulo. |
| `backend/src/health/` | Consulta el contador de usuarios para comprobar acceso a una tabla. |
| `backend/prisma/` | Esquema de 11 modelos y una migración SQL inicial. No hay seed configurado. |
| `backend/test/`, `backend/src/app.controller.spec.ts` | Dos pruebas de plantilla sobre `/`; faltan pruebas de negocio y seguridad. |
| `docker-compose.yml` | Solo MySQL 8.4; volumen persistente, healthcheck y puerto de host 3307. No contiene backend. |
| `web/`, `mobile/`, `database/` | Directorios reservados con `.gitkeep`, sin aplicación implementada. |
| `practica/index.html` | HTML con cuerpo vacío, local sin seguimiento; no es el frontend. |
| `docs/` | Decisiones y guías. Parte sigue sin commit. Hay indicaciones de instalación desactualizadas. |

No se encontraron middlewares, filtros, interceptores propios, trabajos programados, integración de pagos, CI ni marcadores TODO/FIXME en el código inspeccionado. La ausencia de TODO no significa que las funcionalidades estén completas.

### Endpoints existentes: inventario completo

| Método y ruta | Acceso actual | Comportamiento real en código |
| --- | --- | --- |
| `GET /` | Público | Devuelve `Genio!!`; no es un endpoint de negocio. |
| `GET /health` | Público | Devuelve status, conexión y cantidad total de usuarios. |
| `POST /usuarios` | Público | Valida DTO, bcrypt con costo 10, crea Usuario, omite contraseña al responder; duplicados Prisma P2002 → 409. |
| `GET /usuarios` | JWT + Empleado o Administrador | Lista todos los usuarios con DNI, email y teléfono, sin paginación ni filtro por playa. |
| `POST /auth/login` | Público | Busca email en Usuario, después Empleado, después Dueno; compara hash y emite JWT por una hora. |

No hay endpoints de perfil actual, edición, eliminación, vehículos, playas, empleados, dueños, tarifas, cocheras, reservas, estadías, pagos o notificaciones. Tampoco hay refresh, logout con revocación ni recuperación de contraseña.

### Modelos y relaciones existentes

| Modelo | Relaciones y restricciones relevantes |
| --- | --- |
| Usuario | DNI/email únicos dentro de su tabla; estado Activo/Inactivo; tiene vehículos, reservas, estadías y notificaciones. |
| Dueno | DNI/email únicos dentro de su tabla; tiene playas; no tiene estado de activación. |
| Empleado | DNI/email únicos dentro de su tabla; pertenece a una playa; tiene estado y estadías. |
| PlayaEstacionamiento | Pertenece a un dueño; tiene empleados, tarifas y cocheras; horarios `Time`, capacidad y permiteReservas. |
| Vehiculo | Patente única global; pertenece a Usuario; tiene reservas y estadías. |
| Tarifa | Pertenece a una playa; precio por hora Decimal; tiene cocheras. |
| Cochera | Pertenece a playa y tarifa; número único por playa; estado operativo y tipo de vehículo. |
| Reserva | Enlaza usuario, vehículo y cochera; intervalo y seña; índice temporal no único. |
| Estadia | Enlaza usuario, vehículo, cochera y opcionalmente empleado; total y salida opcionales; índice por vehículo/estado no único. |
| Pago | Puede enlazar reserva y/o estadía mediante campos opcionales; importe Decimal, método y estado. |
| Notificacion | Pertenece a Usuario; mensaje, tipo, fecha y marca de lectura. |

La migración crea estas tablas, índices y claves foráneas. Predomina borrado RESTRICT; en Pago las referencias usan SET NULL y en Estadia la referencia al empleado usa SET NULL. No se deben diseñar eliminaciones físicas sin considerar historial y esas acciones.

### Qué está implementado y qué requiere revisión

**Implementado en código:** módulos base, conexión Prisma, migración inicial, hash y exclusión de contraseña en alta, login, firma/verificación JWT, comprobación de roles y validación básica de entradas. Esto no equivale a afirmar que todo esté probado en la computadora nueva.

**Parcial:** autenticación y autorización, validaciones, manejo de errores, health, documentación y entorno reproducible.

**Pendiente:** todos los módulos del negocio de estacionamiento, interfaces, datos de prueba por rol, tests significativos, permisos por recurso, concurrencia, cobros, reportes e integración continua.

**Hallazgos que determinan el orden del plan:**

1. **Identidad compuesta.** El JWT incluye `{sub, email, rol}`. `sub` es un ID autoincremental de una de tres tablas: Usuario 1 y Empleado 1 pueden coexistir. El token actual contiene información para distinguirlos mediante `rol`, pero cualquier módulo que use solo `sub` podría consultar la entidad equivocada. No se observó aún ese acceso incorrecto en endpoints de recursos porque no existen; hay que fijar el contrato antes de crearlos.
2. **Login ambiguo entre tablas.** Email es único por tabla, no entre ellas. El primer resultado de Usuario oculta una cuenta Empleado o Dueno con ese email, incluso si la contraseña ingresada corresponde a la segunda. `Usuario` equivale a Cliente y `Dueno` se devuelve como `Administrador`; no existen tres perfiles intercambiables de una sola cuenta.
3. **Autorización demasiado amplia para gestión por playa.** `GET /usuarios` devuelve datos de todos los usuarios a cualquier Empleado/Administrador. El rol no demuestra que una cuenta esté vinculada a un recurso. Deben decidir quién puede consultar a quién y qué datos necesita antes de ampliar esa API.
4. **Estado después de emitir token.** El login rechaza usuarios/empleados inactivos, pero el guard solo verifica el JWT: una cuenta desactivada después puede seguir usando el token válido hasta expirar. El guard tampoco valida explícitamente la forma de los claims ni consulta existencia actual. No se observó aceptación de tokens sin firma: el problema es la vigencia de la identidad/autorización, no una omisión de verificación criptográfica.
5. **Contraseñas y abuso.** bcrypt y respuesta de error genérica ya existen; faltan límites de intentos de login y límites de tamaño coherentes con bcrypt y columnas. No se verifican contraseñas de empleados/dueños con altas propias porque esas altas aún no existen.
6. **Validación incompleta.** DTO exige texto no vacío y email válido, pero no máximos de columnas, normalización acordada de email/DNI/patente ni tratamiento uniforme de errores. `IsNotEmpty` no resuelve por sí solo cadenas de espacios. No habilitar edición masiva de propiedades sensibles.
7. **Integridad entre relaciones.** Las claves foráneas no garantizan que un vehículo pertenezca al usuario declarado, que tarifa y cochera pertenezcan a la misma playa ni que el empleado opere su playa. Tampoco impiden dos reservas superpuestas o dos estadías activas para una cochera. Los índices existentes no son bloqueos de concurrencia.
8. **Pago sin exclusividad.** Los dos enlaces opcionales permiten ambos nulos o ambos completos. Hay que acordar si debe existir exactamente uno y cómo conservar historial antes de implementar pagos.
9. **Pruebas inconsistentes.** El servicio raíz devuelve `Genio!!`; los tests unitario y e2e esperan `Hello World!`. Además, el e2e construye AppModule sin el `ValidationPipe` de `main.ts`, así que no reproduce la validación HTTP real. Importa Prisma y requiere entorno/base; no hay base de pruebas separada definida.
10. **Configuración y documentación.** `.env.example` define `API_PORT` pero el arranque usa `PORT`. El README dice que el backend se agregará más adelante. `docs/COMANDOS.md` presenta el listado de usuarios sin explicar sus permisos; la guía inicial tiene una advertencia histórica de código sin commit. El onboarding posterior referencia correctamente `3951a33`. `backend/tsconfig.build.tsbuildinfo` está versionado y generará ruido.
11. **Límites de exposición.** Health publica un contador de usuarios; Compose publica MySQL sin restringir explícitamente la interfaz a loopback. Revisar ambos para desarrollo compartido y antes de exponer servicios. No se ha realizado auditoría de dependencias ni prueba de penetración, y no se atribuyen vulnerabilidades a paquetes por su versión.

### Verificación de esta revisión

Se inspeccionaron todos los archivos de aplicación, esquema y SQL inicial, configuración, pruebas, documentación y directorios de frontend. No se modificaron funcionalidades ni se aplicaron migraciones para preparar el plan.

| Comprobación ejecutada | Resultado |
| --- | --- |
| `npm.cmd run lint` | Terminó con código 0. |
| `node node_modules/typescript/bin/tsc --project tsconfig.build.json --noEmit --incremental false` desde backend | Terminó con código 0; comprobación de TypeScript sin generar compilados. No equivale a probar la aplicación en ejecución. |
| `npm.cmd test -- --runInBand` | Bloqueado antes de ejecutar tests por EPERM en realpath de la carpeta temporal del entorno. Un segundo intento con temporal dentro del proyecto tuvo el mismo bloqueo. No se informa como suite aprobada ni como fallo de aserción observado. |
| Comparación estática de raíz y sus tests | Diferencia comprobada en archivos: servicio `Genio!!`, expectativas `Hello World!`. Debe resolverse aunque este entorno no haya podido ejecutar Jest. |
| HTTP, migraciones aplicadas y e2e | No ejecutados durante este análisis; no se tocó la base local. |

## 2. Reparto y reglas para que el paralelismo sea real

Guillermo mantiene inicialmente **auth, permisos compartidos, infraestructura, esquema y transacciones de estadías/reservas**. Compañero empieza con **onboarding, pruebas, validación de usuarios y vehículos**; después toma **cocheras, consultas e interfaz** con revisión. El reparto considera su falta de experiencia: no es realista asignar la misma dificultad técnica desde el día uno. El equilibrio es de carga y aprendizaje, y se reevalúa al cerrar cada sprint.

Cada tarea es un PR pequeño; si supera dos o tres sesiones, dividir por operación. Pruebas y permisos acompañan cada módulo, no se posponen a un sprint final. Al comenzar, acordar contrato de entrada/salida y errores para que el otro pueda usar fixtures o mocks. Un mock permite avanzar, pero no satisface la integración final.

Las duraciones no se estiman en días porque faltan dedicación semanal, fecha de entrega y alcance académico. Los sprints siguientes son hitos ordenados, no promesas de velocidad. Media/difícil para Compañero implica acompañamiento y revisión de Guillermo.

## 3. Sprints y tareas ejecutables

En todas las fichas, las rutas son relativas al repositorio. «Dependencia» significa que debe estar resuelta para terminar/integrar; cuando puede empezarse con mocks se indica expresamente. El riesgo Git supone respetar los responsables y no formatear carpetas ajenas.

### SPRINT 1 — Base común y diagnóstico reproducible

**Guillermo: G01 → G02. Compañero: C01 → C02.** C01 puede avanzar mientras G01 se prepara; su validación final usa la versión que G01 entregue. G02 y C02 son paralelos y se revisan juntos.

#### G01 — Estabilizar configuración y versión compartida

- **Objetivo:** entregar una base clonable y una instalación que ambos reproduzcan.
- **Archivos:** `.env.example`, `.gitignore`, `backend/package.json`, lock solo si corresponde, `docker-compose.yml`, `docs/CONFIGURACION.md` nuevo; retirar del seguimiento el tsbuildinfo conservando el archivo local. README lo edita C01.
- **Funcionalidad:** arranque, Node compatible, dos `.env`, MySQL y migraciones; sin endpoints nuevos.
- **Dependencia:** ninguna. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** alto.
- **Terminado:** versión de Node acordada satisface el lock; ejemplos usan PORT y explican JWT_SECRET; no hay secretos ni compilados a agregar; ambos pueden instalar y consultar `/health` desde la misma base. Preparar PR con los cambios locales relevantes; no incluir ejercicios personales.
- **Alcance:** mantener por ahora MySQL en Docker y backend local. Dockerizar backend sería un PR separado si acuerdan hacerlo; no mezclar ambos caminos en medio del onboarding.

#### C01 — Reproducir instalación y actualizar la guía

- **Objetivo:** configurar la computadora del Compañero y registrar pasos reales y errores.
- **Archivos:** `docs/ESTADO_ONBOARDING_COMPANERO.md`, `docs/GUIA_PARA_SUMARSE.md`, `docs/COMANDOS.md`, `README.md`, `backend/README.md`; `.env` solo local, jamás en el PR.
- **Funcionalidad:** instalación y comprobaciones de health/registro/login ya existentes.
- **Dependencia:** G01 para cierre; puede comenzar con el onboarding actual. **Prioridad:** alta. **Dificultad:** fácil. **Riesgo Git:** bajo.
- **Terminado:** error de `npm ci` diagnosticado con mensaje real; instalación replicada, instrucciones actuales coherentes y pruebas con datos ficticios registradas; las fallas de tests se reportan sin esconderlas. No cambiar dependencias por cuenta propia.

#### G02 — Contrato de identidad, permisos y alcance inicial

- **Objetivo:** acordar identidad `(tipo de cuenta, id)`, roles, política de emails repetidos y acceso por playa antes de nuevos módulos.
- **Archivos:** `docs/CONTRATOS_API.md` y `docs/DECISIONES.md`; todavía sin migración automática.
- **Funcionalidad:** `/auth/login`, futuro `/auth/me`, listado de usuarios y contratos propuestos de vehículos/playas/cocheras.
- **Dependencia:** ninguna; se cierra conversándolo con Compañero. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** medio.
- **Terminado:** matriz endpoint/rol/recurso, claims y códigos de error documentados con ejemplos; decisión explícita sobre emails repetidos, alcance del listado y qué primera interfaz se entregará. Si se decide cambiar esquema, describir y aprobar esa migración antes de G03.

#### C02 — Casos de aceptación del acceso actual

- **Objetivo:** convertir el comportamiento esperado en una lista verificable.
- **Archivos:** `docs/PRUEBAS_MANUALES.md`, datos ficticios de ejemplo dentro del documento.
- **Funcionalidad:** registro válido, duplicado, entradas inválidas, login erróneo, token ausente/vencido y rol incorrecto.
- **Dependencia:** C01 para ejecución; G02 para expectativas definitivas. **Prioridad:** alta. **Dificultad:** fácil. **Riesgo Git:** bajo.
- **Terminado:** cada caso tiene pasos, resultado esperado/obtenido y evidencia sin tokens; diferencias abiertas como tareas. No afirmar que un Usuario puede listar usuarios.

### SPRINT 2 — Identidad estable y primeras contribuciones de código

**Guillermo: G03 → G04. Compañero: C03 → C04.** G03 modifica `auth/`; C03 toca arranque y harness de pruebas; C04 toca `usuarios/`. Coordinar cualquier dependencia nueva con Guillermo. C03 entrega el harness antes de cerrar las pruebas de integración de G03/G04.

#### G03 — Identidad autenticada consistente y JWT

- **Objetivo:** implementar el contrato aprobado sin confundir IDs de tablas diferentes; resolver la ambigüedad del login.
- **Archivos:** `backend/src/auth/**`, nuevos tipos/decorador de identidad dentro de auth, tests unitarios colocados en auth; esquema/migración solo si G02 lo exige.
- **Endpoints:** login existente y `GET /auth/me` propuesto, que resuelve la entidad según tipo/rol y devuelve un perfil seguro.
- **Dependencia:** G02; C03 para e2e fieles. **Prioridad:** alta. **Dificultad:** difícil. **Riesgo Git:** alto.
- **Terminado:** Usuario y Empleado con igual ID se distinguen; política de mismo email se prueba; claims inválidos, firma incorrecta y vencimiento se rechazan; cuenta desactivada se maneja según política acordada; perfil no expone hash. Unificar el tipo Rol hoy duplicado. No introducir Cuenta si no se aprobó.

#### C03 — Reparar y aislar la base de pruebas

- **Objetivo:** obtener una línea base fiable antes de desarrollar módulos.
- **Archivos:** `backend/src/app.controller.spec.ts`, `backend/test/app.e2e-spec.ts`, `backend/test/support/**` nuevo, `backend/src/configure-app.ts` nuevo y `main.ts` para reutilizar configuración; Jest solo si hace falta.
- **Funcionalidad:** `/` y aplicación del ValidationPipe idéntica en ejecución y tests.
- **Dependencia:** G01; acordar respuesta raíz con Guillermo. **Prioridad:** alta. **Dificultad:** media, acompañada. **Riesgo Git:** medio.
- **Terminado:** diferencia `Genio!!`/`Hello World!` resuelta según contrato, test detecta propiedades extra rechazadas y existe base de pruebas separada con barrera que impide limpiar la base de desarrollo. Documentar ejecución y teardown. No editar auth ni usuarios durante esta tarea.

#### C04 — Validaciones y pruebas del registro

- **Objetivo:** alinear entradas con el esquema y dar al nuevo integrante un cambio acotado de producción.
- **Archivos:** `backend/src/usuarios/dto/**`, `usuarios.service.ts` si requiere normalización, tests nuevos de usuarios. Reservar `usuarios.controller.ts` para G04.
- **Endpoint:** `POST /usuarios`.
- **Dependencia:** C03 y normalización acordada en G02. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** bajo con reserva de archivos.
- **Terminado:** límites de columnas, espacios, email, DNI y contraseña cubiertos; duplicados devuelven 409; respuesta excluye contraseña/hash; no acepta rol/estado del cliente; normalización consistente con login sin hacer cambios silenciosos en cuentas existentes.

#### G04 — Permisos por recurso y altas de personal

- **Objetivo:** hacer reutilizable la comprobación de acceso a playa y limitar datos personales; definir cómo se provisiona el primer dueño.
- **Archivos:** `backend/src/autorizacion/**` nuevo, `auth/**` solo cambios pequeños posteriores a G03, `usuarios.controller.ts`; nuevo módulo `empleados/**` se implementará en G05 con playas. No editar DTO/service de usuarios mientras C04 trabaja.
- **Endpoints:** restringir `GET /usuarios`; interfaz de política que usarán playas, empleados, tarifas y cocheras.
- **Dependencia:** G02, G03. **Prioridad:** alta. **Dificultad:** difícil. **Riesgo Git:** medio.
- **Terminado:** política ejecutable y tests de empleado de otra playa/dueño ajeno; si aún no hay relación suficiente para filtrar usuarios, mantener la operación restringida o suspendida según G02, no entregar un listado global por comodidad. Documentar que el primer dueño se crea por procedimiento local controlado, nunca por un registro público que acepte rol Administrador.

### SPRINT 3 — Módulos independientes sobre el esquema existente

**Guillermo: G05 → G06. Compañero: C05 → C06.** Vehículos no depende de playas y se desarrolla en paralelo real. C06 puede escribirse con fixtures de tarifas/playas mientras G06 avanza; integra después.

#### G05 — Playas y empleados de una playa

- **Objetivo:** permitir gestión mínima por dueño y administración de empleados autorizada.
- **Archivos:** nuevos `backend/src/playas/**`, `backend/src/empleados/**`, fixtures de pruebas propios y un PR pequeño de imports en `app.module.ts`.
- **Endpoints propuestos:** `GET/POST /playas`, `GET/PATCH /playas/:id`, `GET/POST /playas/:id/empleados`, `PATCH /empleados/:id`.
- **Dependencia:** G03, G04. **Prioridad:** alta. **Dificultad:** difícil. **Riesgo Git:** medio.
- **Terminado:** dueño solo gestiona sus playas, empleado solo accede a su alcance; hashes y política de identidad de G02 en altas; no cambiar rol/propietario desde un body libre; estados, horarios y capacidad validados; tests entre dos playas. Separar playas y empleados en PR sucesivos. Sin borrado físico en este MVP.

#### C05 — Vehículos propios del cliente

- **Objetivo:** implementar el primer módulo completo del Compañero, con revisión de Guillermo.
- **Archivos:** nuevo `backend/src/vehiculos/**` y sus tests; import en AppModule coordinado.
- **Endpoints propuestos:** `GET/POST /vehiculos`, `GET/PATCH /vehiculos/:id`.
- **Dependencia:** G03, C04; contrato G02. **Prioridad:** alta. **Dificultad:** media, acompañada. **Riesgo Git:** bajo excepto import.
- **Terminado:** dueño del vehículo se obtiene de identidad autenticada, no de `idUsuario` enviado; otro cliente no puede verlo/editarlo; tipo y patente validados; duplicado → 409; IDs inexistentes y ajenos siguen política acordada; tests de dos clientes. Borrado/transferencia se difieren por sus relaciones históricas.

#### G06 — Tarifas y datos de demostración

- **Objetivo:** gestionar precios por playa y habilitar pruebas reproducibles de los tres roles.
- **Archivos:** nuevo `backend/src/tarifas/**`, `backend/prisma/seed.ts` o script equivalente, configuración de seed en paquete bajo propietario Guillermo.
- **Endpoints propuestos:** `GET/POST /playas/:id/tarifas`, `PATCH /tarifas/:id`.
- **Dependencia:** G05. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** medio.
- **Terminado:** tarifa no negativa/positiva según regla acordada, cálculo con Decimal y formato de respuesta definido; no se modifica tarifa ajena; seed local repetible con credenciales de prueba configurables, sin sobrescribir cuentas existentes ni tocar producción. Discutir efecto de cambiar precio sobre estadías abiertas antes de G07.

#### C06 — Cocheras y consulta de estado operativo

- **Objetivo:** gestionar cocheras usando contratos existentes sin tocar reservas ni estadías.
- **Archivos:** nuevo `backend/src/cocheras/**`, tests/fixtures propios.
- **Endpoints propuestos:** `GET/POST /playas/:id/cocheras`, `PATCH /cocheras/:id`; consulta pública solo si G02 la aprobó y con datos mínimos.
- **Dependencia:** G04, G05, G06 para integración; se puede comenzar con fixtures tras G02. **Prioridad:** alta. **Dificultad:** media, acompañada. **Riesgo Git:** bajo excepto import.
- **Terminado:** número único por playa, tarifa de la misma playa, capacidad/tipo validados; cambios manuales no permiten desocupar una estadía activa; separar FueraDeServicio de Ocupado, gestionado por operaciones; permisos entre playas probados. Una reserva futura no cambia estado operativo, respetando DECISIONES.md.

### SPRINT 4 — Primer recorrido operativo y primera interfaz

**Guillermo: G07 → G08. Compañero: C07 → C08.** C07 usa contratos/mocks para evitar esperar a G07. C08 prepara casos mientras se implementan operaciones y los ejecuta cuando estén integradas. No iniciar web y mobile simultáneamente.

#### G07 — Entrada y salida de estadías con concurrencia

- **Objetivo:** registrar ocupación real sin dobles ingresos ni cobros inconsistentes.
- **Archivos:** nuevo `backend/src/estadias/**`, servicio interno de ocupación si se necesita; esquema y migración solo cambios aprobados; tests transaccionales.
- **Endpoints propuestos:** `POST /estadias`, `POST /estadias/:id/finalizar`, `GET /playas/:id/estadias`.
- **Dependencia:** G05, G06, C05, C06 y reglas de cobro aprobadas. **Prioridad:** alta. **Dificultad:** difícil. **Riesgo Git:** alto si toca esquema, bajo dentro del módulo.
- **Terminado:** valida pertenencia usuario/vehículo y empleado/playa; entrada ocupa cochera y salida la libera atómicamente; dos peticiones simultáneas no crean dos ocupaciones; finalización repetida no recalcula ni duplica efectos; tarifa, redondeo, zona horaria y precio histórico tienen regla explícita y tests. Probar con conexiones concurrentes, no solo mocks secuenciales.

#### C07 — Primera interfaz para operar el flujo acordado

- **Objetivo:** llevar login, cocheras y operación básica a una pantalla utilizable.
- **Archivos:** `web/**` nuevo si se aprueba panel web primero; su propio package/lock y tests. Si la entrega exige móvil, reemplazar esta tarea por `mobile/**`, no hacer ambas.
- **Funcionalidad:** login, listado de cocheras y formulario de entrada/salida contra contratos G02/G07; acceso por rol y manejo de 401/403/409.
- **Dependencia:** G02 para empezar con mocks; G03, C06, G07 para integración. **Prioridad:** media. **Dificultad:** difícil para principiante; dividir en pantalla estática, cliente API y conexión real.
- **Riesgo Git:** bajo; backend y CORS los mantiene Guillermo.
- **Terminado:** recorrido funciona con API real; no depende de ocultar botones para autorizar; estrategia de almacenamiento de sesión acordada, sin logs de token; estados de carga/error y expiración visibles; no incluir pagos ni reportes en este PR.

#### G08 — Seguridad HTTP y automatización de comprobaciones

- **Objetivo:** proteger los endpoints expuestos y detectar regresiones antes de integrar.
- **Archivos:** configuración de arranque, `auth/**` para límites de intentos, `.github/workflows/**` nuevo, package/lock si se agrega dependencia, health y Compose si se restringe exposición.
- **Funcionalidad:** límite de intentos de login/alta, CORS restringido para interfaz, validación de entorno, health mínimo; pipeline lint/build/unitarios/e2e con MySQL de pruebas.
- **Dependencia:** C03, G03; origen de interfaz acordado con C07. **Prioridad:** alta antes de exposición o entrega compartida. **Dificultad:** media. **Riesgo Git:** alto.
- **Terminado:** CI se ejecuta en PR sin credenciales de desarrollo; pruebas no borran datos reales; intentos excesivos se limitan; CORS funciona para el origen aprobado; error de configuración es claro y no muestra secretos. Revisar dependencias con herramientas de auditoría y registrar hallazgos, sin upgrades automáticos indiscriminados.

#### C08 — Regresión de roles y recorrido operativo

- **Objetivo:** probar integración entre módulos desde fuera de sus implementaciones.
- **Archivos:** nuevos `backend/test/flujo-estadia.e2e-spec.ts`, `backend/test/permisos.e2e-spec.ts`, fixtures dentro de `test/fixtures/operacion/`.
- **Funcionalidad:** login por rol, permisos cruzados, vehículos ajenos, cocheras y entrada/salida.
- **Dependencia:** C03 para escribir; G07 para completar y G08 para ejecución CI. **Prioridad:** alta. **Dificultad:** media, acompañada. **Riesgo Git:** bajo.
- **Terminado:** casos positivos y negativos pasan con dos clientes y dos playas; cierre repetido y credenciales inválidas cubiertos; los bugs se asignan al dueño del módulo y no se cambian expectativas para ocultarlos.

### SPRINT 5 — Reservas y consultas independientes

Este sprint comienza después de un recorrido de estadía estable. **Guillermo: G09 → G10. Compañero: C09 → C10.** Solo G09 toca ocupación compartida; Compañero trabaja en módulos de lectura. C09/C10 pueden prepararse con fixtures hasta integrar G10.

#### G09 — Disponibilidad temporal y reservas

- **Objetivo:** implementar el circuito de reservas respetando intervalos y operación en curso.
- **Archivos:** nuevo `backend/src/reservas/**`, servicio de disponibilidad/ocupación compartido bajo Guillermo y ajustes acotados en estadías; migración si se aprueba vínculo reserva-estadía.
- **Endpoints propuestos:** `GET /playas/:id/disponibilidad`, `POST /reservas`, `GET /reservas`, `POST /reservas/:id/cancelar`, operación para utilizar reserva según contrato.
- **Dependencia:** G07, C08 y decisiones sobre solapamiento, expiración, seña y entrada sin reserva. **Prioridad:** alta para MVP con reservas. **Dificultad:** difícil. **Riesgo Git:** alto.
- **Terminado:** mismas fechas no se adjudican dos veces bajo concurrencia; intervalos contiguos, estados que bloquean, vencimiento y reservas canceladas se prueban; disponibilidad temporal no cambia `Cochera.estado`; dueño del vehículo/usuario correcto; reserva usada se relaciona con la estadía según diseño aprobado. No confiar únicamente en consultar y luego insertar sin control transaccional.

#### C09 — Notificaciones internas del cliente

- **Objetivo:** exponer lectura y marcado sin añadir proveedores externos.
- **Archivos:** nuevo `backend/src/notificaciones/**`, tests propios.
- **Endpoints propuestos:** `GET /notificaciones`, `PATCH /notificaciones/:id/leida`.
- **Dependencia:** G03; contrato de eventos de G09 para generación automática, que puede diferirse. **Prioridad:** baja. **Dificultad:** media. **Riesgo Git:** bajo.
- **Terminado:** solo el destinatario lee/marca, paginación definida y operación repetible; contenido de otros usuarios no se filtra. Si solo hay fixtures, declarar alcance de lectura; no presentar envío push/email como implementado.

#### G10 — Registro de pagos manuales e integridad histórica

- **Objetivo:** registrar pagos de pruebas/manuales de forma consistente antes de una pasarela externa.
- **Archivos:** nuevo `backend/src/pagos/**`, esquema/migración si se aprueba exclusividad o datos de idempotencia.
- **Endpoints propuestos:** `POST /pagos`, `GET /estadias/:id/pagos`, `GET /reservas/:id/pagos`.
- **Dependencia:** G07, G09 y política Pago aprobada. **Prioridad:** alta si el MVP registra cobros. **Dificultad:** difícil. **Riesgo Git:** alto.
- **Terminado:** destino válido y autorizado, regla de exclusividad verificada, importe/moneda y saldos acordados; repetir solicitud no duplica pago; no aceptar estado aprobado arbitrario enviado por cliente. No afirmar integración MercadoPago porque exista el enum. Reembolsos/pasarela se planifican aparte.

#### C10 — Reportes de ocupación e ingresos

- **Objetivo:** consultas de solo lectura con permisos por playa.
- **Archivos:** nuevo `backend/src/reportes/**` y tests; pantalla `web/` opcional como PR posterior.
- **Endpoints propuestos:** `GET /playas/:id/reportes/ocupacion` y `/ingresos`.
- **Dependencia:** G04/G07 para ocupación, G10 para ingresos. Puede preparar consultas con fixtures. **Prioridad:** media. **Dificultad:** media. **Riesgo Git:** bajo.
- **Terminado:** rangos temporales validados, dueño no ve otra playa, ingresos incluyen solo estados acordados sin duplicar pagos y suman Decimal; ejemplos conocidos coinciden con el reporte. No modificar cómo se cobran estadías desde este módulo.

### SPRINT 6 — Integración y entrega reproducible

**Guillermo: G11. Compañero: C11.** Ejecutar en paralelo revisión técnica y aceptación funcional; ambos participan del cierre. Frontend adicional, pasarela real, offline, recuperación de contraseña y push quedan fuera hasta acordar una siguiente entrega.

#### G11 — Integración técnica y candidato de entrega

- **Objetivo:** confirmar que el conjunto se instala y conserva los datos al actualizar.
- **Archivos:** configuración/CI y módulos solo mediante fixes separados; `docs/ENTREGA_TECNICA.md`.
- **Funcionalidad:** migraciones, entorno, autorización y flujo completo acordado.
- **Dependencia:** G08 y todas las tareas incluidas en el alcance final. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** medio.
- **Terminado:** instalación vacía y actualización desde base anterior probadas, CI verde, sin secretos en diff, límites pendientes documentados; sin despliegue público automático. Excluir módulos opcionales requiere acuerdo explícito, no marcarlos completos.

#### C11 — Aceptación y manual de demostración

- **Objetivo:** validar el producto desde la perspectiva de cada rol y dejar una demo repetible.
- **Archivos:** `docs/ACEPTACION.md`, `docs/DEMO.md`; fixes de interfaz en PR propio.
- **Funcionalidad:** recorridos incluidos, errores recuperables, estados y límites de permisos.
- **Dependencia:** C07/C08 y módulos de la entrega; G11 para confirmación final. **Prioridad:** alta. **Dificultad:** media. **Riesgo Git:** bajo.
- **Terminado:** otra computadora ejecuta demo con datos ficticios y pasos documentados; resultados esperados/obtenidos coinciden; pendientes con responsable/prioridad, sin prometer funcionalidades inexistentes.

## 4. Dependencias y trabajo completamente aislado

Cadena principal: **G01/G02 → G03/G04 → G05/G06 y C05/C06 → G07 → G09 → G10 → entrega**. C03 habilita pruebas fieles; G08 automatiza su ejecución. C07 avanza con contratos y se conecta a G07. No todas las tareas del mismo sprint pueden comenzar y terminar al mismo tiempo.

Pares especialmente adecuados para paralelo:

- G01 configuración ↔ C02 diseño de pruebas: archivos distintos, aunque ejecutar pruebas requiere entorno.
- G03 auth ↔ C04 validaciones de usuarios: después de acordar normalización; primero C03 según capacidad del Compañero.
- G05 playas/empleados ↔ C05 vehículos: mismo contrato de identidad, módulos independientes.
- G07 estadías ↔ C07 interfaz con mocks: backend y frontend separados; integración posterior obligatoria.
- G09 reservas ↔ C09 lectura de notificaciones: módulos distintos, fixtures propios.
- G10 pagos ↔ C10 diseño de reportes: escritura frente a lectura; reporte de ingresos se integra después.

Las tareas más aisladas desde el día uno son documentos de pruebas y aceptación; los módulos requieren al menos contrato compartido e import en AppModule. No existe aislamiento total si ambos cambian el esquema o el contrato JWT. Tampoco conviene asignar reservas a uno y estadías al otro al comienzo: comparten reglas de disponibilidad y concurrencia aunque sus carpetas difieran.

## 5. ARCHIVOS CON ALTO RIESGO DE CONFLICTO

| Archivo o grupo | Por qué | Responsable y acuerdo |
| --- | --- | --- |
| `backend/prisma/schema.prisma` y nuevas migraciones | Todos los módulos usan los mismos modelos; colisiones semánticas aunque Git integre texto. | Guillermo coordina; un cambio de esquema por vez. No reescribir SQL aplicado. |
| `backend/src/app.module.ts` | Cada módulo agrega imports. | Import pequeño en cada PR, actualizado justo antes de integrar; Guillermo coordina orden, no ambos editando una rama compartida. |
| `backend/src/main.ts` / futuro configure-app | ValidationPipe, CORS, configuración transversal. | C03 tiene turno explícito; después Guillermo. |
| `backend/package.json` y lockfile | Cambios de dependencias y scripts afectan a todos. | Guillermo coordina backend; Compañero controla package de web si C07 se aprueba. No regenerar lock innecesariamente. |
| `backend/src/auth/**` y tipos de identidad | Rompe permisos de módulos consumidores si cambia contrato. | Guillermo; Compañero añade pruebas externas, no reescribe guards. |
| Compose, `.env.example`, configuración Prisma | Cambia entorno de ambas computadoras. | Guillermo; configuraciones `.env` siguen locales. |
| Configuración Jest y `test/support/**` | Todos los e2e dependen del mismo arranque y limpieza. | Compañero en C03; luego cambios coordinados. Fixtures por módulo. |
| `docs/DECISIONES.md`, contratos API | Acuerdos compartidos pueden contradecirse sin conflicto textual. | Guillermo incorpora decisiones conversadas; comentarios/revisión del Compañero. |
| `backend/tsconfig.build.tsbuildinfo` | Generado por compilación y hoy versionado. | G01 lo retira del seguimiento; nadie lo edita a mano. |

No resolver conflictos eligiendo todo «ours/theirs». Después de una resolución, revisar diff y ejecutar pruebas de los módulos afectados. Cambiar un contrato exige revisar sus consumidores aunque no haya conflicto Git.

## 6. Estrategia Git para dos personas

**Usar `main` estable + ramas cortas por tarea + Pull Requests. No agregar `develop` por ahora:** duplicaría integración sin una necesidad de releases independientes. Usar la convención ya escrita en el repositorio, `feature/...`, y `fix/...` para correcciones, con ID del plan: `feature/c05-vehiculos` o `fix/c03-base-pruebas`.

La base hoy está en `feature/backend-base`. Primero estabilizarla y revisarla para integrarla en main. Mientras tanto pueden trabajar desde el commit acordado `3951a33`; los PR dependientes deben tener como base la rama real que contiene sus cambios previos, para no incluir una montaña de commits ajenos. Actualizar destino después de integrar la base. No asumir que clonar main da los avances actuales.

Rutina después de estabilizar main, con árbol limpio:

```powershell
git switch main
git pull --ff-only
git switch -c feature/c05-vehiculos
```

- **Pull/fetch:** actualizar base antes de una tarea nueva y revisar avances al empezar el día. Para continuar tarea, cambiar a su rama existente; no crear otra. Si tiene remoto propio, `git pull --ff-only` con árbol limpio. No hacer pull sobre modificaciones sin revisar.
- **Commit:** al cerrar un cambio coherente y comprobado; revisar `git diff`, agregar rutas explícitas y revisar `git diff --cached`. Evitar commits de «todo lo que hay» y formateos globales.
- **Push:** al terminar un bloque útil o al cierre de sesión, a la rama propia: `git push -u origin feature/c05-vehiculos` la primera vez. Abrir PR borrador temprano si necesitan comentarios.
- **Actualizar una rama activa:** con cambios guardados, `git fetch origin` y `git merge origin/main` desde la rama propia; revisar conflictos y volver a probar. Esta estrategia evita reescribir historia y push forzado mientras aprenden.
- **Integrar:** PR pequeño, revisión del otro y comprobaciones verdes. Primero dependencias, después consumidores. Integrar frecuentemente, idealmente al terminar cada tarea, en lugar de acumular una rama por persona durante semanas.
- **Revisión:** Guillermo revisa permisos/transacciones del Compañero; Compañero revisa claridad, criterios y pruebas de Guillermo, y solicita explicación cuando no pueda evaluar algo. Una aprobación sin comprender el cambio no sustituye la comprobación técnica.
- **Base de datos:** cada uno tiene una propia. Descargar código no descarga datos; aplicar migraciones recibidas, regenerar Prisma y usar fixtures/seed acordados. Para crear nuevas migraciones, preparar permisos/base auxiliar de Prisma en tarea de esquema; no resolverlo borrando la base.

Tablero: Pendiente → En curso → Para revisar → Terminado. Cada tarjeta usa la ficha de este plan, incluye rama/PR y comunica qué archivos compartidos reserva. Una tarea activa por persona. Si se bloquea, elegir una tarea independiente del listado y registrar el bloqueo.

## 7. Primeras tareas del desarrollador nuevo

Orden recomendado: **C01 → C02 → C03 acompañado → C04 → C05 acompañado**. Así conoce ejecución, HTTP, pruebas, DTO/servicio y recién después un módulo completo. No empezar por JWT, migraciones, pagos o reservas concurrentes. Usar su conocimiento de negocio para encontrar casos negativos y contradicciones, sin dejarlo permanentemente como tester.

Cada intervención de Codex debe partir de una tarjeta concreta: «Implementá C05, respetando contratos de G02/G03; no cambies auth ni el esquema sin señalar la necesidad». Revisar y poder explicar el diff antes de integrar. Los dos Codex no sincronizan decisiones entre sí: Git, contratos y PR son la memoria compartida.

## 8. DECISIONES QUE CONVIENE DISCUTIR ENTRE LOS DOS

| Decisión | Situación actual | Alternativas y propuesta | Cuándo |
| --- | --- | --- | --- |
| Identidad y roles | Tres tablas, prioridad Usuario→Empleado→Dueno; Dueno se llama Administrador en JWT. | Mantener tablas con identidad compuesta y política de login explícita; o introducir Cuenta común. Hay decisión escrita de no agregar Cuenta: respetarla hasta revisarla juntos. | Ahora, G02. |
| Email entre roles | Único solo por tabla; una cuenta oculta otra en login. | Impedir duplicados entre tablas con mecanismo consistente; elegir tipo de cuenta al login; o Cuenta central. Un chequeo previo sin garantía ante concurrencia no basta para unicidad global. | Ahora. |
| Consulta de usuarios | Todos los empleados/admin ven todos los clientes y datos personales. | Consulta mínima ligada a operación/playa, búsqueda puntual autorizada o alcance administrativo explícito. No hay administrador global modelado por separado. | Ahora, antes de más endpoints. |
| Revocación y desactivación | JWT dura 1h; estado se revisa solo en login. | Consultar estado en solicitudes protegidas, versionar sesiones o aceptar ventana documentada. Para permisos de personal conviene invalidación efectiva al desactivar. | G03. |
| Alta de dueños | Sin endpoint ni seed; login sí busca Dueno. | Provisionamiento local controlado para demo; flujo administrativo posterior. No registro público con rol enviado por el cliente. | Antes de G05. |
| Precio e historial | Cochera apunta a tarifa mutable; Estadia solo guarda monto al cierre. | Congelar tarifa al ingreso o regla explícita al cierre; snapshot/versionado podría necesitar migración. Definir redondeo y zona horaria. | Antes de G07. |
| Cliente obligatorio en estadía | Estadia exige Usuario y Vehiculo. | Exigir registro previo o diseñar atención a no registrados. No crear usuarios ficticios automáticamente para ocultar esta limitación. | Antes de G07. |
| Reserva y ocupación | Reserva no cambia estado operativo; no hay relación directa Reserva–Estadia. | Mantener separación y añadir vínculo al utilizar reserva si se requiere trazabilidad. Acordar bloqueo por intervalos, tolerancia y estadías sin salida conocida. | Antes de G09. |
| Pagos y borrados | Dos destinos opcionales, SET NULL al borrar; enum incluye MercadoPago. | Elegir exactamente un destino o justificar pago combinado; conservar trazabilidad. Empezar con pago manual; pasarela real requiere otro diseño. | Antes de G10. |
| Primera interfaz | Web y móvil previstas pero vacías. | Panel web primero para demostrar operación; o móvil primero si lo exige entrega. No ambos a la vez con dos personas y una aprendiendo. | G02. |
| Backend en Docker | Solo MySQL está contenido; onboarding usa Node local. | Mantener y documentar; o PR dedicado a backend con montaje de código, dependencias y migraciones. No cambiar el proceso a mitad del sprint sin avisar. | G01 o sprint posterior acordado. |
| Sesión de frontend | No hay cliente ni estrategia de almacenamiento. | Bearer en memoria con relogin para primera demo; otras persistencias/cookies requieren evaluar XSS/CSRF y expiración. No guardar tokens por defecto sin decidir. | Antes de conectar C07. |
| Alcance de entrega | No se conoce fecha ni rúbrica académica. | Primer hito: login→vehículo→cochera→entrada/salida; ampliar a reserva/pago/reportes según exigencia. | Ahora; reordenar prioridades si reservas son obligatorias primero. |

No se implementó ninguna de estas alternativas durante el análisis.

## 9. TABLA GENERAL

El orden es de lectura y dependencias, no una cola estrictamente secuencial. Tareas de ambos responsables dentro de cada sprint se ejecutan en paralelo según se explicó. Todos los estados son inicialmente Pendiente porque son tareas propuestas, incluso si una parte tiene código previo.

| Orden | Desarrollador | Tarea | Prioridad | Dependencia | Riesgo Git | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Guillermo | G01 Configuración y versión compartida | Alta | — | Alto | Pendiente |
| 2 | Compañero | C01 Instalación y guía comprobada | Alta | G01 para cierre | Bajo | Pendiente |
| 3 | Guillermo | G02 Contrato identidad/permisos | Alta | Acuerdo de ambos | Medio | Pendiente |
| 4 | Compañero | C02 Casos de aceptación de acceso | Alta | C01, G02 para cierre | Bajo | Pendiente |
| 5 | Guillermo | G03 Identidad y JWT | Alta | G02; C03 para e2e | Alto | Pendiente |
| 6 | Compañero | C03 Base de pruebas fiel y aislada | Alta | G01 | Medio | Pendiente |
| 7 | Guillermo | G04 Permisos por recurso | Alta | G02, G03 | Medio | Pendiente |
| 8 | Compañero | C04 Validaciones de registro | Alta | C03, G02 | Bajo | Pendiente |
| 9 | Guillermo | G05 Playas y empleados | Alta | G03, G04 | Medio | Pendiente |
| 10 | Compañero | C05 Vehículos propios | Alta | G03, C04, G02 | Bajo | Pendiente |
| 11 | Guillermo | G06 Tarifas y seed | Alta | G05 | Medio | Pendiente |
| 12 | Compañero | C06 Cocheras | Alta | G04, G05, G06 al integrar | Bajo | Pendiente |
| 13 | Guillermo | G07 Entrada/salida transaccional | Alta | G05, G06, C05, C06 | Alto | Pendiente |
| 14 | Compañero | C07 Primera interfaz | Media | G02; G03, C06, G07 al integrar | Bajo | Pendiente |
| 15 | Guillermo | G08 Seguridad HTTP y CI | Alta | C03, G03, origen acordado | Alto | Pendiente |
| 16 | Compañero | C08 Regresión de operación | Alta | C03; G07/G08 al completar | Bajo | Pendiente |
| 17 | Guillermo | G09 Reservas y disponibilidad | Alta | G07, C08, reglas acordadas | Alto | Pendiente |
| 18 | Compañero | C09 Notificaciones internas | Baja | G03; G09 para eventos | Bajo | Pendiente |
| 19 | Guillermo | G10 Pagos manuales | Alta | G07, G09, política Pago | Alto | Pendiente |
| 20 | Compañero | C10 Reportes | Media | G04, G07; G10 para ingresos | Bajo | Pendiente |
| 21 | Guillermo | G11 Integración técnica | Alta | G08 y alcance implementado | Medio | Pendiente |
| 22 | Compañero | C11 Aceptación y demo | Alta | C07, C08, alcance; cierre G11 | Bajo | Pendiente |

## 10. QUÉ HACEMOS MAÑANA

Para el 7 de octubre de 2026, o la próxima sesión conjunta:

1. **Ambos, 20–30 minutos:** comparar rama/commit, acordar primer recorrido y resolver en G02 cómo distinguir cuentas, emails entre roles y quién puede consultar usuarios. Elegir primera interfaz y anotar fecha de entrega.
2. **Guillermo inicia G01:** ordenar configuración y preparar la base compartida en un PR, sin mezclar nuevos módulos. **En paralelo, Compañero inicia C01:** ejecuta onboarding en su computadora y registra exactamente el error de npm si persiste.
3. **Compañero arma C02** con registro, login y permisos mientras **Guillermo termina G02** con matriz y ejemplos de API. Cada uno trabaja su documento, sin pisar DECISIONES.md.
4. **Abrir dos ramas/tareas para la siguiente sesión:** Guillermo toma G03 (`auth/`) y Compañero C03 (pruebas/arranque), con revisión acompañada. Reservar explícitamente `main.ts` para C03 hasta integrar ese PR.
5. **Antes de cerrar:** revisar juntos los dos avances, actualizar el tablero y dejar un comando reproducible para iniciar/probar. No empezar reservas ni pagos mientras el entorno, identidad y base de pruebas sigan inciertos.
