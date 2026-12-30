import { formatColones, formatFechaHora, hoyFechaCR } from './dateUtils'

const ESCALA = 2
const MARGEN_X = 36
const SEPARACION_COL = 28

// Umbrales para mantener la imagen siempre en 1 solo archivo con proporción
// legible (más cuadrada) y evitar que WhatsApp comprima una tira muy alta.
const MAX_UNA_COLUMNA = 15
const MAX_DOS_COLUMNAS = 40

const COLORES = {
  fondo: '#ffffff',
  fondoSuave: '#f7f4fb',
  filaAlterna: '#faf8fc',
  morado: '#63389b',
  moradoOscuro: '#4a2778',
  texto: '#221f29',
  textoSuave: '#555162',
  borde: '#d8d1e3',
  bordeSuave: '#e8e2f0',
  rojo: '#b3261e',
  verde: '#1d6f42',
}

const FONT_SANS = "'Inter', system-ui, -apple-system, sans-serif"
const FONT_MONO = "'DM Mono', ui-monospace, SFMono-Regular, monospace"

function dibujarRectRedondeado(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

// Divide texto largo en renglones que quepan en `anchoMaximo` (word-wrap).
function dividirLineas(ctx, texto, anchoMaximo) {
  const palabras = String(texto || '').trim().split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return ['']

  const lineas = []
  let actual = ''

  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra
    if (ctx.measureText(prueba).width <= anchoMaximo) {
      actual = prueba
    } else if (!actual) {
      let fragmento = ''
      for (const ch of palabra) {
        if (ctx.measureText(fragmento + ch).width <= anchoMaximo) {
          fragmento += ch
        } else {
          if (fragmento) lineas.push(fragmento)
          fragmento = ch
        }
      }
      actual = fragmento
    } else {
      lineas.push(actual)
      actual = palabra
    }
  }
  if (actual) lineas.push(actual)
  return lineas
}

function slugNombreArchivo(nombre) {
  return (
    String(nombre || 'cliente')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cliente'
  )
}

function canvasABlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('No se pudo generar la imagen PNG.'))
    }, 'image/png')
  })
}

function cantidadColumnasPara(totalMovimientos) {
  if (totalMovimientos <= MAX_UNA_COLUMNA) return 1
  if (totalMovimientos <= MAX_DOS_COLUMNAS) return 2
  return 3
}

