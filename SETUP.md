# Ejecución local

## Requisitos

Docker Engine + Compose v2; Git; Node >=22 (`.nvmrc`) + Corepack/pnpm 10; .NET SDK 10.0.x (`global.json`; sin sudo: `dotnet-install.sh --channel 10.0` en `$HOME/.dotnet` y exportar `DOTNET_ROOT` y `PATH`); Python 3 para smoke. Para Android: Android Studio/SDK/JDK compatible con Expo SDK 54, emulador o dispositivo. No instalar todo si solo se desea ejecutar web con Docker.

```bash
cp .env.example .env
# Ajusta los valores si es necesario. No uses valores demo en Internet.
docker compose config --quiet
docker compose up --build -d postgres api web
docker compose logs -f api
```

Cuando `/health` responda 200, abre http://localhost:3000. Inicia el simulador en otra terminal:

```bash
docker compose --profile demo up --build simulator
```

El login admite 5 intentos por minuto y por IP (429 después; configurable con `RateLimit__LoginPerMinute`): ejecuta `scripts/smoke.py` como máximo una vez por minuto.

Admin `admin@demo.local`, operador `operator@demo.local`, contraseñas de `.env`. El seed solo se ejecuta si Development y Demo:Enabled=true; cambiar passwords después de crear DB no actualiza usuarios existentes. El escenario `low-fuel` genera consumo artificial en segundos para la demostración.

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
# Escenarios: low-fuel, normal, duplicate, refuel, disconnected
python3 scripts/smoke.py
```

El smoke inserta telemetría demo y modifica la base de datos; no correr contra producción. Detén el simulador antes del smoke para evitar carreras en las lecturas. Utiliza base de datos limpia si quieres verificar predicción y alerta de forma determinista.

## Mobile Android

```bash
cp apps/mobile/.env.example apps/mobile/.env
pnpm --filter @simon/mobile exec expo install --check
pnpm --filter @simon/mobile android
pnpm --filter @simon/mobile start
```

Emulador Android: API `http://10.0.2.2:8080`. Dispositivo físico: IP LAN del equipo anfitrión, misma red y firewall; para HTTP local puede ser necesario habilitar cleartext solo en dev build o usar túnel HTTPS. No distribuir builds con HTTP abierto. Mapas nativos y push aún no están implementados. No prometemos compatibilidad iOS sin probarla.

## Detener / reiniciar

`docker compose --profile demo down` conserva los datos. `docker compose --profile demo down -v` **borra la base de datos local**; usar únicamente para reiniciar una demo descartable. Revisar puertos 3000, 8080 y 5432 si hay conflicto.

## Validación


## Migraciones

Las migraciones EF viven en `apps/api/src/Simon.Fleet.Infrastructure/Persistence/Migrations` y se aplican con `Database.MigrateAsync()` al arrancar solo en Development con `Demo:Enabled=true` (el seed demo es idempotente y no sobrescribe usuarios). Herramienta local `dotnet-ef` en `.config/dotnet-tools.json`:

```bash
dotnet tool restore
dotnet ef migrations add <Nombre> --project apps/api/src/Simon.Fleet.Infrastructure --output-dir Persistence/Migrations
```

Una base creada antes con `EnsureCreated` no tiene historial de migraciones y el arranque fallará con "relation already exists": recréala. Solo en demo: `docker compose down -v` (borra el volumen `pgdata`). No lo hagas con datos que importen.
