---
title: Arquitectura del sistema
slug: architecture
description: Diseño técnico de Pulpería Fiado, módulos de la SPA, servicio local de notificaciones, modelo de datos en Firebase Realtime Database e integraciones externas.
---

# Arquitectura del sistema

El sistema está compuesto por dos aplicaciones desacopladas que comparten únicamente una base de datos de **Firebase Realtime Database**:

1. **Aplicación web principal (raíz del repositorio):** SPA en React 18 + Vite desplegada en Vercel. Gestiona clientes, fiados, pagos, estadísticas, resumen diario, impresión térmica y etiquetas de precio.
2. **Servicio de notificaciones ([`notificaciones-fiado/`](../notificaciones-fiado/README.md)):** proceso independiente en Node.js que se ejecuta en local (bajo PM2) en la computadora de la tienda. Escucha nuevas transacciones con Firebase Admin SDK y envía recibos y recordatorios semanales por WhatsApp y correo SMTP.

## Diagrama de arquitectura

```text
+-----------------------------------+          +------------------------------------+
|  Navegador (Tienda / Móvil)       |          |  PC Local del Súper (PM2 / Node)   |
|  React 18 + Vite (SPA en Vercel)  |          |  notificaciones-fiado/index.js     |
|  - Firebase JS SDK (Auth + RTDB)  |          |  - Firebase Admin SDK              |
|  - Impresión térmica 80mm / XML   |          |  - Baileys 7 (WhatsApp Web)        |
+-----------------+-----------------+          |  - Nodemailer (SMTP opcional)      |
                  |                            +-----------------+------------------+
                  | HTTPS / WebSocket (auth != null)             | Service Account (Admin)
                  v                                              v
        +-----------------------------------------------------------------+
        |                    Firebase (Plan Spark)                        |
        |  - Firebase Authentication (cuenta única correo/contraseña)     |
        |  - Firebase Realtime Database:                                  |
        |      /clientes  /transacciones  /perfiles  /productos           |
        |      /configuracion/recordatorioSemanal                         |
        +---------------------------------+-------------------------------+
                                          |
                                          | Backup diario (Consola Firebase)
                                          v
                         +--------------------------------+
                         | Google Cloud Storage           |
                         | (backups RTDB + reglas)        |
                         +--------------------------------+
```

## Módulos de la aplicación web (`src/`)

La SPA no utiliza router externo ni gestor de estado global externo; `src/App.jsx` controla la sesión de Firebase, el perfil activo, el temporizador de inactividad de 5 minutos y la navegación por pestañas (`clientes`, `resumen`, `estadisticas`, `etiquetas`).

