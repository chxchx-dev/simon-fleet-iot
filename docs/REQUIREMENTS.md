# Requisitos de la prueba Simon Movilidad

Resumen de los requisitos de la Prueba Técnica Desarrollador II - Simon Movilidad.

| ID | Requisito | Prioridad |
|---|---|---|
| R01 | API REST con autenticación JWT manual sin librerías externas para validación | P0 |
| R02 | Ingesta GPS, combustible y temperatura | P0 |
| R03 | Predicción: alerta con autonomía menor que 1 hora | P0 |
| R04 | PostgreSQL o SQLite | P0 |
| R05 | WebSockets para tiempo real | P0 |
| R06 | Mapa interactivo con ubicación en vivo | P0 |
| R07 | Gráficos históricos velocidad/combustible | P0 |
| R08 | Alertas predictivas solo admin | P0 |
| R09 | Web offline con localStorage o IndexedDB | P0 |
| R10 | IDs de dispositivo enmascarados a no admins | P0 |
| R11 | DESIGN.md y SETUP.md | P0 |
| R12 | Unit tests de lógica crítica | P0 |
| R13 | Repositorio público y video <=5 min en 72 h | P0 |
| R14 | Mobile réplica del dashboard, push y sincronización offline | P1 opcional |

## Stack

| Capa | Tecnología |
|---|---|
| API | .NET 10, Minimal APIs, EF Core, SignalR |
| Base de datos | PostgreSQL 17 |
| Web | Next.js, React, MapLibre, Recharts |
| Mobile | Expo (React Native), SQLite, SecureStore |
| Simulador | C# |
| Infraestructura | Docker Compose, GitHub Actions, monorepo pnpm |
