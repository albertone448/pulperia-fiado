const fs = require('fs')
const path = require('path')
const { generarImagenRecordatorio } = require('./comprobanteImagen')

const ahora = Date.now()
const dia = 24 * 60 * 60 * 1000

const buffer = generarImagenRecordatorio({
  nombre: 'Cliente de Prueba',
  telefono: '8888-1234',
  saldo: 18500,
  limite: 50000,
  movimientos: [
    { tipo: 'cargo', descripcion: 'Pan cuadrado y leche', monto: 4500, timestamp: ahora - dia, saldoDespues: 18500 },
    { tipo: 'pago', descripcion: 'efectivo', monto: 10000, timestamp: ahora - 2 * dia, saldoDespues: 14000 },
    { tipo: 'cargo', descripcion: 'Arroz, frijoles y aceite', monto: 12000, timestamp: ahora - 4 * dia, saldoDespues: 24000 },
    { tipo: 'cargo', descripcion: 'Café y azúcar', monto: 7000, timestamp: ahora - 6 * dia, saldoDespues: 12000 },
    { tipo: 'cargo', descripcion: 'Huevos', monto: 5000, timestamp: ahora - 8 * dia, saldoDespues: 5000 },
  ],
})

const salida = path.join(__dirname, 'prueba-recordatorio.png')
fs.writeFileSync(salida, buffer)
console.log(`OK: imagen de prueba generada en ${salida} (${buffer.length} bytes)`)
