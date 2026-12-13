---
title: Runbook y solución de problemas
slug: runbook-and-troubleshooting
description: Guía operativa para diagnosticar y resolver incidentes reales en la SPA (Firebase, Vite, Vercel, impresión, XML) y en el servicio local notificaciones-fiado.
---

# Runbook y solución de problemas

Guía de diagnóstico rápido para los fallos reales más frecuentes tanto en la aplicación web como en el servicio local de notificaciones.

## 1. Aplicación web (React + Vite + Firebase + Vercel)

### Pantalla en blanco o error de inicialización de Firebase al arrancar

- **Síntoma:** La aplicación no carga o la consola del navegador muestra errores como `Firebase: Error (auth/invalid-api-key)` o `FIREBASE FATAL ERROR: Can't determine Firebase Database URL`.
- **Causa probable:** Faltan variables `VITE_FIREBASE_*` en `.env` (local) o en **Environment Variables** de Vercel, o se modificaron sin regenerar el build.
- **Resolución:**
  1. Verificá que existan las 7 variables listadas en [`.env.example`](../.env.example).
  2. En local, reiniciá `npm run dev` tras editar `.env`.
  3. En Vercel, confirmá que estén habilitadas para el entorno *Production* y ejecutá un **Redeploy** (Vite incrusta `VITE_*` en build time).

### Error `PERMISSION_DENIED` al leer o escribir datos

- **Síntoma:** La consola muestra `permission_denied` en nodos `/clientes`, `/transacciones`, `/perfiles` o `/productos`.
- **Causa probable:** La sesión de Firebase Auth expiró o las reglas de Realtime Database no coinciden con el esquema esperado.
- **Resolución:**
  1. Cerrá sesión desde el selector de perfiles y volvé a iniciar sesión con el correo y contraseña de la tienda.
  2. Verificá en la consola de Firebase que las reglas de Realtime Database permitan `".read": "auth != null"` y `".write": "auth != null"`.

### Fallo de build en local o Vercel (`npm run build`)

- **Síntoma:** El pipeline de CI o el despliegue en Vercel falla durante `vite build`.
- **Resolución:**
  1. Reproducí localmente con `npm ci && npm run build`.
  2. Verificá la versión de Node.js (18+ para la SPA, 20 en CI).
  3. Revisá errores de importación con sensibilidad a mayúsculas/minúsculas (Linux en CI/Vercel distingue mayúsculas, Windows/macOS no siempre).

### Error al importar XML de productos en Etiquetas

- **Síntoma:** La interfaz muestra `"El archivo no es un XML válido"` o `"No se encontraron productos en el archivo"`.
- **Causa probable:** El archivo subido está truncado/corrupto o no contiene nodos `<PosItem xsi:type="Product">` con `<Id>`, `<Name>` (mínimo 2 caracteres) y `<Price>` mayor a 0.
- **Resolución:**
  1. Exportá nuevamente el catálogo completo desde el sistema de ventas.
  2. Confirmá que los productos tengan precio mayor a 0; los de precio 0 o sin nombre se omiten automáticamente según `parsearXmlProductos` en `src/utils/productos.js`.

### Etiquetas o tiquetes salen cortados o desalineados en la impresora térmica

- **Síntoma:** El texto del tiquete o la etiqueta de 71.5 mm se recorta o se encoge.
- **Resolución:**
  1. En el diálogo de impresión del navegador, seleccioná la impresora térmica de 80 mm (área imprimible de 72 mm).
  2. Configurá **Escala: 100%** y **Márgenes: Ninguno** (sin encabezados ni pies de página).

## 2. Servicio local de notificaciones (`notificaciones-fiado/`)

Todos los comandos de diagnóstico se ejecutan en la computadora del súper (desde `cmd`):

```bash
pm2 status
pm2 logs notificaciones-fiado --lines 40 --nostream
```

### Error al iniciar: falta `firebase-credenciales.json` o `FIREBASE_DATABASE_URL`

