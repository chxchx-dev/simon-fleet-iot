# Simon Fleet IoT

Sistema de monitoreo IoT para flotas vehiculares: ingesta de telemetría (GPS, combustible, temperatura y velocidad), predicción de autonomía de combustible con alerta cuando quedan menos de 60 minutos, actualización en tiempo real por WebSocket y dashboard web con mapa, históricos y soporte offline.

## Características

- **API .NET 10** con capas Domain ← Application ← Infrastructure/API, PostgreSQL (EF Core con migraciones) y SignalR.
- **Autenticación JWT manual** (HS256 con primitivas criptográficas de .NET, sin librerías JWT), roles `Admin` y `Operator` y límite de intentos en el login.
- **Privacidad**: los operadores ven el ID de dispositivo enmascarado (`DEV-****-XC54`) y no reciben alertas por REST, WebSocket ni caché.
- **Alertas predictivas** solo para administradores, con ventana de lecturas, histéresis y recuperación por recarga.
- **Dashboard web** (Next.js, MapLibre, Recharts) con caché local con caducidad, recarga sin red mediante service worker y aviso de datos desactualizados.
- **Sincronización ligera**: un aviso en tiempo real espera 1,5 s antes de consultar, el sondeo es lento con el WebSocket conectado y se pausa con la pestaña oculta.
- **App móvil** (Expo, Android): mapa, históricos, caché SQLite, notificaciones push para administradores y la misma identidad visual que la web.
- **Simulador** de telemetría con escenarios reproducibles (`normal`, `low-fuel`, `refuel`, `duplicate`, `disconnected`, `out-of-order`, `recovery`, `invalid`) sobre una red de avenidas de Bogotá con geometría real de calles: cada vehículo encadena viajes A → B → C y deja su trazado en el histórico.

## Inicio rápido

```bash
cp .env.example .env   # completa los secretos vacíos (ver SETUP.md)
docker compose up --build -d postgres api web
docker compose --profile demo up --build simulator
```

- Web: http://localhost:3000
- API: http://localhost:8080/health
- Admin: `admin@demo.local` / valor de `DEMO_ADMIN_PASSWORD`.
- Operador: `operator@demo.local` / valor de `DEMO_OPERATOR_PASSWORD`.
- Super administrador (solo pruebas, opcional): `super@demo.local` / `DEMO_SUPERADMIN_PASSWORD`; abre el panel de simulación (combustible bajo, recarga, accidente) y requiere `SIMULATION_ENABLED=true`.

`.env.example` es solo una plantilla: los secretos van vacíos y se generan localmente (ejemplos en el propio archivo). `.env` no se versiona. La instalación está pensada para uso local y no debe exponerse a Internet. Guía completa en [SETUP.md](SETUP.md).

## Pruebas

```bash
dotnet test apps/api/Simon.Fleet.sln     # unitarias, SignalR, rate limit y PostgreSQL real (requiere Docker)
pnpm typecheck && pnpm build             # web, mobile y paquetes compartidos
python3 scripts/smoke.py                 # smoke contra la pila Docker
pnpm test                                # unitarias web y mobile (vitest)
pnpm --filter @simon/web test:e2e        # E2E Playwright (pila Docker arriba, ver docs/TESTING.md)
```

La estrategia, los filtros y el estado de cada nivel de pruebas están en [docs/TESTING.md](docs/TESTING.md). El CI (GitHub Actions) ejecuta las pruebas .NET, el typecheck, el build web y los E2E de Playwright en cada push y pull request.

## Estructura

```text
apps/api/        .NET 10: Domain / Application / Infrastructure / Api y pruebas
apps/web/        Next.js: mapa, históricos y caché offline
apps/mobile/     Expo (React Native)
apps/simulator/  Generador C# de telemetría
packages/        Contratos, cliente REST y cliente SignalR
infra/docker/    Imágenes de contenedor
scripts/         Smoke test de la API
docs/            Requisitos, ADR, pruebas y aceptación
```

## Documentación

- [DESIGN.md](DESIGN.md): arquitectura, decisiones y trade-offs.
- [SETUP.md](SETUP.md): entorno y comandos.
- [docs/adr/](docs/adr): decisiones de arquitectura.
- [docs/TESTING.md](docs/TESTING.md): estrategia y ejecución de pruebas.
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md): criterios de aceptación y evidencias.
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md): resumen de requisitos.
