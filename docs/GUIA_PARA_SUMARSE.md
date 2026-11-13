# Guía para sumarte al proyecto Parking App

Preparada el 6 de octubre de 2026 a partir del código local del proyecto.

La meta de la primera reunión es que puedas abrir el proyecto en tu computadora, hacerlo funcionar, entender dónde está cada cosa y completar un primer cambio acompañado. No hace falta aprender toda la programación en una tarde. Como ya conocés el funcionamiento y la base de datos, vamos directamente a las herramientas y a cómo trabajar juntos.

Esta guía supone que usás Windows y PowerShell. Si tu computadora tiene macOS o Linux, adapten la instalación y los comandos antes de empezar.

## 1. Antes de la reunión: preparación de quien inició el proyecto

**Hay un paso pendiente importante:** al preparar esta guía había cambios locales sin commit, incluyendo autenticación, usuarios y health. Un clon de GitHub no incluye esos cambios. Antes de seguir, quien inició el proyecto debe revisar, probar, guardar y subir la versión que van a usar. Esta guía no implica que esos cambios ya estén publicados.

- Invitar al compañero como colaborador del repositorio y confirmar que aceptó la invitación con su propia cuenta.
- Acordar una versión de partida en `main`. Si los avances están en otra rama, anotar su nombre y usar esa rama para la instalación; no integrar cambios sin revisarlos.
- Confirmar que esa versión contiene `backend/src/auth`, `backend/src/usuarios`, `backend/src/health`, las migraciones y `.env.example` con `JWT_SECRET`.
- Compartir esta guía. Llevar cargador y tener conexión a Internet: Docker y las dependencias pueden tardar en descargarse.

