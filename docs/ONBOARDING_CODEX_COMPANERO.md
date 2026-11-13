# Onboarding de Parking App para Codex

Archivo autónomo para entregar al Codex del compañero. Preparado el 6 de octubre de 2026.

## Instrucción de trabajo

Actuá sobre la copia local del proyecto y completá su configuración de desarrollo. El usuario recién empieza a programar: explicá brevemente qué hacés y para qué, ejecutá los pasos disponibles y comprobá los resultados. No te limites a devolver otra lista de instrucciones. Pedí intervención solo cuando falte acceso, una elección imprescindible o una acción del sistema que no puedas realizar.

El usuario ya tiene Docker Desktop y el repositorio clonado. Primero verificá su estado; no reinstales herramientas ni clones otra copia sin necesidad. Leé las instrucciones locales aplicables antes de editar. Preservá cualquier trabajo existente y no muestres secretos de archivos `.env`.

El objetivo es tener **la misma base de código que el autor**, con base de datos propia, backend funcionando y una rama de trabajo independiente. No reconstruyas los módulos con código generado: obtenelos del repositorio.

## 1. Fuente de verdad y versión de partida

- Repositorio: `https://github.com/GuilleSantaCruz/parking-app.git`
- Rama del autor al preparar este archivo: `feature/backend-base`.
- Commit de referencia: `3951a33c6f03385d6555122b5f479545d57a8183`.
- Mensaje: `Creo endpoint de crear usuario y configuro jwt`.
- La referencia remota local del autor contiene ese commit. No se pudo verificar GitHub en vivo por un error de red; **confirmá su disponibilidad mediante fetch antes de dar por sincronizado el proyecto**.

Hay modificaciones locales del autor en `.env.example`, `.gitignore` y `docs/DECISIONES.md`, además de documentos y una carpeta de práctica sin seguimiento. El código funcional del backend sí está en el commit indicado. Este onboarding incluye la configuración necesaria y los acuerdos para arrancar; no afirma copiar documentos o ejercicios locales no publicados. Si necesitan esos archivos exactamente iguales, obtenerlos del autor, sin recrearlos por inferencia.

Inspeccioná, desde la raíz real del repositorio:

```powershell
git status --short
git remote -v
git branch --show-current
git log -1 --oneline
git fetch origin
git show --no-patch --oneline 3951a33c6f03385d6555122b5f479545d57a8183
git branch -r --contains 3951a33c6f03385d6555122b5f479545d57a8183
```

Si el remote no corresponde, el commit no está disponible o hay cambios locales, resolver esa situación antes de cambiar de rama. No usar `reset --hard`, `clean`, sobrescrituras ni stash automático para ocultar trabajo. Si falta acceso a GitHub, solicitar que el usuario inicie sesión con su cuenta y acepte la invitación del autor. Si el commit no fue publicado, pedir que el autor lo suba: no inventar los archivos que faltan.

Con el árbol limpio, crear una rama de onboarding desde el commit exacto:

```powershell
git switch -c feature/onboarding-companero 3951a33c6f03385d6555122b5f479545d57a8183
```

Si la rama ya existe, inspeccionarla y reanudarla sin reiniciarla. Si el equipo acordó explícitamente una versión posterior, verificar que contiene este commit y utilizar esa versión. No cambiar de versión silenciosamente.

## 2. Qué debe existir

```text
parking-app/
  docker-compose.yml
  .env.example
  .env                         # local, ignorado
  backend/
    .env                       # local, ignorado
    package.json
    package-lock.json
    prisma/
      schema.prisma
      migrations/
    src/
      main.ts
      app.module.ts
      auth/
      health/
      prisma/
      usuarios/
    test/
  database/
  docs/
  mobile/
  web/
```

Las carpetas principales ya están versionadas, incluyendo `.gitkeep` para las vacías. Restaurarlas desde Git si falta contenido versionado. Crear de forma idempotente solamente carpetas auxiliares vacías que realmente falten, después de verificar la versión. No ejecutar `nest new`, no inicializar otro repositorio y no generar aplicaciones React o Expo en esta tarea.