| Ruta | Responsabilidad |
|---|---|
| `src/firebase.js` | Inicializa Firebase (`app`, `db`, `auth`) desde variables `VITE_FIREBASE_*`. |
| `src/App.jsx` | Escucha `onAuthStateChanged`, se suscribe en tiempo real (`onValue`) a `/perfiles`, `/clientes` y `/transacciones`, gestiona el cierre automático de perfil a los 5 minutos sin clics ni teclas y coordina las vistas. |
| `src/components/Login.jsx` | Inicio de sesión contra Firebase Authentication (correo y contraseña compartidos de la tienda). |
| `src/components/ProfileSelector.jsx` | Selección y alta de perfiles internos (nombre + PIN de 4 dígitos) para trazabilidad operativa. |
| `src/components/ClientList.jsx` | Lista de clientes activos, clientes suspendidos (sección separada), clientes eliminados (restaurables) y alta de clientes regulares o ventas esporádicas. |
| `src/components/ClientDetail.jsx` | Ficha del cliente, saldo actual, límite de crédito editable, saldo acumulado tras cada movimiento, impresión de estado de cuenta y copia formateada para WhatsApp. |
| `src/components/NewChargeModal.jsx` | Registro de compras a crédito (`cargo`) con validación de límite y margen de tolerancia del 5%. |
| `src/components/NewPaymentModal.jsx` | Registro de pagos (`pago`) divisibles entre `efectivo`, `tarjeta` y `sinpe`. Cierra automáticamente ventas esporádicas al llegar a saldo `<= 0`. |
| `src/components/EditClientModal.jsx` | Edición de datos, preferencias de notificación (`notificarWhatsapp`, `notificarCorreo`), suspensión/reactivación y borrado lógico (solo si la deuda es 0). |
| `src/components/EditTransactionModal.jsx` | Edición y borrado de transacciones dejando trazabilidad (`editadoPor`, `editadoEn`). |
| `src/components/DailySummary.jsx` | Cuadre de caja por fecha en zona horaria `America/Costa_Rica` con totales de fiado y pagos desglosados por método. |
| `src/components/Statistics.jsx` | Rankings de clientes con deuda (tiempo sin pagar / tiempo desde último saldo en cero), bloque separado para suspendidos con deuda y resumen semanal. |
| `src/components/ResumenSemanal.jsx` | Comparativa de las últimas 8 semanas (lunes a domingo en UTC-6) entre monto fiado, pagado y diferencia, excluyendo ventas esporádicas. |
| `src/components/ClientStats.jsx` | Métricas históricas individuales por cliente, incluyendo saldo más bajo en ventanas de 30 días y 3 meses. |
| `src/components/Etiquetas.jsx` | Pestaña de etiquetas de estante; carga `/productos` bajo demanda al abrirse, permite búsqueda por nombre o lector de códigos de barras y controla cola de pendientes. |
| `src/components/HojaEtiquetas.jsx` | Renderiza la hoja de impresión térmica de 71.5 mm para etiquetas de precio. |
| `src/components/ProductoModal.jsx` | Alta, edición y eliminación manual de productos en `/productos`. |
| `src/components/ImportarProductos.jsx` | Importación masiva desde XML del sistema de ventas en tandas de hasta 800 escrituras (`partirEscrituras`). |
| `src/utils/deudas.js` | Lógica pura de cálculo de saldos, margen de límite (`MARGEN_LIMITE = 0.05`), saldos acumulados, rankings, saldo mínimo en ventanas y resumen semanal. |
| `src/utils/productos.js` | Normalización de búsqueda, parseo XML (`PosItem` con `xsi:type="Product"`), planificación diferencial de importación y formateo de unidades en etiquetas. |
| `src/utils/dateUtils.js` | Formateo de fechas y moneda (`₡`) anclado a `America/Costa_Rica` (UTC-6 sin horario de verano). |
| `src/utils/ticket.js` | Generación de tiquetes de texto de 42 columnas para impresora térmica de 80 mm y copia en bloques de código para WhatsApp. |
| `src/utils/comprobanteImagen.js` | Generación de comprobantes de estado de cuenta de cliente en una sola imagen PNG (HTML5 Canvas 2D, escala 2x, diseño adaptable de 1 a 3 columnas según cantidad de movimientos) para compartir, copiar al portapapeles o descargar hacia WhatsApp. |

## Servicio local de notificaciones (`notificaciones-fiado/`)

`notificaciones-fiado/index.js` opera de forma autónoma:

- Se autentica con `firebase-admin` usando el archivo JSON de cuenta de servicio (`FIREBASE_CREDENTIALS_PATH`).
- Carga `@whiskeysockets/baileys` v7 de forma dinámica (`await import(...)`) desde CommonJS, consulta la versión vigente de WhatsApp Web con `fetchLatestBaileysVersion()` y guarda credenciales de sesión en `./auth_info`.
- Al abrir conexión con WhatsApp (`connection === 'open'`):
  1. Registra un listener `child_added` en `/transacciones` con `.orderByChild('timestamp').startAt(Date.now())` para notificar únicamente movimientos nuevos posteriores al arranque.
  2. Ejecuta `revisarRecordatorioSemanal()` al iniciar y luego cada hora (`setInterval`), enviando un único recordatorio por ciclo semanal a clientes con deuda `> 0` y guardando la clave del ciclo en `/configuracion/recordatorioSemanal/ultimoEnviado`. Por WhatsApp genera una **imagen PNG** en memoria mediante `notificaciones-fiado/comprobanteImagen.js` (`@napi-rs/canvas`), con pausa de `2500 ms` entre clientes y respaldo automático a texto plano si falla el envío de imagen; las notificaciones individuales de compras y pagos permanecen en texto plano.
  3. Registra `escucharSolicitudesEnvio()` sobre `/solicitudesEnvio` para atender envíos bajo demanda desde la web (`Enviar por WhatsApp`): usa transacción atómica (`pendiente` -> `procesando`), expira solicitudes de más de 2 minutos (si la PC estaba apagada no las envía tarde), genera la imagen PNG del historial completo posterior al último cero y actualiza el estado a `enviado` o `error`.
  4. Envía un aviso de arranque opcional a `NUMERO_AVISO_INICIO`.
