# Ejecución local

## Requisitos

Docker Engine + Compose v2; Git; Node >=22 (`.nvmrc`) + Corepack/pnpm 10; .NET SDK 10.0.x (`global.json`; sin sudo: `dotnet-install.sh --channel 10.0` en `$HOME/.dotnet` y exportar `DOTNET_ROOT` y `PATH`); Python 3 para smoke. Para Android: Android Studio/SDK/JDK compatible con Expo SDK 58, emulador o dispositivo. No instalar todo si solo se desea ejecutar web con Docker.

```bash
cp .env.example .env
# Completa en .env los valores vacíos (secretos y contraseñas). Ejemplos de generación:
#   openssl rand -hex 16        # POSTGRES_PASSWORD, DEVICE_API_KEY y contraseñas demo
#   openssl rand -base64 48     # JWT_SECRET (mínimo 32 bytes)
docker compose config --quiet
docker compose up --build -d postgres api web
docker compose logs -f api
```

Cuando `/health` responda 200, abre http://localhost:3000. Inicia el simulador en otra terminal:

```bash
docker compose --profile demo up --build simulator
```

El login admite 5 intentos por minuto y por IP (429 después; configurable con `RateLimit__LoginPerMinute`): ejecuta `scripts/smoke.py` como máximo una vez por minuto.

Admin `admin@demo.local`, operador `operator@demo.local`, contraseñas de `.env`. El seed solo se ejecuta si Development y Demo:Enabled=true; cambiar passwords después de crear DB no actualiza usuarios existentes. Panel de simulación (opcional, solo pruebas): con `DEMO_SUPERADMIN_PASSWORD` y `SIMULATION_ENABLED=true` se crea `super@demo.local` (rol SuperAdmin: ve lo mismo que un admin) y se habilitan las rutas `/api/v1/sim/*`. Sin esas variables el usuario no existe y las rutas responden 404. Si la base ya existe, el usuario se crea al reiniciar la API (la migración también se aplica); el seed nunca sobrescribe contraseñas existentes.
El escenario `low-fuel` hace que el vehículo 1 circule con poco combustible, así que su autonomía queda por debajo de 60 minutos desde la primera lectura.

## Desarrollo local

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
dotnet restore apps/api/Simon.Fleet.sln
dotnet test apps/api/Simon.Fleet.sln
```

Si falla Corepack, instala la versión de pnpm especificada en package.json mediante npm. El lockfile está commiteado; actualízalo con `pnpm install` solo al cambiar dependencias. Para frontend local usa `pnpm --filter @simon/web dev` y mantén API/DB en contenedores (`docker compose up -d postgres api`). No levantes simultáneamente web Docker y web local en 3000.

Para API local, detén el contenedor API, inicia postgres y exporta las variables:

```bash
set -a; source .env; set +a
export ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:8080
export ConnectionStrings__Fleet="Host=localhost;Database=$POSTGRES_DB;Username=$POSTGRES_USER;Password=$POSTGRES_PASSWORD"
export Security__JwtSecret="$JWT_SECRET" Security__DeviceKey="$DEVICE_API_KEY"
export Demo__Enabled=true Demo__AdminPassword="$DEMO_ADMIN_PASSWORD" Demo__OperatorPassword="$DEMO_OPERATOR_PASSWORD"
dotnet run --project apps/api/src/Simon.Fleet.Api
```

## Simulación y smoke

```bash
SCENARIO=duplicate docker compose --profile demo up --build simulator
# Escenarios: normal, low-fuel, refuel, duplicate, disconnected, out-of-order, recovery, invalid
python3 scripts/smoke.py
```

El simulador mueve la flota por una red de avenidas de Bogotá con geometría real de calles (precalculada una vez desde datos de OpenStreetMap, sin servicio de rutas en ejecución): cada vehículo elige un destino, viaja por el camino más corto, espera unos ticks y encadena el siguiente viaje. Cada lectura queda en PostgreSQL, así que `GET /api/v1/vehicles/{id}/telemetry?from=&to=&limit=` devuelve el trazado (lat/lon en orden cronológico, hasta 500 puntos) para dibujar la ruta de un vehículo. Velocidad, consumo (litros) y temperatura (°C) coherentes entre sí, y la misma `SEED` repite el mismo recorrido. Cada mensaje se compara con la respuesta esperada de la API; si alguna difiere imprime `INESPERADO` y termina con código 1.

| Escenario | Qué hace el vehículo 1 | Respuesta esperada |
|---|---|---|
| `normal` | Circula sin incidencias | `accepted`, sin alertas |
| `low-fuel` | Circula sin parar con 6 L | `accepted` + alerta creada y actualizada |
| `refuel` | Igual que `low-fuel` y recarga a 55 L en el tick 8 | La alerta se resuelve |
| `duplicate` | Reenvía cada lectura con el mismo `eventId` | 2.º envío `duplicate` |
| `disconnected` | Deja de reportar tras el tick 2 | El dashboard lo marca como dato obsoleto |
| `out-of-order` | Cada 4 ticks envía una lectura de hace 20 min | `late`: se guarda en el histórico y no mueve el estado |
| `recovery` | Pierde conexión (ticks 4–9), guarda las lecturas y las reenvía en orden | Todas `accepted` |
| `invalid` | Cada 3 ticks envía una lectura inválida | `400` |

Variables opcionales: `VEHICLES` (por defecto 8, los de la demo), `INTERVAL_SECONDS` (3), `SEED` (42), `MAX_TICKS` (0 = sin fin) y `MOTION_SCALE` (8; mayor a 1 solo acelera el desplazamiento en el mapa, no la velocidad ni el consumo reportados). Sin Docker: `SCENARIO=recovery MAX_TICKS=20 DEVICE_API_KEY=... dotnet run --project apps/simulator`.

El smoke inserta telemetría demo y modifica la base de datos; no correr contra producción. Detén el simulador antes del smoke para evitar carreras en las lecturas. Utiliza base de datos limpia si quieres verificar predicción y alerta de forma determinista.

## Mobile (Android)

Con la pila Docker arriba y el teléfono en la misma red Wi-Fi. Las pantallas se ven con Expo Go (SDK 58); las notificaciones push requieren un development build (ver más abajo):

```bash
cp apps/mobile/.env.example apps/mobile/.env   # EXPO_PUBLIC_API_URL=http://<IP-LAN-del-equipo>:8080
pnpm --filter @simon/mobile start               # expo start --go; escanea el QR con Expo Go
```

El equipo debe permitir los puertos 8080 (API) y 8081 (Metro) en su firewall. Emulador Android: `http://10.0.2.2:8080`. El mapa usa Leaflet con teselas de OpenStreetMap dentro de una WebView (necesita red; sin ella no se ven las teselas). La sesión se guarda en SecureStore y la caché (snapshot e históricos, caducidad de 24 h) en SQLite; ambas se borran al cerrar sesión o cambiar de usuario. HTTP en claro solo es aceptable en desarrollo local. El push remoto en Android necesita un development build (Expo Go no lo soporta desde SDK 53). Solo se ha probado Android.