El backend implementa creación de usuarios, login, permisos por rol y health. MySQL usa Prisma 6.19.3 y tiene una migración inicial. Las aplicaciones móvil y web todavía no están implementadas. Docker Compose **solo ejecuta MySQL**; el backend corre con Node.js en la computadora. No convertirlo a otro esquema de Docker durante este onboarding: es una tarea compartida posterior.

## 3. Herramientas y diagnóstico del error de npm

Detectá el sistema operativo. Los ejemplos son para Windows y PowerShell; adaptalos si corresponde. Verificá:

```powershell
git --version
node --version
npm.cmd --version
docker --version
docker compose version
docker info
```

Usar Node **24.15.0 o posterior dentro de la rama 24**, verificando además los requisitos del lockfile descargado. La máquina del autor tenía 24.11.0, pero algunas dependencias del lockfile requieren un mínimo superior. No replicar esa incompatibilidad. npm viene con Node; Nest y Prisma se instalan localmente con las dependencias del proyecto, no globalmente.

Si falta Node o necesita actualización, usar el instalador oficial de la rama 24 en `https://nodejs.org/en/download`, conforme a los permisos del entorno. Reabrir la terminal y comprobar la versión. Para Docker, abrir Desktop y esperar a que el motor funcione; completar WSL 2 si la aplicación lo solicita. Referencia oficial: `https://docs.docker.com/desktop/setup/install/windows-install/`.

El compañero informó que `npm ls @nestjs/core @nestjs/cli` devuelve vacío y que `npm ci` falla. **Todavía no se conoce el mensaje de ese error**. No asumir su causa: comprobar primero que está en `backend`, que existen ambos archivos de paquetes y leer el error real. En PowerShell usar `npm.cmd` y `npx.cmd` para evitar bloqueos de scripts `.ps1`.

Ante un error de instalación: distinguir versión incompatible de Node, archivos desincronizados, acceso a red, certificados o archivos en uso. No borrar `package-lock.json`, no actualizar dependencias arbitrariamente, no usar `--force` ni desactivar TLS para ocultar el problema. Si una corrección exige modificar dependencias compartidas, documentarla y coordinarla con el autor.

## 4. Configuración local sin sobrescribir secretos

Desde la raíz, crear `.env` y `backend/.env` solo si no existen. Antes de crear archivos, comprobar que Git los ignora; si falta la regla, agregar la regla mínima al `.gitignore`. No imprimir el contenido de configuraciones existentes ni agregarlas al índice de Git.

Para una instalación nueva, este es el contenido de desarrollo del `.env` de la raíz:

```dotenv
MYSQL_DATABASE=parking_app
MYSQL_USER=parking_user
MYSQL_PASSWORD=parking_password
MYSQL_ROOT_PASSWORD=root_password
MYSQL_PORT=3307
```

En `backend/.env`:

```dotenv
DATABASE_URL=mysql://parking_user:parking_password@localhost:3307/parking_app
PORT=3000
JWT_SECRET=REEMPLAZAR_CON_UN_SECRETO_LOCAL_ALEATORIO
```

Generar para `JWT_SECRET` al menos 32 bytes aleatorios mediante una fuente criptográfica del sistema y escribirlos directamente en el archivo, sin exponerlos en el chat o logs. El marcador anterior nunca debe quedar como valor final. Estas credenciales de MySQL son ejemplos para desarrollo local, no para despliegue público.

Si los archivos ya existen, conservar sus valores y completar únicamente variables faltantes. Verificar de forma privada que host, puerto, usuario, contraseña y nombre de base coincidan. `PORT` es la variable que lee `main.ts`; `API_PORT` del ejemplo del autor no controla actualmente el puerto.

Comprobar las reglas sin mostrar secretos:

```powershell
git check-ignore .env backend/.env
git ls-files -- .env backend/.env
```

La primera orden debe listar ambos archivos; la segunda no debe listar ninguno. Si ya están versionados, señalarlo y resolver la exclusión sin borrar los archivos locales; no publicar secretos.

## 5. Iniciar MySQL y aplicar la estructura existente

Desde la raíz:

```powershell
docker compose up -d
docker compose ps
```

