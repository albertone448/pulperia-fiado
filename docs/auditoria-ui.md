---
title: Auditoría visual y de accesibilidad (UI)
slug: auditoria-ui
description: Análisis completo de legibilidad, contraste, botones, formularios, consistencia visual y lenguaje para usuarios adultos no tecnológicos.
---

# Auditoría visual y de accesibilidad (UI)

Esta auditoría evalúa todas las pantallas de la aplicación web pensando en su público real: personas adultas con poca experiencia tecnológica que usan el sistema en mostrador mientras atienden el negocio, muchas veces con prisa.

El objetivo es mejorar la lectura, reducir errores de toque y dar confirmaciones claras **sin agregar pasos, menús ni complejidad** y **sin modificar la lógica de dinero ni la estructura de Firebase**.

## Prioridad alta

### 1. Contraste insuficiente en texto secundario, bordes de campos y montos de pago
- **Pantalla o componente:** Global ([`src/index.css`](../src/index.css)).
- **Problema:** `--color-borde` (`#e7e2ee` sobre `#ffffff`) tiene un contraste aproximado de 1.25:1, muy por debajo del 3:1 requerido por WCAG 2.1 AA para identificar campos de texto y botones con borde. `--color-texto-suave` (`#75717e`) sobre fondo `#faf7fc` y con `opacity: 0.85` en `.resumen-total-detalle` cae por debajo de 4.5:1. El verde de pagos (`.monto-pago: #2e8b57`) tiene contraste ~4.25:1 sobre blanco, insuficiente para texto normal.
- **Por qué afecta a este usuario:** Personas con vista cansada o bajo luz fuerte del local no distinguen dónde termina un campo para escribir ni leen con facilidad montos verdes o textos aclaratorios.
- **Corrección propuesta:** Oscurecer `--color-texto-suave` a `#555162` (>7:1), definir `--color-borde-campo: #8c869c` (>3.4:1) para `input`, `select` y controles interactivos, y oscurecer el verde de pagos a `#1d6f42` (~6.1:1).

### 2. Tamaños de texto por debajo del mínimo legible
- **Pantalla o componente:** Global ([`src/index.css`](../src/index.css)), historial, tarjetas de estadísticas y tabla semanal.
- **Problema:** `body` no fija tamaño base explícito. `.campo-label` está en `13px`, `.fila-historial-fecha`, `.fila-historial-saldo`, `.texto-trazabilidad` y `.resumen-total-detalle` en `12px`, `.tabla-semanas` en `13px` (encabezados `11px`), `.etiqueta-alerta` en `11px`, y `.etiqueta-suspendido` / `.etiqueta-esporadico` en `10px`.
- **Por qué afecta a este usuario:** Para adultos de edad media o mayor, textos de 10 a 13 px obligan a acercarse a la pantalla y aumentan la probabilidad de leer mal un saldo o una fecha.
- **Corrección propuesta:** Fijar `16px` y `line-height: 1.45` en `body`; llevar etiquetas de formulario a `15px` en color oscuro, nombres y descripciones a `16px`, información secundaria y tabla semanal a mínimo `14px`, y etiquetas de estado a mínimo `13px` con buen contraste.

### 3. Foco de teclado invisible en campos y botones
- **Pantalla o componente:** Global ([`src/index.css`](../src/index.css)).
- **Problema:** `.campo-input:focus` elimina `outline` y solo cambia 1px el borde; botones, pestañas y filas de listas no tienen `:focus-visible`.
- **Por qué afecta a este usuario:** Quien usa teclado físico en la computadora de caja (o lector de códigos de barras en Etiquetas) pierde referencia de qué campo o botón está seleccionado.
- **Corrección propuesta:** Agregar `:focus-visible` con contorno visible (`3px solid var(--color-morado)`, `outline-offset: 2px`) en todos los elementos interactivos y un halo de foco claro en `.campo-input:focus`.

