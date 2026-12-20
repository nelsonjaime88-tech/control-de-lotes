# Registro de cambios

## 1.5.0 · 20/12/2026
- **Configuración › Tributación:** define cómo se clasifica cada pago para la factura electrónica.
  - *Promesa de venta o compraventa a plazos* (predeterminado): la prima, la reserva, el pago de contado y los abonos a capital van como **venta no sujeta** (el terreno no está gravado con IVA). Los intereses de financiamiento, si se cobran, van como venta gravada con IVA 13 % incluido.
  - *Arrendamiento con promesa de venta*: todo el pago va como venta gravada.
  - Recargos por mora: gravados (predeterminado) o no sujetos.
  - Opción para pedir DTE en todos los pagos (predeterminado) o solo en los que tienen monto gravado.
- El recibo muestra el desglose para el DTE (no sujeto, gravado e IVA incluido).
- "Copiar datos para Easyfact" incluye el tipo de documento, la condición de la operación, el detalle por línea con su clasificación y los totales.
- El Excel "Pagos para DTE" agrega las columnas Venta no sujeta, Venta exenta, Venta gravada e IVA 13 % incluido, y el estado "No requiere".
- Los avisos de pagos sin DTE cuentan solo los pagos que lo requieren.
- La clasificación se calcula con la configuración vigente: elígela una vez, al empezar a facturar.

## 1.4.1 · 20/12/2026
- **Logotipo del proyecto en los documentos:** recibo (PDF y en pantalla), estado de cuenta / plan de pagos y corte de caja usan el mismo encabezado, con el logotipo, el nombre legal completo en hasta dos líneas (antes se cortaba) y la dirección y el teléfono completos. Se controla con una sola casilla en Configuración › Personalización.
- Los PDF con logotipo pesan unos 25 KB (la imagen se comprime).
- La marca PREDIUM queda centrada en las pantallas de ingreso y de carga.

## 1.4.0 · 19/12/2026

Incluye también los cambios de la 1.3.1, que no llegó a publicarse.

- **Ventas al crédito en la pestaña Venta:** ya no dice "No aplica". Muestra el resumen de la venta (tipo, fecha, cliente, precio, prima, monto financiado, plazo, tasa, cuota, abonado y saldo) y permite registrar la **fecha de venta** también en créditos. Esa fecha se usa en Ventas y en el tablero.
- **Numeración de recibos (Configuración › Recibos):** muestra el último recibo emitido y el próximo. Un administrador puede fijar el número del próximo recibo, por ejemplo para continuar un talonario físico. Nunca se permite un número ya usado, y el cambio queda en la bitácora. Requiere `migracion-1.4.sql`.
- **Quitar polígonos del plano** (Respaldos › Zona protegida, o Configuración › Proyecto): quita de una vez los polígonos de los lotes, los pendientes, las zonas y, si se desea, la imagen. Conserva los registros de lotes, clientes y pagos. Antes se descarga un respaldo, y se puede deshacer con Ctrl+Z.
- Al restaurar un respaldo, la numeración de recibos solo avanza: ya no puede retroceder.

## 1.3.1 · 19/12/2026
- Corregido: en Configuración › Personalización, las muestras de color se veían amontonadas una encima de otra.
- Nuevo: el logotipo del proyecto aparece en una esquina del plano interactivo, con el nombre del proyecto y su ubicación. Se oculta al abrir el panel de un lote y se puede desactivar en Personalización.

## 1.3.0 · PREDIUM ERP · 18/12/2026

### Nuevo nombre
- El programa se llama ahora **PREDIUM ERP**, con su logotipo en el instalador, el ícono, el menú lateral, la pantalla de ingreso y el título de la ventana.
- La sesión y las preferencias de cada computadora se conservan al actualizar.

### Zonas del plano
- Cualquier figura del plano que no sea un lote se puede marcar como **calle**, **acera o pasaje**, **zona verde**, **área comunal**, **zona de protección** u **otra área**, con nombre y área en m².
- Cada zona tiene su color y muestra su nombre sobre el plano. En las calles el nombre se escribe a lo largo.
- Se pueden marcar al seleccionar una figura, al dibujar una nueva o, durante la detección, con la opción "Incorporar como".
- La leyenda, la tarjeta flotante y "Sin asignar" distinguen zonas de lotes. La numeración automática ignora las zonas, y un lote no se puede unir con una zona.
- Estadísticas y Configuración › Proyecto muestran la **distribución del terreno**: lotes, calles, zonas verdes, etc., en m², v² y porcentaje. Se usan solo las áreas escritas; no se calculan desde la imagen.
- Requiere `migracion-1.3.sql`, que agrega tres columnas sin tocar los datos.

### Personalización (Configuración › Personalización)
- Nombre del proyecto, que se ve en la barra superior y en el menú, y ubicación.
- Logotipo de la empresa, que se ve en la barra superior y, si se desea, en los recibos PDF.
- Color principal (7 opciones) y color del menú lateral (5 opciones), iguales en todas las computadoras.

### Barras de desplazamiento
- El menú lateral ya no muestra barra y cabe completo en pantallas de 900 px de alto o menos.
- El plano ya no tiene barras de desplazamiento.
- En el resto del programa, las barras son delgadas y discretas.

