// --------- MODEL BÀSIC ---------

const STORAGE_KEY = "embotits-comandes-v1";

const PRODUCT_DEFS = [
  { id: "sobrassada_coenta", label: "Sobrassada coenta" },
  { id: "sobrassada_dolca", label: "Sobrassada dolça" },
  { id: "llonganissa_coenta", label: "Llonganissa coenta" },
  { id: "llonganissa_dolca", label: "Llonganissa dolça" },
  { id: "camaiot", label: "Camaiot" },
  { id: "botifarrons_unitats", label: "Botifarrons (unitats)" },
  { id: "botifarrons_enfiloi", label: "Botifarrons (enfiloi)" }
];

let state = {
  orders: [],
  settings: {
    currencySymbol: "€",
    prices: {} // { productId: pricePerKg }
  },
  nextId: 1
};

// --------- UTILITATS ---------

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = {
        ...state,
        ...parsed,
        settings: {
          currencySymbol: parsed.settings?.currencySymbol || "€",
          prices: parsed.settings?.prices || {}
        }
      };
    }
  } catch (e) {
    console.error("Error carregant dades:", e);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error("Error desant dades:", e);
  }
}

function formatCurrency(value) {
  const sym = state.settings.currencySymbol || "€";
  const num = (Number(value) || 0).toFixed(2);
  return `${num} ${sym}`;
}

function getProductLabel(id) {
  return PRODUCT_DEFS.find(p => p.id === id)?.label || id;
}

function round2(x) {
  return Math.round((Number(x) || 0) * 100) / 100;
}

// --------- NAVEGACIÓ ENTRE PANTALLES ---------

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(sec => {
    sec.classList.toggle("active", sec.id === id);
  });

  // Quan tornam a certes pantalles, recarregam dades
  if (id === "screen-comanda") {
    renderOrderList();
  } else if (id === "screen-cobro") {
    renderCobroList();
  } else if (id === "screen-config") {
    fillConfigForm();
  }
}

function setupNavigation() {
  document.querySelectorAll(".nav-btn[data-target]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-target");
      showScreen(target);
    });
  });

  const registreCancel = document.getElementById("registre-cancel");
  if (registreCancel) {
    registreCancel.addEventListener("click", () => {
      resetRegistreForm();
      showScreen("screen-home");
    });
  }
}

// --------- REGISTRE DE COMANDA ---------

function resetRegistreForm() {
  document.getElementById("client-name").value = "";
  document.getElementById("notes").value = "";
  document.querySelectorAll(".counter-value").forEach(span => {
    span.textContent = "0";
  });
  document.querySelectorAll(".weight-input").forEach(inp => {
    inp.value = "";
  });
}

function setupRegistreCounters() {
  document.querySelectorAll(".counter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = btn.getAttribute("data-action");
      const counter = btn.closest(".counter");
      const span = counter.querySelector(".counter-value");
      let value = parseInt(span.textContent, 10) || 0;
      if (action === "plus") value++;
      if (action === "minus" && value > 0) value--;
      span.textContent = String(value);
    });
  });
}

function handleRegistreSubmit(e) {
  e.preventDefault();
  const clientName = document.getElementById("client-name").value.trim();
  const notes = document.getElementById("notes").value.trim();

  if (!clientName) {
    alert("Introdueix el nom del client.");
    return;
  }

  const items = [];

  // Recorrem tots els productes
  document.querySelectorAll(".counter").forEach(counter => {
    const productId = counter.getAttribute("data-product-id");
    const qty = parseInt(
      counter.querySelector(".counter-value").textContent,
      10
    ) || 0;

    // Pes aproximat (només per sobrassades, però el codi és general)
    const weightInput = document.querySelector(
      `.weight-input[data-weight-id="${productId}"]`
    );
    const approxKg = weightInput ? Number(weightInput.value) || 0 : 0;

    if (qty > 0 || approxKg > 0) {
      items.push({
        productId,
        quantity: qty,
        approxWeightKg: approxKg > 0 ? approxKg : null,
        weightKg: null, // pes definitiu (edit comanda)
        lineTotal: 0
      });
    }
  });

  if (items.length === 0) {
    alert("Afegeix almenys un producte.");
    return;
  }

  const now = new Date();
  const orderId = state.nextId++;

  const order = {
    id: orderId,
    clientName,
    notes,
    createdAt: now.toISOString(),
    items,
    total: 0,
    status: {
      prepared: false,
      delivered: false,
      amountReceived: 0,
      paid: false
    }
  };

  state.orders.push(order);
  saveState();

  resetRegistreForm();
  alert("Comanda registrada correctament.");
  showScreen("screen-comanda");
}