Esperar a que `parking-app-mysql` aparezca `healthy`. La primera ejecución descarga la imagen MySQL 8.4 y crea el contenedor: no necesita recibir el contenedor del autor. Si falla, inspeccionar `docker compose logs --tail 50 mysql` y solucionar la causa.

Cada integrante tiene su volumen y sus datos. GitHub no sincroniza esos registros. No copiar datos personales del autor ni crear una base compartida para este arranque. Si ya existe un volumen, preservarlo: cambiar el `.env` no cambia las credenciales que MySQL ya guardó. No ejecutar `docker compose down -v` ni `prisma migrate reset`.

Desde `backend`, ejecutar secuencialmente y detener la secuencia ante errores:

```powershell
npm.cmd ci
npm.cmd ls @nestjs/core @nestjs/cli
npx.cmd prisma validate
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npx.cmd prisma migrate status
npm.cmd run build
npm.cmd test -- --runInBand
```

Usar las migraciones existentes. No usar `db push` ni crear una migración para conseguir que un clon arranque. `migrate deploy` aplica las migraciones sin requerir que el usuario MySQL pueda crear una base auxiliar. La creación de migraciones nuevas y su base auxiliar se coordinarán en otra tarea.

Si hay un puerto ocupado, identificar el proceso o contenedor antes de actuar. No terminar procesos desconocidos. Si se acuerda usar otro puerto, actualizar solo la configuración local correspondiente y utilizarlo en las comprobaciones; informar la diferencia.

## 6. Verificación funcional

Iniciar desde `backend`:

```powershell
npm.cmd run start:dev
```

Mantener una terminal o sesión administrada para el servidor y usar otra para comprobarlo. Si se necesita un proceso auxiliar en Windows, iniciarlo sin ventanas emergentes. Verificar que la respuesta provenga de esta instancia y no de otro servidor anterior.

1. `GET http://localhost:3000/health` debe responder `status: "ok"`, `database: "connected"` y un contador numérico de usuarios. No exigir cero si ya hay datos.
2. Crear un usuario ficticio mediante `POST /usuarios`, con nombre, apellido, DNI y email de prueba únicos, contraseña de al menos ocho caracteres, teléfono y ciudad. Esperar HTTP 201 y un identificador, sin contraseña en la respuesta.
3. Hacer `POST /auth/login` con ese email y contraseña. Esperar éxito, perfil con rol `Usuario` y un token; no mostrar el token.
4. Repetir el registro con el mismo DNI/email: esperar HTTP 409.
5. Probar una contraseña incorrecta en login: esperar HTTP 401.
6. Consultar `GET /usuarios` sin token: esperar HTTP 401. Con token válido del usuario recién creado: esperar HTTP 403, porque listar requiere `Empleado` o `Administrador`.

Usar exclusivamente datos ficticios y dejar constancia de qué usuario de prueba se creó. No eliminar registros existentes, no inventar cuentas de administrador ni quitar los guards para que la prueba pase. Un fallo debe investigarse y reportarse; no dar una comprobación por pasada sin ejecutarla.

Prisma Studio es opcional: `npx.cmd prisma studio` desde `backend`. No es necesario para dar el onboarding por terminado.

## 7. Acuerdos para trabajar en simultáneo

### Organización y reparto inicial

El autor lleva inicialmente instalación compartida y correcciones del backend de registro, login y permisos. El compañero empieza con pruebas manuales, documentación de resultados y un cambio pequeño de código acompañado. No queda limitado permanentemente a documentación: irá tomando tareas de desarrollo gradualmente.

Primera tarea del compañero después del onboarding: crear o ampliar `docs/PRUEBAS_MANUALES.md` con casos de registro, duplicados, datos inválidos, login y permisos. Registrar resultado esperado, obtenido y pasos para reproducir errores. No duplicar un archivo equivalente si ya existe.

Siguiente tarea acompañada: implementar una validación pequeña previamente acordada, ubicar el DTO o servicio pertinente, probar casos válidos e inválidos y abrir un Pull Request. No cambiar reglas de negocio por cuenta propia.

