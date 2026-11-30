# Matriz de aceptación

| ID | Pasos | Resultado esperado | Evidencia |
|---|---|---|---|
| R01 | Login correcto, incorrecto, token modificado y expirado | 200 o 401 según caso | xUnit + curl |
| R02/R04 | POST válido, duplicado, inválido; reiniciar API | Datos persisten; duplicado no crea fila; inválido 400 | smoke + DB |
| R03 | 10 L → 8 L en 10 min; límite 60; recarga | 40 min, alerta solo <60, resolución | xUnit + UI |
| R05 | Abrir dashboard; enviar eventos; cortar WS y recuperar | Actualización en vivo; reconciliación | DevTools WS |
| R06/R07 | Seleccionar vehículo mientras simulador corre | Marcador cambia, gráficos de velocidad y combustible | captura |
| R08/R10 | Login operador tras admin; revisar REST, WS y almacenamiento | 403 alertas; IDs enmascarados; sin datos admin | Network + storage |
| R09 | Abrir histórico, apagar red, recargar web, reconectar | Datos guardados y fecha; recupera snapshot; mapa limitado | Playwright + video |
| R11 | Clonar repositorio limpio, seguir SETUP | Arranque reproducible, decisiones y límites explícitos | terminal |
| R12 | dotnet test; pnpm typecheck; pnpm build | Verde, resultados registrados | CI |
| R13 | Cronometrar video y verificar repo público sin secretos | <=5 min, envío antes del plazo | enlace |
| R14 | Dev build Android, offline, push con app en background | Datos/sincronización; aviso push solo a Admin/SuperAdmin al crear alerta o accidente, con tipo y placa y sin serial, coordenadas ni lecturas; tap abre el vehículo y vuelve a consultar REST; operador sin registro; desactivar/logout revoca token. Envío best-effort, sin garantía de entrega | dispositivo + API |

No marcar como aprobado sin evidencia. Ejecutar pruebas de vencimiento de token offline y cierre de sesión durante sincronización. No confundir polling con WebSocket; capturar conexión y eventos WS.
