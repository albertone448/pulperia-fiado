import { useState } from 'react'
import { ref, update, remove } from 'firebase/database'
import { db } from '../firebase'
import { formatFechaHora, formatColones } from '../utils/dateUtils'
import { calcularEstadoLimite } from '../utils/deudas'

const METODOS = [
  { id: 'efectivo', etiqueta: 'Efectivo' },
  { id: 'tarjeta', etiqueta: 'Tarjeta' },
  { id: 'sinpe', etiqueta: 'SINPE' },
]

export default function EditTransactionModal({
  transaccionId,
  transaccion,
  clienteId,
  cliente,
  perfilActivo,
  perfiles,
  deudaActual,
  limite,
  onCerrar,
  onCerradoDefinitivo,
  onAviso,
}) {
  const esCargo = transaccion.tipo === 'cargo'
  const [descripcion, setDescripcion] = useState(transaccion.descripcion || '')
  const [monto, setMonto] = useState(String(transaccion.monto || ''))
  const [metodos, setMetodos] = useState(
    transaccion.metodos || [{ metodo: 'efectivo', monto: transaccion.monto || '' }]
  )
  const [error, setError] = useState('')
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false)
  const [guardando, setGuardando] = useState(false)

  // Para saber si el nuevo monto pasa el límite, hay que "sacar" el efecto
  // que tenía el monto original de este mismo cargo antes de sumar el nuevo.
  const montoNumEditado = Number(monto) || 0
  const deudaSinEsteCargo = esCargo ? deudaActual - (transaccion.monto || 0) : deudaActual
  const proyeccion = deudaSinEsteCargo + montoNumEditado
  const { maximoPermitido, excedeLimite, bloqueado } =
    esCargo && limite != null ? calcularEstadoLimite(proyeccion, limite) : { excedeLimite: false, bloqueado: false }
  const mostrarAvisoInformativo = esCargo && montoNumEditado > 0 && excedeLimite && !bloqueado
  const mostrarBloqueo = esCargo && montoNumEditado > 0 && bloqueado

  function actualizarMetodo(i, campo, valor) {
    setMetodos((prev) => prev.map((m, idx) => (idx === i ? { ...m, [campo]: valor } : m)))
  }

  // Una venta esporádica se cierra sola en cuanto su saldo llega a cero, sea
  // por un pago (ver NewPaymentModal) o, como acá, porque se editó o se borró
  // la transacción que la dejaba con saldo pendiente.
  async function cerrarSiCorresponde(nuevoSaldo) {
    if (!cliente?.esporadico || nuevoSaldo > 0) return false
    await update(ref(db, `clientes/${clienteId}`), { inactivo: true, inactivoDesde: Date.now() })
    return true
  }

  function cerrarPantalla(seCerro) {
    if (seCerro && onCerradoDefinitivo) {
      onCerradoDefinitivo()
    } else {
      onCerrar()
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    const cambios = {
      perfilEditadoId: perfilActivo,
      perfilEditadoNombre: perfiles[perfilActivo]?.nombre || '',
      editadoEn: Date.now(),
    }

    if (esCargo) {
      const montoNum = Number(monto)
      if (!montoNum || montoNum <= 0) {
        setError('Escribí un monto mayor a cero, por ejemplo 2500.')
        return
      }
      if (bloqueado) {
        setError('Este monto no se puede guardar porque pasa el límite permitido para este cliente.')
        return
      }
      cambios.descripcion = descripcion.trim() || ''
      cambios.monto = Math.round(montoNum)
    } else {
      const metodosFinales = metodos
        .filter((m) => Number(m.monto) > 0)
        .map((m) => ({ metodo: m.metodo, monto: Math.round(Number(m.monto)) }))
      const totalNuevo = metodosFinales.reduce((acc, m) => acc + m.monto, 0)
      if (totalNuevo <= 0) {
        setError('Escribí un monto mayor a cero en al menos un método de pago.')
        return
      }
      cambios.metodos = metodosFinales
      cambios.monto = totalNuevo
      cambios.descripcion = metodosFinales.map((m) => m.metodo).join(' + ')
    }

    setError('')
    setGuardando(true)
    try {
      await update(ref(db, `transacciones/${transaccionId}`), cambios)

      // Saldo que va a quedar después de este cambio: se le quita el efecto
      // que tenía la transacción original y se le suma el efecto del nuevo
      // monto ya guardado arriba.
      const nuevoSaldo = esCargo
        ? deudaActual - (transaccion.monto || 0) + cambios.monto
        : deudaActual + (transaccion.monto || 0) - cambios.monto
      const seCerro = await cerrarSiCorresponde(nuevoSaldo)
      onAviso?.(esCargo ? 'Compra actualizada.' : 'Pago actualizado.')
      cerrarPantalla(seCerro)
    } catch {
      setError('No se pudieron guardar los cambios. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  async function handleBorrar() {
    if (guardando) return
    setError('')
    setGuardando(true)
    try {
      await remove(ref(db, `transacciones/${transaccionId}`))
      const nuevoSaldo = esCargo ? deudaActual - (transaccion.monto || 0) : deudaActual + (transaccion.monto || 0)
      const seCerro = await cerrarSiCorresponde(nuevoSaldo)
      onAviso?.('Movimiento eliminado.')
      cerrarPantalla(seCerro)
    } catch {
      setError('No se pudo eliminar el movimiento. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={guardando ? undefined : onCerrar}>
      <form className="modal-tarjeta" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2 className="modal-titulo">{esCargo ? 'Editar compra' : 'Editar pago'}</h2>
        <p className="texto-trazabilidad">
          Anotado por {transaccion.perfilNombre || 'desconocido'} el {formatFechaHora(transaccion.timestamp)}
        </p>
        {transaccion.editadoEn && (
          <p className="texto-trazabilidad texto-trazabilidad-editado">
            Editado por {transaccion.perfilEditadoNombre} el {formatFechaHora(transaccion.editadoEn)}
          </p>
        )}

        {esCargo ? (
          <>
            <label className="campo-label" htmlFor="editar-cargo-monto">Monto (₡)</label>
            <input
              id="editar-cargo-monto"
              className="campo-input campo-monto"
              type="number"
              inputMode="numeric"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              disabled={guardando}
            />

            {mostrarAvisoInformativo && (
              <p className="alerta-limite-inline">
                Con este monto el cliente quedaría debiendo {formatColones(proyeccion)}, que pasa su límite de{' '}
                {formatColones(limite)}. Todavía está dentro del margen permitido, se puede guardar igual.
              </p>
            )}

            {mostrarBloqueo && (
              <p className="alerta-limite-bloqueada">
                Con este monto el cliente quedaría debiendo {formatColones(proyeccion)}, que pasa el máximo
                permitido de {formatColones(maximoPermitido)} (límite + margen). No se puede guardar así.
              </p>
            )}

            <label className="campo-label" htmlFor="editar-cargo-nota">Nota o detalle (opcional)</label>
            <input
              id="editar-cargo-nota"
              className="campo-input"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              disabled={guardando}
            />
          </>
        ) : (
          <>
            <div className="fila-metodo-pago-header">
              <span className="campo-label fila-metodo-pago-header-metodo">Método de pago</span>
              <span className="campo-label fila-metodo-pago-header-monto">Monto (₡)</span>
            </div>
            {metodos.map((m, i) => (
              <div className="fila-metodo-pago" key={i}>
                <select
                  className="campo-input campo-select"
                  aria-label={`Método de pago ${i + 1}`}
                  value={m.metodo}
                  onChange={(e) => actualizarMetodo(i, 'metodo', e.target.value)}
                  disabled={guardando}
                >
                  {METODOS.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.etiqueta}
                    </option>
                  ))}
                </select>
                <input
                  className="campo-input campo-monto"
                  aria-label={`Monto en colones ${i + 1}`}
                  type="number"
                  inputMode="numeric"
                  value={m.monto}
                  onChange={(e) => actualizarMetodo(i, 'monto', e.target.value)}
                  disabled={guardando}
                />
              </div>
            ))}
          </>
        )}

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        {confirmandoBorrado ? (
          <div className="confirmacion-borrado">
            <p>
              <strong>¿Eliminar este movimiento de {formatColones(transaccion.monto)}?</strong>
            </p>
            <p>El saldo del cliente se actualizará de inmediato. Esta acción no se puede deshacer.</p>
            <div className="modal-acciones">
              <button
                className="btn-secundario"
                type="button"
                onClick={() => setConfirmandoBorrado(false)}
                disabled={guardando}
              >
                No, conservar
              </button>
              <button className="btn-peligro" type="button" onClick={handleBorrar} disabled={guardando}>
                {guardando ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="modal-acciones-secundarias">
              <button
                className="btn-peligro-texto"
                type="button"
                onClick={() => setConfirmandoBorrado(true)}
                disabled={guardando}
              >
                Eliminar movimiento
              </button>
            </div>
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={onCerrar} disabled={guardando}>
                Cancelar
              </button>
              <button className="btn-primario" type="submit" disabled={mostrarBloqueo || guardando}>
                {guardando ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
