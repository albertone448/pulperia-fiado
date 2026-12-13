---
title: CI/CD y despliegue
slug: ci-cd-and-deployment
description: Flujo de ramas, validaciones automatizadas en GitHub Actions, despliegue continuo en Vercel y actualización operativa del servicio local.
---

# CI/CD y despliegue

El proyecto combina despliegue continuo automatizado para la aplicación web en **Vercel** con validación automatizada en **GitHub Actions**, mientras que el servicio `notificaciones-fiado/` se despliega y actualiza manualmente en la computadora local de la tienda.

## Estrategia de ramas y Pull Requests

- Rama de producción: `main`. Todo cambio en `main` dispara automáticamente el despliegue a producción en Vercel. Nunca se hace commit, push ni merge directo a `main`.
- Rama de trabajo y pruebas: `testing`. Todo el desarrollo y las pruebas locales se realizan sobre `testing`.
- Paso a producción: solo después de aprobar los cambios en local desde `testing`, se abre un Pull Request de `testing` hacia `main` usando la plantilla [`.github/pull_request_template.md`](../.github/pull_request_template.md).
- Mensajes de commit claros en español agrupados por tipo de cambio (por ejemplo: `UI: ...`, `CI: ...`, `docs: ...`, `fix: ...`).

## Pipeline de CI (GitHub Actions)

El workflow [`.github/workflows/docs-check.yml`](../.github/workflows/docs-check.yml) se ejecuta automáticamente en cada `push` a `testing` y en cada `pull_request` dirigido a `main`.

### Etapas y validaciones obligatorias

1. **Validación Documentation-as-Code (`docs-check`):**
   - Ejecuta `python3 scripts/validate-docs.py`.
   - Verifica que todos los archivos en `docs/*.md` tengan frontmatter YAML válido (`title`, `slug` en formato kebab-case y `description`), exactamente un encabezado principal `# `, y que todos los enlaces relativos en `README.md` y `docs/*.md` apunten a archivos o directorios existentes en el repositorio.
2. **Verificación de compilación de la SPA (`build-check`):**
   - Instala dependencias con `npm ci` en Node.js 20.
   - Ejecuta `npm run build` para garantizar que Vite compile sin errores de sintaxis ni importaciones rotas.

> **Nota:** `notificaciones-fiado/` no se compila ni se despliega desde CI; sus dependencias (`package.json` y `package-lock.json`) se versionan en Git únicamente como respaldo y referencia de instalación local.

## Despliegue a producción

### 1. Aplicación web (Vercel)

- **Plataforma:** Vercel (plan Hobby), conectado directamente al repositorio de GitHub.
- **Disparador:** cada `push` a `main` ejecuta `npm run build` y publica el directorio `dist/`.
- **Variables de entorno:** las 7 variables `VITE_FIREBASE_*` (ver [Desarrollo local](./local-development.md)) deben configurarse en el panel **Project Settings -> Environment Variables** de Vercel. Al ser variables `VITE_*`, se inyectan en tiempo de compilación; cambiar una variable en Vercel requiere volver a desplegar (*Redeploy*).

### 2. Base de datos y respaldos (Firebase)

- **Servicio:** Firebase Realtime Database + Firebase Authentication (plan Spark).
- **Reglas de seguridad:** se administran desde la consola de Firebase (`".read": "auth != null"`, `".write": "auth != null"`).
- **Respaldos automáticos:** copia de seguridad diaria habilitada desde la consola de Firebase (Realtime Database -> Copias de seguridad), exportando datos y reglas a Google Cloud Storage (`pulperia-fiado-default-rtdb-backups`).

### 3. Servicio local de notificaciones (`notificaciones-fiado/`)

- **Entorno:** computadora local del minisúper (Windows) con Node.js 20+ y **PM2**.
- **Despliegue:** no pasa por Vercel ni por GitHub Actions. Cuando se actualiza `notificaciones-fiado/`, se detiene el proceso con `pm2 stop notificaciones-fiado`, se copian los archivos actualizados sin borrar `.env`, `firebase-credenciales.json` ni `auth_info/`, se corre `npm install` y se reinicia bajo PM2.
- Consultá el procedimiento completo paso a paso en [`notificaciones-fiado/README.md`](../notificaciones-fiado/README.md).

## Documentación relacionada

- [Arquitectura del sistema](./architecture.md)
- [Desarrollo local](./local-development.md)
- [Runbook y solución de problemas](./runbook-and-troubleshooting.md)
