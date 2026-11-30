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
 W --> C[(localStorage + SW)]
 M --> Q[(SQLite / SecureStore)]
```

Monolito organizado por capacidades y capas, no módulos físicamente aislados. Minimal APIs, DI, Strategy para predicción, SignalR para eventos. Application contiene los casos de uso (`TelemetryIngestionService`, `FleetQueryService`) y puertos específicos (`IIngestionGateway`/`IIngestionTransaction`, `IFleetQueries`, `IUserStore`) implementados en Infrastructure con EF; la regla de alertas vive en Domain (`AlertPolicy`) y los casos de uso se prueban con dobles en memoria sin EF. No hay CQRS completo ni bus distribuido.

## Persistencia

Vehicle 1:N TelemetryRecord y FuelAlert; User independiente. PK del evento = UUID idempotente. Índice compuesto por vehicleId y recordedAt; índice único parcial para una alerta activa. Seed demo con 8 vehículos y 2 usuarios. La última lectura se obtiene por fecha; no hay tabla de proyección, porque 8 vehículos no justifican aún una segunda escritura. El esquema se gestiona con migraciones EF (`InitialCreate`) y configuración explícita por entidad (`IEntityTypeConfiguration`): longitudes máximas, `timestamptz`, índices únicos (serial, placa, email), un índice único parcial para la alerta activa y check constraints (latitud/longitud, velocidad y combustible >= 0, capacidad > 0, rol permitido, email en minúsculas). Las migraciones se aplican al arrancar solo en Development/Demo; en otros entornos deben ejecutarse como paso de despliegue.

## Predicción

Ventana corta (ADR 004): hasta 10 lecturas dentro de 15 min, cortada en la última recarga (subida > 1 L). Consumo (L/h) = pendiente negada de la regresión lineal litros-tiempo; autonomía (min) = litros actuales / consumo * 60. Devuelve null sin datos suficientes, con consumo <= 0, timestamps repetidos/desordenados o valores no finitos. Alerta (`AlertPolicy`): se crea con 0 <= autonomía < 60, se actualiza mientras siga < 60, se mantiene entre 60 y 65 (histéresis) y se resuelve a >= 65 min o por recarga > 1 L. Sin estimación se conserva el estado. Un timestamp tardío (<= al más reciente) se guarda para histórico pero no recalcula ni cambia la alerta. No es ML ni una predicción certificada. Trade-off: promediar hasta 15 min reduce el ruido pero retrasa la reacción a cambios bruscos; dispositivos que reportan con más de 15 min de separación no producen estimación.

Idempotencia y exclusión mutua: el caso de uso (`TelemetryIngestionService`, Application) corre dentro de una transacción por vehículo con `pg_advisory_xact_lock`, válida también con varias instancias; la PK = eventId es la última defensa. Duplicado: 200 con `status: "duplicate"` (el reintento del dispositivo es idempotente y exitoso; un 409 haría que los dispositivos traten el reintento como error). Inválido 400, dispositivo desconocido 404, clave de dispositivo incorrecta 401.

## API de lectura y contratos

DTOs en Application, nunca entidades: `TelemetryDto` (`speedKmh`, `fuelLiters`, `temperatureCelsius`, UTC), `VehicleDto`, `AlertDto` (`autonomyMinutes`), `SnapshotDto`. El payload de ingesta del dispositivo conserva `speed` y `temperature` (protocolo de dispositivo). Snapshot en una sola consulta (subconsulta correlacionada por vehículo, sin N+1); `/alerts` consulta solo alertas activas (solo Admin). Histórico `GET /vehicles/{id}/telemetry?from&to&limit`: `limit` 1..500 (200 por defecto), `from <= to`, respuesta cronológica con las `limit` lecturas más recientes del rango; 400 si es inválido y 404 si el vehículo no existe.

## Autenticación y seguridad

HS256 manual con HMACSHA256, Base64URL canónica, firma de tiempo constante, algoritmo fijo, issuer/audience, exp/nbf/iat y roles permitidos. PBKDF2 SHA256 con salt. Token de una hora, sin refresh. El handler convierte claims a principal ASP.NET. Secreto por entorno; demo key compartida entre dispositivos para simplificar, no equivale a autenticación individual. `ManualJwt.Validate` devuelve principal y expiración (`JwtValidation`), por lo que el handler no vuelve a decodificar el payload. Rate limit nativo de ASP.NET en `/auth/login`: ventana fija por IP, 5/min (`RateLimit:LoginPerMinute`), 429; tras un proxy hay que restaurar la IP con forwarded headers. El login ejecuta siempre una verificación PBKDF2 (hash dummy si el usuario no existe) para no revelar emails válidos por tiempo. No hay límite por dispositivo en `/telemetry` (el deviceId llega en el cuerpo, la clave es compartida). Para un despliegue real se requieren secretos aleatorios por entorno, TLS, rotación y no registrar URLs (el token del WebSocket viaja en la query). La implementación JWT no ha sido auditada. La sesión web reside en sessionStorage (riesgo XSS, alternativa BFF con cookie HttpOnly y protección CSRF); en móvil SecureStore. Datos locales de monitorización no están cifrados por la aplicación.

Admin ve ID completo y alertas; Operator recibe ID enmascarado y lista de alertas vacía; ruta de alertas devuelve 403. Los WS envían únicamente ID público de vehículo e invalidación. El cliente vuelve a consultar un snapshot autorizado. Esto evita fugas en broadcast a cambio de más consultas. En producción limitar frecuencia, usar payload específico de rol y revocar permisos en conexiones activas.

## Offline

**Web.** El snapshot y el histórico por vehículo se guardan en `localStorage` con clave por usuario y rol (prefijo `simon:`), con fecha de guardado y caducidad de 24 h (`NEXT_PUBLIC_CACHE_MAX_AGE_HOURS`); al superarla el dato se descarta. La caché guarda respuestas ya autorizadas (el operador solo almacena IDs enmascarados y ninguna alerta) y se borra al cerrar sesión y al cambiar de identidad. El token vive en `sessionStorage`, nunca en `localStorage`. Si la cuota se llena se expulsan las entradas más antiguas. La UI distingue "En vivo", "Sin conexión · datos guardados" y vehículos obsoletos (sin lectura en 60 s) y muestra "Última sincronización" en UTC; al recargar sin red muestra "Mostrando datos guardados.".

El service worker (`simon-shell-v2`) precachea el HTML y los assets de Next. Como los chunks dinámicos (p. ej. el mapa) no aparecen en el HTML, la página informa al worker de los assets ya cargados (`cache-assets`) para que una recarga sin red los encuentre. El worker no intercepta la API: los datos salen de la caché de la aplicación.

**localStorage frente a IndexedDB.** Se eligió `localStorage` porque el volumen es pequeño (8 vehículos, históricos de hasta 500 lecturas por vehículo consultado), la lectura síncrona simplifica el arranque offline y la caducidad/limpieza por prefijo es trivial. Coste: cuota de ~5 MB, API síncrona que bloquea el hilo con datos grandes y legible por cualquier XSS. Si la flota o los históricos crecieran, el paso natural es IndexedDB tras la misma interfaz (`offlineCache.ts`).

**Límites conocidos.** El mapa base necesita red: sin conexión se ven los marcadores sobre fondo vacío y la UI lo avisa. La caducidad usa el reloj del equipo (cubre un reloj atrasado, no uno adelantado). No hay cola de mutaciones (el dashboard es de lectura) ni outbox. La caché no es autorización permanente: cualquier dato servido offline ya fue autorizado para ese usuario y caduca.

**Mobile.** SQLite (almacén clave-valor) para snapshot e históricos con la misma caducidad, y SecureStore para la sesión y el token Expo; mismo modelo de sincronización por REST en arranque, reconexión y polling. La API es la fuente de verdad en ambas plataformas. La lógica pura (fechas, política de sincronización, seguimiento y trazado) está cubierta con vitest; pantallas y mapa se probaron en Android. El push remoto requiere un EAS development build.

## Interfaz y experiencia

Web y mobile comparten identidad visual: barra azul marino con el logo, tema claro por defecto y oscuro opcional, indicadores de resumen (flota, reportando, obsoletos, alertas) y estados siempre con texto o icono, nunca solo color. La lista se ordena por urgencia y la búsqueda es solo por placa. "Conductor" se interpreta como vehículo: el modelo no tiene conductores.

**Sincronización.** Un aviso WebSocket no consulta de inmediato: espera 1,5 s y hace una sola petición, de modo que una ráfaga de lecturas produce una consulta. Con el WebSocket conectado el sondeo de seguridad corre cada 30 s; sin él, cada 5 s. No se consulta con la pestaña o la app oculta; al volver se pone al día. El indicador "Sincronizando" solo aparece con el botón manual; las actualizaciones automáticas son silenciosas. Coste: un dato puede tardar hasta ~1,5 s más en verse, a cambio de bastante menos tráfico (la suite E2E pasó de 2,2 min a unos 30 s).

**Mapa sin trazado.** No se dibuja el recorrido del vehículo: el mapa muestra solo la última posición conocida de cada uno y el histórico se consulta en las gráficas. El mapa no persigue al vehículo: el seguimiento de cámara es opcional (botón "Seguir", desactivado por defecto) y se pausa si el usuario mueve el mapa. Al seleccionar, el mapa queda visible arriba (~40 % de la pantalla) y la ficha debajo.

**Simulador.** Los vehículos recorren calles reales de Bogotá. La geometría se obtuvo una vez del servicio público de rutas OSRM y está fija en el código (`BogotaRoadData.cs`): el simulador es determinista y no depende de ningún servicio en ejecución. El consumo es físico (1,2 L/h en reposo + 0,18 L/h por km/h) y un tanque vacío detiene el vehículo hasta que se recarga. `MOTION_SCALE` (por defecto 8) acelera solo el recorrido sobre el mapa para la demostración; velocidad y combustible siguen siendo físicos.

## Panel de simulación (solo pruebas)

- Rol `SuperAdmin`: mismos permisos de lectura que Admin más el panel. Las rutas `POST /api/v1/sim/vehicles/{id}/{low-fuel|set-fuel|refuel|accident|accident/clear}` solo se registran con `Simulation:Enabled=true` (por defecto falso: en producción responden 404) y exigen ese rol; el usuario solo se crea si hay `Demo:SuperAdminPassword` (seed de desarrollo).
- Los escenarios no escriben estado a mano: emiten lecturas por el mismo caso de uso de ingestión que un dispositivo (validación, idempotencia, predicción, ciclo de la alerta). Combustible bajo = consumo constante que da la autonomía pedida (5–55 min); recargar = tanque al 90 %; fijar litros (`set-fuel?liters=N`, 0 a la capacidad del tanque) = tanque en un valor exacto; accidente = lectura a 0 km/h más un incidente abierto. Mientras el incidente siga abierto, la ingesta rechaza las lecturas de ese vehículo con 409 `vehicle-halted` y no persiste nada; al resolverlo retoma.
- `Incident` es una entidad aparte de `FuelAlert` (una activa por vehículo y tipo). Como las alertas, es solo para admin: el snapshot de operador no lo incluye. Tras persistir se publica la invalidación `TelemetryUpdated` a todos y `AlertsChanged` a admins; los clientes vuelven a pedir el snapshot.
- Límite: las lecturas simuladas llevan marca de tiempo actual o futura (≤ 5 min), así que con el simulador de dispositivos activo sus lecturas pueden quedar como tardías hasta que pase ese margen.

## Tiempo real y push

SignalR fuerza WebSockets en clientes; reconexión con reintentos y polling como red de recuperación. Hub `/hubs/fleet` (solo servidor a cliente, mensajes entrantes limitados a 1 KB) exige JWT manual; el navegador envía `access_token` en query solo en esa ruta (el header `Authorization` tiene prioridad). Token ausente, inválido, manipulado o expirado: 401 en negociación/handshake. `CloseOnAuthenticationExpiration` cierra la conexión cuando expira el token (probado con reloj desplazado). Los admins entran al grupo `admins`. Eventos solo de invalidación con `{ vehicleId }`: `TelemetryUpdated` a todos los conectados y `AlertsChanged` solo al grupo `admins`; nunca serial ni datos de alerta (el cliente vuelve a pedir por REST y el backend reautoriza). `FleetNotifier` publica después del commit de la transacción de ingesta; duplicados e inválidos no publican; si publicar falla se registra un warning y la ingesta responde 200. No hay entrega durable (sin outbox): un cliente desconectado pierde eventos y se reconcilia con el snapshot REST al reconectar y por polling. Logging: la categoría `Microsoft.AspNetCore.Hosting.Diagnostics` se fija en Warning porque a nivel Information imprime la URL completa (incluido `?access_token=`); una prueba verifica que ni el token ni `access_token` aparecen en ningún log (con trazas a nivel Trace). Riesgo residual: un proxy inverso o balanceador delante de la API puede registrar la query; debe configurarse para redactarla. CORS: `AllowCredentials` con un único origen configurado (`Cors:Origin`); el preflight de `/hubs/fleet/negotiate` solo se concede a ese origen (probado).

Push Android usa Expo Push Service (FCM v1 es el transporte del dispositivo). Solo Admin y SuperAdmin pueden registrar su Expo push token; el token identifica una instalación, se guarda bajo un único usuario y se puede revocar al desactivar push, cerrar sesión o cambiar a operador. La API envía el aviso solo después de persistir, al crear una alerta de combustible o un accidente. El título indica el tipo de evento y la placa del vehículo; `data` lleva solo `type`, `kind` y `vehicleId`, sin serial, coordenadas ni lecturas. La placa viaja por Expo y FCM, que es el coste de un aviso informativo. Al tocarlo, la app abre el vehículo y vuelve a consultar el snapshot REST con su sesión vigente. Expo acepta el envío de forma best-effort: no hay outbox ni recibos persistidos y no se garantiza entrega. Push queda deshabilitado por defecto (`PUSH_ENABLED=false`). Requiere un EAS development build y credenciales FCM v1 cargadas en EAS.

## Trade-offs

| Decisión | Beneficio | Coste |
|---|---|---|
| Monorepo pnpm + .NET solution | Contratos compartidos, un CI | Toolchains distintas |
| PostgreSQL estándar | Integridad y entorno reproducible | Sin optimización time-series |
| REST + WS invalidación | Privacidad y simplicidad | Consultas extra |
| Expo Android primero | Rapidez | Push requiere dev build y configuración FCM v1 en EAS |
| CSS sencillo / UI por feature | Pocas dependencias | Sin librería de componentes |
| Predicción determinística | Explicable y testeable | Ruido, falta de histórico |

Las versiones de dependencias están congeladas en el lockfile. No se usan OpenAPI generado, Tailwind/shadcn, TanStack Query ni Zustand. No incluye despliegue productivo ni alta disponibilidad.