// --------- LLISTAT DE COMANDES ---------

function renderOrderList() {
  const container = document.getElementById("order-list");
  container.innerHTML = "";

  if (!state.orders.length) {
    container.innerHTML = "<p>No hi ha comandes enregistrades.</p>";
    return;
  }

  const ordersSorted = [...state.orders].sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );

  ordersSorted.forEach(order => {
    const div = document.createElement("div");
    div.className = "order-row";
    div.dataset.orderId = order.id;

    const totalText = order.total > 0 ? formatCurrency(order.total) : "Sense total";

    const created = new Date(order.createdAt);
    const dateStr = created.toLocaleDateString("ca-ES", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });

    const itemCount = order.items.reduce((acc, it) => acc + (it.quantity || 0), 0);

    const statusParts = [];
    if (order.status.prepared) statusParts.push("Preparat");
    if (order.status.delivered) statusParts.push("Entregat");
    if (order.status.paid) statusParts.push("Cobrat");

    const statusStr = statusParts.length ? statusParts.join(" · ") : "Pendent";

    div.innerHTML = `
      <div class="order-row-header">
        <div>
          <div class="order-row-title">${order.clientName}</div>
          <div class="order-row-subtitle">${dateStr} · ${itemCount} unitats</div>
        </div>
        <div class="order-row-status">
          <div>${totalText}</div>
          <div><span class="badge">${statusStr}</span></div>
        </div>
      </div>
      ${
        order.notes
          ? `<div class="order-row-subtitle">Obs.: ${order.notes}</div>`
          : ""
      }
    `;

    div.addEventListener("click", () => {
      openOrderEditor(order.id);
    });

    container.appendChild(div);
  });
}

// --------- EDICIÓ COMANDA ---------

let currentEditOrderId = null;

function openOrderEditor(orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;

  currentEditOrderId = orderId;

  const headerDiv = document.getElementById("edit-order-header");
  const created = new Date(order.createdAt);
  const dateStr = created.toLocaleDateString("ca-ES", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });

  headerDiv.innerHTML = `
    <strong>${order.clientName}</strong>
    <span>${dateStr}</span>
    ${order.notes ? `<div>Obs.: ${order.notes}</div>` : ""}
  `;

  const itemsDiv = document.getElementById("edit-order-items");
  itemsDiv.innerHTML = "";

  order.items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "edit-item-row";

    const approx = item.approxWeightKg
      ? ` · Pes aprox: ${item.approxWeightKg.toFixed(2)} kg`
      : "";

    const pricePerKg = state.settings.prices[item.productId] || 0;

    const kgValue =
      item.weightKg !== null ? Math.floor(item.weightKg) : "";
    const gValue =
      item.weightKg !== null
        ? Math.round((item.weightKg - Math.floor(item.weightKg)) * 1000)
        : "";

    row.innerHTML = `
      <div class="edit-item-row-title">${getProductLabel(item.productId)}</div>
      <div class="edit-item-row-subtitle">
        Quantitat: ${item.quantity || 0}${approx}
        ${
          pricePerKg
            ? ` · Preu: ${pricePerKg.toFixed(2)} ${
                state.settings.currencySymbol || "€"
              }/kg`
            : " · (Falta preu)"
        }
      </div>
      <div class="edit-item-inputs">
        <div class="form-group">
          <label>Kg</label>
          <input type="number" step="1" min="0" class="edit-kg-input"
                 data-index="${index}" value="${kgValue}" />
        </div>
        <div class="form-group">
          <label>g</label>
          <input type="number" step="10" min="0" max="999" class="edit-g-input"
                 data-index="${index}" value="${gValue}" />
        </div>
      </div>
      <div class="edit-item-amount">
        Import: <span class="line-total" data-index="${index}">${formatCurrency(
      item.lineTotal || 0
    )}</span>
      </div>
    `;

    itemsDiv.appendChild(row);
  });

  updateEditOrderTotal(orderId);
  showScreen("screen-edit-order");

  // Afegim listeners a inputs
  itemsDiv.querySelectorAll(".edit-kg-input, .edit-g-input").forEach(input => {
    input.addEventListener("input", handleEditWeightChange);
  });
}

