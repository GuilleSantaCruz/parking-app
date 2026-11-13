# Comandos del proyecto

Guía rápida para trabajar en el Sistema de Gestión de Estacionamientos.

## Rutina diaria

Al comenzar:

```bash
git checkout main
git pull
git checkout -b feature/nueva-tarea
docker compose up -d
```

En otra terminal:

```bash
cd backend
npm install
npm run start:dev
```

Antes de subir cambios:

```bash
npm run build
npm test
git status
git add .
git commit -m "Descripcion clara del cambio"
git push
```

Detener MySQL:

```bash
docker compose down
```

Ver todos los contenedores:

```bash
docker ps
docker ps -a
```

Abrir Prisma Studio:

```bash
npx prisma studio
```

## Ubicación del proyecto

## Git

Ver el estado:

```bash
git status
```

Actualizar `main`:

```bash
git checkout main
git pull
```

Crear una rama:

```bash
git checkout -b feature/nombre-de-la-tarea
```

Ejemplos:

```bash
git checkout -b feature/autenticacion
git checkout -b feature/vehiculos
git checkout -b feature/reservas
```

Ver cambios:

```bash
git diff
```

Guardar cambios:

```bash
git add .
git commit -m "Descripcion clara del cambio"
```

Subir una rama por primera vez:

```bash
git push -u origin feature/nombre-de-la-tarea
```

Después:

```bash
git push
```

Ver historial:

```bash
git log --oneline --decorate --graph -10
```

No usar sin comprenderlos:

```bash
git push --force
git reset --hard
git clean -fd
```

## Docker y MySQL

Estos comandos se ejecutan desde la carpeta principal, donde está `docker-compose.yml`.

Iniciar MySQL:

```bash
docker compose up -d
```

Ver estado:

```bash
docker compose ps
```

El contenedor esperado es `parking-app-mysql` y debe aparecer como `healthy`.

Ver registros:

```bash
docker compose logs mysql
docker compose logs -f mysql
```



Ver las tablas:

```bash
docker exec -it parking-app-mysql mysql -uroot -proot_password -e "USE parking_app; SHOW TABLES;"
```

MySQL se publica en el puerto `3307` de Windows y usa el puerto `3306` dentro del contenedor.

## Backend NestJS

Entrar al backend:

```powershell
cd "C:\Users\Usuario\Desktop\Parking App\backend"
```

Instalar dependencias:

```bash
npm install
```

Iniciar en desarrollo:

```bash
npm run start:dev
```

El servidor queda disponible en `http://localhost:3000`.

Compilar:

```bash
npm run build
```

Probar:

```bash
npm test
npm run test:watch
```

Formatear:

```bash
npm run format
```

Revisar calidad:

```bash
npm run lint
```

## Prisma

Los comandos de Prisma se ejecutan desde `backend`.

Validar el esquema:

```bash
npx prisma validate
```

Formatear el esquema:

```bash
npx prisma format
```

Generar Prisma Client:

```bash
npx prisma generate
```

Crear una migración después de modificar `prisma/schema.prisma`:

```bash
npx prisma migrate dev --name descripcion_del_cambio
```

Ejemplos:

```bash
npx prisma migrate dev --name agregar_campo_telefono
npx prisma migrate dev --name crear_relacion_vehiculo_usuario
```

Ver el estado de las migraciones:

```bash
npx prisma migrate status
```


Reiniciar la base local:

```bash
npx prisma migrate reset
```

Este último comando elimina los datos locales. Usarlo solamente en desarrollo y con cuidado.

## Probar la API

Primero iniciar Docker y NestJS:

```bash
docker compose up -d
cd backend
npm run start:dev
```

Health check:

```text
GET http://localhost:3000/health
```

Listar usuarios:

```text
GET http://localhost:3000/usuarios
```

Crear usuario:

```text
POST http://localhost:3000/usuarios
```

Body JSON:

```json
{
  "nombre": "Juan",
  "apellido": "Perez",
  "dni": "40111223",
  "email": "juan.perez@example.com",
  "contrasena": "Secreta123",
  "telefono": "1166778899",
  "ciudad": "Buenos Aires"
}
```

## Rutina diaria

Al comenzar:

```bash
git checkout main
git pull
git checkout -b feature/nueva-tarea
docker compose up -d
```

En otra terminal:

```bash
cd backend
npm install
npm run start:dev
```

Antes de subir cambios:

```bash
npm run build
npm test
git status
git add .
git commit -m "Descripcion clara del cambio"
git push
```

Después se crea un Pull Request hacia `main`.

## Archivos que no se deben subir

```text
.env
node_modules/
dist/
coverage/
mysql-data/
*.tsbuildinfo
```

Sí se deben subir:

```text
.env.example
package.json
package-lock.json
prisma/schema.prisma
prisma/migrations/
src/
```

## Si aparece un error

Primero revisar:

```bash
git status
docker compose ps
npx prisma migrate status
npm run build
```

Copiar el mensaje completo del error y anotar qué comando lo produjo. No borrar archivos ni ejecutar comandos destructivos sin entender antes el problema.



