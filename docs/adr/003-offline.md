# ADR 003-offline

Estado: aceptada.

## Decisión

Caché local por usuario y rol con caducidad de 24 h, último snapshot e históricos en web (`localStorage`, ver trade-off frente a IndexedDB en DESIGN.md), service worker con precache del shell, snapshot SQLite en mobile. Recuperar vía REST y señalar datos obsoletos. No prometer teselas offline.

## Consecuencias

Ver DESIGN.md para trade-offs.