function handleEditWeightChange() {
  if (currentEditOrderId == null) return;
  const order = state.orders.find(o => o.id === currentEditOrderId);
  if (!order) return;

  const itemsDiv = document.getElementById("edit-order-items");

  order.items.forEach((item, index) => {
    const kgInput = itemsDiv.querySelector(`.edit-kg-input[data-index="${index}"]`);
    const gInput = itemsDiv.querySelector(`.edit-g-input[data-index="${index}"]`);

    const kg = Number(kgInput?.value) || 0;
    const g = Number(gInput?.value) || 0;
    const weightKg = kg + g / 1000;

    item.weightKg = weightKg > 0 ? weightKg : null;

    const pricePerKg = state.settings.prices[item.productId] || 0;
    const lineTotal = weightKg > 0 ? round2(weightKg * pricePerKg) : 0;
    item.lineTotal = lineTotal;

    const span = itemsDiv.querySelector(
      `.line-total[data-index="${index}"]`
    );
    if (span) {
      span.textContent = formatCurrency(lineTotal);
    }
  });

  updateEditOrderTotal(currentEditOrderId);
  saveState();
}

function updateEditOrderTotal(orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;
  const total = order.items.reduce((acc, it) => acc + (it.lineTotal || 0), 0);
  order.total = round2(total);
  const totalSpan = document.getElementById("edit-order-total");
  totalSpan.textContent = formatCurrency(order.total);
  saveState();
}

function setupEditOrderButtons() {
  const btnBack = document.getElementById("edit-order-back");
  const btnSave = document.getElementById("edit-order-save");

  btnBack.addEventListener("click", () => {
    currentEditOrderId = null;
    showScreen("screen-comanda");
  });

  btnSave.addEventListener("click", () => {
    // Ja està tot desat en temps real
    alert("Comanda actualitzada.");
    currentEditOrderId = null;
    showScreen("screen-comanda");
  });
}

// --------- COBRO ---------

function renderCobroList() {
  const container = document.getElementById("cobro-list");
  container.innerHTML = "";

  const pending = state.orders.filter(o => o.total > 0 && !o.status.paid);

  if (!pending.length) {
    container.innerHTML = "<p>No hi ha comandes pendents de cobrament.</p>";
    return;
  }

  pending
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .forEach(order => {
      const div = document.createElement("div");
      div.className = "cobro-row";
      div.dataset.orderId = order.id;

      const created = new Date(order.createdAt);
      const dateStr = created.toLocaleDateString("ca-ES", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });

      const preparedChecked = order.status.prepared ? "checked" : "";
      const deliveredChecked = order.status.delivered ? "checked" : "";

      const amountReceived = order.status.amountReceived || "";

      div.innerHTML = `
        <div class="cobro-row-header">
          <div>
            <div class="cobro-row-main">${order.clientName}</div>
            <div class="cobro-row-sub">${dateStr}</div>
          </div>
          <div class="cobro-row-sub">${formatCurrency(order.total)}</div>
        </div>
        <div class="cobro-row-controls">
          <label class="checkbox-inline">
            <input type="checkbox" class="cobro-prepared" ${preparedChecked} />
            Preparat
          </label>
          <label class="checkbox-inline">
            <input type="checkbox" class="cobro-delivered" ${deliveredChecked} />
            Entregat
          </label>
          <div class="form-inline">
            <label>Import rebut</label>
            <input type="number" step="0.01" min="0" class="cobro-amount-input"
                   value="${amountReceived}" />
          </div>
        </div>
      `;

      // events
      const preparedCheckbox = div.querySelector(".cobro-prepared");
      const deliveredCheckbox = div.querySelector(".cobro-delivered");
      const amountInput = div.querySelector(".cobro-amount-input");

      preparedCheckbox.addEventListener("change", () => {
        order.status.prepared = preparedCheckbox.checked;
        saveState();
      });

      deliveredCheckbox.addEventListener("change", () => {
        order.status.delivered = deliveredCheckbox.checked;
        saveState();
      });

      amountInput.addEventListener("change", () => {
        const val = Number(amountInput.value) || 0;
        order.status.amountReceived = val;
        if (val > 0) {
          order.status.paid = true;
          saveState();
          renderCobroList(); // desapareix de la llista
        } else {
          saveState();
        }
      });

      container.appendChild(div);
    });
}

