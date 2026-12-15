# Control de lotes · programa para Windows

Programa instalable para controlar la venta de lotes sobre el plano: estados, clientes, cuotas, recibos, recargos por mora, reporte de cobros y usuarios con roles. Varias oficinas trabajan sobre los mismos datos al mismo tiempo, y el programa se actualiza solo cuando publicas una versión nueva.

## Cómo está armado

| Parte | Qué hace | Dónde vive |
|---|---|---|
| Programa de Windows (Electron) | La pantalla que usa cada persona | En cada computadora |
| Base de datos (Supabase) | Lotes, pagos, usuarios, plano | En la nube, compartida |
| Versiones (GitHub) | Guarda cada instalador nuevo | En tu cuenta de GitHub |

Los permisos de cada rol los hace cumplir la base de datos, no solo la pantalla:

- **Administrador:** todo.
- **Cobros y ventas:** estado de los lotes, clientes, pagos y recibos. No puede mover polígonos, exonerar recargos ni borrar pagos.
- **Consulta:** solo ver y descargar.

Los números de recibo también los asigna la base de datos, así que nunca se repiten aunque cobren dos oficinas a la vez.

---

## Paso 1 · Crear la base de datos (una sola vez)

1. Entra a <https://supabase.com>, crea una cuenta y luego un proyecto nuevo (**New project**). Anota la contraseña de la base de datos en un lugar seguro.
2. Cuando el proyecto esté listo, abre **SQL Editor › New query**. Pega todo el contenido del archivo `supabase/schema.sql` y pulsa **Run**. Debe terminar sin errores.
3. En **Authentication › Sign In / Providers › Email** decide si quieres confirmación por correo:
   - Si la dejas activada, cada persona debe confirmar su correo antes de entrar. El envío gratuito de Supabase permite pocos correos por hora.
   - Si la desactivas (**Confirm email** apagado), la cuenta queda lista al crearla. Igual tendrá que activarla un administrador.
4. En **Project Settings › API Keys** copia dos datos para el paso 3:
   - la **URL del proyecto** (`https://xxxx.supabase.co`),
   - la clave **publishable** o **anon public**.

   No uses nunca la clave *secret* ni *service_role*.

## Paso 2 · Subir el programa a GitHub (una sola vez)

1. Crea una cuenta en <https://github.com> y un repositorio nuevo llamado `control-de-lotes`.
   - Márcalo como **Public**: así los programas instalados pueden descargar las actualizaciones sin contraseña.
   - El código no contiene claves privadas. La clave pública de Supabase está protegida por los permisos del paso 1.
2. Sube todos los archivos de esta carpeta al repositorio. La forma más fácil es **GitHub Desktop**: *Add local repository* › *Publish*. Incluye la carpeta oculta `.github`.
3. *(Opcional, recomendado)* Antes de subirlos, abre `app/config.js` y pega la URL y la clave pública del paso 1. Así las computadoras se conectan solas. Si lo dejas vacío, el programa las pide la primera vez en cada equipo.

## Paso 3 · Publicar la primera versión

1. En GitHub, abre la pestaña **Actions**. Si lo pide, actívalas con *I understand my workflows, go ahead and enable them*.
2. Elige **Publicar versión** › **Run workflow** › **Run workflow**.
3. Espera unos 5 a 10 minutos hasta que aparezca el visto verde.
4. En la página principal del repositorio, sección **Releases**, aparece la versión `v1.0.0` con el archivo **Control-de-lotes-Setup-1.0.0.exe**.

## Paso 4 · Instalar en cada computadora

1. Descarga `Control-de-lotes-Setup-x.y.z.exe` desde **Releases** y ábrelo.
2. Windows mostrará "Windows protegió su PC" porque el instalador no tiene firma digital. Pulsa **Más información › Ejecutar de todas formas**. *(Para quitar ese aviso hay que comprar un certificado de firma de código; se puede agregar después.)*
3. Abre **Control de lotes** desde el escritorio o el menú Inicio.
4. **La primera cuenta que se cree será el administrador.** Créala tú primero.
5. Las demás personas crean su cuenta desde la misma pantalla. Quedan "pendientes" hasta que el administrador las active en **Configuración › Usuarios y permisos** y les asigne un rol.

## Paso 5 · Pasar los datos de la página que ya usabas

1. En el programa, entra como administrador y sube la imagen del plano (**Subir plano**).
2. En la página anterior, abre **Importar registros, respaldo y datos › Copiar respaldo**.
3. En el programa, abre esa misma sección, pega el texto en **Restaurar desde un respaldo** y pulsa **Restaurar respaldo**.

Se cargan lotes, polígonos, clientes, pagos, números de recibo y configuración. La imagen del plano no va dentro del respaldo: por eso se sube primero. Si el respaldo trae los lotes de ejemplo, quítalos con **Quitar datos de ejemplo** antes de empezar a trabajar.

---

## Publicar una versión nueva (cada vez que haya cambios)

1. Cambia los archivos que necesites en GitHub.
2. Abre `package.json` y sube el número de `"version"`: por ejemplo de `1.0.0` a `1.0.1`. **Si no lo subes, la publicación se detiene con un aviso.**
3. **Actions › Publicar versión › Run workflow.**

Cada programa instalado revisa si hay versión nueva al abrirse y cada 4 horas, y la descarga en segundo plano. Luego aparece una barra azul: **"La versión 1.0.1 está lista… Reiniciar y actualizar"**. Si nadie la pulsa, se instala sola al cerrar el programa. También puedes forzar la revisión en **Archivo › Buscar actualizaciones**.

## Cosas importantes

- **Respaldos:** el plan gratuito de Supabase no te deja descargar respaldos automáticos. Usa **Copiar respaldo** cada semana y guárdalo fuera del programa. Si el sistema se vuelve indispensable, el plan Pro de Supabase incluye respaldos diarios.
- **Proyecto en pausa:** Supabase pausa los proyectos gratuitos que pasan una semana sin uso. Con uso diario no pasa, y si ocurre se reactiva desde su panel.
- **Internet:** el programa necesita conexión. Si se cae, avisa "Sin conexión" y reintenta guardar solo; no cierres el programa hasta que diga "Guardado".
- **Dos personas editando el mismo lote a la vez:** queda el último cambio guardado. Los pagos nunca se pisan entre sí.

## Para programadores

```bash
npm install          # instala dependencias
npm start            # abre el programa en modo desarrollo
npm run dist         # crea el instalador en la carpeta dist (en Windows)
```

- Interfaz: `app/` (`index.html`, `app.js`, `detect.js` para la detección de lotes, `config.js`).
- Proceso principal y actualizaciones: `main.js` (usa `electron-updater` con GitHub Releases).
- Base de datos: `supabase/schema.sql` (tablas, permisos por rol con Row Level Security, numeración de recibos, almacenamiento del plano, tiempo real).
