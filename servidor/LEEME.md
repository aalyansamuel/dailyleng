# Servidor de avisos de DailyLeng (opcional)

La app funciona entera sin esto. El servidor hace falta para dos cosas:

- **Avisos en iPhone.** iOS solo deja que una web mande avisos si salen de un servidor.
- **Sincronizar PC y móvil con un código**, sin cuentas ni contraseñas.

Usa el plan gratuito de Cloudflare. No guarda nombres, correos ni direcciones IP, y el progreso que se sincroniza va cifrado: el servidor no puede leerlo.

## Ponerlo en marcha

1. Sube a GitHub todo el contenido del zip, incluida esta carpeta `servidor`.
2. Abre este enlace y entra en Cloudflare (la cuenta es gratis):
   https://deploy.workers.cloudflare.com/?url=https://github.com/aalyansamuel/dailyleng/tree/main/servidor
3. Acepta lo que viene puesto y pulsa el botón de desplegar. La base de datos se crea sola.
4. Copia la dirección que te da, parecida a `https://dailyleng-avisos.TUNOMBRE.workers.dev`.
5. En GitHub abre `avisos.json`, pulsa el lápiz y pégala entre las comillas:

   ```json
   { "servidor": "https://dailyleng-avisos.TUNOMBRE.workers.dev" }
   ```

6. Guarda. Cuando GitHub Pages se actualice (uno o dos minutos), abre la app y ve a **Ajustes → Avisos**.

Para comprobar que responde, abre en el navegador la dirección del paso 4 seguida de `/clave`: tiene que salir un texto largo de letras y números.

## Avisos en el iPhone

1. Abre la web en Safari y añádela a la pantalla de inicio (Compartir → Añadir a pantalla de inicio).
2. Abre DailyLeng **desde ese icono**, no desde Safari.
3. Ajustes → Avisos → elige la hora y acepta el permiso.

## Si el botón del paso 2 no funciona

En el panel de Cloudflare: **Workers y Pages → Crear → Hello World → Desplegar → Editar código**, borra lo que hay, pega `worker.js` y despliega. Después, en los ajustes del Worker:

| Apartado | Qué poner |
|---|---|
| Enlaces (bindings) | Base de datos D1, con el nombre `DB` |
| Variables | `ORIGEN` = `https://aalyansamuel.github.io` |
| Variables | `CONTACTO` = `https://aalyansamuel.github.io/dailyleng/` |
| Activadores (triggers) | Cron `*/5 * * * *` |

## Si cambias la dirección de la web

Cambia `ORIGEN` y `CONTACTO` en `wrangler.jsonc` o en las variables del Worker. El servidor solo responde a las direcciones de `ORIGEN`.
