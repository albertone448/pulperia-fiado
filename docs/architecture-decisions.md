---
title: Decisiones de arquitectura (ADR)
slug: architecture-decisions
description: Registro de decisiones técnicas clave detectadas en el diseño de Pulpería Fiado y su servicio local de notificaciones.
---

# Decisiones de arquitectura (ADR)

Este documento registra las decisiones técnicas fundamentales presentes en el repositorio, siguiendo el formato *Architecture Decision Record* (contexto, decisión y consecuencias).

## ADR-001: Arquitectura serverless con React + Vite y Firebase Realtime Database

- **Estado:** Aceptada
- **Contexto:** Una pulpería familiar requiere un sistema de fiado confiable, sincronizado en tiempo real entre dispositivos y con costo operativo cero, sin administrar servidores ni APIs propias.
- **Decisión:** Construir una SPA en React 18 + Vite (desplegada en Vercel) conectada directamente a Firebase Realtime Database y Firebase Authentication mediante el SDK cliente.
- **Consecuencias:**
  - Elimina el mantenimiento de un backend propio y permite actualizaciones instantáneas vía `onValue`.
  - Toda la lógica de negocio (cálculo de deudas, validación de límite y agregaciones estadísticas) se ejecuta en el cliente (`src/utils/`), lo que implica descargar los nodos `/clientes` y `/transacciones` completos al iniciar sesión.

## ADR-002: Cuenta única en Firebase Auth combinada con perfiles internos por PIN

- **Estado:** Aceptada
- **Contexto:** Varios miembros de la familia/tienda operan desde el mismo dispositivo o mostrador, pero administrar cuentas individuales de correo y contraseñas en Firebase Auth añade fricción innecesaria al flujo de caja.
- **Decisión:** Usar una única cuenta compartida en Firebase Authentication (`auth != null` en reglas RTDB) y resolver la trazabilidad interna mediante perfiles almacenados en `/perfiles` (nombre + PIN de 4 dígitos) con cierre automático de perfil tras 5 minutos de inactividad (`MINUTOS_INACTIVIDAD = 5` en `src/App.jsx`).
- **Consecuencias:**
  - Cambio rápido de operador en caja sin cerrar la sesión de Firebase.
  - La auditoría de quién creó o editó cada transacción vive a nivel de aplicación (`perfilId`, `perfilNombre`), no en reglas de seguridad por usuario en Firebase.

## ADR-003: Servicio de notificaciones desacoplado ejecutado localmente

- **Estado:** Aceptada
- **Contexto:** Enviar avisos por WhatsApp sin pagar la API oficial de WhatsApp Business requiere mantener una sesión persistente de WhatsApp Web (Baileys), algo incompatible con funciones serverless efímeras como las de Vercel.
- **Decisión:** Separar el notificador en un proyecto Node.js independiente (`notificaciones-fiado/`) que corre en la PC local de la tienda bajo PM2, autenticado con `firebase-admin` y desacoplado por completo del código de la SPA.
- **Consecuencias:**
  - La aplicación web sigue siendo 100% serverless y operativa aunque la PC local esté apagada.
  - Si la PC local se apaga, los avisos de transacciones ocurridas en ese lapso no se envían retroactivamente (el listener empieza con `startAt(Date.now())`), mientras que el recordatorio semanal sí se ejecuta una única vez al reconectar si el ciclo ya venció.

## ADR-004: Migración a Baileys 7 con carga dinámica ESM y protección de reconexión

- **Estado:** Aceptada
- **Contexto:** La línea 6.7 de `@whiskeysockets/baileys` dejó de recibir actualizaciones, presentaba errores `bad-request` (400) al enviar a ciertos números y fallos `405` por versión desactualizada de WhatsApp Web. Además, Baileys 7 se distribuye únicamente como ESM mientras `notificaciones-fiado/` usa CommonJS.
- **Decisión:** Actualizar a `@whiskeysockets/baileys` `^7.2.0` cargándolo con `await import('@whiskeysockets/baileys')`, consultar la versión vigente con `fetchLatestBaileysVersion()` al iniciar el socket y aplicar una espera de `5000 ms` (`ESPERA_RECONEXION_MS`) antes de reintentar conexiones cerradas.
- **Consecuencias:**
  - Evita rechazos de protocolo por versión obsoleta de WhatsApp Web y previene picos de memoria en bucles de reconexión.
  - Requiere Node.js 20+ en la máquina local y conectividad hacia `raw.githubusercontent.com` para consultar la versión más reciente.

## ADR-005: Borrado lógico de clientes, estados diferenciados y margen del 5% en límites

- **Estado:** Aceptada
- **Contexto:** Perder el historial financiero de un cliente compromete la auditoría del negocio; además, existen clientes inactivos temporalmente, compradores esporádicos de una sola vez y compras que superan ligeramente el límite pactado.
- **Decisión:**
  - Nunca eliminar físicamente clientes: usar banderas `inactivo` (solo con saldo 0), `suspendido` (bloquea nuevas compras pero permite pagos y excluye del ranking principal) y `esporadico` (transacción única con cierre automático al quedar en saldo `<= 0`).
  - Aplicar un margen de tolerancia del 5% (`MARGEN_LIMITE = 0.05` en `src/utils/deudas.js`): sobre el límite se alerta pero se permite guardar; sobre `límite * 1.05` se bloquea.
- **Consecuencias:**
  - Trazabilidad completa y reversible sin ensuciar la lista principal ni distorsionar las estadísticas de cobranza.

## ADR-006: Catálogo de productos con doble nombre, llave determinista y carga diferida

- **Estado:** Aceptada
- **Contexto:** La pestaña **Etiquetas** importa miles de productos desde el XML del sistema POS, donde los nombres internos de factura suelen ser abreviados y poco claros para los clientes en estante.
- **Decisión:** Guardar los productos en `/productos` descargándolos solo al abrir la pestaña (`Etiquetas.jsx`), usar la llave determinista `s{Id}` para productos del POS (evitando duplicados si cambian nombre o código de barras), separar `nombre` (sistema) de `nombrePublico` (impreso en etiqueta) y escribir importaciones en lotes de 800 entradas (`partirEscrituras`).
- **Consecuencias:**
  - No penaliza el tiempo de carga inicial de la pantalla de fiado.
  - Las importaciones posteriores actualizan precios y códigos sin sobrescribir el `nombrePublico` editado manualmente por la tienda.

## Documentación relacionada

- [Arquitectura del sistema](./architecture.md)
- [CI/CD y despliegue](./ci-cd-and-deployment.md)
- [Runbook y solución de problemas](./runbook-and-troubleshooting.md)
