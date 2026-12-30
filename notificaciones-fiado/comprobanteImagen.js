const { createCanvas } = require('@napi-rs/canvas')

const ESCALA = 2
const MARGEN_X = 36
const SEPARACION_COL = 28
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

// Fuentes estándar presentes en Windows y Linux para evitar depender de internet.
const FONT_SANS = "'Segoe UI', 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif"
const FONT_MONO = "'Consolas', 'DejaVu Sans Mono', 'Liberation Mono', 'Courier New', monospace"

function formatColones(monto) {
  const numero = Math.round(monto || 0)
  return '₡' + numero.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatFechaHora(timestamp) {
  return new Date(timestamp).toLocaleString('es-CR', {
    timeZone: 'America/Costa_Rica',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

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

function cantidadColumnasPara(totalMovimientos) {
  if (totalMovimientos <= MAX_UNA_COLUMNA) return 1
  if (totalMovimientos <= MAX_DOS_COLUMNAS) return 2
  return 3
}

// Genera un Buffer PNG con la misma estructura visual del comprobante web.
// `movimientos` llega ordenado de más reciente a más viejo, cada elemento con:
// { tipo, monto, descripcion, timestamp, saldoDespues }
function generarImagenRecordatorio({
  nombre,
  telefono,
  saldo,
  limite,
  movimientos = [],
  subtitulo = 'Recordatorio semanal',
  ultimoCero = null,
  mostrarUltimoCero = false,
}) {
  const columnas = cantidadColumnasPara(movimientos.length)
  const anchoColumna = columnas === 1 ? 688 : columnas === 2 ? 580 : 540
  const anchoTotal = MARGEN_X * 2 + anchoColumna * columnas + SEPARACION_COL * (columnas - 1)
  const anchoContenido = anchoTotal - MARGEN_X * 2

  const anchoMontoCol = columnas === 1 ? 210 : 190
  const anchoTextoCol = anchoColumna - anchoMontoCol - 20

  const porColumna = Math.max(1, Math.ceil(movimientos.length / columnas))
  const grupos = []
  for (let c = 0; c < columnas; c++) {
    grupos.push(movimientos.slice(c * porColumna, (c + 1) * porColumna))
  }

  const medidor = createCanvas(10, 10).getContext('2d')
  const tamDesc = columnas === 1 ? 18 : 16
  const interlineado = columnas === 1 ? 23 : 21
  medidor.font = `600 ${tamDesc}px ${FONT_SANS}`

  const columnasMedidas = grupos.map((grupo) =>
    grupo.map((t) => {
      const descBase = t.descripcion?.trim() ? t.descripcion.trim() : t.tipo === 'cargo' ? 'Compra' : 'Pago'
      const lineasDesc = dividirLineas(medidor, descBase, anchoTextoCol)
      const altoFila = Math.max(66, 24 + lineasDesc.length * interlineado + 24)
      return { t, lineasDesc, altoFila }
    })
  )

  const altoMaxColumna =
    movimientos.length === 0
      ? 76
      : Math.max(...columnasMedidas.map((col) => col.reduce((acc, f) => acc + f.altoFila, 0)))

  const altoHeader = 92
  const altoResumen = mostrarUltimoCero && ultimoCero ? 156 : 122
  const altoTituloHistorial = 32
  const altoCabeceraCol = 34
  const altoPie = 60
  const altoTotal =
    altoHeader + 22 + altoResumen + 22 + altoTituloHistorial + altoCabeceraCol + altoMaxColumna + altoPie

  const canvas = createCanvas(anchoTotal * ESCALA, altoTotal * ESCALA)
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
  ctx.font = `700 26px ${FONT_SANS}`
  ctx.fillText('Minisúper El Puente', MARGEN_X, 20)

  ctx.fillStyle = '#e5d9f7'
  ctx.font = `500 16px ${FONT_SANS}`
  ctx.fillText(subtitulo, MARGEN_X, 54)

  if (movimientos.length > 0) {
    ctx.textAlign = 'right'
    ctx.fillStyle = '#e5d9f7'
    ctx.font = `500 15px ${FONT_SANS}`
    const textoCantidad = mostrarUltimoCero
      ? `${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}`
      : `Últimos ${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}`
    ctx.fillText(textoCantidad, anchoTotal - MARGEN_X, 38)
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
  ctx.font = `700 24px ${FONT_SANS}`
  const lineasNombre = dividirLineas(ctx, nombre, anchoContenido - 260)
  ctx.fillText(lineasNombre[0], xIzq, y + 18)

  let yMeta = y + 52
  if (telefono) {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 16px ${FONT_SANS}`
    ctx.fillText(`Tel: ${telefono}`, xIzq, yMeta)
    yMeta += 24
  }
  if (mostrarUltimoCero && ultimoCero) {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 15px ${FONT_SANS}`
    ctx.fillText(`Cuenta en cero el ${formatFechaHora(ultimoCero)}`, xIzq, yMeta + 4)
    ctx.fillText('(se muestran solo los movimientos posteriores)', xIzq, yMeta + 26)
  }

  const excedido = typeof limite === 'number' && limite > 0 && saldo > limite
  ctx.textAlign = 'right'
  ctx.fillStyle = COLORES.textoSuave
  ctx.font = `700 13px ${FONT_SANS}`
  ctx.fillText('SALDO PENDIENTE', xDer, y + 20)

  ctx.fillStyle = saldo <= 0 ? COLORES.verde : excedido ? COLORES.rojo : COLORES.moradoOscuro
  ctx.font = `700 32px ${FONT_MONO}`
  ctx.fillText(formatColones(saldo), xDer, y + 42)
  ctx.textAlign = 'left'

  // Título de historial
  y += altoResumen + 22
  ctx.fillStyle = COLORES.texto
  ctx.font = `700 15px ${FONT_SANS}`
  const prefijoHistorial = mostrarUltimoCero ? 'HISTORIAL' : 'ÚLTIMOS MOVIMIENTOS'
  ctx.fillText(
    columnas === 1
      ? `${prefijoHistorial} (MÁS RECIENTE PRIMERO)`
      : `${prefijoHistorial} (MÁS RECIENTE PRIMERO, DE IZQUIERDA A DERECHA)`,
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

        const { t, lineasDesc, altoFila } = fila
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

        ctx.textAlign = 'right'
        ctx.fillStyle = esCargo ? COLORES.moradoOscuro : COLORES.verde
        ctx.font = `700 ${columnas === 1 ? 20 : 18}px ${FONT_MONO}`
        const signo = esCargo ? '+' : '-'
        ctx.fillText(`${signo}${formatColones(t.monto)}`, colDer - 8, yFila + 12)

        if (typeof t.saldoDespues === 'number') {
          ctx.fillStyle = COLORES.textoSuave
          ctx.font = `400 ${columnas === 1 ? 14 : 13}px ${FONT_MONO}`
          ctx.fillText(`Saldo ${formatColones(t.saldoDespues)}`, colDer - 8, yFila + 38)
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
  ctx.fillText(`Generado el ${formatFechaHora(Date.now())}`, MARGEN_X, yPie)

  ctx.textAlign = 'right'
  ctx.fillText('Minisúper El Puente', anchoTotal - MARGEN_X, yPie)
  ctx.textAlign = 'left'

  return canvas.toBuffer('image/png')
}

module.exports = { generarImagenRecordatorio }
