# Sistema de Fiado — Minisúper El Puente

Aplicación web para llevar el control del crédito informal ("fiado") en una pulpería familiar en Costa Rica, reemplazando el cuaderno de anotaciones en papel por un sistema digital simple, sincronizado en tiempo real y con trazabilidad por persona.

## El problema que resuelve

En una pulpería de barrio, llevar el fiado en papel dificulta auditar quién anotó cada compra o pago, controlar límites de crédito por cliente, cuadrar caja al final del día y dar seguimiento a cuentas con atraso. Este sistema digitaliza el flujo manteniendo la rapidez operativa del mostrador e incorpora control de límites, perfiles con PIN, reportes, impresión térmica de 80 mm, etiquetas de estante y notificaciones automáticas opcionales.

## Funcionalidades principales

- **Clientes y estados reversibles:** alta con nombre, teléfono, correo, límite de crédito editable (₡50,000 por defecto) y preferencias independientes de notificación (WhatsApp / correo). Sin borrado físico: estados **Eliminado** (solo con saldo 0, restaurable) y **Suspendido** (bloquea compras nuevas pero permite pagos y búsqueda).
- **Ventas esporádicas:** registro en un paso para clientes no habituales; solo admite pagos hasta saldar y se cierra automáticamente al llegar a saldo cero.
- **Compras a crédito y pagos divididos:** cargos y pagos divisibles entre efectivo, tarjeta y SINPE dentro de la misma transacción.
- **Límite de crédito con margen del 5%:** alerta informativa entre el límite y `límite + 5%`; bloqueo estricto por encima del margen.
- **Trazabilidad con perfiles por PIN:** inicio de sesión único de la tienda en Firebase Auth + perfiles internos (nombre y PIN de 4 dígitos) con cierre automático de perfil tras 5 minutos de inactividad.
- **Resumen del día y estadísticas:** cuadre de caja diario por método de pago, rankings de cuentas con deuda, resumen semanal de las últimas 8 semanas (lunes a domingo en hora de Costa Rica) y métricas individuales por cliente (incluyendo saldo mínimo de 30 días y 3 meses).
- **Impresión térmica y WhatsApp:** tiquetes de 42 columnas (impresora de 80 mm), envío directo en 1 clic del estado de cuenta completo en imagen PNG por WhatsApp (vía cola `/solicitudesEnvio` procesada por el notificador local) y respaldo manual de copiar imagen o copiar texto.
- **Etiquetas de precio:** catálogo en `/productos` con carga diferida, importación XML desde el sistema POS (doble nombre: sistema vs. público), lector de códigos de barras, cola de pendientes e impresión en formato de 71.5 mm.
- **Notificaciones automáticas ([`notificaciones-fiado/`](./notificaciones-fiado/README.md)):** servicio Node.js independiente ejecutado en la PC local del súper bajo PM2 que envía recibos puntuales (texto plano) y recordatorios semanales en imagen PNG por WhatsApp (Baileys 7 + `@napi-rs/canvas`) y correo SMTP.

## Stack tecnológico

| Componente | Capa | Tecnología |
|---|---|---|
| Aplicación web (raíz) | Frontend | React 18, Vite 5, CSS puro |
| Aplicación web (raíz) | Base de datos y Auth | Firebase Realtime Database + Firebase Authentication |
| Aplicación web (raíz) | Hosting | Vercel (despliegue automático desde `main`) |
| Servicio local (`notificaciones-fiado/`) | Runtime y mensajería | Node.js 20+, Firebase Admin SDK, Baileys 7 (WhatsApp Web), Nodemailer (SMTP) |
| Gobernanza | CI/CD | GitHub Actions (validación de documentación y build de Vite) |

## Arquitectura

```text
+-----------------------------------+          +------------------------------------+
|  React 18 + Vite (SPA en Vercel)  |          |  notificaciones-fiado/ (PC Local)  |
|  - Gestión de fiado y etiquetas   |          |  - Node.js + PM2                   |
|  - Impresión térmica 80mm / XML   |          |  - Baileys 7 + Nodemailer (SMTP)   |
+-----------------+-----------------+          +-----------------+------------------+
                  |                                              |
                  | Firebase JS SDK (auth != null)               | Firebase Admin SDK
                  v                                              v
        +-----------------------------------------------------------------+
        |          Firebase Realtime Database + Authentication            |
        |   /clientes  /transacciones  /perfiles  /productos  /config...  |
        +-----------------------------------------------------------------+
```

