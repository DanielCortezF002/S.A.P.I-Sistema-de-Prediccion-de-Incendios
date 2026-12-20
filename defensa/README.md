# S.A.P.I. · Prototipo de defensa OP26

El monitor reconstruye el episodio de febrero de 2024 y permite recorrer los acontecimientos, consultar el viento y explorar la priorización H6. El ranking es relativo y experimental. La demostración usa datos históricos incluidos en esta carpeta y funciona sin Docker.

## Inicio local

Con Node.js 24 o posterior, ejecuta desde la raíz del repositorio

```sh
cd defensa
npm ci
npm run build:offline
npm run monitor:verify-offline
node tools/serve-offline.ts out 4206
```

Abre [el reproductor OP26](http://127.0.0.1:4206/monitor-op24/). La ruta conserva el nombre de OP24 por compatibilidad. Para volver a abrir la misma compilación basta con ejecutar el último comando desde esta carpeta. Usa Ctrl+C para detener el servidor.

## Procedencia

Se recuperó la versión del 13 de diciembre de 2026 desde el commit local `33e1feac6f3939c989561be56c053b45e0c17b05` de SAPI-DEFENSA-2026. El monitor, las demás vistas, los datos, los recursos y las pruebas se mantienen separados de la aplicación Streamlit de la raíz. Se excluyeron las capturas de control de calidad, los documentos internos de coordinación y las compilaciones generadas.

La prueba de datos se ejecuta con `npm run check:data`. Para las pruebas unitarias usa `npm test`.