- **Síntoma:** El proceso cae al arrancar con `Cannot find module '.../firebase-credenciales.json'` o error de inicialización de `firebase-admin`.
- **Resolución:**
  1. Verificá que exista `notificaciones-fiado/.env` con `FIREBASE_DATABASE_URL` y `FIREBASE_CREDENTIALS_PATH`.
  2. Confirmá que el archivo JSON de cuenta de servicio esté presente en la ruta configurada.

### Bucle `"Se cerró la conexión con WhatsApp (código 405)"` y nunca sale el QR

- **Síntoma:** Los logs repiten cada 5 segundos el cierre de conexión con código `405`.
- **Causa:** WhatsApp rechazó la versión de WhatsApp Web negociada. Al iniciar, Baileys consulta la versión actual en `raw.githubusercontent.com` vía `fetchLatestBaileysVersion()`.
- **Resolución:**
  1. Verificá conectividad a internet y que antivirus/firewall no bloqueen `raw.githubusercontent.com`.
  2. Si el código en el log es `408`, revisá estabilidad de red o DNS en la PC local.

### Sesión cerrada desde el teléfono (`DisconnectReason.loggedOut`)

- **Síntoma:** El log indica `La sesión se cerró desde el teléfono (logout)`. El proceso no reconecta automáticamente.
- **Resolución:**
  1. `pm2 stop notificaciones-fiado`
  2. Entrá a la carpeta del servicio y borrá `auth_info` (`rmdir /s /q auth_info` en Windows).
  3. Ejecutá `npm start` manualmente y escaneá el QR desde WhatsApp -> Dispositivos vinculados.
  4. Al ver `Conectado a WhatsApp correctamente.`, presioná `Ctrl + C` y reiniciá con `pm2 restart notificaciones-fiado && pm2 save`.

### Envíos de WhatsApp fallan con `bad-request (código 400)` pero el correo sí sale

- **Síntoma:** El log muestra `No se pudo enviar el WhatsApp a [nombre]: bad-request (código 400)`.
- **Resolución:**
  1. Verificá que esté instalada la versión 7 de Baileys: `npm ls @whiskeysockets/baileys` (debe ser `7.x`).
  2. Si ya está en `7.x`, reiniciá la sesión borrando `auth_info` y volviendo a vincular el dispositivo.

### Los correos no se envían

- **Síntoma:** El log indica que el cliente tiene correo activado pero SMTP no está configurado, o muestra un error de autenticación SMTP.
- **Resolución:**
  1. Verificá `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS` en `notificaciones-fiado/.env`.
  2. Para Gmail, usá una **Contraseña de aplicación** (con verificación en 2 pasos activada), no la contraseña normal de la cuenta.
  3. Reiniciá con `pm2 restart notificaciones-fiado` tras editar `.env`.

### El recordatorio semanal no se envió o quiero verificar su estado

- **Diagnóstico:** Revisá en Firebase Realtime Database el nodo `/configuracion/recordatorioSemanal/ultimoEnviado`. Contiene la fecha (`YYYY-MM-DD`) del último ciclo semanal enviado.
- **Comportamiento esperado:** El servicio revisa al conectar a WhatsApp y luego cada hora. Si la PC estuvo apagada a la hora programada (por defecto sábado 4:00 a.m.), lo enviará una sola vez al volver a conectar.

## 3. Fallos en el validador de documentación (CI)

- **Síntoma:** El job `docs-check` falla en GitHub Actions.
- **Resolución:** Ejecutá `python3 scripts/validate-docs.py` localmente. El script imprime el archivo exacto y el motivo (frontmatter incompleto, `slug` con mayúsculas/espacios, falta de `# `, más de un `# `, o enlace relativo roto).

## Documentación relacionada

- [Arquitectura del sistema](./architecture.md)
- [Desarrollo local](./local-development.md)
- [CI/CD y despliegue](./ci-cd-and-deployment.md)
- [Guía completa del notificador](../notificaciones-fiado/README.md)