### 4. Áreas de clic o toque menores a 44 x 44 px
- **Pantalla o componente:** Global ([`src/index.css`](../src/index.css)), `ClientDetail.jsx`, `NewPaymentModal.jsx`, `EditTransactionModal.jsx`, `Etiquetas.jsx`.
- **Problema:** `.btn-link` (`padding: 6px 0`), `.btn-peligro-texto` (sin padding), `.btn-quitar-fila` (solo `×` de ~20px) y los botones inline de editar límite tienen alturas menores a 44 px.
- **Por qué afecta a este usuario:** Al tocar en celular o tablet con prisa, un botón pequeño provoca toques fallidos o presionar la fila equivocada.
- **Corrección propuesta:** Garantizar `min-height: 44px` en todos los botones, pestañas y enlaces de acción, y `min-width: 44px; min-height: 44px` en `.btn-quitar-fila` y `.btn-orden`.

### 5. Sin confirmación visible al guardar operaciones
- **Pantalla o componente:** `ClientDetail.jsx`, `ClientList.jsx`, `NewChargeModal.jsx`, `NewPaymentModal.jsx`, `EditTransactionModal.jsx`, `EditClientModal.jsx`.
- **Problema:** Al anotar una compra, registrar un pago o guardar cambios, el modal simplemente desaparece sin confirmar lo que ocurrió.
- **Por qué afecta a este usuario:** Un adulto poco acostumbrado a sistemas digitales duda si el cobro o el fiado se guardó de verdad y puede registrarlo dos veces.
- **Corrección propuesta:** Mostrar un aviso temporal claro y de alto contraste (`role="status"`) en la parte superior tras guardar, por ejemplo: `"Compra de ₡3,500 anotada"`, `"Pago de ₡5,000 registrado"` o `"Datos del cliente guardados"`.

### 6. Falta de estado de carga en formularios que escriben en Firebase
- **Pantalla o componente:** `NewChargeModal.jsx`, `NewPaymentModal.jsx`, `EditTransactionModal.jsx`, `ClientList.jsx`, `EditClientModal.jsx`, `ProductoModal.jsx`.
- **Problema:** Los formularios llaman `update()`/`push()`/`remove()` sin `await` ni bloqueo de botón durante el envío.
- **Por qué afecta a este usuario:** Si la conexión está lenta y la persona toca "Guardar" dos veces seguidas, puede duplicar una compra o un pago.
- **Corrección propuesta:** Manejar el envío con `async/await`, deshabilitar el botón mientras guarda (`"Guardando..."`) y mostrar un error sencillo si falla la conexión.

### 7. Total sin formato de colones y botones genéricos en modales de dinero
- **Pantalla o componente:** `NewPaymentModal.jsx`, `NewChargeModal.jsx`, `EditTransactionModal.jsx`, `ClientList.jsx`, `EditClientModal.jsx`.
- **Problema:** `NewPaymentModal.jsx` muestra `Total: {total.toLocaleString('es-CR')}` sin el símbolo `₡`. Las filas de método y monto en pagos no tienen etiquetas visibles encima. Varios botones primarios dicen solo `"Guardar"` en lugar de la acción concreta.
- **Por qué afecta a este usuario:** Ver el símbolo `₡` evita confundir montos con cantidades; las etiquetas visibles y botones específicos (`"Anotar compra"`, `"Registrar pago"`, `"Guardar cliente"`) reducen dudas al operar rápido.
- **Corrección propuesta:** Usar `formatColones(total)`, agregar etiquetas visibles (`Método de pago` y `Monto (₡)`) sobre las filas de pago, y usar verbos concretos en los botones principales.

## Prioridad media

