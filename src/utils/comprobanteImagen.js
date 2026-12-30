import { formatColones, formatFechaHora, hoyFechaCR } from './dateUtils'

const ANCHO = 760
const ESCALA = 2
const MARGEN_X = 36
const MOVIMIENTOS_POR_PAGINA = 20

const COLORES = {
  fondo: '#ffffff',
  fondoSuave: '#f7f4fb',
  filaAlterna: '#faf8fc',
  morado: '#63389b',
  moradoOscuro: '#4a2778',
  moradoClaro: '#efe6f9',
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
      // Palabra individual más larga que el ancho: se parte por caracteres.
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

function renderizarPagina({
  cliente,
  deuda,
  excedido,
  ultimoCero,
  saldos,
  movimientosPagina,
  paginaActual,
  totalPaginas,
  fechaGenerado,
}) {
  const anchoContenido = ANCHO - MARGEN_X * 2
  const anchoColIzq = anchoContenido - 210

  // Canvas temporal para medir el alto real de cada fila con word-wrap antes de dibujar.
  const medidor = document.createElement('canvas').getContext('2d')
  medidor.font = `600 18px ${FONT_SANS}`

  const filasMedidas = movimientosPagina.map(([id, t]) => {
    const descBase = t.descripcion?.trim() ? t.descripcion.trim() : t.tipo === 'cargo' ? 'Compra' : 'Pago'
    const lineasDesc = dividirLineas(medidor, descBase, anchoColIzq)
    const altoFila = Math.max(70, 26 + lineasDesc.length * 23 + 26)
    return { id, t, lineasDesc, altoFila }
  })

  const altoHeader = 92
  const altoResumen = paginaActual === 1 ? (ultimoCero ? 156 : 122) : 84
  const altoCabeceraTabla = 42
  const altoLista =
    filasMedidas.length > 0 ? filasMedidas.reduce((acc, f) => acc + f.altoFila, 0) : 76
  const altoPie = 60
  const altoTotal = altoHeader + 22 + altoResumen + 22 + altoCabeceraTabla + altoLista + altoPie

  const canvas = document.createElement('canvas')
  canvas.width = ANCHO * ESCALA
  canvas.height = altoTotal * ESCALA

  const ctx = canvas.getContext('2d')
  ctx.scale(ESCALA, ESCALA)
  ctx.textBaseline = 'top'

  // Fondo blanco
  ctx.fillStyle = COLORES.fondo
  ctx.fillRect(0, 0, ANCHO, altoTotal)

  // Encabezado morado
  ctx.fillStyle = COLORES.moradoOscuro
  ctx.fillRect(0, 0, ANCHO, altoHeader)

  ctx.fillStyle = '#ffffff'
  ctx.font = `800 26px ${FONT_SANS}`
  ctx.fillText('Minisúper El Puente', MARGEN_X, 20)

  ctx.fillStyle = '#e5d9f7'
  ctx.font = `500 16px ${FONT_SANS}`
  ctx.fillText('Estado de cuenta', MARGEN_X, 54)

  if (totalPaginas > 1) {
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffffff'
    ctx.font = `600 16px ${FONT_SANS}`
    ctx.fillText(`Página ${paginaActual} de ${totalPaginas}`, ANCHO - MARGEN_X, 38)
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
  const xDer = ANCHO - MARGEN_X - padTarjeta

  ctx.fillStyle = COLORES.texto
  ctx.font = `800 24px ${FONT_SANS}`
  const lineasNombre = dividirLineas(ctx, cliente.nombre, anchoContenido - 260)
  ctx.fillText(lineasNombre[0], xIzq, y + 18)

  if (paginaActual === 1) {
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
  } else {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 15px ${FONT_SANS}`
    ctx.fillText(`Continuación de movimientos · Página ${paginaActual} de ${totalPaginas}`, xIzq, y + 52)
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

  // Cabecera de la tabla de movimientos
  y += altoResumen + 22
  ctx.fillStyle = COLORES.textoSuave
  ctx.font = `700 14px ${FONT_SANS}`
  ctx.fillText('HISTORIAL (MÁS RECIENTE PRIMERO)', MARGEN_X, y + 8)

  ctx.textAlign = 'right'
  ctx.fillText('MONTO / SALDO', ANCHO - MARGEN_X, y + 8)
  ctx.textAlign = 'left'

  y += altoCabeceraTabla - 6
  ctx.strokeStyle = COLORES.borde
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(MARGEN_X, y)
  ctx.lineTo(ANCHO - MARGEN_X, y)
  ctx.stroke()

  // Filas de movimientos
  if (filasMedidas.length === 0) {
    ctx.fillStyle = COLORES.textoSuave
    ctx.font = `500 17px ${FONT_SANS}`
    ctx.textAlign = 'center'
    ctx.fillText('Sin movimientos registrados.', ANCHO / 2, y + 28)
    ctx.textAlign = 'left'
    y += altoLista
  } else {
    filasMedidas.forEach((fila, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = COLORES.filaAlterna
        ctx.fillRect(MARGEN_X, y, anchoContenido, fila.altoFila)
      }

      const { id, t, lineasDesc, altoFila } = fila
      const esCargo = t.tipo === 'cargo'

      ctx.fillStyle = COLORES.texto
      ctx.font = `600 18px ${FONT_SANS}`
      let yDesc = y + 14
      for (const linea of lineasDesc) {
        ctx.fillText(linea, MARGEN_X + 10, yDesc)
        yDesc += 23
      }

      ctx.fillStyle = COLORES.textoSuave
      ctx.font = `400 15px ${FONT_SANS}`
      ctx.fillText(formatFechaHora(t.timestamp), MARGEN_X + 10, yDesc + 2)

      // Monto y saldo acumulado a la derecha
      ctx.textAlign = 'right'
      ctx.fillStyle = esCargo ? COLORES.moradoOscuro : COLORES.verde
      ctx.font = `600 20px ${FONT_MONO}`
      const signo = esCargo ? '+' : '-'
      ctx.fillText(`${signo}${formatColones(t.monto)}`, ANCHO - MARGEN_X - 10, y + 14)

      if (saldos && saldos[id] !== undefined) {
        ctx.fillStyle = COLORES.textoSuave
        ctx.font = `400 14px ${FONT_MONO}`
        ctx.fillText(`Saldo ${formatColones(saldos[id])}`, ANCHO - MARGEN_X - 10, y + 42)
      }
      ctx.textAlign = 'left'

      y += altoFila
      ctx.strokeStyle = COLORES.bordeSuave
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(MARGEN_X, y)
      ctx.lineTo(ANCHO - MARGEN_X, y)
      ctx.stroke()
    })
  }

  // Pie de página
  const yPie = altoTotal - altoPie + 20
  ctx.fillStyle = COLORES.textoSuave
  ctx.font = `400 14px ${FONT_SANS}`
  ctx.fillText(`Generado el ${fechaGenerado}`, MARGEN_X, yPie)

  ctx.textAlign = 'right'
  ctx.fillText(
    totalPaginas > 1 ? `Página ${paginaActual} de ${totalPaginas}` : 'Minisúper El Puente',
    ANCHO - MARGEN_X,
    yPie
  )
  ctx.textAlign = 'left'

  return canvas
}

// Genera una o más imágenes PNG (Blob) del estado de cuenta del cliente.
// Si el historial supera 20 movimientos, divide en páginas para evitar que
// WhatsApp comprima en exceso una imagen demasiado alta.
export async function generarImagenesCliente({ cliente, deuda, excedido, historial, ultimoCero, saldos }) {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }

  const historialAMostrar = ultimoCero
    ? historial.filter(([, t]) => t.timestamp > ultimoCero)
    : historial

  const grupos = []
  for (let i = 0; i < historialAMostrar.length; i += MOVIMIENTOS_POR_PAGINA) {
    grupos.push(historialAMostrar.slice(i, i + MOVIMIENTOS_POR_PAGINA))
  }
  if (grupos.length === 0) grupos.push([])

  const fechaGenerado = formatFechaHora(Date.now())
  const totalPaginas = grupos.length
  const baseNombre = `estado-cuenta-${slugNombreArchivo(cliente.nombre)}-${hoyFechaCR()}`

  const archivos = []
  for (let i = 0; i < totalPaginas; i++) {
    const canvas = renderizarPagina({
      cliente,
      deuda,
      excedido,
      ultimoCero,
      saldos,
      movimientosPagina: grupos[i],
      paginaActual: i + 1,
      totalPaginas,
      fechaGenerado,
    })
    const blob = await canvasABlob(canvas)
    const nombreArchivo =
      totalPaginas === 1 ? `${baseNombre}.png` : `${baseNombre}-parte-${i + 1}.png`
    archivos.push({ blob, nombreArchivo })
  }

  return archivos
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

// Comparte (en móvil/tablet), copia al portapapeles (en PC si es 1 página)
// o descarga las imágenes PNG del estado de cuenta.
export async function compartirImagenCliente(datos) {
  const archivos = await generarImagenesCliente(datos)
  const paginas = archivos.length
  const files = archivos.map((a) => new File([a.blob], a.nombreArchivo, { type: 'image/png' }))

  // En móvil/tablet: compartir nativo directo a WhatsApp (soporta 1 o varias imágenes).
  if (esDispositivoTactil() && navigator.canShare?.({ files })) {
    try {
      await navigator.share({
        files,
        title: `Estado de cuenta - ${datos.cliente.nombre}`,
      })
      return { modo: 'compartido', paginas }
    } catch (err) {
      if (err?.name === 'AbortError') return { modo: 'cancelado', paginas }
    }
  }

  // En computadora con 1 sola página: copiar PNG directo al portapapeles (Ctrl + V en WhatsApp Web).
  if (paginas === 1 && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': archivos[0].blob })])
      return { modo: 'copiado', paginas }
    } catch {
      // Si el navegador bloquea el portapapeles de imágenes, se descarga como respaldo.
    }
  }

  // Respaldo universal (y paginación en PC): descarga los archivos PNG numerados.
  for (let i = 0; i < archivos.length; i++) {
    descargarBlob(archivos[i].blob, archivos[i].nombreArchivo)
    if (i < archivos.length - 1) {
      await new Promise((r) => setTimeout(r, 350))
    }
  }

  return { modo: 'descargado', paginas }
}
