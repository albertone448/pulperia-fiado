import { useState } from 'react'
import { ref, update } from 'firebase/database'
import { db } from '../firebase'
import {
  calcularDeuda,
  transaccionesDeCliente,
  calcularEstadisticasCliente,
  calcularSaldosAcumulados,
} from '../utils/deudas'
import { formatColones, formatFechaHora } from '../utils/dateUtils'
import { construirTicketCliente, copiarParaWhatsApp } from '../utils/ticket'
import { compartirImagenCliente } from '../utils/comprobanteImagen'
import NewChargeModal from './NewChargeModal'
import NewPaymentModal from './NewPaymentModal'
import EditTransactionModal from './EditTransactionModal'
import EditClientModal from './EditClientModal'
import ClientStats from './ClientStats'

const LIMITE_DEFAULT = 50000

export default function ClientDetail({ clienteId, cliente, transacciones, perfilActivo, perfiles, onVolver, onAviso }) {
  const [modal, setModal] = useState(null) // 'cargo' | 'pago' | null
  const [editando, setEditando] = useState(null) // [id, transaccion] o null
  const [editandoCliente, setEditandoCliente] = useState(false)
  const [editandoLimite, setEditandoLimite] = useState(false)
  const [nuevoLimite, setNuevoLimite] = useState(String(cliente.limite ?? LIMITE_DEFAULT))
  const [copiado, setCopiado] = useState(false)
  const [generandoImagen, setGenerandoImagen] = useState(false)

  const deuda = calcularDeuda(transacciones, clienteId)
  const limite = cliente.limite ?? LIMITE_DEFAULT
  const esEsporadico = !!cliente.esporadico
  const excedido = !esEsporadico && deuda > limite
  const estaSuspendido = !!cliente.suspendido
  const historial = transaccionesDeCliente(transacciones, clienteId)
  const estadisticasCliente = calcularEstadisticasCliente(transacciones, clienteId)
  const saldos = calcularSaldosAcumulados(transacciones, clienteId)
  const textoTicket = construirTicketCliente({
    cliente,
    deuda,
    historial,
    ultimoCero: estadisticasCliente.ultimoCero,
  })

  async function handleCopiar() {
    const ok = await copiarParaWhatsApp(textoTicket)
    if (ok) {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    }
  }

  async function handleImagenWhatsApp() {
    if (generandoImagen) return
    setGenerandoImagen(true)
    try {
      const resultado = await compartirImagenCliente({
        cliente,
        deuda,
        excedido,
        historial,
        ultimoCero: estadisticasCliente.ultimoCero,
        saldos,
      })
      if (resultado.modo === 'copiado') {
        onAviso?.('Imagen copiada. Pegala en WhatsApp con Ctrl + V.')
      } else if (resultado.modo === 'descargado') {
        onAviso?.(
          resultado.paginas === 1
            ? 'Imagen descargada para enviar por WhatsApp.'
            : `Se descargaron ${resultado.paginas} imágenes del estado de cuenta (páginas 1 a ${resultado.paginas}).`
        )
      } else if (resultado.modo === 'compartido') {
        onAviso?.('Imagen del estado de cuenta compartida.')
      }
    } catch {
      onAviso?.('No se pudo generar la imagen. Probá con "Copiar para WhatsApp".')
    } finally {
      setGenerandoImagen(false)
    }
  }

  async function guardarLimite() {
    const limiteFinal = Number(nuevoLimite) || LIMITE_DEFAULT
    await update(ref(db, `clientes/${clienteId}`), { limite: limiteFinal })
    setEditandoLimite(false)
    onAviso?.(`Límite actualizado a ${formatColones(limiteFinal)}.`)
  }

  return (
    <div className="contenedor">
      <button className="btn-link" onClick={onVolver}>
        &larr; Volver a clientes
      </button>

      <div className="tarjeta-cliente-header">
        <div>
          <h2 className="cliente-nombre-grande">
            {cliente.nombre}
            {esEsporadico && <span className="etiqueta-esporadico">Venta esporádica</span>}
          </h2>
          {cliente.telefono && <p className="cliente-telefono">{cliente.telefono}</p>}
          {cliente.correo && <p className="cliente-telefono">{cliente.correo}</p>}
          <button className="btn-link" onClick={() => setEditandoCliente(true)}>
            Editar datos del cliente
          </button>
        </div>
        <div className="cliente-deuda-box">
          <span className="cliente-deuda-label">Debe</span>
          <span className={excedido ? 'cliente-deuda-monto cliente-deuda-excedido' : 'cliente-deuda-monto'}>
            {formatColones(deuda)}
          </span>
        </div>
      </div>

      {excedido && (
        <p className="alerta-limite">
          Este cliente pasó su límite de crédito ({formatColones(limite)}).
        </p>
      )}

      {estaSuspendido && (
        <p className="alerta-suspendido">
          Cliente suspendido{cliente.suspendidoDesde ? ` desde ${formatFechaHora(cliente.suspendidoDesde)}` : ''}.
          No se le pueden anotar compras nuevas, pero sí se le pueden registrar pagos.
        </p>
      )}

      {!esEsporadico && (
        <div className="limite-editor">
          {editandoLimite ? (
            <>
              <input
                className="campo-input campo-monto campo-limite-inline"
                aria-label="Nuevo límite de crédito en colones"
                type="number"
                value={nuevoLimite}
                onChange={(e) => setNuevoLimite(e.target.value)}
              />
              <button className="btn-link" type="button" onClick={guardarLimite}>
                Guardar límite
              </button>
              <button className="btn-link" type="button" onClick={() => setEditandoLimite(false)}>
                Cancelar
              </button>
            </>
          ) : (
            <button className="btn-link" type="button" onClick={() => setEditandoLimite(true)}>
              Límite: {formatColones(limite)} (editar)
            </button>
          )}
        </div>
      )}

      <ClientStats cliente={cliente} clienteId={clienteId} transacciones={transacciones} />

      <div className="acciones-cliente">
        {!esEsporadico && (
          <button
            className="btn-primario"
            onClick={() => setModal('cargo')}
            disabled={estaSuspendido}
            title={estaSuspendido ? 'Reactivá al cliente para poder anotarle compras' : undefined}
          >
            + Anotar compra
          </button>
        )}
        <button className="btn-secundario" onClick={() => setModal('pago')}>
          + Registrar pago
        </button>
      </div>

      <div className="acciones-cliente acciones-cliente-utilidades">
        <button className="btn-utilidad" type="button" onClick={() => window.print()}>
          Imprimir estado
        </button>
        <button className="btn-utilidad" type="button" onClick={handleCopiar}>
          {copiado ? 'Copiado ✓' : 'Copiar para WhatsApp'}
        </button>
      </div>
      <div className="acciones-cliente acciones-cliente-utilidades">
        <button
          className="btn-utilidad"
          type="button"
          onClick={handleImagenWhatsApp}
          disabled={generandoImagen}
        >
          {generandoImagen ? 'Generando imagen...' : 'Imagen para WhatsApp'}
        </button>
      </div>

      <h3 className="subtitulo-historial">Historial</h3>
      <div className="lista-historial">
        {historial.length === 0 && <p className="texto-vacio">Este cliente no tiene compras ni pagos registrados.</p>}
        {historial.map(([id, t]) => (
          <button key={id} className="fila-historial" onClick={() => setEditando([id, t])}>
            <div className="fila-historial-info">
              <span className="fila-historial-desc">
                {t.descripcion?.trim() ? t.descripcion : t.tipo === 'cargo' ? 'Compra' : 'Pago'}
              </span>
              <span className="fila-historial-fecha">
                {formatFechaHora(t.timestamp)} · {t.perfilNombre}
                {t.editadoEn && ' · editado'}
              </span>
            </div>
            <div className="fila-historial-monto">
              <span className={t.tipo === 'cargo' ? 'monto-cargo' : 'monto-pago'}>
                {t.tipo === 'cargo' ? '+' : '-'}
                {formatColones(t.monto)}
              </span>
              <span className="fila-historial-saldo">Saldo {formatColones(saldos[id])}</span>
            </div>
          </button>
        ))}
      </div>

      {modal === 'cargo' && (
        <NewChargeModal
          clienteId={clienteId}
          perfilActivo={perfilActivo}
          perfiles={perfiles}
          deudaActual={deuda}
          limite={limite}
          onCerrar={() => setModal(null)}
          onAviso={onAviso}
        />
      )}
      {modal === 'pago' && (
        <NewPaymentModal
          clienteId={clienteId}
          cliente={cliente}
          deudaActual={deuda}
          perfilActivo={perfilActivo}
          perfiles={perfiles}
          onCerrar={() => setModal(null)}
          onCerradoDefinitivo={onVolver}
          onAviso={onAviso}
        />
      )}
      {editando && (
        <EditTransactionModal
          transaccionId={editando[0]}
          transaccion={editando[1]}
          clienteId={clienteId}
          cliente={cliente}
          perfilActivo={perfilActivo}
          perfiles={perfiles}
          deudaActual={deuda}
          limite={limite}
          onCerrar={() => setEditando(null)}
          onCerradoDefinitivo={onVolver}
          onAviso={onAviso}
        />
      )}
      {editandoCliente && (
        <EditClientModal
          clienteId={clienteId}
          cliente={cliente}
          deuda={deuda}
          onCerrar={() => setEditandoCliente(false)}
          onEliminado={onVolver}
          onAviso={onAviso}
        />
      )}

      <pre className="ticket-print-area">{textoTicket}</pre>
    </div>
  )
}
