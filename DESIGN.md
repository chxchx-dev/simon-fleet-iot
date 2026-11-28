# Diseño técnico

## Contexto y alcance

Monitoreo IoT de flota: autenticación JWT manual, ingesta de GPS/combustible/temperatura (más velocidad para históricos), predicción de autonomía, persistencia PostgreSQL, WebSockets, mapa e históricos, alertas solo admin, caché offline y privacidad de IDs. Mobile opcional con push y sincronización.

## Arquitectura

```mermaid
flowchart LR
 S[Simulador C#] -->|POST telemetry + key| A[ASP.NET Core API]
 A --> U[Application contracts / use cases]
 U --> D[Domain: fuel prediction]
 A --> I[Infrastructure: EF + crypto]
 I --> P[(PostgreSQL)]
 A -->|REST + SignalR WS| W[Next.js]
 A -->|REST + SignalR WS| M[Expo React Native]
 W --> C[(localStorage / SW)]
 M --> Q[(SQLite / SecureStore)]
```

Monolito organizado por capacidades y capas, no módulos físicamente aislados. La implementación usa Minimal APIs, DI, Strategy para predicción, puerto IFleetStore y adaptador EF, SignalR para eventos. Actualmente la transacción y coordinación de ingesta viven en el adaptador; se separará la orquestación si aporta testabilidad. No hay CQRS completo ni bus distribuido.

## Persistencia

Vehicle 1:N TelemetryRecord y FuelAlert; User independiente. PK del evento = UUID idempotente. Índice compuesto por vehicleId y recordedAt; índice único parcial para una alerta activa. Seed demo con 8 vehículos y 2 usuarios. La última lectura se obtiene por fecha; no hay tabla de proyección, porque 8 vehículos no justifican aún una segunda escritura. Consultas N+1 en snapshot son deuda de rendimiento. El esquema se gestiona con migraciones EF (`InitialCreate`) y configuración explícita por entidad (`IEntityTypeConfiguration`): longitudes máximas, `timestamptz`, índices únicos (serial, placa, email), un índice único parcial para la alerta activa y check constraints (latitud/longitud, velocidad y combustible >= 0, capacidad > 0, rol permitido, email en minúsculas). Las migraciones se aplican al arrancar solo en Development/Demo; en otros entornos deben ejecutarse como paso de despliegue.

## Predicción

Dos lecturas cronológicas consecutivas; consumo = diferencia litros / horas; autonomía = litros actuales / consumo * 60. Si no hay consumo significativo, hay recarga, gap >1 h o no hay historial, retorna null. Alerta si 0 <= autonomía <60; activa se actualiza, se resuelve a >=65 min o recarga >1 L. No se trata como ML ni como una predicción clínica/seguridad certificada. Pendiente suavizado de múltiples muestras y pruebas de ruido. Un timestamp tardío se guarda para histórico pero no cambia la alerta. Idempotencia y exclusión mutua en una sola instancia; múltiples instancias requieren bloqueo transaccional o manejo de conflictos.

## Autenticación y seguridad

HS256 manual con HMACSHA256, Base64URL canónica, firma de tiempo constante, algoritmo fijo, issuer/audience, exp/nbf/iat y roles permitidos. PBKDF2 SHA256 con salt. Token de una hora, sin refresh. El handler convierte claims a principal ASP.NET. Secreto por entorno; demo key compartida entre dispositivos para simplificar, no equivale a autenticación individual. `ManualJwt.Validate` devuelve principal y expiración (`JwtValidation`), por lo que el handler no vuelve a decodificar el payload. Rate limit nativo de ASP.NET en `/auth/login`: ventana fija por IP, 5/min (`RateLimit:LoginPerMinute`), 429; tras un proxy hay que restaurar la IP con forwarded headers. El login ejecuta siempre una verificación PBKDF2 (hash dummy si el usuario no existe) para no revelar emails válidos por tiempo. No hay límite por dispositivo en `/telemetry` (el deviceId llega en el cuerpo, la clave es compartida). Pendiente: secretos aleatorios por despliegue, restringir registro de URLs (token WS puede viajar en query), TLS en despliegue real y rotación. No presentar esto como implementación JWT auditada para producción. La sesión web reside en sessionStorage (riesgo XSS, alternativa BFF con cookie HttpOnly y protección CSRF); en móvil SecureStore. Datos locales de monitorización no están cifrados por la aplicación.

Admin ve ID completo y alertas; Operator recibe ID enmascarado y lista de alertas vacía; ruta de alertas devuelve 403. Los WS envían únicamente ID público de vehículo e invalidación. El cliente vuelve a consultar un snapshot autorizado. Esto evita fugas en broadcast a cambio de más consultas. En producción limitar frecuencia, usar payload específico de rol y revocar permisos en conexiones activas.

## Offline

Web: localStorage por usuario/rol para snapshot e histórico. Service Worker inicial guarda HTML estático y assets Next visitados; no intercepta API, no promete mapa offline completo. Mobile SQLite KV para snapshot y SecureStore para sesión. Ambos hacen sync REST en arranque, reconexión WS y polling cada 5 s; la API es fuente de verdad. Estado visible y fecha del servidor. Caché no constituye autorización permanente: pendiente política de expiración offline, concurrencia de logout/escrituras y prueba de fuga al cambiar usuario. No hay cola de mutaciones porque el dashboard inicial es de lectura. No se ha demostrado recarga offline de todos los chunks dinámicos; debe comprobarse y corregirse.

## Tiempo real y push

SignalR fuerza WebSockets en clientes; reconexión con reintentos y polling como red de recuperación. Eventos después de SaveChanges; si publicación falla el snapshot posterior recupera estado. No hay entrega durable de mensajes. Push real pendiente: registrar token bajo usuario admin, adaptador Expo, revocación y deduplicación; validar con dispositivo físico y credenciales. No inventar envío exitoso.

## Trade-offs

| Decisión | Beneficio | Coste |
|---|---|---|
| Monorepo pnpm + .NET solution | Contratos compartidos, un CI | Toolchains distintas |
| PostgreSQL estándar | Integridad y entorno reproducible | Sin optimización time-series |
| REST + WS invalidación | Privacidad y simplicidad | Consultas extra |
| Expo Android primero | Rapidez | Push requiere dev build y configuración |
| CSS sencillo / UI por feature | Menos dependencias iniciales | Refinamiento y componentes pendientes |
| Predicción determinística | Explicable y testeable | Ruido, falta de histórico |

Las versiones de dependencias son punto de partida, están congeladas en el lockfile. OpenAPI generado, Tailwind/shadcn, TanStack Query y Zustand se aplazan hasta justificar necesidad; no son requisitos del enunciado. No hay despliegue productivo ni HA en la implementación.
