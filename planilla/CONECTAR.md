# Conectar la trivia de la serie (una sola vez)

## 1. Gemini (crea las preguntas y los dibujos)
1. Entrar a https://aistudio.google.com/apikey con una cuenta de Google y crear una clave. No hace falta cargar una tarjeta: sin facturación queda en el plan gratis.
2. En Vercel: **Settings > Environment Variables**, crear `GEMINI_API_KEY` con esa clave.

El plan gratis tiene un límite de uso y Google puede usar los textos enviados para mejorar sus productos.
La página solo manda resúmenes públicos de los episodios y las preguntas de la trivia.

## 2. Google Sheet (guarda todas las preguntas para no repetir)
1. Abrir el Sheet y entrar a **Extensiones > Apps Script**. Borrar lo que haya, pegar todo `planilla/Codigo.gs` y guardar.
2. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
3. Aceptar los permisos que pide Google y copiar la URL que termina en `/exec`.
4. En Vercel, crear `PLANILLA_URL` con esa URL.

El script agrega las pestañas "Preguntas" (la serie), "Rosco" (de la A a la Z) y "Dibujos" (los dibujos ya hechos, para no volver a pedirlos) y no toca las demás. Estados de cada pregunta:
- **Confirmada**: salió en un video. No se repite nunca.
- **En revisión**: está en un video sin confirmar. Si pasa un día sin confirmarse, vuelve a estar disponible.
- **Banco**: creada y revisada, pero todavía sin usar.
- **Descartada**: la cambiaste en la revisión. No vuelve a aparecer.

### Actualizar el script (cuando cambia `planilla/Codigo.gs`)
1. En el Sheet, **Extensiones > Apps Script**: borrar todo, pegar el nuevo `planilla/Codigo.gs` y guardar.
2. **Implementar > Administrar implementaciones**, tocar el lápiz, en **Versión** elegir **Nueva versión** e **Implementar**.

La URL no cambia, así que en Vercel no hay que tocar nada. Con "Nueva implementación" la URL sí cambia.

## 3. Clave de la página (opcional, recomendado)
La página es pública. Con la variable `CLAVE` en Vercel, solo genera videos de la serie y de la A a la Z quien la escriba.

## 4. Aplicar los cambios
En Vercel: **Deployments > Redeploy**. Ninguna de estas claves va en el repositorio, que es público.
