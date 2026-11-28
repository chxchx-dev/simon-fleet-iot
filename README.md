# Simon Fleet IoT


## Inicio rápido

```bash
cp .env.example .env
# Cambia las credenciales locales si no estás en un entorno aislado.
docker compose up --build -d postgres api web
docker compose --profile demo up --build simulator
```

- Web: http://localhost:3000
- API: http://localhost:8080/health
- Admin: `admin@demo.local` / valor de `DEMO_ADMIN_PASSWORD`.
- Operador: `operator@demo.local` / valor de `DEMO_OPERATOR_PASSWORD`.
- Los valores de `.env.example` son públicos y exclusivos de demostración local. No exponer la instalación a Internet.

## Repositorio

```text
apps/api/       .NET 10, Domain / Application / Infrastructure / Api
apps/web/       Next.js, mapa, históricos y caché
apps/mobile/    Expo, listado, alertas y caché SQLite
apps/simulator/ Generador C# de telemetría
packages/       Contratos, cliente REST y cliente SignalR
infra/docker/   Imágenes de contenedor
scripts/        Smoke test de API
docs/          Plan, ADR, aceptación y video
```

## Lee primero

- [DESIGN.md](DESIGN.md): arquitectura y decisiones.
- [SETUP.md](SETUP.md): entorno y comandos.
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md): evidencias verificables.

