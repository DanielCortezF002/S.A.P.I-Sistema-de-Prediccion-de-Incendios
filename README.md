# S.A.P.I. · Prototipo de priorización territorial

Este prototipo académico permite estudiar cómo presentar prioridades territoriales y explicar su procedencia. Los objetivos de ingeniería son conservar el orden y los empates entre servicios, comprobar los contratos de intercambio y reproducir la demostración en un entorno local aislado.

S.A.P.I. explora cómo ordenar celdas de una grilla mediante insumos meteorológicos, satelitales y topográficos, y cómo mostrar el orden y su procedencia. Un puntaje expresa prioridad relativa entre celdas de una misma evaluación. Su lectura se limita a ese corte. El proyecto carece de evidencia para usar el puntaje como probabilidad de incendio, pronóstico de ignición o criterio de respuesta a emergencias.

La demo sintética muestra el recorrido completo de una respuesta inventada desde el servidor HTTP local hasta la tabla y la grilla. El stack v2 documenta cómo el prototipo obtiene, valida y registra una evaluación del modelo.

## Demo sintética autónoma

Requiere Python 3.14 y un navegador. Python incluye el servidor HTTP de la demo en su biblioteca estándar. HTML, CSS y JavaScript dibujan la grilla y la tabla en el navegador sin instalar paquetes ni descargar recursos. Los cuatro archivos de la demo son `index.html`, `demo.css`, `demo.js` y `servidor.py`, todos en `demo_sintetica/`.

Desde la raíz del repositorio, iniciar el servidor. En Windows con el lanzador de Python:

```powershell
py -3.14 -B -m demo_sintetica.servidor --port 8765
```

En un entorno con el ejecutable de Python 3.14 disponible con este nombre:

```sh
python3.14 -B -m demo_sintetica.servidor --port 8765
```

Abrir `http://127.0.0.1:8765/` en el navegador. Si el puerto está ocupado, omitir `--port 8765` y usar el puerto que imprime el servidor. El proceso escucha solo en loopback y se detiene con `Ctrl+C`. La demo usa ubicaciones y valores inventados. Funciona sin base de datos, credenciales, mapas de terceros, modelos ni conexión a Internet.

### Pruebas automáticas

Desde la raíz, ejecutar `python -B -m unittest -v tests.test_demo_sintetica.DemoTests` con Python 3.14. En Windows se puede sustituir `python` por `py -3.14`. Las dos pruebas levantan su propio servidor en un puerto local disponible, verifican el orden, los empates y el Top 5, y comprueban que el servicio limite los recursos expuestos. El [flujo de la demo](.github/workflows/demo-sintetica.yml) ejecuta esa selección en solicitudes de incorporación o por activación manual. El flujo de la demo se ejecuta por separado.

**Antes de subir una rama o abrir una solicitud de incorporación**, tener en cuenta que la [CI heredada](.github/workflows/ci.yml) también se activa con cada `push` a cualquier rama y con `pull_request`, sin filtrar por ruta. Incluso un cambio limitado a la demo puede ejecutar inferencia y cargar evidencias como artefactos de GitHub Actions. Los seis trabajos intentan subir las evidencias disponibles aun si fallan pasos anteriores. Revisar la autorización para ejecutar el modelo y compartir registros y artefactos antes de enviar cambios. Las pruebas locales de la demo cubren únicamente el ejemplo sintético.

### Comprobación reproducible

Con el servidor activo, ejecutar en otra terminal PowerShell. Si se eligió otro puerto, ajustar `$base`.

```powershell
$base = 'http://127.0.0.1:8765'
$ranking = Invoke-RestMethod -Uri "$base/api/demo/ranking"
$cells = @($ranking.cells)
$tie = @($cells | Where-Object { $_.tie_group_size -gt 1 })

if ($ranking.scenario -ne 'simulacion' -or
    $ranking.score_semantics -ne 'relative_rank' -or
    $ranking.scientific_model_validation -ne $false -or
    $cells.Count -ne 50 -or
    @($cells.cell_id | Sort-Object -Unique).Count -ne 50 -or
    @($cells.cell_id | Where-Object { $_ -notmatch '^SIM-\d{3}$' }).Count -ne 0 -or
    (($cells | ForEach-Object { $_.rank }) -join ',') -ne ((1..50) -join ',') -or
    $tie.Count -ne 2 -or
    @($tie.display_rank | Sort-Object -Unique).Count -ne 1 -or
    @($tie.score | Sort-Object -Unique).Count -ne 1) {
    throw 'La respuesta de la demo no cumple el ejemplo sintético'
}

'Comprobación HTTP de la demo aprobada'
```

En el navegador, verificar que se vean 50 celdas y cinco filas, seleccionar una de las celdas empatadas y comprobar que el detalle muestra el puesto compartido. Repetir en una ventana de 390 px y otra de escritorio. En la pestaña Red con caché desactivada, recargar y comprobar que los recursos de la página provienen de loopback (`/`, `/demo.css`, `/demo.js` y `/api/demo/ranking`) y que la consola queda sin errores.

## Arquitectura

