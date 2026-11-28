# ADR 004-prediction

Estado: aceptada; pendiente de validación con datos reales.

## Decisión

Estimación determinística de autonomía con una ventana corta de lecturas, no ML.

1. Ventana: hasta 10 lecturas (la actual incluida) con `recordedAt` dentro de los 15 minutos previos a la lectura actual, en orden estrictamente creciente de tiempo.
2. Recarga: la ventana se corta en la última subida de combustible mayor a 1 L entre lecturas consecutivas; solo se usan lecturas posteriores. Subidas menores se tratan como ruido del sensor.
3. Consumo (L/h) = pendiente negada de la regresión lineal por mínimos cuadrados de litros contra tiempo (horas) en el segmento. Con dos puntos equivale a (primera - última) / tiempo.
4. Autonomía (min) = litros actuales / consumo * 60.
5. Devuelve `null` (sin estimación) si hay menos de 2 lecturas en el segmento, timestamps repetidos o fuera de orden, consumo <= 0 (combustible estable o en aumento), caída total del segmento <= 0,001 L, o valores no finitos/negativos.

Ciclo de alerta (`AlertPolicy`, histéresis): se crea con autonomía en [0, 60) min; se actualiza mientras siga < 60; entre 60 y 65 una alerta activa no cambia; se resuelve con autonomía >= 65 min o recarga (> 1 L sobre la lectura más reciente). Sin estimación se conserva el estado. Una lectura con `recordedAt` menor o igual a la más reciente almacenada (dato tardío) se guarda para el histórico pero no recalcula ni cambia alertas.

## Consecuencias

- Mejor: la regresión suaviza el ruido de sensor frente a usar solo las dos últimas lecturas; probado con ventana ruidosa.
- Coste: reacciona con retardo a cambios bruscos de consumo (promedia hasta 15 min); con pocas lecturas por ventana (dispositivos que reportan cada >15 min) nunca hay estimación, por lo que no se generan alertas. Los parámetros son constantes en `FuelPrediction`; si se ajustan, actualizar este ADR y las pruebas.
- Consumo en reposo o con motor apagado no se distingue de consumo cero (devuelve `null`).
- No es una predicción certificada ni de seguridad.

Ver DESIGN.md (Predicción).