### Preparar push remoto Android

El backend usa Expo Push Service; Firebase aporta las credenciales FCM v1 que Expo necesita para enviar a Android.

1. En Firebase Console, registra una aplicación Android con el package exacto `com.demo.simonfleet` (igual a `apps/mobile/app.json`) y descarga `google-services.json` en `apps/mobile/` (git lo ignora). Contiene configuración pública de la app; no uses aquí la clave privada de la cuenta de servicio. `app.config.js` lo toma de la variable `GOOGLE_SERVICES_JSON` en EAS Build y, en local, del archivo. Súbelo a EAS una vez, porque EAS no sube archivos ignorados por git:

```bash
cd apps/mobile
npx eas-cli env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility sensitive --environment development
```
2. En Firebase Console, abre **Project settings → Service accounts** y genera una clave JSON de cuenta de servicio para FCM v1. Desde `apps/mobile`, carga esa clave en EAS con `npx eas-cli credentials` → Android → Google Service Account → FCM V1. Mantén esa clave fuera del repositorio y no la compartas por chat.
3. En `apps/mobile`, ejecuta `npx eas-cli init` e inicia sesión con tu cuenta Expo. Esto crea/vincula el proyecto EAS y escribe `extra.eas.projectId` en `app.json`.
4. Crea el APK de desarrollo y arranca Metro:

```bash
cd apps/mobile
npx eas-cli build --platform android --profile development
pnpm --filter @simon/mobile start:dev-client
```

5. En `.env`, pon `PUSH_ENABLED=true` y reinicia la API (`docker compose up --build -d api`). El token Expo access es opcional (`EXPO_PUSH_ACCESS_TOKEN`); si configuras uno, consérvalo solo en `.env`/secret manager. Inicia sesión en el build con Admin o SuperAdmin y activa push desde el menú de cuenta. El operador no puede registrarse ni recibe avisos.

Prueba con la app en segundo plano: crea una alerta nueva (por ejemplo, escenario `low-fuel` del simulador), verifica que llegue el aviso con el tipo de evento y la placa, ábrelo y confirma que la app actualice el snapshot. Desactiva push/cierra sesión y comprueba que el registro se revoque. El proveedor no garantiza entrega; un envío aceptado no equivale a recepción.

## Detener / reiniciar

`docker compose --profile demo down` conserva los datos. `docker compose --profile demo down -v` **borra la base de datos local**; usar únicamente para reiniciar una demo descartable. Revisar puertos 3000, 8080 y 5432 si hay conflicto.

## Validación

```bash
pnpm typecheck && pnpm test && pnpm build
dotnet test apps/api/Simon.Fleet.sln
# E2E web: ver docs/TESTING.md (requiere LOGIN_RATE_LIMIT alto)
python3 scripts/smoke.py
```

Resultados y alcance de cada nivel: [docs/TESTING.md](docs/TESTING.md).

## Migraciones

Las migraciones EF viven en `apps/api/src/Simon.Fleet.Infrastructure/Persistence/Migrations` y se aplican con `Database.MigrateAsync()` al arrancar solo en Development con `Demo:Enabled=true` (el seed demo es idempotente y no sobrescribe usuarios). Herramienta local `dotnet-ef` en `.config/dotnet-tools.json`:

```bash
dotnet tool restore
dotnet ef migrations add <Nombre> --project apps/api/src/Simon.Fleet.Infrastructure --output-dir Persistence/Migrations
```

Una base creada antes con `EnsureCreated` no tiene historial de migraciones y el arranque fallará con "relation already exists": recréala. Solo en demo: `docker compose down -v` (borra el volumen `pgdata`). No lo hagas con datos que importen.
