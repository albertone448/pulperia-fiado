import { useState } from 'react'
import { ref, push, update } from 'firebase/database'
import { db } from '../firebase'
import { formatColones } from '../utils/dateUtils'
import { calcularEstadoLimite } from '../utils/deudas'

export default function NewChargeModal({ clienteId, perfilActivo, perfiles, deudaActual, limite, onCerrar, onAviso }) {
  const [monto, setMonto] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  const montoNum = Number(monto) || 0
  const proyeccion = deudaActual + montoNum
  const { maximoPermitido, excedeLimite, bloqueado } = calcularEstadoLimite(proyeccion, limite)

  const mostrarAvisoInformativo = montoNum > 0 && excedeLimite && !bloqueado
  const mostrarBloqueo = montoNum > 0 && bloqueado

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    if (!montoNum || montoNum <= 0) {
      setError('Escribí un monto mayor a cero, por ejemplo 2500.')
      return
    }
    if (bloqueado) {
      setError('Este monto no se puede guardar porque pasa el límite permitido para este cliente.')
      return
    }
    setError('')
    setGuardando(true)
    const montoFinal = Math.round(montoNum)
    try {
      const nuevoRef = push(ref(db, 'transacciones'))
      await update(nuevoRef, {
        clienteId,
        tipo: 'cargo',
        descripcion: nota.trim() || '',
        monto: montoFinal,
        perfilId: perfilActivo,
        perfilNombre: perfiles[perfilActivo]?.nombre || '',
        timestamp: Date.now(),
      })
      onAviso?.(`Compra de ${formatColones(montoFinal)} anotada.`)
      onCerrar()
    } catch {
      setError('No se pudo guardar la compra. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={guardando ? undefined : onCerrar}>
      <form className="modal-tarjeta" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2 className="modal-titulo">Anotar compra</h2>

        <label className="campo-label" htmlFor="cargo-monto">Monto (₡)</label>
        <input
          id="cargo-monto"
          className="campo-input campo-monto"
          type="number"
          inputMode="numeric"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          placeholder="0"
          disabled={guardando}
          autoFocus
        />

        {mostrarAvisoInformativo && (
          <p className="alerta-limite-inline">
            Con este monto el cliente quedaría debiendo {formatColones(proyeccion)}, que pasa su límite de{' '}
            {formatColones(limite)}. Todavía está dentro del margen permitido, se puede guardar igual.
          </p>
        )}

        {mostrarBloqueo && (
          <p className="alerta-limite-bloqueada">
            Con este monto el cliente quedaría debiendo {formatColones(proyeccion)}, que pasa el máximo permitido de{' '}
            {formatColones(maximoPermitido)} (límite + margen). No se puede guardar así, bajá el monto o subí el
            límite del cliente si corresponde.
          </p>
        )}

        <label className="campo-label" htmlFor="cargo-nota">Nota o detalle (opcional)</label>
        <input
          id="cargo-nota"
          className="campo-input"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Ej. pan y leche"
          disabled={guardando}
        />

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        <div className="modal-acciones">
          <button className="btn-secundario" type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </button>
          <button className="btn-primario" type="submit" disabled={mostrarBloqueo || guardando}>
            {guardando ? 'Guardando...' : 'Anotar compra'}
          </button>
        </div>
      </form>
    </div>
  )
}
