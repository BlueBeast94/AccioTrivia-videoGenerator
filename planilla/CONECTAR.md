# Conectar la planilla de Drive (una sola vez)

1. Crear una hoja de cálculo nueva en Google Drive, por ejemplo "Accio Trivia - Serie".
2. Abrir **Extensiones > Apps Script**, borrar lo que haya, pegar todo `planilla/Codigo.gs` y guardar.
3. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
4. Aceptar los permisos que pide Google y copiar la URL que termina en `/exec`.
5. En Vercel: **Settings > Environment Variables**, crear `PLANILLA_URL` con esa URL.
6. Volver a desplegar el proyecto (**Deployments > Redeploy**).

La URL `/exec` permite escribir en la planilla: no subirla al repositorio ni compartirla.
Las preguntas usadas son las que figuran en la columna **ID**. Si se borra una fila, esa pregunta vuelve a estar disponible.
