# Monólogo de la prueba — qué se hizo y por qué

Texto para leer o hablar. Va en `.ai/`, que git ignora: no se sube. Los detalles finos están en `DESIGN.md`, `docs/adr/` y `docs/TESTING.md`.

---

## 1. Qué pide la prueba, en una frase

Un sistema de monitoreo de una flota de vehículos. Los dispositivos mandan GPS, combustible y temperatura. El backend guarda, predice cuánto le queda al vehículo y avisa en tiempo real. Una web y una app móvil lo muestran, y siguen sirviendo si se cae la red.

## 2. Arquitectura

Es un monolito .NET en capas, con la dependencia siempre hacia adentro:

`Domain ← Application ← Infrastructure / API`

- **Domain** tiene las reglas puras: la predicción de autonomía y la política de alertas. No conoce EF, HTTP ni SignalR.
- **Application** tiene los casos de uso (`TelemetryIngestionService`, `FleetQueryService`, `PushSubscriptionService`) y los puertos que Infrastructure implementa. Se prueban con dobles en memoria, sin base de datos.
- **Infrastructure** tiene EF Core y PostgreSQL, el JWT manual, el hash de contraseñas y el envío de push.
- **API** solo orquesta HTTP, autorización y SignalR. No lleva reglas de negocio.

No hay microservicios, ni Redis, ni Kafka, ni CQRS distribuido. Con 8 vehículos serían complejidad sin beneficio, y el plan los deja fuera de alcance.

## 3. Autenticación (lo que más cuidé)

La prueba exige JWT **manual**. No usé `JwtBearer` ni `JwtSecurityTokenHandler`, solo primitivas criptográficas de .NET (`ManualJwt.cs`).

**Al firmar:** HS256 con `HMACSHA256`. La cabecera es exactamente `{alg, typ}` y el cuerpo lleva `sub`, `role`, `iss`, `aud`, `iat`, `nbf` y `exp`. El token dura una hora y no hay refresh.

**Al validar**, en este orden:
1. Compruebo la firma con `CryptographicOperations.FixedTimeEquals`, en tiempo constante, **antes** de interpretar el JSON.
2. Exijo que el algoritmo sea HS256 y que la cabecera tenga solo `alg` y `typ`. Así queda cerrado el ataque clásico de `alg: none` o de cambiar de algoritmo.
3. Rechazo claims duplicados.
4. Verifico `exp`, `nbf` e `iat` contra un reloj inyectable, y que la vida del token no pase del máximo.
5. Verifico `iss`, `aud` y que el rol sea uno de los permitidos.

`Validate` devuelve el principal y la expiración (`JwtValidation`), así que el handler no decodifica el payload dos veces. El secreto sale del entorno (`JWT_SECRET`), nunca del código.

**Contraseñas:** PBKDF2-SHA256 con sal. El login hace siempre una verificación, aunque el email no exista (hash ficticio). Así el tiempo de respuesta no revela qué emails son válidos.

**Rate limit:** ventana fija por IP en `/auth/login`, 5 por minuto (`RateLimit:LoginPerMinute`), con 429 al pasarse. Usa el limitador nativo de ASP.NET.

**Pruebas negativas:** hay tests de firma alterada, algoritmo distinto, token expirado, `nbf` en el futuro, claims faltantes o duplicados y rol inválido.

**Lo que no es:** una implementación auditada para producción. Está dicho en el ADR 002 y en `DESIGN.md`, junto con lo pendiente (secretos por despliegue, TLS, rotación, token del WebSocket en la query).

## 4. Roles y privacidad

- **Admin:** ve el ID real del dispositivo y las alertas.
- **Operator:** ve el ID enmascarado (`DEV-****-XXXX`) y la lista de alertas siempre vacía. `/alerts` le responde 403.
- **SuperAdmin:** ve lo mismo que un admin y además abre el panel de simulación (combustible bajo, recarga, accidente). Solo existe con `SIMULATION_ENABLED=true`; sin eso las rutas `/sim/*` responden 404.

La regla central: **nunca viaja un ID real ni una alerta a un operador**, ni por REST, ni por WebSocket, ni en caché, ni en una notificación. Los eventos en tiempo real son solo **invalidaciones**: dicen "algo cambió". El cliente vuelve a pedir los datos y el backend vuelve a autorizar esa petición. Cuesta alguna consulta más y a cambio no hay fugas por difusión.

## 5. Ingesta y predicción

El simulador manda lecturas con una clave de dispositivo. Cada evento tiene un UUID y eso da **idempotencia**: un reintento responde 200 `duplicate`, no un error. Cada vehículo se procesa dentro de una transacción con `pg_advisory_xact_lock`, así que dos lecturas simultáneas no se pisan. Un dato **tardío** se guarda en el histórico pero no recalcula ni retrocede el estado.

