import { useState } from 'react'
import { ref, push, update, remove } from 'firebase/database'
import { db } from '../firebase'
import { formatColones } from '../utils/dateUtils'
import { codigosDe, limpiarNombre, nombrePublicoDe, parsearCodigos } from '../utils/productos'

export default function ProductoModal({ productoId, producto, nombrePerfil, onCerrar }) {
  const esNuevo = !productoId
  const vieneDelSistema = producto?.idSistema != null

  const [nombrePublico, setNombrePublico] = useState(producto ? nombrePublicoDe(producto) : '')
  const [nombre, setNombre] = useState(producto?.nombre || '')
  const [precio, setPrecio] = useState(producto ? String(producto.precio) : '')
  const [codigos, setCodigos] = useState(producto ? codigosDe(producto).join(', ') : '')
  const [error, setError] = useState('')
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false)
  const [guardando, setGuardando] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    const publicoLimpio = limpiarNombre(nombrePublico)
    const precioNum = Math.round(Number(precio))
    if (publicoLimpio.length < 2) {
      setError('Escribí un nombre de al menos 2 letras para el público.')
      return
    }
    if (!(precioNum > 0)) {
      setError('Escribí un precio mayor a cero, por ejemplo 1200.')
      return
    }
    // El nombre del sistema solo se edita en productos creados a mano; en los
    // importados lo manda el XML y se sobrescribe en cada importación.
    const nombreSistema = vieneDelSistema ? producto.nombre : limpiarNombre(nombre) || publicoLimpio
    const datos = {
      nombre: nombreSistema,
      nombrePublico: publicoLimpio,
      precio: precioNum,
      codigos: parsearCodigos(codigos),
    }
    const ahora = Date.now()
    setError('')
    setGuardando(true)
    try {
      if (esNuevo) {
        await push(ref(db, 'productos'), {
          ...datos,
          idSistema: null,
          pendiente: true,
          impresoAlgunaVez: false,
          creado: ahora,
          actualizadoPor: nombrePerfil,
        })
      } else {
        const cambioPrecio = precioNum !== producto.precio
        await update(ref(db, `productos/${productoId}`), {
          ...datos,
          actualizadoPor: nombrePerfil,
          ...(cambioPrecio && { precioActualizadoEn: ahora }),
          // Si la etiqueta ya estuvo en el estante, con el precio nuevo hay que reimprimirla.
          ...(cambioPrecio && producto.impresoAlgunaVez && { pendiente: true }),
        })
      }
      onCerrar()
    } catch {
      setError('No se pudo guardar el producto. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  async function handleEliminar() {
    if (guardando) return
    setGuardando(true)
    try {
      await remove(ref(db, `productos/${productoId}`))
      onCerrar()
    } catch {
      setError('No se pudo eliminar el producto. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="modal-fondo" onClick={guardando ? undefined : onCerrar}>
      <form className="modal-tarjeta" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2 className="modal-titulo">{esNuevo ? 'Nuevo producto' : 'Editar producto'}</h2>

        <label className="campo-label" htmlFor="prod-nombre-pub">Nombre para el público (el que se imprime)</label>
        <input
          id="prod-nombre-pub"
          className="campo-input"
          value={nombrePublico}
          onChange={(e) => setNombrePublico(e.target.value)}
          disabled={guardando}
          autoFocus
        />

        <label className="campo-label" htmlFor="prod-nombre-sis">Nombre en el sistema (como en la factura)</label>
        <input
          id="prod-nombre-sis"
          className="campo-input"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          disabled={vieneDelSistema || guardando}
          placeholder={vieneDelSistema ? '' : 'Opcional, si no se usa el mismo'}
        />

        <label className="campo-label" htmlFor="prod-precio">Precio de venta (₡)</label>
        <input
          id="prod-precio"
          className="campo-input campo-monto"
          type="number"
          inputMode="numeric"
          min="1"
          value={precio}
          onChange={(e) => setPrecio(e.target.value)}
          disabled={guardando}
        />

        <label className="campo-label" htmlFor="prod-codigos">Códigos de barras (opcional)</label>
        <input
          id="prod-codigos"
          className="campo-input"
          inputMode="numeric"
          value={codigos}
          onChange={(e) => setCodigos(e.target.value)}
          placeholder="Separados por coma si son varios"
          disabled={guardando}
        />

        {vieneDelSistema && (
          <p className="texto-trazabilidad texto-producto-sistema">
            Viene del sistema de ventas. El nombre del sistema y el precio se actualizan al importar; el nombre para
            el público no. Si cambiás el precio acá, la próxima importación lo vuelve a poner con el del sistema.
          </p>
        )}

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        {confirmandoBorrado ? (
          <div className="confirmacion-borrado">
            <p>
              <strong>¿Eliminar {nombrePublicoDe(producto)} ({formatColones(producto.precio)})?</strong>
            </p>
            <p>Este producto se borrará de la lista de etiquetas. Esta acción no se puede deshacer.</p>
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={() => setConfirmandoBorrado(false)} disabled={guardando}>
                No, conservar
              </button>
              <button className="btn-peligro" type="button" onClick={handleEliminar} disabled={guardando}>
                {guardando ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {!esNuevo && !vieneDelSistema && (
              <div className="modal-acciones-secundarias">
                <button className="btn-peligro-texto" type="button" onClick={() => setConfirmandoBorrado(true)} disabled={guardando}>
                  Eliminar producto
                </button>
              </div>
            )}
            <div className="modal-acciones">
              <button className="btn-secundario" type="button" onClick={onCerrar} disabled={guardando}>
                Cancelar
              </button>
              <button className="btn-primario" type="submit" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar producto'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