- Si la conexión de WhatsApp se cierra por un motivo distinto a `DisconnectReason.loggedOut`, espera `5000 ms` antes de reconectar para evitar bucles agresivos de memoria.

## Modelo de datos (Firebase Realtime Database)

| Nodo | Llave | Campos principales | Consumidores |
|---|---|---|---|
| `/perfiles/{id}` | `push()` | `nombre`, `pin` (4 dígitos) | SPA (`App.jsx`, `ProfileSelector.jsx`) |
| `/clientes/{id}` | `push()` | `nombre`, `telefono`, `correo`, `limite` (default `50000`), `notificarWhatsapp`, `notificarCorreo`, `creado`, `inactivo`, `inactivoDesde`, `suspendido`, `suspendidoDesde`, `esporadico` | SPA y `notificaciones-fiado` |
| `/transacciones/{id}` | `push()` | `clienteId`, `tipo` (`cargo` \| `pago`), `monto`, `descripcion`, `metodos` (solo en `pago`: `[{ metodo, monto }]`), `perfilId`, `perfilNombre`, `timestamp`, metadatos de edición | SPA y `notificaciones-fiado` |
| `/productos/{key}` | `s{Id}` (XML) o `push()` (manual) | `nombre` (sistema), `nombrePublico` (etiqueta), `precio`, `codigos` (array de dígitos <= 14), `idSistema`, `pendiente`, `impresoAlgunaVez`, `precioActualizadoEn`, `actualizadoPor`, `creado` | SPA (`Etiquetas.jsx`, `ImportarProductos.jsx`) |
| `/configuracion/recordatorioSemanal` | fija | `ultimoEnviado` (`YYYY-MM-DD` del ciclo semanal enviado) | `notificaciones-fiado` |
| `/solicitudesEnvio/{id}` | `push()` | `clienteId`, `tipo` (`estado_cuenta`), `estado` (`pendiente` \| `procesando` \| `enviado` \| `error` \| `expirado`), `creadoEn`, `solicitadoPor`, `enviadoEn`, `error` | SPA (`ClientDetail.jsx`) y `notificaciones-fiado` |

## Flujo de datos e integraciones externas

1. **Firebase Authentication & Realtime Database:** toda lectura/escritura de la SPA requiere `auth != null`. La suscripción en tiempo real (`onValue`) mantiene sincronizadas varias pantallas sin recargar. `/productos` se descarga únicamente cuando el usuario abre la pestaña **Etiquetas**.
2. **Importación XML del sistema POS:** procesada 100% en el navegador con `DOMParser`. Identifica productos por `Id` (`s{Id}`), preserva `nombrePublico` ante cambios de nombre en el POS y escribe en Firebase en lotes de 800 entradas.
3. **Impresión térmica de 80 mm:** tiquetes de 42 columnas (`src/utils/ticket.js`) y etiquetas de estante de 71.5 mm (`src/components/HojaEtiquetas.jsx`) usando el diálogo de impresión nativo del navegador.
4. **WhatsApp Web (Baileys 7):** usado exclusivamente desde `notificaciones-fiado/`. Consulta la versión de WhatsApp Web en GitHub (`fetchLatestBaileysVersion`) al iniciar.
5. **Correo electrónico (SMTP / Nodemailer):** canal opcional en `notificaciones-fiado/`. Si `SMTP_HOST` está vacío, el canal se omite sin afectar WhatsApp.
6. **Google Fonts:** `index.html` carga las fuentes `Bebas Neue`, `DM Mono` e `Inter`.

## Documentación relacionada

- [Decisiones de arquitectura](./architecture-decisions.md)
- [Desarrollo local](./local-development.md)
- [CI/CD y despliegue](./ci-cd-and-deployment.md)
- [Runbook y solución de problemas](./runbook-and-troubleshooting.md)
