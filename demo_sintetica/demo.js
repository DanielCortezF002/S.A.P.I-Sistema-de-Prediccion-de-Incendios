"use strict";

const statusLine = document.getElementById("estado");
const topTable = document.getElementById("top");
const grid = document.getElementById("grid");
const detail = document.getElementById("detalle");

function render(cells) {
  for (const cell of cells.slice(0, 5)) {
    const row = topTable.insertRow();
    row.dataset.cell = cell.cell_id;
    for (const value of [cell.rank, cell.cell_id, cell.display_rank, Math.round(cell.score * 100) + "/100"]) {
      row.insertCell().textContent = value;
    }
  }

  const spatialOrder = [...cells].sort((left, right) =>
    left.row - right.row || left.column - right.column
  );

  for (const cell of spatialOrder) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = cell.cell_id;
    button.classList.toggle("top-five", cell.rank <= 5);
    button.addEventListener("click", () => {
      const score = Math.round(cell.score * 100);
      const tie = cell.tie_group_size > 1 ? " · empate de " + cell.tie_group_size : "";
      detail.textContent = cell.cell_id + " · puesto " + cell.display_rank + " · " + score + "/100" + tie;
    });
    grid.append(button);
  }
  statusLine.textContent = cells.length + " celdas sintéticas · Top 5 resaltado en la grilla.";
}

async function load() {
  try {
    const response = await fetch("/api/demo/ranking");
    if (!response.ok) {
      throw new Error("Respuesta HTTP inválida");
    }
    const payload = await response.json();
    if (payload.scenario !== "simulacion" || payload.scientific_model_validation !== false) {
      throw new Error("El escenario debe ser sintético");
    }
    render(payload.cells);
  } catch {
    statusLine.textContent = "No se pudo cargar el ejemplo local. Recarga para intentarlo de nuevo.";
  }
}

load();
