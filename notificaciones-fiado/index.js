require('dotenv').config()
const path = require('path')
const qrcode = require('qrcode-terminal')
const admin = require('firebase-admin')
const pino = require('pino')
const nodemailer = require('nodemailer')
const { generarImagenRecordatorio } = require('./comprobanteImagen')

// ---------- Firebase ----------

const credencialesPath = process.env.FIREBASE_CREDENTIALS_PATH || './firebase-credenciales.json'

admin.initializeApp({
  credential: admin.credential.cert(require(path.resolve(credencialesPath))),
  databaseURL: process.env.FIREBASE_DATABASE_URL,
})

const db = admin.database()

// ---------- Correo (SMTP) ----------

// El correo es opcional: si no hay SMTP_HOST configurado, el transportador
// queda en null y las notificaciones por correo simplemente se omiten, igual
// que un cliente sin teléfono se omite para WhatsApp.
const transportadorCorreo = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_PORT === '465',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    })
  : null

async function enviarCorreo(destinatario, asunto, texto, html) {
  await transportadorCorreo.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: destinatario,
    subject: asunto,
    text: texto,
    html,
  })
}

// ---------- Utilidades ----------

// Formatea un monto entero como colones con comas: 15000 -> "₡15,000"
function formatColones(monto) {
  const numero = Math.round(monto || 0)
  return '₡' + numero.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

// Fecha corta dd/mm, para el detalle de movimientos del recordatorio semanal.
function fechaCorta(timestamp) {
  const f = new Date(timestamp)
  const dia = String(f.getDate()).padStart(2, '0')
  const mes = String(f.getMonth() + 1).padStart(2, '0')
  return `${dia}/${mes}`
}

// Fecha y hora completas, para el recibo de una transacción individual y
// para el aviso de arranque del programa.
function fechaHoraTexto(timestamp) {
  return new Date(timestamp).toLocaleString('es-CR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

// Limpia el teléfono guardado y le agrega el 506 si hace falta.
// Acepta el número solo (8 digitos) o ya con 506 incluido, con o sin
// espacios/guiones/simbolo +. Si no calza con ningun formato conocido,
// devuelve null (y ese cliente simplemente no recibe el mensaje).
function normalizarTelefono(raw) {
  if (!raw) return null
  const limpio = String(raw).replace(/\D/g, '')
  if (limpio.length === 8) return '506' + limpio
  if (limpio.length === 11 && limpio.startsWith('506')) return limpio
  return null
}

// Suma cargos y resta pagos para saber el saldo actual de un cliente.
async function calcularSaldo(clienteId) {
  const snap = await db.ref('transacciones').orderByChild('clienteId').equalTo(clienteId).once('value')
  let saldo = 0
  snap.forEach((child) => {
    const t = child.val()
    if (t.tipo === 'cargo') saldo += Number(t.monto) || 0
    if (t.tipo === 'pago') saldo -= Number(t.monto) || 0
  })
  return saldo
}

// Las últimas N transacciones de un cliente, en orden cronológico (más vieja
// primero), incluyendo el saldo acumulado después de cada movimiento.
async function ultimasTransacciones(clienteId, cantidad) {
  const snap = await db.ref('transacciones').orderByChild('clienteId').equalTo(clienteId).once('value')
  const lista = []
  snap.forEach((child) => {
    const t = child.val()
    if (t.tipo === 'cargo' || t.tipo === 'pago') lista.push(t)
  })
  lista.sort((a, b) => a.timestamp - b.timestamp)
  let saldo = 0
  const conSaldo = lista.map((t) => {
    if (t.tipo === 'cargo') saldo += Number(t.monto) || 0
    if (t.tipo === 'pago') saldo -= Number(t.monto) || 0
    return { ...t, saldoDespues: saldo }
  })
  return conSaldo.slice(-cantidad)
}

// Calcula el estado de cuenta completo de un cliente (igual que la app web):
// saldo actual, última vez que la cuenta quedó en <= 0 y todos los movimientos
// posteriores ordenados del más reciente al más antiguo con saldo acumulado.
async function obtenerEstadoCuentaCliente(clienteId) {
  const snap = await db.ref('transacciones').orderByChild('clienteId').equalTo(clienteId).once('value')
  const lista = []
  snap.forEach((child) => {
    const t = child.val()
    if (t.tipo === 'cargo' || t.tipo === 'pago') lista.push(t)
  })
  lista.sort((a, b) => a.timestamp - b.timestamp)

  let saldo = 0
  let ultimoCero = null
  const conSaldo = lista.map((t) => {
    if (t.tipo === 'cargo') saldo += Number(t.monto) || 0
    if (t.tipo === 'pago') saldo -= Number(t.monto) || 0
    if (saldo <= 0) ultimoCero = t.timestamp
    return { ...t, saldoDespues: saldo }
  })

  const posteriores = ultimoCero ? conSaldo.filter((t) => t.timestamp > ultimoCero) : conSaldo
  return {
    saldo,
    ultimoCero,
    movimientos: [...posteriores].reverse(),
  }
}

// ---------- Mensajes: recibo por transacción ----------

function asuntoCorreoTransaccion(tipo) {
  return tipo === 'cargo' ? 'Nuevo fiado registrado - Minisúper El Puente' : 'Pago registrado - Minisúper El Puente'
}

// La primera línea va suelta (fuera del bloque de comillas triples) porque
// en la notificación del celular WhatsApp solo alcanza a mostrar esa primera
// línea; el bloque completo con formato de columnas se ve al abrir el chat.
function textoReciboWhatsapp(tipo, nombre, monto, saldo, fechaTexto) {
  const encabezado = tipo === 'cargo' ? 'Recibo de compra' : 'Recibo de pago'
  let texto = `🧾 ${encabezado} - Minisúper El Puente

\`\`\`
Cliente:  ${nombre}
Fecha:    ${fechaTexto}
--------------------------------
Monto:              ${formatColones(monto)}
Saldo pendiente:   ${formatColones(saldo)}
--------------------------------
\`\`\``
  if (tipo === 'pago' && saldo <= 0) {
    texto += '\n\nSu cuenta quedó al día. ¡Gracias!'
  }
  return texto
}

function textoReciboPlano(tipo, nombre, monto, saldo, fechaTexto) {
  return textoReciboWhatsapp(tipo, nombre, monto, saldo, fechaTexto).replace(/```/g, '')
}

function htmlReciboTransaccion(tipo, nombre, monto, saldo, fechaTexto) {
  const subtitulo = tipo === 'cargo' ? 'Recibo de compra' : 'Recibo de pago'
  const filaCierre =
    tipo === 'pago' && saldo <= 0
      ? '<tr><td colspan="2" style="padding-top:10px; font-size:13px; color:#75717e;">Su cuenta quedó al día. ¡Gracias!</td></tr>'
      : ''

  return `
<div style="font-family:Arial,sans-serif; max-width:480px; margin:0 auto; border:1px solid #e7e2ee; border-radius:10px; overflow:hidden;">
  <div style="background:#522d80; color:#fff; padding:20px 22px 16px;">
    <div style="font-size:19px; font-weight:bold;">Minisúper El Puente</div>
    <div style="font-size:13px; opacity:0.85; margin-top:2px;">${subtitulo}</div>
  </div>
  <div style="padding:20px 22px;">
    <table style="width:100%; border-collapse:collapse; font-size:14px;">
      <tr><td style="padding:7px 0; color:#75717e; border-bottom:1px solid #efe6f9;">Cliente</td><td style="padding:7px 0; text-align:right; font-family:'Courier New',monospace; border-bottom:1px solid #efe6f9;">${nombre}</td></tr>
      <tr><td style="padding:7px 0; color:#75717e; border-bottom:1px solid #efe6f9;">Fecha</td><td style="padding:7px 0; text-align:right; font-family:'Courier New',monospace; border-bottom:1px solid #efe6f9;">${fechaTexto}</td></tr>
      <tr><td style="padding:7px 0; color:#75717e; border-bottom:1px solid #efe6f9;">Monto</td><td style="padding:7px 0; text-align:right; font-family:'Courier New',monospace; border-bottom:1px solid #efe6f9;">${formatColones(monto)}</td></tr>
      <tr><td style="padding:10px 0 0; font-weight:bold; font-size:15px; border-top:2px solid #2a2732;">Saldo pendiente</td><td style="padding:10px 0 0; text-align:right; font-family:'Courier New',monospace; font-weight:bold; color:#522d80; border-top:2px solid #2a2732;">${formatColones(saldo)}</td></tr>
      ${filaCierre}
    </table>
  </div>
  <div style="padding:12px 22px 16px; font-size:11px; color:#a29db0; border-top:1px solid #efe6f9;">Este es un mensaje automático de Minisúper El Puente.</div>
</div>`
}

// ---------- Mensajes: recordatorio semanal ----------

function textoRecordatorioWhatsapp(nombre, movimientos, saldo) {
  const filas = movimientos
    .map((t) => {
      const detalle = t.tipo === 'cargo' ? 'Compra' : 'Pago'
      const monto = t.tipo === 'pago' ? '-' + formatColones(t.monto) : formatColones(t.monto)
      return `${fechaCorta(t.timestamp)}   ${detalle.padEnd(8)}${monto}`
    })
    .join('\n')

  return `Buenos días 👋 Por este medio le compartimos un resumen automatizado de su cuenta en Minisúper El Puente.

🧾 Recordatorio semanal

\`\`\`
Cliente: ${nombre}

Últimos movimientos:
--------------------------------
${filas}
--------------------------------
Saldo pendiente:    ${formatColones(saldo)}
\`\`\``
}

function textoRecordatorioPlano(nombre, movimientos, saldo) {
  return textoRecordatorioWhatsapp(nombre, movimientos, saldo).replace(/```/g, '')
}

function htmlRecordatorioSemanal(nombre, movimientos, saldo) {
  const filas = movimientos
    .map((t) => {
      const detalle = t.tipo === 'cargo' ? 'Compra' : 'Pago'
      const monto = t.tipo === 'pago' ? '-' + formatColones(t.monto) : formatColones(t.monto)
      return `<tr><td style="padding:5px 4px; border-bottom:1px solid #f2eef8;">${fechaCorta(t.timestamp)}</td><td style="padding:5px 4px; border-bottom:1px solid #f2eef8;">${detalle}</td><td style="padding:5px 4px; text-align:right; border-bottom:1px solid #f2eef8; font-family:'Courier New',monospace;">${monto}</td></tr>`
    })
    .join('')

  return `
<div style="font-family:Arial,sans-serif; max-width:480px; margin:0 auto; border:1px solid #e7e2ee; border-radius:10px; overflow:hidden;">
  <div style="background:#522d80; color:#fff; padding:20px 22px 16px;">
    <div style="font-size:19px; font-weight:bold;">Minisúper El Puente</div>
    <div style="font-size:13px; opacity:0.85; margin-top:2px;">Recordatorio semanal</div>
  </div>
  <div style="padding:20px 22px;">
    <p style="font-size:14px; color:#4a4650; margin:0 0 14px;">Buenos días 👋 Por este medio le compartimos un resumen automatizado de su cuenta.</p>
    <p style="font-size:12px; text-transform:uppercase; letter-spacing:0.5px; color:#75717e; margin:0 0 8px; font-weight:bold;">Últimos movimientos</p>
    <table style="width:100%; border-collapse:collapse; font-size:13px;">
      <tr>
        <th style="text-align:left; font-size:11px; color:#75717e; border-bottom:2px solid #e7e2ee; padding:5px 4px;">Fecha</th>
        <th style="text-align:left; font-size:11px; color:#75717e; border-bottom:2px solid #e7e2ee; padding:5px 4px;">Detalle</th>
        <th style="text-align:right; font-size:11px; color:#75717e; border-bottom:2px solid #e7e2ee; padding:5px 4px;">Monto</th>
      </tr>
      ${filas}
    </table>
    <table style="width:100%; border-collapse:collapse; margin-top:8px;">
      <tr><td style="padding:10px 0 0; font-weight:bold; font-size:15px; border-top:2px solid #2a2732;">Saldo pendiente</td><td style="padding:10px 0 0; text-align:right; font-family:'Courier New',monospace; font-weight:bold; color:#522d80; border-top:2px solid #2a2732;">${formatColones(saldo)}</td></tr>
    </table>
  </div>
  <div style="padding:12px 22px 16px; font-size:11px; color:#a29db0; border-top:1px solid #efe6f9;">Este es un mensaje automático de Minisúper El Puente.</div>
</div>`
}

// ---------- WhatsApp ----------

let sock = null
let baileys = null
let escuchando = false // evita registrar el listener de Firebase más de una vez si se reconecta
let escuchandoSolicitudes = false
let avisoInicioEnviado = false // evita mandar el aviso de arranque más de una vez por corrida

const ESPERA_RECONEXION_MS = 5000

// Baileys 7 es solo ESM, no se puede cargar con require() desde CommonJS.
async function cargarBaileys() {
  if (!baileys) baileys = await import('@whiskeysockets/baileys')
  return baileys
}

function motivoError(error) {
  const codigo = error.output?.statusCode
  return codigo ? `${error.message} (código ${codigo})` : error.message
}

async function iniciarWhatsApp() {
  const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion } = await cargarBaileys()
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info')

  // La versión de WhatsApp Web que trae Baileys queda vieja y WhatsApp acaba
  // rechazándola (error 405, nunca sale el QR). Si no se puede consultar la
  // actual, fetchLatestBaileysVersion devuelve la que trae el paquete.
  const { version } = await fetchLatestBaileysVersion()

  sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: 'silent' }), // no necesitamos ver el detalle interno de Baileys
    syncFullHistory: false, // no nos interesan los chats viejos, solo transacciones nuevas
    shouldSyncHistoryMessage: () => false, // rechaza los envios de historial que manda WhatsApp
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log('\nEscaneá este código QR con el WhatsApp del número dedicado del súper:')
      console.log('(WhatsApp > Configuración > Dispositivos vinculados > Vincular un dispositivo)\n')
      qrcode.generate(qr, { small: true })
    }

    if (connection === 'close') {
      const motivo = lastDisconnect?.error?.output?.statusCode
      const debeReconectar = motivo !== baileys.DisconnectReason.loggedOut
      console.log(`Se cerró la conexión con WhatsApp (código ${motivo}). ¿Va a reconectar solo?`, debeReconectar)
      if (debeReconectar) {
        // Sin la espera, un fallo repetido reintenta sin parar y se come la memoria.
        setTimeout(iniciarWhatsApp, ESPERA_RECONEXION_MS)
      } else {
        console.log(
          'La sesión se cerró desde el teléfono (logout). Borrá la carpeta "auth_info" y volvé a arrancar el programa para escanear el QR de nuevo.'
        )
      }
    } else if (connection === 'open') {
      console.log('Conectado a WhatsApp correctamente.')
      escucharTransacciones()
      escucharSolicitudesEnvio()
      iniciarRecordatorioSemanal()
      avisarInicio()
    }
  })
}

// Un mensaje corto al número del dueño, una sola vez por arranque del
// programa (no en cada reconexión del día), para poder confirmar de un
// vistazo, cada mañana, que el sistema conectó bien. Es opcional: si no hay
// NUMERO_AVISO_INICIO en el .env, simplemente no se manda nada.
async function avisarInicio() {
  if (avisoInicioEnviado) return
  avisoInicioEnviado = true

  const numero = normalizarTelefono(process.env.NUMERO_AVISO_INICIO)
  if (!numero) return

  try {
    const texto = `✅ Notificaciones-fiado se conectó correctamente.\n${fechaHoraTexto(Date.now())}`
    await sock.sendMessage(numero + '@s.whatsapp.net', { text: texto })
    console.log('Aviso de arranque enviado.')
  } catch (error) {
    console.error('No se pudo enviar el aviso de arranque (no pasa nada, se sigue funcionando):', motivoError(error))
  }
}

// ---------- Escuchar transacciones nuevas en Firebase ----------

function escucharTransacciones() {
  if (escuchando) return
  escuchando = true

  const desde = Date.now()
  console.log('Escuchando fiados y pagos nuevos a partir de ahora...')

  db.ref('transacciones')
    .orderByChild('timestamp')
    .startAt(desde)
    .on('child_added', async (snapshot) => {
      try {
        const t = snapshot.val()
        if (!t || !t.clienteId) return
        if (t.tipo !== 'cargo' && t.tipo !== 'pago') return

        const clienteSnap = await db.ref('clientes/' + t.clienteId).once('value')
        const cliente = clienteSnap.val()
        if (!cliente) return

        // notificarWhatsapp no estar definido cuenta como "sí" (clientes de
        // antes de este campo existir siguen recibiendo WhatsApp como
        // siempre); notificarCorreo no definido cuenta como "no", ya que es
        // un canal nuevo que hay que activar a mano por cliente.
        const quiereWhatsapp = !!cliente.telefono && cliente.notificarWhatsapp !== false
        const quiereCorreo = !!cliente.correo && cliente.notificarCorreo === true

        if (!quiereWhatsapp && !quiereCorreo) return

        const saldo = await calcularSaldo(t.clienteId)
        const fechaTexto = fechaHoraTexto(t.timestamp)

        if (quiereWhatsapp) {
          try {
            const numero = normalizarTelefono(cliente.telefono)
            if (!numero) {
              console.log(`Teléfono con formato raro para ${cliente.nombre}, se omite WhatsApp: ${cliente.telefono}`)
            } else {
              const jid = numero + '@s.whatsapp.net'
              const texto = textoReciboWhatsapp(t.tipo, cliente.nombre, t.monto, saldo, fechaTexto)
              await sock.sendMessage(jid, { text: texto })
              console.log(`WhatsApp enviado a ${cliente.nombre} (${numero})`)
            }
          } catch (error) {
            console.error(`No se pudo enviar el WhatsApp a ${cliente.nombre} (no pasa nada, se sigue funcionando):`, motivoError(error))
          }
        }

        if (quiereCorreo) {
          if (!transportadorCorreo) {
            console.log(`${cliente.nombre} tiene el correo activado pero el SMTP no está configurado en el .env, se omite.`)
          } else {
            try {
              const texto = textoReciboPlano(t.tipo, cliente.nombre, t.monto, saldo, fechaTexto)
              const html = htmlReciboTransaccion(t.tipo, cliente.nombre, t.monto, saldo, fechaTexto)
              await enviarCorreo(cliente.correo, asuntoCorreoTransaccion(t.tipo), texto, html)
              console.log(`Correo enviado a ${cliente.nombre} (${cliente.correo})`)
            } catch (error) {
              console.error(`No se pudo enviar el correo a ${cliente.nombre} (no pasa nada, se sigue funcionando):`, error.message)
            }
          }
        }
      } catch (error) {
        // Esto es un extra, no algo critico: si falla el envio de una
        // notificacion, se anota en la consola pero el programa sigue
        // funcionando normal.
        console.error('No se pudo procesar una notificación (no pasa nada, se sigue funcionando):', error.message)
      }
    })
}

// ---------- Solicitudes de envío bajo demanda desde la web ----------

// Si la compu estuvo apagada, cualquier solicitud más vieja que esto expira y no se envía.
const EXPIRACION_SOLICITUD_MS = 2 * 60 * 1000
const RETENCION_SOLICITUDES_MS = 24 * 60 * 60 * 1000

async function limpiarSolicitudesViejas() {
  try {
    const limite = Date.now() - RETENCION_SOLICITUDES_MS
    const snap = await db.ref('solicitudesEnvio').orderByChild('creadoEn').endAt(limite).once('value')
    const borrados = {}
    snap.forEach((child) => {
      borrados[child.key] = null
    })
    if (Object.keys(borrados).length > 0) {
      await db.ref('solicitudesEnvio').update(borrados)
    }
  } catch {
    // Limpieza no crítica; se intenta de nuevo en el próximo arranque.
  }
}

function escucharSolicitudesEnvio() {
  if (escuchandoSolicitudes) return
  escuchandoSolicitudes = true

  limpiarSolicitudesViejas()
  const desde = Date.now() - EXPIRACION_SOLICITUD_MS
  console.log('Escuchando solicitudes de envío de estado de cuenta desde la web...')

  db.ref('solicitudesEnvio')
    .orderByChild('creadoEn')
    .startAt(desde)
    .on('child_added', async (snapshot) => {
      try {
        const sol = snapshot.val()
        if (!sol || sol.estado !== 'pendiente' || sol.tipo !== 'estado_cuenta' || !sol.clienteId) return

        // Si ya expiró (por ejemplo la compu se encendió tarde), se marca y no se envía.
        if (Date.now() - (sol.creadoEn || 0) > EXPIRACION_SOLICITUD_MS) {
          await snapshot.ref.update({ estado: 'expirado' })
          return
        }

        // Transacción atómica para evitar duplicados si el evento entra dos veces.
        const resultadoTx = await snapshot.ref.transaction((actual) => {
          if (!actual || actual.estado !== 'pendiente') return
          return { ...actual, estado: 'procesando', procesandoEn: Date.now() }
        })
        if (!resultadoTx.committed) return

        const clienteSnap = await db.ref('clientes/' + sol.clienteId).once('value')
        const cliente = clienteSnap.val()
        if (!cliente) {
          await snapshot.ref.update({ estado: 'error', error: 'No se encontró el cliente.' })
          return
        }

        const numero = normalizarTelefono(cliente.telefono)
        if (!numero) {
          await snapshot.ref.update({
            estado: 'error',
            error: 'El cliente no tiene un número de teléfono válido (8 dígitos).',
          })
          return
        }

        const { saldo, ultimoCero, movimientos } = await obtenerEstadoCuentaCliente(sol.clienteId)
        const imagen = generarImagenRecordatorio({
          nombre: cliente.nombre,
          telefono: cliente.telefono,
          saldo,
          limite: cliente.esporadico ? null : cliente.limite,
          movimientos,
          ultimoCero,
          subtitulo: 'Estado de cuenta',
          mostrarUltimoCero: true,
        })

        await sock.sendMessage(numero + '@s.whatsapp.net', {
          image: imagen,
          caption: `Estado de cuenta - Minisúper El Puente (${cliente.nombre})`,
        })

        await snapshot.ref.update({ estado: 'enviado', enviadoEn: Date.now() })
        console.log(`Estado de cuenta (imagen) enviado por solicitud web a ${cliente.nombre} (${numero})`)
      } catch (error) {
        console.error('Error al procesar solicitud de envío:', motivoError(error))
        try {
          await snapshot.ref.update({
            estado: 'error',
            error: 'No se pudo enviar el mensaje por WhatsApp. Intentá de nuevo.',
          })
        } catch {
          // Si falla actualizar el estado, la web igualmente corta por timeout.
        }
      }
    })
}

// ---------- Recordatorio semanal de saldo pendiente ----------

// getDay(): domingo = 0 ... sábado = 6
const DIA_RECORDATORIO = process.env.RECORDATORIO_DIA_SEMANA !== undefined ? Number(process.env.RECORDATORIO_DIA_SEMANA) : 6
const HORA_RECORDATORIO = process.env.RECORDATORIO_HORA !== undefined ? Number(process.env.RECORDATORIO_HORA) : 4

// Calcula la ocurrencia más reciente de "día de la semana + hora" que ya
// pasó (o está pasando ahora mismo). Por ejemplo, con sábado 4am: un viernes
// cualquiera devuelve el sábado de la semana pasada; un sábado a las 7am
// devuelve hoy mismo a las 4am.
function calcularUltimoObjetivo() {
  const ahora = new Date()
  const objetivo = new Date(ahora)
  const diferenciaDias = (ahora.getDay() - DIA_RECORDATORIO + 7) % 7
  objetivo.setDate(ahora.getDate() - diferenciaDias)
  objetivo.setHours(HORA_RECORDATORIO, 0, 0, 0)
  if (objetivo > ahora) objetivo.setDate(objetivo.getDate() - 7)
  return objetivo
}

function comoClave(fecha) {
  // Solo se usa para comparar "¿ya mandé el de este ciclo?", no se muestra.
  return fecha.toISOString().slice(0, 10)
}

async function revisarRecordatorioSemanal() {
  try {
    const objetivo = calcularUltimoObjetivo()
    const clave = comoClave(objetivo)

    const snap = await db.ref('configuracion/recordatorioSemanal/ultimoEnviado').once('value')
    if (snap.val() === clave) return // ya se mandó el de este ciclo

    console.log(`Enviando recordatorio semanal (ciclo del ${clave})...`)
    await enviarRecordatorioSemanal()
    await db.ref('configuracion/recordatorioSemanal/ultimoEnviado').set(clave)
    console.log('Recordatorio semanal enviado.')
  } catch (error) {
    console.error('No se pudo revisar/enviar el recordatorio semanal (no pasa nada, se reintenta más tarde):', error.message)
  }
}

// Pausa breve entre envíos en lote los sábados para no saturar WhatsApp al subir imágenes.
const PAUSA_RECORDATORIO_MS = 2500

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function enviarRecordatorioSemanal() {
  const snap = await db.ref('clientes').once('value')
  const clientes = snap.val() || {}

  for (const [clienteId, cliente] of Object.entries(clientes)) {
    const quiereWhatsapp = !!cliente.telefono && cliente.notificarWhatsapp !== false
    const quiereCorreo = !!cliente.correo && cliente.notificarCorreo === true
    if (!quiereWhatsapp && !quiereCorreo) continue

    const saldo = await calcularSaldo(clienteId)
    if (saldo <= 0) continue

    const movimientos = await ultimasTransacciones(clienteId, 5)

    if (quiereWhatsapp) {
      try {
        const numero = normalizarTelefono(cliente.telefono)
        if (numero) {
          const jid = numero + '@s.whatsapp.net'
          try {
            // La imagen muestra los movimientos más recientes primero, igual que la app web.
            const imagen = generarImagenRecordatorio({
              nombre: cliente.nombre,
              telefono: cliente.telefono,
              saldo,
              limite: cliente.esporadico ? null : cliente.limite,
              movimientos: [...movimientos].reverse(),
            })
            await sock.sendMessage(jid, {
              image: imagen,
              caption:
                'Buenos días 👋 Por este medio le compartimos el resumen semanal de su cuenta en Minisúper El Puente.',
            })
            console.log(`Recordatorio semanal (imagen) por WhatsApp enviado a ${cliente.nombre}`)
          } catch (errorImagen) {
            console.error(
              `No se pudo enviar la imagen semanal a ${cliente.nombre}, se usa respaldo en texto:`,
              motivoError(errorImagen)
            )
            const texto = textoRecordatorioWhatsapp(cliente.nombre, movimientos, saldo)
            await sock.sendMessage(jid, { text: texto })
            console.log(`Recordatorio semanal (texto respaldo) por WhatsApp enviado a ${cliente.nombre}`)
          }
          await esperar(PAUSA_RECORDATORIO_MS)
        }
      } catch (error) {
        console.error(`No se pudo enviar el recordatorio por WhatsApp a ${cliente.nombre}:`, motivoError(error))
      }
    }

    if (quiereCorreo && transportadorCorreo) {
      try {
        const texto = textoRecordatorioPlano(cliente.nombre, movimientos, saldo)
        const html = htmlRecordatorioSemanal(cliente.nombre, movimientos, saldo)
        await enviarCorreo(cliente.correo, 'Resumen semanal de su cuenta - Minisúper El Puente', texto, html)
        console.log(`Recordatorio semanal por correo enviado a ${cliente.nombre}`)
      } catch (error) {
        console.error(`No se pudo enviar el recordatorio por correo a ${cliente.nombre}:`, error.message)
      }
    }
  }
}

// Se revisa una vez apenas conecta (cubre el caso normal: la compu se prende
// y ya pasó la hora objetivo) y además cada hora mientras sigue corriendo,
// como red de seguridad por si la compu se queda prendida varios días
// seguidos sin volver a arrancar el programa.
function iniciarRecordatorioSemanal() {
  revisarRecordatorioSemanal()
  setInterval(revisarRecordatorioSemanal, 60 * 60 * 1000)
}

console.log('Iniciando servicio de notificaciones para Minisúper El Puente...')
iniciarWhatsApp()
