# Estrategia de pruebas

Este documento distingue lo que existe hoy de lo pendiente. No se listan pruebas inexistentes como hechas.

## Niveles

| Nivel | Alcance | Herramienta | Estado (2026-11-28) |
|---|---|---|---|
| Unitarias dominio/seguridad | Predicción de combustible, umbral de alerta, enmascarado de ID, JWT manual (válido/expirado/manipulado), hash de contraseña | xUnit (`apps/api/tests/Simon.Fleet.UnitTests`) | Existe: 175 pruebas unitarias pasan: `Domain/FuelPredictionTests`, `Domain/AlertPolicyTests`, `Application/TelemetryIngestionServiceTests` (dobles en memoria, sin EF: alerta nueva/no en 60-65/actualización/resolución por >=65 y por recarga/duplicado/desconocido/inválido/combustible > capacidad/dato tardío), `Application/FleetQueryServiceTests` (privacidad por rol, límites de histórico), `Application/PrivacyTests`, `Security/*`, `Simulator/SimulatorTests` (red vial de Bogotá, camino más corto, viajes encadenados dentro de la ciudad, determinismo por semilla, consumo coherente, cada escenario y que los mensajes válidos pasen la validación de la API) |
| Unitarias JWT negativas ampliadas | `alg` none/HS512/RS256, `typ`, header con campos extra, firma/payload alterados, iss/aud, exp/nbf/iat, vida >1 h, rol, sub, segmentos, base64url no canónico, >4096, secreto distinto, claims duplicados | xUnit (`Security/ManualJwtTests`) | Existe, incluida en las 159 unitarias |
| Rate limit login | 429 tras superar el límite por IP, otros endpoints no afectados | xUnit + `WebApplicationFactory` sin DB (`apps/api/tests/Simon.Fleet.IntegrationTests`) | Existe: 2 pruebas pasan; |
| SignalR (hub) | 401 sin token/malformado/manipulado/expirado, cierre al expirar el token, operador sin `AlertsChanged`, admin con `AlertsChanged`, payload solo `vehicleId`, publicación tras persistir, fallo de publicación no rompe la ingesta, token nunca en logs, CORS del hub | xUnit + `WebApplicationFactory` + cliente SignalR (solo en el proyecto de tests), puerto de ingesta en memoria (`Hubs/FleetHubTests`) | Existe: 13 pruebas pasan |
| Integración API + PostgreSQL real | Login admin/operador/incorrecto, snapshot enmascarado y sin alertas para operador, `/alerts` 401/403/200, ingesta persistida y recuperada tras reiniciar el host, duplicado sin fila nueva, inválido 400, JSON malformado 400, dispositivo desconocido 404, clave de dispositivo incorrecta/ausente 401, 10 L a 8 L en 10 min crea alerta de ~40 min, lectura tardía solo guarda histórico, recarga resuelve la alerta, 20 ingestas simultáneas (mismo evento: 1 fila; eventos distintos: 20 filas), histórico `from`/`to`/`limit` y validaciones, `/health`, migración y datos demo | xUnit + `WebApplicationFactory` + Testcontainers.PostgreSql (`postgres:17-alpine`), una base de datos nueva por prueba (`Postgres/*`), `[Trait("Category","Integration")]` | Existe: 20 pruebas pasan (2026-11-28) |
| Smoke | Salud, auth, roles, enmascarado, ingesta, duplicado (200), alerta, histórico (limit/from/to, 400/404), dato tardío, dispositivo desconocido, combustible inválido y clave de dispositivo incorrecta contra la pila Docker | `scripts/smoke.py` | Existe: ejecutado con éxito (ver `docs/TESTING.md`) |
| E2E web | Login correcto/incorrecto, token fuera de localStorage, vista admin vs operador (ID real, alertas, enmascarado en UI, storage y respuestas REST), `/alerts` 403 para operador y 401 sin token, limpieza de caché al logout y al cambiar de identidad, recarga sin red desde el service worker con datos fechados, pérdida y recuperación de conexión | Playwright (`apps/web/e2e`, Chromium) contra la pila Docker | Existe: 12 pruebas pasan (2026-11-29), incluido el panel de simulación del super administrador (accidente, y ausencia del panel para admin y operador) |
| Mobile | Lógica pura (`time`, `syncPolicy`, `follow`, `track`): vitest, 17 pruebas. Pantallas, mapa y SQLite offline | Manual documentado en dispositivo (Expo Go) | `pnpm --filter @simon/mobile test`; sin pruebas de interfaz automáticas |

## Cómo ejecutar

```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH   # si .NET está instalado en el usuario

# Todo (unitarias + SignalR/rate limit en proceso + PostgreSQL real; requiere Docker)
dotnet test apps/api/Simon.Fleet.sln

# Sin Docker: unitarias y pruebas en proceso
dotnet test apps/api/Simon.Fleet.sln --filter "Category!=Integration"

# Solo integración con PostgreSQL real (Testcontainers arranca postgres:17-alpine)
dotnet test apps/api/Simon.Fleet.sln --filter "Category=Integration"

# Una prueba concreta
dotnet test apps/api/Simon.Fleet.sln --filter "FullyQualifiedName~DuplicateEventSentConcurrentlyYieldsOneRow"

# Alternativa sin Testcontainers: servidor PostgreSQL existente (la cuenta necesita CREATEDB)
TEST_POSTGRES_CONNECTION="Host=localhost;Port=5432;Username=postgres;Password=..." dotnet test apps/api/Simon.Fleet.sln --filter "Category=Integration"

# Frontend: tipos y build
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build

# E2E web (pila levantada; el límite de login se sube solo para esta corrida)
cp .env.example .env
LOGIN_RATE_LIMIT=100 docker compose up --build -d postgres api web
pnpm --filter @simon/web exec playwright install chromium
set -a; . ./.env; set +a
pnpm --filter @simon/web test:e2e

# Smoke (DB limpia, simulador detenido)
cp .env.example .env
docker compose up --build -d postgres api web
python3 scripts/smoke.py
docker compose --profile demo down
```

## Criterios

- Un resultado solo se registra como PASSED con salida real de la herramienta; si la herramienta no está disponible, el estado es BLOQUEADO.
- Las pruebas de integración usan PostgreSQL real, no proveedor en memoria, para validar restricciones únicas e idempotencia.
- Las pruebas de privacidad verifican que operadores nunca reciban ID real ni alertas en REST/WS/caché.
- CI (`.github/workflows/ci.yml`) ejecuta `dotnet test` en dos pasos (`Category!=Integration` y `Category=Integration`, este último con Testcontainers sobre el Docker del runner) y `pnpm typecheck/build`; el job `e2e` levanta la pila con Docker Compose y ejecuta Playwright (el smoke se ejecuta aparte, con el límite de login por defecto).
- El E2E necesita `LOGIN_RATE_LIMIT` alto porque cada prueba inicia sesión y el límite por defecto es 5 por minuto por IP; el límite en sí lo cubren las pruebas de integración. El valor por defecto de `compose.yaml` sigue siendo 5.
- Los jobs fijan `ubuntu-24.04` en lugar de `ubuntu-latest`: Playwright 1.54 no soporta Ubuntu 26.04 (`playwright install --with-deps` falla). Al subir Playwright se puede volver a `ubuntu-latest`.