```mermaid
flowchart LR
    subgraph demo["Demo sintética"]
        browser["Navegador con grilla y tabla"]
        local["Python estándar en loopback"]
        browser -->|GET /api/demo/ranking| local
    end
    subgraph stack["Stack v2"]
        ui["Streamlit y Folium"]
        api["Spring Boot"]
        ml["FastAPI y Modelo D"]
        db["PostgreSQL con PostGIS"]
        inputs["Meteorología, detecciones y topografía"]
        ui -->|GET /api/v1/ranking| api
        api -->|POST /predict| ml
        ml -->|Fija y lee insumos| inputs
        api -->|Valida y persiste| db
    end
```

| Componente | Responsabilidad y punto de entrada |
| --- | --- |
| Streamlit y Folium | Presentan tabla y mapa desde Python. La entrada es [app/app.py](app/app.py). El [cliente HTTP](app/utils/backend_client.py) conserva el orden y los metadatos entregados por el backend. |
| Java 21 y Spring Boot | Separan el contrato de la aplicación y la persistencia del cálculo del modelo. El [backend](services/backend/) ofrece `GET /health` y `GET /api/v1/ranking`. Este último solicita la evaluación a ML, valida la respuesta y puede persistirla. |
| FastAPI y scikit-learn | Encapsulan el servicio de inferencia y el artefacto congelado. [FastAPI](services/ml_api/main.py) ofrece `GET /health` y `POST /predict`. La hora de corte es opcional y el servicio obtiene las variables internamente. Las sondas `/health` no ejecutan el cálculo de ranking. |
| PostgreSQL, PostGIS y Flyway | Registran ejecuciones y resultados junto a geometrías. Flyway aplica [V001 a V004](db/migration/) para habilitar PostGIS, crear el esquema, inicializar la grilla y registrar la procedencia FIRMS. |
| OpenAPI y Docker Compose | OpenAPI describe las interfaces de [Spring](contracts/openapi/backend.v0.yaml) y [ML](contracts/openapi/ml-service.v0.yaml). [Compose](docker-compose.yml) coordina `db-v2`, `ml-api` y `backend`. El perfil `presentation` añade `web-v2`. |

El Compose base describe un entorno de referencia. Arrancarlo requiere Docker y Compose v2, las imágenes y dependencias fijadas y acceso autorizado al modelo, sus metadatos y los insumos esperados. Para verificar el stack, usar volúmenes nuevos y un doble HTTP con respuestas sintéticas. Comprobar los contratos, las migraciones, la persistencia y los errores en ese entorno. La demo autónoma cubre solo el flujo de su propia UI y API local. El overlay `docker-compose.operational.yml` y los perfiles `legacy` y `ops` tienen configuración propia.

### Preparación del stack en un entorno autorizado

Para desarrollo local, crear y activar un entorno virtual de Python 3.14 y ejecutar `python -m pip install -r requirements-dev.txt`. El backend requiere Java 21 y dispone de Maven Wrapper en `services/backend/`. El conjunto completo de pruebas tiene requisitos adicionales y puede invocar el modelo. Consultar [la CI del stack](.github/workflows/ci.yml) antes de elegir qué ejecutar.

En un proyecto Compose aislado con configuración y recursos autorizados, `docker compose --profile presentation config --quiet` valida la configuración sin imprimir sus valores ni iniciar servicios. Para levantar el stack con interfaz, el comando es `docker compose --profile presentation up --build web-v2`. Reservar el arranque para entornos habilitados para inferencia. La [consulta del último ranking](db/queries/latest_ranking.sql) permite revisar lo persistido. La demo sintética no necesita estos pasos.

## Metodología y límites

El flujo del Modelo D usa variables disponibles hasta el corte `T`. Combina meteorología de una estación regional, características topográficas por celda y el historial de detecciones térmicas de NASA FIRMS. El objetivo definido para ese modelo es una detección válida en la celda dentro de las seis horas posteriores al corte. En una evaluación, la versión del modelo, la hora del corte y la huella del manifiesto de insumos permiten identificar cómo se obtuvo el orden. El contrato distingue la posición única y el puesto compartido por empate.

Las detecciones satelitales indican anomalías térmicas. Su ausencia no acredita que una celda haya estado libre de incendios. Una estación regional tiene cobertura espacial limitada y la antigüedad de su lectura condiciona la interpretación. La reproducibilidad del flujo y los ensayos con datos sintéticos comprueban ingeniería. Las evaluaciones temporales con modelos reajustados por período caracterizan su propio protocolo y dejan pendiente una validación independiente del artefacto concreto servido.

Como trabajo futuro, definir la decisión que apoyaría el sistema y una referencia simple de comparación. Evaluar en un período o conjunto de episodios separado, con criterios predefinidos, análisis de incertidumbre y controles de cobertura espacial y temporal. Verificar por separado la utilidad del flujo para el usuario previsto.

## Referencias históricas

- La [ficha del Modelo D](docs/model_card_baseline.md) explica el significado del ranking experimental y sus límites de validación. Los valores de la demo son inventados.
- El [alcance del prototipo](docs/alcance-prototipo.md) distingue las funciones de la versión académica de las previstas en la arquitectura objetivo.
- La [arquitectura congelada del Sprint 2](docs/architecture-stack-freeze-sprint2.md) registra las decisiones tecnológicas de esa etapa. Para verificar los servicios actuales, consultar el archivo Compose y los contratos enlazados arriba.

## Licencia

La licencia del repositorio está pendiente de definición. La disponibilidad pública del código por sí sola no acredita derechos de redistribución.

[Registro de cambios](CHANGELOG.md)