### 8. Botón de orden en Estadísticas usa solo una flecha (`↓`/`↑`)
- **Pantalla o componente:** `Statistics.jsx`.
- **Problema:** El botón `.btn-orden` muestra únicamente `↓` o `↑`; su significado solo aparece en el atributo `title` (requiere pasar el mouse por encima).
- **Por qué afecta a este usuario:** En celular/tablet no existe hover, y una flecha suelta no explica si ordena de mayor a menor o al revés.
- **Corrección propuesta:** Mostrar texto legible junto a la flecha (`"↓ Mayor a menor"` / `"↑ Menor a mayor"`).

### 9. Acción peligrosa ("Eliminar") en la misma fila que Cancelar y Guardar
- **Pantalla o componente:** `EditTransactionModal.jsx`.
- **Problema:** El botón `"Eliminar"` comparte la misma fila que `"Cancelar"` y `"Guardar"`, y su confirmación (`"¿Seguro que querés eliminar esta transacción?"`) no explica qué pasa con el saldo del cliente.
- **Por qué afecta a este usuario:** Colocar una acción destructiva junto a los botones habituales aumenta el riesgo de borrar un movimiento por error y genera miedo al no explicar el efecto.
- **Corrección propuesta:** Mover `"Eliminar movimiento"` a una zona separada arriba de los botones principales y explicar en la confirmación que el saldo del cliente se recalculará y la acción no se puede deshacer.

### 10. Formato de fecha con mes abreviado en lugar de `dd/mm/aaaa`
- **Pantalla o componente:** `src/utils/dateUtils.js` (`formatFechaHora`).
- **Problema:** Las fechas se muestran como `"18 jul 2026, 2:45 p.m."` en lugar de `dd/mm/aaaa`.
- **Por qué afecta a este usuario:** El formato `dd/mm/aaaa` es el estándar cotidiano en Costa Rica y resulta más rápido de escanear en listas e historiales.
- **Corrección propuesta:** Formatear la fecha en `formatFechaHora` como `dd/mm/aaaa` (por ejemplo, `"18/07/2026, 2:45 p.m."`), sin alterar `toFechaCR` ni ninguna lógica de cálculo.

### 11. Uso de tres familias tipográficas y títulos en mayúsculas condensadas
- **Pantalla o componente:** `index.html`, `src/index.css`.
- **Problema:** Se cargan 3 fuentes (`Inter`, `DM Mono` y `Bebas Neue`). `Bebas Neue` renderiza todo en mayúsculas estrechas, menos legibles para adultos mayores.
- **Por qué afecta a este usuario:** Dos familias consistentes (`Inter` para textos/títulos y `DM Mono` para montos) mejoran la lectura rápida y dan un aspecto más limpio y profesional.
- **Corrección propuesta:** Usar `Inter` (peso 700/800) para títulos y texto general, y `DM Mono` para cifras de dinero.

### 12. Etiquetas sin `htmlFor`/`id`, errores genéricos y estado vacío confuso al buscar
- **Pantalla o componente:** `Login.jsx`, `ClientList.jsx`, `NewChargeModal.jsx`, `NewPaymentModal.jsx`, `EditClientModal.jsx`, `ProfileSelector.jsx`.
- **Problema:** Los `<label>` no se enlazan con `htmlFor`/`id`; algunos errores no indican cómo corregir el dato (`"Poné un monto válido"`); al buscar un cliente inexistente en `ClientList.jsx`, el mensaje dice `"No hay clientes todavía. Creá el primero."` aunque sí existan clientes.
- **Por qué afecta a este usuario:** Tocar la etiqueta no enfoca el campo; un mensaje confuso al buscar puede hacer pensar que se borraron todos los clientes.
- **Corrección propuesta:** Enlazar etiquetas con `htmlFor`/`id`, mejorar textos de error con indicaciones claras, y diferenciar el estado vacío de búsqueda (`"No se encontró ningún cliente con ese nombre."`) del estado sin clientes.