// --------- CONFIGURACIÓ ---------

function fillConfigForm() {
  const symInput = document.getElementById("currency-symbol");
  symInput.value = state.settings.currencySymbol || "€";

  document.querySelectorAll("[data-price-id]").forEach(input => {
    const id = input.getAttribute("data-price-id");
    const val = state.settings.prices[id];
    input.value = typeof val === "number" ? val : "";
  });
}

function handleConfigSubmit(e) {
  e.preventDefault();
  const symInput = document.getElementById("currency-symbol");
  state.settings.currencySymbol = symInput.value.trim() || "€";

  const prices = {};
  document.querySelectorAll("[data-price-id]").forEach(input => {
    const id = input.getAttribute("data-price-id");
    const val = Number(input.value);
    if (!isNaN(val) && val > 0) {
      prices[id] = round2(val);
    }
  });
  state.settings.prices = prices;
  saveState();
  alert("Configuració desada.");
}

// Exportar CSV de totes les dades
function exportCSV() {
  if (!state.orders.length) {
    alert("No hi ha dades per exportar.");
    return;
  }

  const sep = ";";
  const lines = [];

  // capçalera
  lines.push([
    "id_comanda",
    "data",
    "client",
    "notes",
    "producte",
    "quantitat",
    "pes_kg",
    "preu_per_kg",
    "import_linia",
    "total_comanda",
    "preparat",
    "entregat",
    "import_rebut",
    "cobrat"
  ].join(sep));

  state.orders.forEach(order => {
    const created = new Date(order.createdAt).toISOString();
    const base = [
      order.id,
      created,
      order.clientName.replace(/;/g, ","),
      (order.notes || "").replace(/;/g, ",")
    ];

    if (!order.items.length) {
      lines.push([
        ...base,
        "",
        "",
        "",
        "",
        "",
        order.total,
        order.status.prepared ? 1 : 0,
        order.status.delivered ? 1 : 0,
        order.status.amountReceived || 0,
        order.status.paid ? 1 : 0
      ].join(sep));
    } else {
      order.items.forEach(item => {
        const pricePerKg = state.settings.prices[item.productId] || 0;
        lines.push([
          ...base,
          getProductLabel(item.productId),
          item.quantity || 0,
          item.weightKg || "",
          pricePerKg || "",
          item.lineTotal || 0,
          order.total || 0,
          order.status.prepared ? 1 : 0,
          order.status.delivered ? 1 : 0,
          order.status.amountReceived || 0,
          order.status.paid ? 1 : 0
        ].join(sep));
      });
    }
  });

  const csvContent = lines.join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "comandes_embotits.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --------- INICIALITZACIÓ ---------

document.addEventListener("DOMContentLoaded", () => {
  loadState();
  setupNavigation();
  setupRegistreCounters();

  const registreForm = document.getElementById("registre-form");
  registreForm.addEventListener("submit", handleRegistreSubmit);

  setupEditOrderButtons();

  const configForm = document.getElementById("config-form");
  configForm.addEventListener("submit", handleConfigSubmit);

  const exportBtn = document.getElementById("export-csv");
  exportBtn.addEventListener("click", exportCSV);

  // Carregam primer llistat correctament si es va quedar obert
  renderOrderList();
});