function renderizarComprobante({ cliente, deuda, excedido, ultimoCero, saldos, movimientos, fechaGenerado }) {
  const columnas = cantidadColumnasPara(movimientos.length)
  const anchoColumna = columnas === 1 ? 688 : columnas === 2 ? 580 : 540
  const anchoTotal = MARGEN_X * 2 + anchoColumna * columnas + SEPARACION_COL * (columnas - 1)
  const anchoContenido = anchoTotal - MARGEN_X * 2

  const anchoMontoCol = columnas === 1 ? 210 : 190
  const anchoTextoCol = anchoColumna - anchoMontoCol - 20

  // Repartir movimientos de arriba hacia abajo por columna (más recientes a la izquierda).
  const porColumna = Math.max(1, Math.ceil(movimientos.length / columnas))
  const grupos = []
  for (let c = 0; c < columnas; c++) {
    grupos.push(movimientos.slice(c * porColumna, (c + 1) * porColumna))
  }

  // Medir alto real de cada fila con word-wrap antes de crear el canvas final.
  const medidor = document.createElement('canvas').getContext('2d')
  const tamDesc = columnas === 1 ? 18 : 16
  const interlineado = columnas === 1 ? 23 : 21
  medidor.font = `600 ${tamDesc}px ${FONT_SANS}`

  const columnasMedidas = grupos.map((grupo) =>
    grupo.map(([id, t]) => {
      const descBase = t.descripcion?.trim() ? t.descripcion.trim() : t.tipo === 'cargo' ? 'Compra' : 'Pago'
      const lineasDesc = dividirLineas(medidor, descBase, anchoTextoCol)
      const altoFila = Math.max(66, 24 + lineasDesc.length * interlineado + 24)
      return { id, t, lineasDesc, altoFila }
    })
  )

  const altoMaxColumna =
    movimientos.length === 0
      ? 76
      : Math.max(...columnasMedidas.map((col) => col.reduce((acc, f) => acc + f.altoFila, 0)))

  const altoHeader = 92
  const altoResumen = ultimoCero ? 156 : 122
  const altoTituloHistorial = 32
  const altoCabeceraCol = 34
  const altoPie = 60
  const altoTotal =
    altoHeader + 22 + altoResumen + 22 + altoTituloHistorial + altoCabeceraCol + altoMaxColumna + altoPie

  const canvas = document.createElement('canvas')
  canvas.width = anchoTotal * ESCALA
  canvas.height = altoTotal * ESCALA

  const ctx = canvas.getContext('2d')
  ctx.scale(ESCALA, ESCALA)
  ctx.textBaseline = 'top'

  // Fondo blanco
  ctx.fillStyle = COLORES.fondo
  ctx.fillRect(0, 0, anchoTotal, altoTotal)

  // Encabezado morado
  ctx.fillStyle = COLORES.moradoOscuro
  ctx.fillRect(0, 0, anchoTotal, altoHeader)

  ctx.fillStyle = '#ffffff'
  ctx.font = `800 26px ${FONT_SANS}`
  ctx.fillText('Minisúper El Puente', MARGEN_X, 20)

  ctx.fillStyle = '#e5d9f7'
  ctx.font = `500 16px ${FONT_SANS}`
  ctx.fillText('Estado de cuenta', MARGEN_X, 54)

  if (movimientos.length > 0) {
    ctx.textAlign = 'right'
    ctx.fillStyle = '#e5d9f7'
    ctx.font = `500 15px ${FONT_SANS}`
    ctx.fillText(
      `${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}`,
      anchoTotal - MARGEN_X,
      38
    )
    ctx.textAlign = 'left'
  }

  // Tarjeta de resumen del cliente y saldo
  let y = altoHeader + 22
  dibujarRectRedondeado(ctx, MARGEN_X, y, anchoContenido, altoResumen, 12)
  ctx.fillStyle = COLORES.fondoSuave
  ctx.fill()
  ctx.strokeStyle = COLORES.borde
  ctx.lineWidth = 1.5
  ctx.stroke()

  const padTarjeta = 20
  const xIzq = MARGEN_X + padTarjeta
  const xDer = anchoTotal - MARGEN_X - padTarjeta

  ctx.fillStyle = COLORES.texto
  ctx.font = `800 24px ${FONT_SANS}`
  const lineasNombre = dividirLineas(ctx, cliente.nombre, anchoContenido - 260)
  ctx.fillText(lineasNombre[0], xIzq, y + 18)

  let yMeta = y + 52
  if (cliente.telefono) {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 16px ${FONT_SANS}`
    ctx.fillText(`Tel: ${cliente.telefono}`, xIzq, yMeta)
    yMeta += 24
  }
  if (ultimoCero) {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 15px ${FONT_SANS}`
    ctx.fillText(`Cuenta en cero el ${formatFechaHora(ultimoCero)}`, xIzq, yMeta + 4)
    ctx.fillText('(se muestran solo los movimientos posteriores)', xIzq, yMeta + 26)
  }

  // Saldo pendiente a la derecha
  ctx.textAlign = 'right'
  ctx.fillStyle = COLORES.textoSuave
  ctx.font = `700 13px ${FONT_SANS}`
  ctx.fillText('SALDO PENDIENTE', xDer, y + 20)

  ctx.fillStyle = deuda <= 0 ? COLORES.verde : excedido ? COLORES.rojo : COLORES.moradoOscuro
  ctx.font = `600 32px ${FONT_MONO}`
  ctx.fillText(formatColones(deuda), xDer, y + 40)
  ctx.textAlign = 'left'

  // Título general de movimientos
  y += altoResumen + 22
  ctx.fillStyle = COLORES.texto
  ctx.font = `700 15px ${FONT_SANS}`
  ctx.fillText(
    columnas === 1
      ? 'HISTORIAL (MÁS RECIENTE PRIMERO)'
      : 'HISTORIAL (MÁS RECIENTE PRIMERO, DE IZQUIERDA A DERECHA)',
    MARGEN_X,
    y + 4
  )

  y += altoTituloHistorial

  if (movimientos.length === 0) {
    ctx.strokeStyle = COLORES.borde
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(MARGEN_X, y)
    ctx.lineTo(anchoTotal - MARGEN_X, y)
    ctx.stroke()

    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 17px ${FONT_SANS}`
    ctx.textAlign = 'center'
    ctx.fillText('Sin movimientos registrados.', anchoTotal / 2, y + 28)
    ctx.textAlign = 'left'
  } else {
    const yInicioCols = y

    for (let c = 0; c < columnas; c++) {
      const colX = MARGEN_X + c * (anchoColumna + SEPARACION_COL)
      const colDer = colX + anchoColumna

      // Cabecera de cada columna
      ctx.fillStyle = COLORES.textoSuave
      ctx.font = `700 13px ${FONT_SANS}`
      ctx.fillText('DETALLE / FECHA', colX + 8, yInicioCols + 6)

      ctx.textAlign = 'right'
      ctx.fillText('MONTO / SALDO', colDer - 8, yInicioCols + 6)
      ctx.textAlign = 'left'

      let yFila = yInicioCols + altoCabeceraCol - 4
      ctx.strokeStyle = COLORES.borde
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(colX, yFila)
      ctx.lineTo(colDer, yFila)
      ctx.stroke()

      // Separador vertical entre columnas
      if (c > 0) {
        const sepX = colX - SEPARACION_COL / 2
        ctx.strokeStyle = COLORES.borde
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(sepX, yInicioCols)
        ctx.lineTo(sepX, yInicioCols + altoCabeceraCol + altoMaxColumna)
        ctx.stroke()
      }

      columnasMedidas[c].forEach((fila, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = COLORES.filaAlterna
          ctx.fillRect(colX, yFila, anchoColumna, fila.altoFila)
        }

        const { id, t, lineasDesc, altoFila } = fila
        const esCargo = t.tipo === 'cargo'

        ctx.fillStyle = COLORES.texto
        ctx.font = `600 ${tamDesc}px ${FONT_SANS}`
        let yDesc = yFila + 12
        for (const linea of lineasDesc) {
          ctx.fillText(linea, colX + 8, yDesc)
          yDesc += interlineado
        }

        ctx.fillStyle = COLORES.textoSuave
        ctx.font = `400 ${columnas === 1 ? 15 : 14}px ${FONT_SANS}`
        ctx.fillText(formatFechaHora(t.timestamp), colX + 8, yDesc + 2)

        // Monto y saldo acumulado a la derecha
        ctx.textAlign = 'right'
        ctx.fillStyle = esCargo ? COLORES.moradoOscuro : COLORES.verde
        ctx.font = `600 ${columnas === 1 ? 20 : 18}px ${FONT_MONO}`
        const signo = esCargo ? '+' : '-'
        ctx.fillText(`${signo}${formatColones(t.monto)}`, colDer - 8, yFila + 12)

        if (saldos && saldos[id] !== undefined) {
          ctx.fillStyle = COLORES.textoSuave
          ctx.font = `400 ${columnas === 1 ? 14 : 13}px ${FONT_MONO}`
          ctx.fillText(`Saldo ${formatColones(saldos[id])}`, colDer - 8, yFila + 38)
        }
        ctx.textAlign = 'left'

        yFila += altoFila
        ctx.strokeStyle = COLORES.bordeSuave
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(colX, yFila)
        ctx.lineTo(colDer, yFila)
        ctx.stroke()
      })
    }
  }

  // Pie de página
  const yPie = altoTotal - altoPie + 20
  ctx.fillStyle = COLORES.textoSuave
  ctx.font = `400 14px ${FONT_SANS}`
  ctx.fillText(`Generado el ${fechaGenerado}`, MARGEN_X, yPie)

  ctx.textAlign = 'right'
  ctx.fillText('Minisúper El Puente', anchoTotal - MARGEN_X, yPie)
  ctx.textAlign = 'left'

  return canvas
}

// Genera una única imagen PNG (Blob) del estado de cuenta del cliente.
// Cuando hay muchos movimientos, distribuye en 2 o 3 columnas para mantener
// una proporción más cuadrada y legible al enviarla por WhatsApp.
export async function generarImagenCliente({ cliente, deuda, excedido, historial, ultimoCero, saldos }) {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }

  const movimientos = ultimoCero
    ? historial.filter(([, t]) => t.timestamp > ultimoCero)
    : historial

  const canvas = renderizarComprobante({
    cliente,
    deuda,
    excedido,
    ultimoCero,
    saldos,
    movimientos,
    fechaGenerado: formatFechaHora(Date.now()),
  })

  const blob = await canvasABlob(canvas)
  const nombreArchivo = `estado-cuenta-${slugNombreArchivo(cliente.nombre)}-${hoyFechaCR()}.png`
  return { blob, nombreArchivo }
}

function descargarBlob(blob, nombreArchivo) {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function esDispositivoTactil() {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches
}

// Comparte (en móvil/tablet), copia al portapapeles (en PC) o descarga
// la imagen PNG única del estado de cuenta.
export async function compartirImagenCliente(datos) {
  const { blob, nombreArchivo } = await generarImagenCliente(datos)
  const file = new File([blob], nombreArchivo, { type: 'image/png' })

  if (esDispositivoTactil() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `Estado de cuenta - ${datos.cliente.nombre}`,
      })
      return { modo: 'compartido' }
    } catch (err) {
      if (err?.name === 'AbortError') return { modo: 'cancelado' }
    }
  }

  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return { modo: 'copiado' }
    } catch {
      // Si el navegador bloquea el portapapeles de imágenes, se descarga como respaldo.
    }
  }

  descargarBlob(blob, nombreArchivo)
  return { modo: 'descargado' }
}