### 13. Jerarquía visual de botones y adaptación de tablas en pantallas angostas
- **Pantalla o componente:** `ClientDetail.jsx`, `DailySummary.jsx`, `ResumenSemanal.jsx`.
- **Problema:** En `ClientDetail.jsx`, los botones `"Imprimir"` y `"Copiar para WhatsApp"` tienen el mismo peso visual que `"Registrar pago"`. En `DailySummary.jsx`, la etiqueta `"Fecha"` queda al costado del campo en vez de arriba, y aparece `"Sinpe"` en vez de `"SINPE"`. En `ResumenSemanal.jsx`, la tabla puede desbordarse en móviles de 360 px y no aplica `DM Mono` en todas las columnas numéricas.
- **Por qué afecta a este usuario:** Cuando todos los botones compiten visualmente, cuesta encontrar la acción principal de caja (`Anotar compra` / `Registrar pago`).
- **Corrección propuesta:** Crear estilo `.btn-utilidad` (más discreto) para Imprimir y Copiar, ubicar la etiqueta `Fecha` encima del selector, unificar `"SINPE"`, y envolver `.tabla-semanas` en un contenedor con desplazamiento horizontal y fuente monoespaciada alineada a la derecha.

### 14. Valores de estilo repetidos sin centralizar
- **Pantalla o componente:** `src/index.css`.
- **Problema:** Varios colores (`#fff`, `#2e8b57`), radios y sombras se repiten de forma suelta en el archivo.
- **Por qué afecta a este usuario:** Dificulta mantener consistencia de contraste y espaciados cuando el sistema crece.
- **Corrección propuesta:** Centralizar variables de color (incluyendo éxito/confirmación y bordes de campo) y sombras en `:root`.

## Prioridad baja (documentados para evaluación futura, sin implementar en esta fase)

### 15. Descarte inmediato de etiquetas pendientes sin confirmación
- **Pantalla o componente:** `Etiquetas.jsx`.
- **Problema:** El botón `×` en la lista de pendientes quita el producto de pendientes en un solo clic.
- **Por qué afecta a este usuario:** Un toque accidental puede ocultar un producto que sí necesitaba etiqueta.
- **Corrección propuesta:** Evaluar si conviene agregar confirmación o un botón temporal de "Deshacer" (no se implementa aún para no ralentizar el flujo diario sin validar con el usuario).

### 16. Atajo "Pagar saldo completo" en el modal de pagos (implementado)
- **Pantalla o componente:** `NewPaymentModal.jsx`.
- **Problema:** Si el cliente paga todo lo que debe, el cajero debía digitar el saldo manualmente (por ejemplo `35670`).
- **Por qué afecta a este usuario:** Rellenar el saldo exacto con un toque evita errores de tipeo en montos con varios dígitos.
- **Resolución aplicada:** Se agregó el botón `"Pagar saldo completo (₡...)"` (visible cuando `deudaActual > 0`), que completa el campo de monto sin enviar automáticamente para permitir elegir el método de pago y confirmar.

### 17. Búsqueda de clientes por número de teléfono
- **Pantalla o componente:** `ClientList.jsx`.
- **Problema:** El buscador solo filtra por `cliente.nombre`.
- **Por qué afecta a este usuario:** Si hay dos clientes con nombre parecido, poder buscar por teléfono agilizaría encontrarlos.
- **Corrección propuesta:** Incluir coincidencia opcional por teléfono en el filtro local (mejora menor).

### 18. Indicador visual cuando no hay conexión a internet
- **Pantalla o componente:** `App.jsx`.
- **Problema:** No hay un aviso visible si la tienda pierde conexión temporalmente con Firebase.
- **Por qué afecta a este usuario:** Podría hacer creer que la app no responde cuando en realidad falta internet.
- **Corrección propuesta:** Evaluar un aviso discreto conectado a `.info/connected` de Firebase en una iteración posterior.

## Documentación relacionada

- [Arquitectura del sistema](./architecture.md)
- [CI/CD y despliegue](./ci-cd-and-deployment.md)
- [Desarrollo local](./local-development.md)
