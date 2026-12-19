# Registro de cambios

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
