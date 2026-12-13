import { useState } from 'react'
import { ref, push, update } from 'firebase/database'
import { db } from '../firebase'
import { formatColones } from '../utils/dateUtils'

const METODOS = [
  { id: 'efectivo', etiqueta: 'Efectivo' },
  { id: 'tarjeta', etiqueta: 'Tarjeta' },
  { id: 'sinpe', etiqueta: 'SINPE' },
]

export default function NewPaymentModal({ clienteId, cliente, deudaActual, perfilActivo, perfiles, onCerrar, onCerradoDefinitivo, onAviso }) {
  const [filas, setFilas] = useState([{ metodo: 'efectivo', monto: '' }])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  function actualizarFila(i, campo, valor) {
    setFilas((prev) => prev.map((f, idx) => (idx === i ? { ...f, [campo]: valor } : f)))
  }

  function agregarFila() {
    const usados = filas.map((f) => f.metodo)
    const disponible = METODOS.find((m) => !usados.includes(m.id))?.id || METODOS[0].id
    setFilas((prev) => [...prev, { metodo: disponible, monto: '' }])
  }

  function quitarFila(i) {
    setFilas((prev) => prev.filter((_, idx) => idx !== i))
  }

  function llenarSaldoCompleto() {
    const montoTotal = Math.round(deudaActual)
    if (montoTotal <= 0) return
    setError('')
    setFilas((prev) => [{ metodo: prev[0]?.metodo || 'efectivo', monto: String(montoTotal) }])
  }

  const total = filas.reduce((acc, f) => acc + (Number(f.monto) || 0), 0)

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    if (total <= 0) {
      setError('Escribí un monto mayor a cero en al menos un método de pago.')
      return
    }
    const metodosFinales = filas
      .filter((f) => Number(f.monto) > 0)
      .map((f) => ({ metodo: f.metodo, monto: Math.round(Number(f.monto)) }))

    const totalFinal = Math.round(total)
    setError('')
    setGuardando(true)
    try {
      const nuevoRef = push(ref(db, 'transacciones'))
      await update(nuevoRef, {
        clienteId,
        tipo: 'pago',
        descripcion: metodosFinales.map((m) => m.metodo).join(' + '),
        monto: totalFinal,
        metodos: metodosFinales,
        perfilId: perfilActivo,
        perfilNombre: perfiles[perfilActivo]?.nombre || '',
        timestamp: Date.now(),
      })

      // Una venta esporádica es de una sola compra: en cuanto termina de
      // pagarse se cierra sola (igual que un cliente eliminado normal), sin
      // que alguien lo tenga que hacer a mano.
      if (cliente?.esporadico && deudaActual - total <= 0) {
        await update(ref(db, `clientes/${clienteId}`), { inactivo: true, inactivoDesde: Date.now() })
        onAviso?.(`Pago de ${formatColones(totalFinal)} registrado. Cuenta saldada y cerrada.`)
        onCerradoDefinitivo ? onCerradoDefinitivo() : onCerrar()
      } else {
        onAviso?.(`Pago de ${formatColones(totalFinal)} registrado.`)
        onCerrar()
      }
    } catch {
      setError('No se pudo guardar el pago. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={guardando ? undefined : onCerrar}>
      <form className="modal-tarjeta" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2 className="modal-titulo">Registrar pago</h2>

        {deudaActual > 0 && (
          <button
            type="button"
            className="btn-pagar-total"
            onClick={llenarSaldoCompleto}
            disabled={guardando}
          >
            Pagar saldo completo ({formatColones(deudaActual)})
          </button>
        )}

        <div className="fila-metodo-pago-header">
          <span className="campo-label fila-metodo-pago-header-metodo">Método de pago</span>
          <span className="campo-label fila-metodo-pago-header-monto">Monto (₡)</span>
        </div>

        {filas.map((fila, i) => (
          <div className="fila-metodo-pago" key={i}>
            <select
              className="campo-input campo-select"
              aria-label={`Método de pago ${i + 1}`}
              value={fila.metodo}
              onChange={(e) => actualizarFila(i, 'metodo', e.target.value)}
              disabled={guardando}
            >
              {METODOS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.etiqueta}
                </option>
              ))}
            </select>
            <input
              className="campo-input campo-monto"
              aria-label={`Monto en colones ${i + 1}`}
              type="number"
              inputMode="numeric"
              placeholder="0"
              value={fila.monto}
              onChange={(e) => actualizarFila(i, 'monto', e.target.value)}
              disabled={guardando}
              autoFocus={i === 0}
            />
            {filas.length > 1 && (
              <button
                type="button"
                className="btn-quitar-fila"
                aria-label="Quitar este método de pago"
                onClick={() => quitarFila(i)}
                disabled={guardando}
              >
                &times;
              </button>
            )}
          </div>
        ))}

        {filas.length < METODOS.length && (
          <button type="button" className="btn-link" onClick={agregarFila} disabled={guardando}>
            + Agregar otro método de pago
          </button>
        )}

        <p className="texto-total-pago">Total: {formatColones(total)}</p>

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        <div className="modal-acciones">
          <button className="btn-secundario" type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </button>
          <button className="btn-primario" type="submit" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Registrar pago'}
          </button>
        </div>
      </form>
    </div>
  )
}