El equipo usa un tablero Pendiente → En curso → Para revisar → Terminado. Una tarea activa por persona. Cada tarea define responsable, alcance, archivos o módulo esperado y criterio de aceptación. Si no hay acceso al tablero, registrar un borrador local; no crear integraciones externas innecesarias.

### Ramas y revisión

- Cada persona trabaja en su propia rama y copia local. No compartir una rama para dos tareas simultáneas.
- Convención acordada: `feature/descripcion-corta`; por ejemplo, `feature/pruebas-acceso` y `feature/validacion-telefono`.
- No trabajar directamente en `main`, ni empujar cambios del compañero a `feature/backend-base`.
- Mientras el backend base no esté integrado en `main`, usar el commit/rama base acordado. Un Pull Request dependiente debe apuntar a esa rama base y explicar la dependencia; coordinar el cambio de destino a `main` cuando corresponda.
- Una vez integrada la base en `main`, crear tareas nuevas desde `main` actualizado con `git pull --ff-only`. No integrar la rama del autor automáticamente como parte de este onboarding.
- Antes de editar un archivo que el otro esté trabajando, coordinar quién lo modifica primero. En especial: esquema Prisma, migraciones, dependencias, Docker y autenticación.
- Revisar `git status`, los diffs y los archivos que se van a agregar. Preferir `git add` con rutas explícitas; no agregar configuraciones locales, tokens, dependencias instaladas ni archivos de compilación.
- Cada Pull Request explica el problema, el cambio y cómo se probó. El otro integrante revisa antes de integrar.
- Resolver conflictos leyendo las dos versiones; no usar opciones que descarten todo un lado sin evaluación.
- No hacer push forzado, despliegues ni merges automáticos durante el onboarding. Preparar cambios revisables; subirlos cuando el usuario lo solicite.

Los Codex de las dos computadoras no comparten automáticamente su contexto. Los acuerdos, contratos de la API y decisiones deben quedar escritos en el repositorio o en las tareas, además de hablarlos entre ustedes.

### Definición de terminado

Una tarea termina cuando cumple los casos acordados, pasa las comprobaciones pertinentes, tiene documentación suficiente, fue revisada y quedó integrada. Un build correcto no demuestra por sí solo que login y permisos funcionen; los tests actuales son básicos.

No cambiar el esquema de base sin acuerdo. Versionar toda migración aprobada y aplicar las de los compañeros con `prisma migrate deploy`. No editar migraciones que el equipo ya aplicó.

### Rutina diaria

Con árbol limpio, actualizar la rama base acordada, crear una rama nueva solo para una tarea nueva, abrir Docker y ejecutar `docker compose up -d` desde la raíz. Dentro de `backend`, ejecutar `npm ci` si cambiaron dependencias, regenerar Prisma si cambió el esquema, aplicar migraciones pendientes e iniciar el backend. Para continuar una tarea, volver a su rama existente y coordinar cómo incorporar avances de la base.

Al terminar, Ctrl+C detiene backend y Studio; `docker compose stop` desde la raíz detiene MySQL conservando los datos.

## 8. Entrega de este onboarding

Crear o actualizar `docs/ESTADO_ONBOARDING_COMPANERO.md` con un reporte breve y sin secretos:

- Fecha, rama y commit base usados.
- Sistema operativo y versiones de Node, npm y Docker verificadas.
- Carpetas y archivos creados o modificados, sin copiar el contenido de los `.env`.
- Resultado real de instalación, generación Prisma, migraciones, build, tests y pruebas HTTP.
- Errores pendientes, con causa comprobada o incertidumbre explícita.
- Comando y ubicación para iniciar/detener el proyecto; indicar si dejaste un servidor en ejecución.
- Primera tarea acordada y siguiente paso.

Mostrar al usuario un resumen breve y el enlace al reporte. Solo declarar «listo para trabajar» si el commit se verificó, las migraciones están aplicadas, build y tests pasan, health responde y las pruebas de registro/login/permisos se comprobaron. Si algo está bloqueado, indicar exactamente qué falta; continuar lo independiente sin inventar resultados.

Este archivo autoriza la preparación local y las pruebas con datos ficticios; no implica que el entorno del compañero ya haya sido configurado o probado desde la computadora del autor.
