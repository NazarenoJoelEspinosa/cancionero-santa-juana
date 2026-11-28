# Cancionero Santa Juana

Calendario, lecturas y armador de misas del coro de Santa Juana de Arco, en Ciudadela, Diócesis de San Martín.

El repositorio también tiene un servidor Node.js con SQLite. Con Node.js 24 o posterior, ejecutá `node server.mjs` en la carpeta del código y abrí `http://localhost:4173`. SQLite crea el archivo `data/cancionero.sqlite` en el primer inicio.

Los programas y los tonos agregados se guardan en el navegador. Las referencias disponibles se muestran junto a sus fuentes de consulta.

Entrá en **Administración**, al pie de la web, para agregar cantos, editar sus usos y tonos, u ocultarlos del armado. Los cambios quedan en el navegador de esa computadora. Si cambiás de equipo, descargá una copia de seguridad JSON y restaurala desde el mismo panel. La restauración reemplaza los datos locales.

## Impresión y WhatsApp

**Imprimir misa completa** abre una hoja con el repertorio en orden, las letras y los acordes disponibles. Desde ahí se puede imprimir o guardar como PDF.

Con el servidor activo, **Enviar por WhatsApp** guarda en SQLite una copia del programa y prepara un enlace para enviarlo. Para abrirlo desde otros teléfonos, el servidor debe estar disponible desde esos equipos. El HTML descargable permite enviar el orden de cantos y adjuntar manualmente el PDF desde WhatsApp.

## Tono y desplazamiento

Cada canto con acordes tiene botones para subir o bajar de a un semitono y recuperar el tono original. En el programa, el cambio se guarda para ese canto y se aplica al imprimir o compartir. Se reconocen acordes en líneas propias y entre corchetes, en cifrado latino o americano. **Desplazar** mueve la letra con tres velocidades y se puede pausar.

## Usar Supabase

1. En el editor SQL del proyecto, ejecutá [supabase.sql](supabase.sql). Crea dos tablas propias del cancionero con acceso reservado al servidor.
2. Configurá en el servidor `SUPABASE_URL` con la URL HTTPS del proyecto y `SUPABASE_SECRET_KEY` con una clave secreta del proyecto. Cargá la clave como variable privada del alojamiento.
3. Reiniciá el servidor. Con las dos variables configuradas, el catálogo publicado y las nuevas misas compartidas se guardan en Supabase. Sin esas variables, se usa SQLite local.

Si ya editaste cantos en la versión descargable, podés descargar su copia JSON, restaurarla en la web alojada y publicar el catálogo desde Administración. Las misas guardadas con enlaces SQLite anteriores permanecen en esa base.

## Servidor de la parroquia

- Definí `CANCIONERO_ADMIN_KEY` en el alojamiento para habilitar **Publicar cancionero**. Usá HTTPS y guardá la clave como variable privada del servidor.
- Definí `CANCIONERO_DB` con una ruta en un volumen persistente. `PORT` es opcional. Conservá una copia de la base y las copias de seguridad JSON del panel.
- Los cambios del catálogo se comparten cuando el encargado los publica. Los enlaces al programa conservan la versión guardada al enviarlos. Cualquiera que tenga el enlace puede abrir ese programa.

Portada: [Juana de Arco](https://www.metmuseum.org/es/art/collection/search/435621), Jules Bastien-Lepage, 1879. [Reproducción de dominio público](https://commons.wikimedia.org/wiki/File:Jules_Bastien-Lepage,_1879_-_Jeanne_d%27Arc.jpg). Calendario argentino de [GCatholic](https://gcatholic.org/calendar/2027/AR-es).