## Requisitos previos e inicio rápido

- **Node.js 18+** (recomendado **Node.js 20+ LTS**, requerido si también ejecutás `notificaciones-fiado/`).
- Un proyecto de Firebase con **Authentication** (correo/contraseña) y **Realtime Database** activos.

```bash
git clone https://github.com/<tu-usuario>/pulperia-fiado.git
cd pulperia-fiado
npm install
cp .env.example .env
# Completá las variables VITE_FIREBASE_* en .env
npm run dev
```

Comandos principales de la SPA:

- `npm run dev` — servidor de desarrollo con Vite.
- `npm run build` — compilación de producción en `dist/`.
- `npm run preview` — vista previa local del bundle compilado.

Para el detalle completo de configuración (incluyendo el servicio local `notificaciones-fiado/`), consultá [docs/local-development.md](./docs/local-development.md).

## Variables de entorno

### Aplicación web (`.env` en la raíz)

| Variable | Propósito | Ejemplo ficticio |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | API Key pública del proyecto Firebase | `AIzaSyEjemploFicticio1234567890` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Dominio de Firebase Authentication | `mi-proyecto.firebaseapp.com` |
| `VITE_FIREBASE_DATABASE_URL` | URL de Firebase Realtime Database | `https://mi-proyecto-default-rtdb.firebaseio.com` |
| `VITE_FIREBASE_PROJECT_ID` | ID del proyecto en Firebase | `mi-proyecto` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Bucket de almacenamiento del proyecto | `mi-proyecto.appspot.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | ID numérico de mensajería | `123456789012` |
| `VITE_FIREBASE_APP_ID` | ID de la aplicación web en Firebase | `1:123456789012:web:abcdef123456` |

Las variables del servicio local (`FIREBASE_DATABASE_URL`, `FIREBASE_CREDENTIALS_PATH`, `SMTP_*`, `RECORDATORIO_*`, `NUMERO_AVISO_INICIO`) se documentan en [docs/local-development.md](./docs/local-development.md) y en [`notificaciones-fiado/.env.example`](./notificaciones-fiado/.env.example).

## CI/CD y despliegue

- **CI (GitHub Actions):** en cada `push` y `pull_request` hacia `main`, [`.github/workflows/docs-check.yml`](./.github/workflows/docs-check.yml) valida la documentación (`python3 scripts/validate-docs.py`) y verifica la compilación de la SPA (`npm ci && npm run build`).
- **Despliegue web (Vercel):** cada `push` a `main` dispara automáticamente el build y publicación en Vercel usando las variables `VITE_FIREBASE_*` configuradas en el panel de Vercel.
- **Respaldo de datos:** Firebase Realtime Database realiza copias de seguridad diarias automáticas hacia Google Cloud Storage (`pulperia-fiado-default-rtdb-backups`), configuradas desde la consola de Firebase.
- **Servicio local:** `notificaciones-fiado/` no se despliega en Vercel; corre localmente bajo PM2 en la computadora de la tienda.

## Documentación técnica

| Documento | Contenido |
|---|---|
| [Arquitectura del sistema](./docs/architecture.md) | Módulos de la SPA, servicio local, modelo de datos en Firebase RTDB e integraciones externas. |
| [Desarrollo local](./docs/local-development.md) | Setup reproducible de la SPA y de `notificaciones-fiado/`, variables de entorno y comandos disponibles. |
| [CI/CD y despliegue](./docs/ci-cd-and-deployment.md) | Ramas, Pull Requests, GitHub Actions, Vercel, respaldos de Firebase y actualización local con PM2. |
| [Decisiones de arquitectura (ADR)](./docs/architecture-decisions.md) | Registro estructurado de las decisiones técnicas clave del repositorio. |
| [Runbook y solución de problemas](./docs/runbook-and-troubleshooting.md) | Diagnóstico operativo de errores de Firebase, Vite/Vercel, impresión térmica, XML y Baileys 7. |
| [Auditoría visual y de accesibilidad (UI)](./docs/auditoria-ui.md) | Hallazgos de legibilidad, contraste, formularios y accesibilidad para el público del negocio. |
| [Notificador local (`notificaciones-fiado`)](./notificaciones-fiado/README.md) | Manual operativo de instalación en Windows, PM2, SMTP y reinicio de sesión de WhatsApp. |