La predicción no es ML. Tomo hasta 10 lecturas de los últimos 15 minutos, cortadas en la última recarga (subida de más de 1 L), y calculo el consumo con una regresión lineal. Autonomía = litros actuales ÷ consumo × 60. Si hay menos de 2 lecturas, el consumo es ≤ 0 o los tiempos están repetidos, no hay estimación y no se inventa una (ADR 004).

La alerta usa histéresis: nace por debajo de 60 min, no cambia entre 60 y 65, y se resuelve a 65 min o más, o con una recarga. Hay un índice único parcial en PostgreSQL para que exista una sola alerta activa por vehículo.

**Orden obligatorio:** primero se persiste y después se notifica. Si el aviso falla, la ingesta no se rompe (esto se vio en la prueba de push).

## 6. Base de datos

PostgreSQL con migraciones EF (no `EnsureCreated`), restricciones de verdad (check de lat/lon, velocidad y combustible ≥ 0, roles permitidos, email en minúsculas), `timestamptz` y un histórico indexado por vehículo y fecha. Todo en UTC y con unidades explícitas (litros, km/h, °C, minutos).

## 7. Tiempo real

SignalR con autenticación. Manda solo el ID público del vehículo y la invalidación. El cliente espera 1,5 s tras un aviso y hace una sola consulta, de modo que una ráfaga no produce una avalancha. Con el WebSocket conectado hay un sondeo de seguridad cada 30 s, y cada 5 s sin él. No consulta con la pestaña oculta.

## 8. Web

Next.js con mapa MapLibre, históricos con gráficas, indicadores y búsqueda por placa. La sesión va en `sessionStorage` (nunca en `localStorage`) y se borra al salir y al cambiar de usuario.

**Offline:** snapshot e históricos se guardan por usuario y rol, con fecha y caducidad de 24 h. Un service worker precachea el shell, así que recargar sin red funciona. La UI distingue "En vivo", "Sin conexión · datos guardados" y vehículos obsoletos (sin lectura en 60 s). Al volver la red se recupera sola. Límite conocido: el mapa base necesita red y sin ella se ven los marcadores sobre fondo vacío. La UI lo avisa y no prometo teselas offline.

**Notificaciones en la web:** hay una campana con contador de no leídas y un aviso emergente de 8 s cuando entra una alerta nueva o un accidente. Sale del mismo snapshot que invalida el WebSocket, y solo la ve el admin.

## 9. Mobile

Expo con mapa (WebView + Leaflet con teselas OpenStreetMap, para no depender de una clave de Google), históricos, SQLite para el modo offline, SecureStore para la sesión y reconexión automática. Push real con Firebase (FCM v1) a través del servicio de Expo.

Reglas del push: solo admin y superadmin pueden registrarse. El aviso es **genérico**, sin placa ni ID, porque es una invalidación. `Push:Enabled` viene apagado por defecto. Expo Go no sirve para push en Android desde el SDK 53, así que hace falta un *development build*.

## 10. Pruebas (cifras medidas el 2026-11-29)

| Tipo | Resultado |
|---|---|
| xUnit unitarias | 186 |
| xUnit integración con PostgreSQL | 42 |
| vitest web | 109 |
| vitest mobile | 17 |
| E2E Playwright | 12 de 12 |
| `pnpm typecheck` | verde |

Me falta ejecutar la matriz R01–R12 de `docs/ACCEPTANCE.md` con evidencia y confirmar `pnpm build` de la web en el host. Solo lo he compilado dentro de la imagen Docker.

## 11. Trade-offs que conviene decir en voz alta

- JWT manual: lo pide la prueba, y por eso va documentado como no apto para producción sin auditoría.
- `localStorage` frente a IndexedDB: con 8 vehículos es suficiente. Si crece, se cambia detrás de la misma interfaz.
- Eventos como invalidación: más consultas, cero fugas.
- Sin outbox: el push es de mejor esfuerzo. No digo "entrega garantizada" porque no la hay.
- Clave de dispositivo compartida: simplifica la demo, no es autenticación por dispositivo.

## 12. Qué no se sube

`.ai/`, `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, `ORCHESTRATION.md`, `VALIDATION.txt`, `docs/STATUS.md`, `docs/VIDEO.md`, el PDF y `.claude/`. Están en `.git/info/exclude`.
**Ojo:** `apps/mobile/google-services.json` **no** está ignorado y hoy se subiría. Decide si va o si se excluye.