Repositorio: [GuilleSantaCruz/parking-app](https://github.com/GuilleSantaCruz/parking-app).

## 2. Qué existe hoy y para qué sirve cada herramienta

El código local tiene un backend con creación de usuarios, inicio de sesión, permisos por rol y una comprobación de conexión a la base. También tiene el esquema y una migración inicial de MySQL. Esto es una base de desarrollo, no significa que todas las funciones del estacionamiento estén terminadas.

React Native con Expo para móvil y React para web están definidos como tecnologías futuras. En las carpetas `mobile/` y `web/` todavía no hay aplicaciones implementadas. Para esta reunión no necesitan instalar Android Studio ni configurar Expo.

| Nombre | Para qué lo usamos |
| --- | --- |
| VS Code | Abrir carpetas, leer y editar archivos. |
| Terminal / PowerShell | Escribir órdenes para iniciar el proyecto o guardar cambios. |
| Node.js y npm | Ejecutar el backend e instalar las bibliotecas que necesita. npm viene con Node.js. |
| TypeScript | Lenguaje en el que está escrito el backend. |
| NestJS | Organiza el backend: recibe pedidos, aplica reglas y devuelve respuestas. |
| API | Puntos de entrada al backend, por ejemplo `/health` o `/auth/login`. |
| Docker Desktop | Ejecuta MySQL en un entorno preparado por el proyecto. |
| Prisma | Conecta el código con MySQL y aplica cambios de estructura mediante migraciones. |
| Git | Guarda versiones de los archivos en tu computadora. |
| GitHub | Aloja el repositorio para compartir y revisar cambios. |

Cada uno tendrá su propia base local. Compartir código por GitHub **no comparte los registros** de MySQL. `localhost` significa «esta misma computadora».

## 3. Instalar las herramientas, una sola vez

1. Crear tu cuenta de [GitHub](https://github.com/) y aceptar el acceso al repositorio.
2. Instalar [Visual Studio Code](https://code.visualstudio.com/download).
3. Instalar [Git para Windows](https://git-scm.com/install/windows), dejando habilitado su uso desde la terminal.
4. Instalar [Node.js 24 LTS](https://nodejs.org/en/download), con una versión **24.15.0 o posterior dentro de la rama 24**. El archivo de dependencias actual exige ese mínimo para algunas herramientas. No copiar a ciegas la versión de otra computadora: la máquina donde se preparó esta guía tenía 24.11.0, que queda por debajo de ese requisito.
5. Instalar [Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/) siguiendo sus requisitos y usando WSL 2 y contenedores Linux. Si pide configurar WSL o reiniciar, completar ese paso. Si falla por virtualización o requisitos de Windows, revisarlo juntos con la guía oficial.
6. Abrir Docker Desktop y esperar a que el motor esté listo. Cerrar y volver a abrir VS Code después de las instalaciones.

No hace falta instalar MySQL por separado, ni NestJS o Prisma globalmente: el proyecto ya declara esas dependencias.

En VS Code, abrir **Terminal → Nueva terminal** y seleccionar PowerShell. Ejecutar cada línea por separado:

```powershell
git --version
node --version
npm.cmd --version
docker --version
docker compose version
docker info
```

Los primeros comandos deben mostrar versiones; `docker info` debe poder consultar el servidor de Docker. Si un comando no se reconoce, reabrir VS Code y comprobar la instalación antes de seguir.

Usamos `npm.cmd` y `npx.cmd` para evitar el bloqueo de scripts de PowerShell que algunas máquinas tienen con `npm` y `npx`.

## 4. Descargar y abrir el proyecto

En el Explorador de Windows, crear una carpeta para tus proyectos y abrirla con **Archivo → Abrir carpeta** en VS Code. En su terminal:

```powershell
git clone https://github.com/GuilleSantaCruz/parking-app.git
cd parking-app
```

Si GitHub pide autenticación, usar tu propia cuenta. Un error de acceso puede significar que todavía falta aceptar la invitación.

Ahora abrir la carpeta recién creada `parking-app` en VS Code. Esta será la **raíz del proyecto**: contiene `docker-compose.yml` y la carpeta `backend`. Todas las terminales nuevas de esta guía deben partir de esa raíz.

Configurar el nombre y email que aparecerán en tus cambios. Reemplazar los ejemplos antes de ejecutar; podés usar el email privado de commits que muestra GitHub en tu configuración:

```powershell
git config user.name "Tu Nombre"
git config user.email "tu-email-de-github@example.com"
git branch --show-current
git log -1 --oneline
```

Comparar la última línea con la computadora de tu compañero: deberían estar usando el mismo commit acordado. Si acordaron una rama distinta de `main`, él debe indicar cuál seleccionar antes de continuar.

## 5. Configurar la base y el backend

### A. Crear los dos archivos de configuración

Solo para la primera instalación, desde la raíz:

```powershell
Copy-Item .env.example .env
Copy-Item .env.example backend/.env
```

El `.env` de la raíz configura Docker. El de `backend` permite que NestJS y Prisma encuentren la conexión y la clave de autenticación. Son archivos locales que Git no debe subir. No repetir estas copias si ya personalizaste tus archivos porque los sobrescriben.

Los valores de ejemplo sirven para desarrollo local. Dejan MySQL en el puerto `3307`, la base `parking_app` y una conexión `DATABASE_URL` que debe coincidir con el usuario y contraseña de Docker. No usar estas claves de ejemplo en un servidor público.

Detalle del código actual: el backend usa `PORT`, o `3000` si no existe. La variable `API_PORT` del ejemplo todavía no controla ese puerto. Para esta instalación dejá el puerto predeterminado.

### B. Iniciar MySQL

Desde la raíz, con Docker Desktop abierto:

```powershell
docker compose up -d
docker compose ps
```

La primera ejecución descarga MySQL. Esperar hasta que `parking-app-mysql` aparezca como `healthy`; podés repetir el segundo comando. Si falla, revisar:

```powershell
docker compose logs --tail 50 mysql
```

### C. Instalar el backend y crear las tablas

En esa misma terminal:

```powershell
cd backend
npm.cmd ci
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npx.cmd prisma migrate status
npm.cmd run build
```

Ejecutar de a una línea y continuar solo si terminó bien:

- `ci` instala las versiones guardadas en `package-lock.json`.
- `generate` prepara el código que Prisma usa para consultar la base.
- `migrate deploy` aplica las migraciones existentes. Para ponerse al día no hay que inventar una migración nueva.
- `migrate status` debería indicar que la base está actualizada.
- `build` comprueba que el backend puede compilarse.

Estos pasos crean la estructura de las tablas; no copian los datos de tu compañero ni crean una cuenta de administrador.

### D. Encender el servidor

Todavía dentro de `backend`:

```powershell
npm.cmd run start:dev
```

Esta terminal queda ocupada mostrando mensajes del servidor. Eso es normal; dejala abierta. El modo de desarrollo reinicia el backend cuando guardás cambios de código.

Abrir en el navegador [http://localhost:3000/health](http://localhost:3000/health). En una base recién creada se espera algo como:

```json
{"status":"ok","database":"connected","usuarios":0}
```

El número puede variar si ya agregaron usuarios. Ver este texto confirma que la API puede consultar una tabla de MySQL. Todavía no hay una interfaz gráfica de la aplicación.

## 6. Primera prueba juntos: crear un usuario e iniciar sesión

Abrir **otra terminal PowerShell** y dejar funcionando la anterior. Copiar este bloque completo: crea un usuario ficticio en tu base local.

```powershell
$usuarioPrueba = @{
  nombre = "Usuario"
  apellido = "Prueba"
  dni = "40111223"
  email = "prueba@example.com"
  contrasena = "PruebaLocal123"
  telefono = "1166778899"
  ciudad = "Buenos Aires"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://localhost:3000/usuarios" -ContentType "application/json" -Body $usuarioPrueba
```

Se espera una respuesta con los datos y un `id`, sin mostrar la contraseña. Si repetís el bloque con el mismo DNI o email, se espera un error de duplicado (`409`): no significa que se haya roto el proyecto.

Ahora iniciar sesión:

```powershell
$datosLogin = @{
  email = "prueba@example.com"
  contrasena = "PruebaLocal123"
} | ConvertTo-Json

$sesionPrueba = Invoke-RestMethod -Method Post -Uri "http://localhost:3000/auth/login" -ContentType "application/json" -Body $datosLogin
$sesionPrueba.perfil
```

Se espera un perfil con rol `Usuario`. La respuesta también contiene un `accessToken`: una credencial temporal para hacer pedidos autenticados. No compartirlo en capturas o commits.

Volver a abrir `/health` y comprobar que cambió el contador. Ojo: abrir `/usuarios` en el navegador sin autenticación devuelve `401`; listar usuarios requiere rol `Empleado` o `Administrador`. Una cuenta `Usuario` no tiene ese permiso.

Opcional, en otra terminal desde la raíz:

```powershell
cd backend
npx.cmd prisma studio
```

Abrir la dirección que indique la terminal para ver las tablas. Para esta primera práctica, usarlo solo para observar el registro creado.

## 7. Recorrido del código: 15 minutos con tu compañero

Seguir un pedido de creación de usuario, sin intentar memorizar todo:

1. `backend/src/main.ts`: inicia el servidor y activa la validación de datos.
2. `backend/src/usuarios/usuarios.controller.ts`: recibe el pedido `POST /usuarios`.
3. `backend/src/usuarios/dto/crear-usuario.dto.ts`: define los datos requeridos; por ejemplo, contraseña de al menos ocho caracteres.
4. `backend/src/usuarios/usuarios.service.ts`: ejecuta la operación, transforma la contraseña en un hash y controla duplicados.
5. `backend/src/prisma/prisma.service.ts`: conecta el backend con Prisma.
6. `backend/prisma/schema.prisma`: describe modelos y relaciones. Las carpetas de `migrations/` guardan los cambios de estructura.

Después, mirar `backend/src/auth/` para ubicar el login y los permisos, y `docs/DECISIONES.md` para conocer los acuerdos técnicos.

El recorrido es: **pedido → controlador → servicio → Prisma → MySQL → respuesta**. El DTO comprueba los datos de entrada. Tu conocimiento de la base y del negocio ya sirve para revisar si ese comportamiento es correcto.

## 8. Primer aporte: documentar una prueba

Una tarea inicial útil es crear `docs/PRUEBAS_MANUALES.md` y registrar: qué probaste, qué esperabas, qué devolvió y si pasó. Por ejemplo, alta correcta, email repetido y contraseña demasiado corta. Al probar un caso inválido, cambiar solo un dato para entender qué provoca el error.

Una **rama** separa tu tarea; un **commit** guarda una versión local; un **push** la sube; un **Pull Request** propone integrarla para que el otro la revise.

Para este ejemplo se supone que la versión acordada ya está en `main`. Desde la raíz y con el trabajo anterior guardado:

```powershell
git status
git switch main
git pull --ff-only
git switch -c feature/documentar-pruebas
```

Si `git status` muestra cambios pendientes, resolverlos juntos antes de cambiar de rama. Ahora crear el archivo de pruebas desde VS Code y guardarlo con Ctrl+S. Después:

```powershell
git diff
git add docs/PRUEBAS_MANUALES.md
git diff --cached
git commit -m "Documenta primeras pruebas manuales"
git push -u origin feature/documentar-pruebas
```

Un archivo nuevo sin agregar puede no aparecer en `git diff`; el segundo diff permite revisar lo que va al commit. En GitHub, abrir un Pull Request desde esa rama hacia `main`, explicar lo probado y pedir revisión al compañero antes de integrarlo.

No subir `.env`, `node_modules` ni contraseñas. Si modifican código, antes del commit ejecutar desde `backend`:

```powershell
npm.cmd run build
npm.cmd test -- --runInBand
```

Los tests actuales son básicos: que pasen no reemplaza probar el alta y el login. Si aparece un conflicto de Git, resolverlo juntos; no borrar archivos para hacer desaparecer el mensaje.

## 9. Rutina para los próximos días

Con la tarea anterior ya integrada y sin cambios locales pendientes, abrir Docker Desktop y ejecutar desde la raíz:

```powershell
git status
git switch main
git pull --ff-only
docker compose up -d
```

Esperar a que `docker compose ps` muestre MySQL sano. Después:

```powershell
cd backend
npm.cmd ci
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run start:dev
```

Esta secuencia vuelve a instalar las dependencias para simplificar el comienzo. Más adelante pueden omitir `ci` cuando no cambiaron las dependencias. Para una nueva tarea, crear una rama con un nombre nuevo antes de editar. Para continuar una tarea pendiente, volver a su rama existente en vez de crear otra.

Al terminar, presionar **Ctrl+C** en la terminal del backend y en la de Prisma Studio si está abierto. Para detener la base, desde una terminal ubicada en la raíz:

```powershell
docker compose stop
```

Eso conserva los datos. No usar `docker compose down -v` ni `prisma migrate reset` para solucionar errores por ensayo: eliminan datos locales.

## 10. Si algo falla

| Síntoma | Qué revisar primero |
| --- | --- |
| `git`, `node` o `docker` no se reconoce | Instalación y reapertura de VS Code. |
| `npm.ps1` bloqueado | Usar `npm.cmd` y `npx.cmd` como en esta guía. |
| Docker no conecta con su motor | Abrir Docker Desktop y completar su configuración de WSL 2. |
| `package.json` no encontrado | Los comandos de npm van dentro de `backend`. |
| Compose no encuentra la configuración | Sus comandos van en la raíz, donde está `docker-compose.yml`. |
| Aviso `EBADENGINE` | Comprobar Node 24.15.0 o posterior de la rama 24; reabrir la terminal después de actualizar. |
| Error de conexión a MySQL | Revisar `docker compose ps`, el puerto 3307 y `DATABASE_URL` en `backend/.env`. |
| Tabla inexistente | Ejecutar `npx.cmd prisma migrate deploy` desde `backend`, con MySQL listo. |
| Falta `JWT_SECRET` | Comprobar `backend/.env` y que el ejemplo compartido incluya esa variable. Reiniciar el backend. |
| `/health` devuelve `404` | Confirmar que descargaron la versión con el módulo health y están abriendo el servidor correcto. |
| Puerto 3000 o 3307 ocupado | Revisar juntos si hay otra instancia abierta; no terminar procesos desconocidos. |
| `npm ci` informa que los archivos no coinciden | Revisar que `package.json` y `package-lock.json` correspondan a la misma versión; corregirlo juntos sin borrar el lock. |
| `401`, `403` o `409` | Puede ser un rechazo esperado por autenticación, permisos o duplicados; revisar el mensaje y la prueba. |

Para pedir ayuda, compartir el comando, la carpeta desde la que lo ejecutaste, el error completo sin claves ni tokens y qué esperabas obtener. Si cambiaron contraseñas de MySQL después de crear el volumen, editar `.env` no cambia automáticamente las credenciales guardadas en la base: revisarlo juntos.

## 11. Cómo organizar la reunión y el aprendizaje

Reservar aproximadamente dos horas, con margen para descargas o reinicios:

- **15 minutos:** mostrar el estado actual, confirmar el acceso y acordar la versión de partida.
- **45–60 minutos:** instalar, configurar y obtener `/health` con conexión correcta.
- **20 minutos:** crear el usuario, iniciar sesión y recorrer los archivos que intervienen.
- **20 minutos:** documentar una prueba y abrir el primer Pull Request.
- **10 minutos:** elegir la próxima tarea, su responsable y cómo comprobar que está terminada.

Conviene que quien recién se suma maneje su teclado y explique con sus palabras lo que hace; el otro acompaña. Si la instalación lleva más tiempo, prioricen dejar `/health` funcionando y retomen el aporte después.

Para empezar a aprender programación, avanzar en este orden: variables, condiciones, funciones, objetos y arreglos de JavaScript; luego promesas y `async/await`; después tipos de TypeScript; finalmente controladores, servicios y DTO de NestJS. Practicar con cambios pequeños acompañados y poder explicar cada línea antes de integrarla.

Desde el primer día se puede aportar verificando reglas de negocio, registrando errores reproducibles, escribiendo casos de prueba y mejorando documentación. No asignar como primera tarea implementar toda la autenticación o una función completa de reservas.

### Lista de cierre

- [ ] Tengo acceso al repositorio y sé qué versión usamos.
- [ ] Puedo iniciar Docker y el backend en mi computadora.
- [ ] `/health` confirma la conexión a la base.
- [ ] Creé un usuario ficticio e inicié sesión.
- [ ] Entiendo qué archivos reciben un pedido y cuáles consultan la base.
- [ ] Sé que mis datos locales no se sincronizan por GitHub.
- [ ] Documenté una prueba y practiqué el flujo de rama, commit y Pull Request.
- [ ] Tenemos una próxima tarea pequeña, un responsable y un resultado esperado.

La instalación descrita se contrastó con los archivos del proyecto y las páginas oficiales enlazadas. Todavía debe comprobarse en la computadora nueva; esta guía no afirma que esa instalación ya haya sido ejecutada.
