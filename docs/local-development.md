---
title: Desarrollo local
slug: local-development
description: Guía paso a paso para configurar y ejecutar en local la aplicación web React + Vite y el servicio opcional de notificaciones.
---

# Desarrollo local

Este repositorio contiene dos proyectos Node.js independientes: la aplicación web principal en la raíz y el servicio de notificaciones en `notificaciones-fiado/`. Podés levantar la aplicación web sin necesidad de ejecutar el servicio de notificaciones.

## Requisitos previos

- **Node.js:**
  - Aplicación web (raíz): Node.js 18 o superior (recomendado Node.js 20+ LTS).
  - Servicio `notificaciones-fiado/`: Node.js 20 o superior (requerido por `@whiskeysockets/baileys` v7).
- **npm:** incluido con Node.js.
- **Proyecto de Firebase** con **Authentication** (proveedor Correo/Contraseña) y **Realtime Database** habilitados.

## 1. Aplicación web (raíz)

### Instalación y configuración

```bash
git clone https://github.com/<tu-usuario>/pulperia-fiado.git
cd pulperia-fiado
npm install
cp .env.example .env
```

Completá `.env` con las credenciales web de tu proyecto de Firebase (Consola de Firebase -> Configuración del proyecto -> Tus apps -> Configuración del SDK):

| Variable | Propósito | Ejemplo ficticio |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | API Key pública del proyecto Firebase | `AIzaSyEjemploFicticio1234567890` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Dominio de autenticación | `mi-proyecto.firebaseapp.com` |
| `VITE_FIREBASE_DATABASE_URL` | URL de Realtime Database | `https://mi-proyecto-default-rtdb.firebaseio.com` |
| `VITE_FIREBASE_PROJECT_ID` | Identificador del proyecto | `mi-proyecto` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Bucket de almacenamiento | `mi-proyecto.appspot.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | ID numérico de mensajería | `123456789012` |
| `VITE_FIREBASE_APP_ID` | ID de la app web en Firebase | `1:123456789012:web:abcdef123456` |

### Reglas mínimas de Realtime Database

Para trabajar contra una base de desarrollo o producción, configurá las reglas de Realtime Database así:

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

Creá al menos un usuario (correo y contraseña) en **Firebase Authentication -> Users** para iniciar sesión en la pantalla de Login. Los perfiles con PIN se crean directamente desde la interfaz al entrar por primera vez.

### Comandos disponibles

Los scripts definidos en `package.json` de la raíz son:

```bash
# Levantar servidor de desarrollo (Vite HMR)
npm run dev

# Compilar bundle de producción en dist/
npm run build

# Previsualizar el bundle compilado localmente
npm run preview
```

> **Estado de pruebas y linters:** este proyecto no tiene configurados actualmente frameworks de pruebas automatizadas ni linters (ESLint/Prettier) en `package.json`. La verificación local previa a un cambio consiste en ejecutar `npm run build` y validar la documentación con `python3 scripts/validate-docs.py`.

## 2. Servicio local de notificaciones (`notificaciones-fiado/`)

Este servicio corre normalmente en la computadora de la tienda, pero puede ejecutarse localmente para pruebas de envío de WhatsApp o correo.

### Instalación y configuración

```bash
cd notificaciones-fiado
npm install
cp .env.example .env
```

Además del archivo `.env`, necesitás descargar la clave JSON de cuenta de servicio desde Firebase (Configuración del proyecto -> Cuentas de servicio -> Generar nueva clave privada) y guardarla en `notificaciones-fiado/firebase-credenciales.json` (archivo ignorado por Git).

| Variable | Obligatoria | Propósito | Ejemplo ficticio |
|---|---|---|---|
| `FIREBASE_DATABASE_URL` | Sí | URL de Realtime Database | `https://mi-proyecto-default-rtdb.firebaseio.com` |
| `FIREBASE_CREDENTIALS_PATH` | Sí (default `./firebase-credenciales.json`) | Ruta al JSON de cuenta de servicio | `./firebase-credenciales.json` |
| `SMTP_HOST` | No | Servidor SMTP para envío de correos | `smtp.gmail.com` |
| `SMTP_PORT` | No (default `587`) | Puerto SMTP (`465` usa TLS directo) | `587` |
| `SMTP_USER` | No | Usuario de autenticación SMTP | `tienda@ejemplo.com` |
| `SMTP_PASS` | No | Contraseña o clave de aplicación SMTP | `abcd efgh ijkl mnop` |
| `SMTP_FROM` | No | Remitente visible del correo | `"Minisúper El Puente <tienda@ejemplo.com>"` |
| `RECORDATORIO_DIA_SEMANA` | No (default `6`, sábado) | Día semanal del recordatorio (`0`=domingo .. `6`=sábado) | `6` |
| `RECORDATORIO_HORA` | No (default `4`) | Hora local de disparo (formato 24h) | `4` |
| `NUMERO_AVISO_INICIO` | No | Teléfono (8 dígitos CR o con `506`) para aviso al conectar | `88881234` |

### Ejecución local

```bash
cd notificaciones-fiado
npm start
```

En el primer arranque se mostrará un código QR en terminal para vincular WhatsApp. La sesión queda guardada en `notificaciones-fiado/auth_info/` (ignorado por Git). Para la guía operativa completa de instalación con PM2 en Windows, consultá [`notificaciones-fiado/README.md`](../notificaciones-fiado/README.md).

## Validación de documentación

Antes de abrir un Pull Request o subir cambios a `main`, ejecutá:

```bash
python3 scripts/validate-docs.py
```

## Documentación relacionada

- [Arquitectura del sistema](./architecture.md)
- [CI/CD y despliegue](./ci-cd-and-deployment.md)
- [Runbook y solución de problemas](./runbook-and-troubleshooting.md)
