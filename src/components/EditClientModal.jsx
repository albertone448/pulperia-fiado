import { useState } from 'react'
import { ref, update } from 'firebase/database'
import { db } from '../firebase'
import { formatColones } from '../utils/dateUtils'

export default function EditClientModal({ clienteId, cliente, deuda, onCerrar, onEliminado, onAviso }) {
  const [nombre, setNombre] = useState(cliente.nombre || '')
  const [telefono, setTelefono] = useState(cliente.telefono || '')
  const [correo, setCorreo] = useState(cliente.correo || '')
  const [notificarWhatsapp, setNotificarWhatsapp] = useState(cliente.notificarWhatsapp !== false)
  const [notificarCorreo, setNotificarCorreo] = useState(!!cliente.notificarCorreo)
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(null) // 'eliminar' | 'suspender' | 'reactivar' | null
  const [guardando, setGuardando] = useState(false)

  const puedeEliminar = deuda === 0
  const estaSuspendido = !!cliente.suspendido

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    if (nombre.trim().length < 2) {
      setError('Escribí un nombre de al menos 2 letras.')
      return
    }
    setError('')
    setGuardando(true)
    try {
      await update(ref(db, `clientes/${clienteId}`), {
        nombre: nombre.trim(),
        telefono: telefono.trim() || null,
        correo: correo.trim() || null,
        // Sin teléfono/correo no hay a dónde mandar el aviso, así que la
        // preferencia queda en false aunque el checkbox estuviera marcado.
        notificarWhatsapp: telefono.trim() ? notificarWhatsapp : false,
        notificarCorreo: correo.trim() ? notificarCorreo : false,
      })
      onAviso?.('Datos del cliente guardados.')
      onCerrar()
    } catch {
      setError('No se pudieron guardar los datos. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  // Borrado lógico: el cliente se marca como inactivo y desaparece de la lista
  // principal, pero el registro y su historial quedan intactos y se puede
  // restaurar después desde "Clientes eliminados".
  async function handleEliminar() {
    if (!puedeEliminar || guardando) return
    setGuardando(true)
    try {
      await update(ref(db, `clientes/${clienteId}`), {
        inactivo: true,
        inactivoDesde: Date.now(),
      })
      onAviso?.(`Cliente ${cliente.nombre} eliminado.`)
      onEliminado?.()
    } catch {
      setError('No se pudo eliminar el cliente. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  // Suspensión: para clientes que dejaron de venir pero podrían volver. Se
  // mantiene en la lista de clientes, separado abajo del todo, y no se le
  // pueden anotar compras nuevas, pero sigue viéndose con normalidad para
  // consultarlo o registrarle pagos.
  async function handleSuspender() {
    if (guardando) return
    setGuardando(true)
    try {
      await update(ref(db, `clientes/${clienteId}`), {
        suspendido: true,
        suspendidoDesde: Date.now(),
      })
      onAviso?.(`Cliente ${cliente.nombre} suspendido.`)
      onCerrar()
    } catch {
      setError('No se pudo suspender el cliente. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  async function handleReactivar() {
    if (guardando) return
    setGuardando(true)
    try {
      await update(ref(db, `clientes/${clienteId}`), {
        suspendido: null,
        suspendidoDesde: null,
      })
      onAviso?.(`Cliente ${cliente.nombre} reactivado.`)
      onCerrar()
    } catch {
      setError('No se pudo reactivar el cliente. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={guardando ? undefined : onCerrar}>
      <form className="modal-tarjeta" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2 className="modal-titulo">Editar cliente</h2>

        <label className="campo-label" htmlFor="edit-cliente-nombre">Nombre completo</label>
        <input
          id="edit-cliente-nombre"
          className="campo-input"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          disabled={guardando}
          autoFocus
        />

        <label className="campo-label" htmlFor="edit-cliente-tel">Teléfono (opcional)</label>
        <input
          id="edit-cliente-tel"
          className="campo-input"
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          disabled={guardando}
        />

        <label className="campo-label" htmlFor="edit-cliente-correo">Correo electrónico (opcional)</label>
        <input
          id="edit-cliente-correo"
          className="campo-input"
          type="email"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          disabled={guardando}
        />

        <label className="campo-label">Notificaciones automáticas</label>
        <div className="campo-checkbox">
          <label>
            <input
              type="checkbox"
              checked={telefono.trim() ? notificarWhatsapp : false}
              disabled={!telefono.trim()}
              onChange={(e) => setNotificarWhatsapp(e.target.checked)}
            />
            Avisar por WhatsApp
          </label>
          <label>
            <input
              type="checkbox"
              checked={correo.trim() ? notificarCorreo : false}
              disabled={!correo.trim()}
              onChange={(e) => setNotificarCorreo(e.target.checked)}
            />
            Avisar por correo
          </label>
        </div>

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        {confirmando === 'eliminar' && (
          <div className="confirmacion-borrado">
            <p>¿Seguro que querés eliminar a {cliente.nombre}? Podés restaurarlo después desde "Clientes eliminados".</p>
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={() => setConfirmando(null)} disabled={guardando}>
                No, conservar
              </button>
              <button className="btn-peligro" type="button" onClick={handleEliminar} disabled={guardando}>
                {guardando ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        )}

        {confirmando === 'suspender' && (
          <div className="confirmacion-borrado">
            <p>
              ¿Suspender a {cliente.nombre}? Va a pasar a la sección de suspendidos, al final de la lista de
              clientes, y no se le van a poder anotar compras nuevas, pero sí se le pueden seguir registrando pagos.
              Se puede reactivar cuando quieras.
            </p>
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={() => setConfirmando(null)} disabled={guardando}>
                No
              </button>
              <button className="btn-primario" type="button" onClick={handleSuspender} disabled={guardando}>
                {guardando ? 'Guardando...' : 'Sí, suspender'}
              </button>
            </div>
          </div>
        )}

        {confirmando === 'reactivar' && (
          <div className="confirmacion-borrado">
            <p>
              ¿Reactivar a {cliente.nombre}? Vuelve a la lista de clientes activos y se le pueden anotar compras
              con normalidad.
            </p>
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={() => setConfirmando(null)} disabled={guardando}>
                No
              </button>
              <button className="btn-primario" type="button" onClick={handleReactivar} disabled={guardando}>
                {guardando ? 'Guardando...' : 'Sí, reactivar'}
              </button>
            </div>
          </div>
        )}

        {!confirmando && (
          <>
            <div className="modal-acciones-secundarias">
              <button
                className="btn-peligro-texto"
                type="button"
                disabled={!puedeEliminar || guardando}
                onClick={() => setConfirmando('eliminar')}
              >
                Eliminar cliente
              </button>
              {!cliente.esporadico && (
                <button
                  className="btn-link"
                  type="button"
                  disabled={guardando}
                  onClick={() => setConfirmando(estaSuspendido ? 'reactivar' : 'suspender')}
                >
                  {estaSuspendido ? 'Reactivar cliente' : 'Suspender cliente'}
                </button>
              )}
            </div>
            {!puedeEliminar && (
              <p className="texto-trazabilidad">
                Solo se puede eliminar si el saldo está en cero (debe {formatColones(deuda)}).
              </p>
            )}

            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={onCerrar} disabled={guardando}>
                Cancelar
              </button>
              <button className="btn-primario" type="submit" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
