import { useState, useEffect } from 'react'
import { ref, push, update } from 'firebase/database'
import { db } from '../firebase'

export default function ProfileSelector({ perfiles, onSeleccionar, onCerrarSesion }) {
  const [perfilParaPin, setPerfilParaPin] = useState(null) // id del perfil al que se le va a pedir PIN
  const [pinIngresado, setPinIngresado] = useState('')
  const [error, setError] = useState('')
  const [creando, setCreando] = useState(false)

  const listaPerfiles = Object.entries(perfiles || {})

  function abrirPin(id) {
    setPerfilParaPin(id)
    setPinIngresado('')
    setError('')
  }

  function digitar(num) {
    if (pinIngresado.length >= 4) return
    const nuevoPin = pinIngresado + num
    setPinIngresado(nuevoPin)
    if (nuevoPin.length === 4) {
      verificarPin(nuevoPin)
    }
  }

  function verificarPin(pin) {
    const perfil = perfiles[perfilParaPin]
    if (perfil && String(perfil.pin) === pin) {
      onSeleccionar(perfilParaPin)
    } else {
      setError('PIN incorrecto')
      setTimeout(() => {
        setPinIngresado('')
        setError('')
      }, 700)
    }
  }

  // Permite escribir el PIN con el teclado físico, además de tocar los números en pantalla.
  useEffect(() => {
    if (!perfilParaPin) return
    function manejarTecla(e) {
      if (e.key >= '0' && e.key <= '9') {
        digitar(e.key)
      } else if (e.key === 'Backspace') {
        setPinIngresado((p) => p.slice(0, -1))
      }
    }
    window.addEventListener('keydown', manejarTecla)
    return () => window.removeEventListener('keydown', manejarTecla)
  }, [perfilParaPin, pinIngresado])

  if (creando) {
    return <CrearPerfil onCancelar={() => setCreando(false)} onCreado={() => setCreando(false)} />
  }

  if (perfilParaPin) {
    const perfil = perfiles[perfilParaPin]
    return (
      <div className="pantalla-centrada">
        <div className="tarjeta-pin">
          <button className="btn-link" onClick={() => setPerfilParaPin(null)}>
            &larr; Volver
          </button>
          <h2 className="pin-titulo">Hola, {perfil?.nombre}</h2>
          <p className="pin-sub">Ingresá tu PIN</p>
          <div className="pin-puntos">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i < pinIngresado.length ? 'pin-punto pin-punto-lleno' : 'pin-punto'} />
            ))}
          </div>
          {error && <p className="mensaje-error" role="alert">{error}</p>}
          <div className="pin-teclado">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button key={n} className="pin-tecla" type="button" onClick={() => digitar(String(n))}>
                {n}
              </button>
            ))}
            <button
              className="pin-tecla pin-tecla-borrar"
              type="button"
              aria-label="Borrar último dígito"
              onClick={() => setPinIngresado((p) => p.slice(0, -1))}
            >
              Borrar
            </button>
            <button className="pin-tecla" type="button" onClick={() => digitar('0')}>
              0
            </button>
            <span />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="pantalla-centrada">
      <div className="selector-perfiles">
        <h1 className="selector-titulo">¿Quién sos?</h1>
        <div className="lista-perfiles">
          {listaPerfiles.map(([id, perfil]) => (
            <button key={id} className="perfil-card" onClick={() => abrirPin(id)}>
              <span className="perfil-avatar">{perfil.nombre?.[0]?.toUpperCase()}</span>
              <span className="perfil-nombre">{perfil.nombre}</span>
            </button>
          ))}
          <button className="perfil-card perfil-card-nuevo" onClick={() => setCreando(true)}>
            <span className="perfil-avatar perfil-avatar-nuevo">+</span>
            <span className="perfil-nombre">Nuevo perfil</span>
          </button>
        </div>
        <button className="btn-link" onClick={onCerrarSesion}>
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

function CrearPerfil({ onCancelar, onCreado }) {
  const [nombre, setNombre] = useState('')
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (guardando) return
    setError('')
    if (nombre.trim().length < 2) {
      setError('Escribí un nombre de al menos 2 letras.')
      return
    }
    if (!/^\d{4}$/.test(pin1)) {
      setError('El PIN debe tener exactamente 4 números.')
      return
    }
    if (pin1 !== pin2) {
      setError('Los dos PIN no coinciden. Escribilos igual en ambos campos.')
      return
    }
    setGuardando(true)
    try {
      const nuevoRef = push(ref(db, 'perfiles'))
      await update(nuevoRef, { nombre: nombre.trim(), pin: pin1 })
      onCreado()
    } catch {
      setError('No se pudo crear el perfil. Revisá la conexión e intentá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="pantalla-centrada">
      <form className="tarjeta-login" onSubmit={handleSubmit}>
        <h2 className="tarjeta-login-titulo">Nuevo perfil</h2>

        <label className="campo-label" htmlFor="perfil-nombre">Nombre</label>
        <input
          id="perfil-nombre"
          className="campo-input"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          disabled={guardando}
          autoFocus
        />

        <label className="campo-label" htmlFor="perfil-pin1">PIN (4 números)</label>
        <input
          id="perfil-pin1"
          className="campo-input"
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pin1}
          onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))}
          disabled={guardando}
        />

        <label className="campo-label" htmlFor="perfil-pin2">Repetí el PIN</label>
        <input
          id="perfil-pin2"
          className="campo-input"
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pin2}
          onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
          disabled={guardando}
        />

        {error && <p className="mensaje-error" role="alert">{error}</p>}

        <button className="btn-primario" type="submit" disabled={guardando}>
          {guardando ? 'Creando...' : 'Crear perfil'}
        </button>
        <button className="btn-secundario" type="button" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </button>
      </form>
    </div>
  )
}