## 1.2.0 · 18/12/2026

### Motor de detección de lotes (corregido)
- **Causa del problema de "cero figuras":** el detector anterior solo reconocía líneas anaranjadas (o casi negras). En planos con líneas de otro color, como el azul oscuro RGB(32, 52, 68), no veía ninguna línea. Además, una regla pensada para lotes rellenos de color marcaba como dudosos todos los lotes blancos.
- Nuevo motor que prueba tres métodos (contraste con el fondo, líneas de color y umbral adaptativo para escaneos) y elige el mejor. Funciona con líneas de cualquier color.
- Corre en segundo plano (Web Worker), con barra de progreso y botón para cancelar.
- Lectura de geometría vectorial: SVG (línea, polilínea, polígono, rectángulo, trayectos con curvas y arcos, grupos, transformaciones, viewBox), PDF de dibujo y DXF (líneas, polilíneas con arcos, arcos, círculos, elipses, splines, bloques insertados y capas). Reconstruye los lotes aunque estén dibujados con líneas sueltas: une extremos cercanos, corta en las intersecciones, quita líneas sueltas y forma las regiones cerradas.
- En DXF con unidades, muestra el área real en m² y varas². En imágenes no se calcula área real.
- PDF escaneado: se detecta y se analiza como imagen. DWG: mensaje con la alternativa (exportar a DXF o PDF).
- Cada figura tiene un nivel de confianza y sus motivos. Si no hay lotes, se explica la causa técnica y qué ajuste cambiar.
- Nuevos ajustes: método, área máxima, simplificación de bordes, tolerancia para unir extremos y capas.

### Interfaz
- Sistema de diseño nuevo: paleta empresarial, fuente Inter incluida en el programa (funciona sin internet), iconos Lucide, tooltips y avisos tipo toast.
- Menú lateral contraíble (230 px / 64 px) y ocultable, agrupado en General, Gestión inmobiliaria, Gestión financiera, Informes y Administración.
- Barra superior: nombre del proyecto, buscador global de lotes y clientes (Ctrl+K), estado de guardado, notificaciones y menú de perfil (cambiar contraseña, buscar actualizaciones, cerrar sesión).
- Cada módulo es una vista independiente. La configuración y los respaldos ya no aparecen debajo del plano.

### Inicio (tablero)
- Indicadores: total de lotes, disponibles, reservados, vendidos, porcentaje de comercialización, valor del inventario, valor vendido, total cobrado, saldo por cobrar y cartera vencida.
- Gráficos de distribución de lotes, cobros mensuales y evolución de ventas.
- Listas de próximos vencimientos, clientes atrasados, últimos pagos y actividad reciente.
- Filtros por período, manzana y estado. Cada tarjeta abre su módulo.

### Plano interactivo
- Ocupa toda el área disponible. Barra flotante de herramientas, pantalla completa, zoom con la rueda del mouse y leyenda con conteos.
- Panel lateral solo al seleccionar un lote. Tarjeta flotante al pasar el mouse (número, manzana, área, precio y estado).
- Números ajustados al tamaño de cada lote, y opción para ocultarlos.
- Nuevas herramientas: **Rehacer** (Ctrl+Y), **Unir dos lotes** contiguos y **Numerar lotes**. La numeración puede ir por filas o columnas, seguir una trayectoria o el orden en que se marquen los lotes. Admite prefijo, número inicial, dígitos y manzana, muestra una vista previa en el plano y avisa de números repetidos.
- Colores nuevos por estado. El estado financiero (al día o en mora) se separa del estado comercial y ningún lote se cuenta dos veces.

### Expediente del lote
- Pestañas Información, Cliente, Venta, Financiamiento, Cuotas, Pagos, Documentos e Historial.
- Resumen con precio, área en m² y v², precio por unidad, abonado, saldo, cuotas vencidas y próximo vencimiento.
- Acciones rápidas según el rol del usuario.

### Módulos
- Lotes, Reservaciones, Ventas y Financiamientos con tablas que tienen búsqueda, filtros, orden por columna, páginas, selección múltiple, totales, menú de acciones y exportación a Excel.
- Cobros, Cuentas por cobrar, Vencimientos, Morosidad y Reportes muestran cada uno sus secciones.
- Estadísticas: avance por manzana, cobros de 24 meses y cobros por forma de pago.
- Configuración con pestañas: General, Empresa, Proyecto, Parámetros financieros (valores por defecto para nuevos créditos), Recargos, WhatsApp, Recibos, Usuarios, Seguridad y Respaldos.
- Respaldos: descarga en archivo, restauración desde archivo y zona protegida. Antes de restaurar o borrar se descarga un respaldo automáticamente.

### Base de datos
- `migracion-1.2.sql`: agrega el estado "Bloqueado". No modifica ni borra datos. Mientras no se ejecute, esa opción no aparece.

### Sin cambios
Las reglas financieras se mantienen: cuota fija (sistema francés), recargos por mora, prima, reserva, anulación solo por administradores y numeración de recibos. También se mantienen el inicio de sesión, los roles y la actualización automática.
