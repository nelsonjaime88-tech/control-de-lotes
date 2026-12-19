# Resultados de las pruebas · versión 1.2.0

Pruebas automáticas en Chromium (el mismo motor que usa el programa de escritorio), con una base de datos simulada que reproduce Supabase. Datos de prueba: el respaldo con 136 lotes, 81 clientes y 848 pagos.

## Detección de lotes con el plano real (2580 × 1960 px, líneas azul oscuro)

Conteo manual de referencia: **57 lotes** (curva superior 14, arriba a la derecha 3, franja derecha 11, curva izquierda 8, manzana central 7, franja inferior 14).

| Caso | Detectados | Correctos | Omitidos | Figuras incorrectas | Duplicados |
|---|---|---|---|---|---|
| PNG original | 57 | 57 | 0 | 0 | 0 |
| Reducido a 1600 px | 57 | 57 | 0 | 0 | 0 |
| Reducido a 1000 px | 57 | 57 | 0 | 0 | 0 |
| Escaneo simulado (gris, girado 1.2°, ruido, iluminación desigual, JPG) | 57 | 57 | 0 | 0 | 0 |
| PDF escaneado (la misma imagen) | 57 | 57 | 0 | 0 | 0 |
| Convertido a SVG (polígonos con lados compartidos) | 57 | 57 | 0 | 0 | 0 |

Hay 51 lotes recomendados y 6 marcados para revisión. Los 6 son los de borde curvo o forma irregular, y son lotes reales: se muestran para revisión y no se descartan.

**Primer plano (líneas anaranjadas, fondo crema):** 158 figuras, 132 recomendadas. La versión 1.1 daba 159 figuras y 121 recomendadas.

## Formatos vectoriales (archivos de prueba con cantidad conocida)

- **SVG:** 24 de 24 lotes. Incluye líneas sueltas, un corte de 0.3 unidades, un sobrepaso, un sector curvo con arcos dentro de un grupo rotado, dos polígonos que comparten un lado, cotas y marco.
- **DXF en metros:** 27 de 27 lotes, con áreas exactas (24, 40, 48 y 53.06 m²). Incluye arcos, una polilínea con arco, un bloque insertado dos veces (una rotada) y una capa de cotas.
- **PDF vectorial:** 22 de 22 lotes, con curvas Bézier y transformaciones.
- **DWG:** mensaje con la alternativa.
- **Imagen sin líneas:** muestra el motivo técnico.
- **Cancelar un análisis en curso:** funciona.

## Funciones (todas correctas)

**Ingreso y datos**
- Inicio de sesión, cambio de contraseña y recuperación con código.
- Respaldo restaurado sin pérdida: 136 lotes, 81 clientes y 848 pagos. Antes de restaurar se descargó el respaldo automático.

**Tablero y navegación**
- Navegación por los 18 módulos sin errores.
- El tablero coincide con los cálculos directos: 136 lotes, 71 vendidos y 52.2 % de comercialización.
- Cada tarjeta del tablero abre su módulo con el filtro aplicado.

**Tablas**
- Filtros: crédito 48 y en mora 6.
- Orden por columna, totales, páginas y exportación a Excel.

**Expediente y cobros**
- Expediente con 8 pestañas y 60 cuotas en el plan.
- Pago registrado desde la pestaña Pagos, con su recibo.
- Reserva desde la acción rápida, guardada en la base.
- Pago por transferencia con banco y DTE.
- Anulación con motivo y sello ANULADO.
- "Deshacer" rechazado en pagos.

**Clientes y documentos**
- Clientes: ficha, NIT y documento adjunto, que se abre con su programa.

**Reportes y configuración**
- Cobros, Cuentas por cobrar, Vencimientos, Morosidad y Reportes, cada uno con sus secciones.
- Archivos generados: PDF de recibos, PDF de corte de caja, Excel de DTE y Excel contable.
- Configuración con 10 pestañas y parámetros financieros guardados.
- Bitácora, buscador global, notificaciones, menú de perfil y menú contraíble (64 px y 230 px).

**Plano**
- Unir dos lotes vecinos: 51 → 50, con deshacer y rehacer correctos.
- Numeración automática: 50 lotes A-001…A-050 sin repetidos, en orden por filas y con vista previa en el plano.
- Detectar de nuevo marca los polígonos ya guardados.

**Roles**
- **Cobros:** sin Importaciones, Usuarios ni Bitácora. Herramientas del plano bloqueadas. Puede registrar pagos y no puede anular.
- **Consulta:** solo consulta, sin formulario de pago.
- "Bloqueado" se oculta mientras falta `migracion-1.2.sql`.

**Base de datos**
- `migracion-1.2.sql` en PostgreSQL 16: se ejecutó dos veces sin errores, acepta "bloq" y rechaza estados inválidos.

## Resoluciones y escalado de Windows (simulado)

1366×768 al 100 %, 1366×768 al 125 %, 1920×1080 al 150 %, 1600×900, 1920×1080 y 2560×1440: ningún módulo se desborda y no hay errores. El plano ocupa del 64 % al 84 % de la pantalla, y del 85 % al 90 % del área disponible sin contar el menú y la barra superior.

## Limitaciones pendientes

- **Varios proyectos:** el programa maneja un solo proyecto. El filtro de proyecto del tablero queda preparado.
- **OCR:** no lee todavía los números impresos en el plano.
- **Asistente de importación:** la importación usa el panel de revisión dentro del plano, no un asistente separado de cinco pasos.
- **Geometría vectorial:** solo se usa en la sesión en que se sube el archivo. Después se analiza la imagen guardada.
- **Unir lotes:** solo une figuras contiguas, y no une dos lotes que ya tienen registro.
- **Pruebas faltantes:** no se probó en Windows real, con Supabase real ni la actualización automática de 1.1 a 1.2. Esas pruebas se hacen al instalar.
