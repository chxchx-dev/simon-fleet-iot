# Estrategia de pruebas

Este documento distingue lo que existe hoy de lo pendiente. No se listan pruebas inexistentes como hechas.

## Niveles

| Nivel | Alcance | Herramienta | Estado (2026-11-28) |
|---|---|---|---|
| Unitarias dominio/seguridad | Predicción de combustible, umbral de alerta, enmascarado de ID, JWT manual (válido/expirado/manipulado), hash de contraseña | xUnit (`apps/api/tests/Simon.Fleet.UnitTests`) | Existe: 146 pruebas unitarias pasan: `Domain/FuelPredictionTests`, `Domain/AlertPolicyTests`, `Application/TelemetryIngestionServiceTests` (dobles en memoria, sin EF: alerta nueva/no en 60-65/actualización/resolución por >=65 y por recarga/duplicado/desconocido/inválido/combustible > capacidad/dato tardío), `Application/FleetQueryServiceTests` (privacidad por rol, límites de histórico), `Application/PrivacyTests`, `Security/*` |
| Unitarias JWT negativas ampliadas | `alg` none/HS512/RS256, `typ`, header con campos extra, firma/payload alterados, iss/aud, exp/nbf/iat, vida >1 h, rol, sub, segmentos, base64url no canónico, >4096, secreto distinto, claims duplicados | xUnit (`Security/ManualJwtTests`) | Existe, incluida en las 146 unitarias |
| Rate limit login | 429 tras superar el límite por IP, otros endpoints no afectados | xUnit + `WebApplicationFactory` sin DB (`apps/api/tests/Simon.Fleet.IntegrationTests`) | Existe: 2 pruebas pasan |
| SignalR (hub) | 401 sin token/malformado/manipulado/expirado, cierre al expirar el token, operador sin `AlertsChanged`, admin con `AlertsChanged`, payload solo `vehicleId`, publicación tras persistir, fallo de publicación no rompe la ingesta, token nunca en logs, CORS del hub | xUnit + `WebApplicationFactory` + cliente SignalR (solo en el proyecto de tests), puerto de ingesta en memoria (`Hubs/FleetHubTests`) | Existe: 13 pruebas pasan |
| Integración API + PostgreSQL real | Login, roles 401/403, ingesta, idempotencia, datos tardíos, alertas, SignalR sin datos privados | xUnit + `WebApplicationFactory` + PostgreSQL real (Testcontainers o servicio de Compose) | Pendiente |
| Smoke | Salud, auth, roles, enmascarado, ingesta, duplicado (200), alerta, histórico (limit/from/to, 400/404), dato tardío, dispositivo desconocido, combustible inválido y clave de dispositivo incorrecta contra la pila Docker | `scripts/smoke.py` | Existe: ejecutado con éxito (ver `docs/TESTING.md`) |
| E2E web | Login, vista admin vs operador (enmascarado), recarga offline con datos fechados, reconexión, limpieza de caché al logout | Playwright | Pendiente |
| Mobile | Listado y SQLite offline | Manual documentado en dispositivo/emulador | Pendiente; sin automatización prevista |

## Cómo ejecutar

```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH   # si .NET está instalado en el usuario

# Unitarias
dotnet test apps/api/Simon.Fleet.sln

# Frontend: tipos y build
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build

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
- CI (`.github/workflows/ci.yml`) ejecuta hoy `dotnet test` y `pnpm typecheck/build`; el smoke y Playwright se añadirán cuando existan.
