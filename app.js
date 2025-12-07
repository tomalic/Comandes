// --------- MODEL BÀSIC ---------

const STORAGE_KEY = "embotits-comandes-v3";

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
    prices: {}
  },
  nextId: 1,
  lastOrdersChange: null, // última modificació de comandes
  lastExported: null      // última exportació CSV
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
        },
        lastOrdersChange: parsed.lastOrdersChange || null,
        lastExported: parsed.lastExported || null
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

// marca que hi ha canvis en les comandes
function touchOrders() {
  state.lastOrdersChange = new Date().toISOString();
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
  document.querySelectorAll("#screen-registre .counter-value").forEach(span => {
    span.textContent = "0";
  });
  document.querySelectorAll("#screen-registre .weight-input").forEach(inp => {
    inp.value = "";
  });
}

function setupRegistreCounters() {
  document.querySelectorAll("#screen-registre .counter-btn").forEach(btn => {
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

  document.querySelectorAll("#screen-registre .counter").forEach(counter => {
    const productId = counter.getAttribute("data-product-id");
    const qty = parseInt(
      counter.querySelector(".counter-value").textContent,
      10
    ) || 0;

    const weightInput = document.querySelector(
      `#screen-registre .weight-input[data-weight-id="${productId}"]`
    );
    const approxKg = weightInput ? Number(weightInput.value) || 0 : 0;

    if (qty > 0 || approxKg > 0) {
      items.push({
        productId,
        quantity: qty,
        approxWeightKg: approxKg > 0 ? approxKg : null,
        weightKg: null,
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
  touchOrders();
  saveState();

  resetRegistreForm();
  alert("Comanda registrada correctament.");
  showScreen("screen-comanda");
}

// --------- LLISTAT DE COMANDES + TOTALS ---------

function buildItemsSummary(order) {
  if (!order.items || !order.items.length) return "";
  const parts = order.items.map(it => {
    const label = getProductLabel(it.productId);
    const pieces = [];
    const qty = it.quantity || 0;
    const w = it.weightKg || it.approxWeightKg || 0;
    if (qty > 0) pieces.push(`${qty} u`);
    if (w > 0) pieces.push(`${round2(w)} kg`);
    if (!pieces.length) return label;
    return `${label} (${pieces.join(", ")})`;
  });
  return parts.join(" · ");
}

function renderOrderTotals() {
  const container = document.getElementById("order-totals");
  if (!container) return;

  if (!state.orders.length) {
    container.innerHTML = "";
    return;
  }

  const totals = {};
  PRODUCT_DEFS.forEach(p => {
    totals[p.id] = { qty: 0, weight: 0 };
  });

  state.orders.forEach(order => {
    order.items.forEach(item => {
      if (!totals[item.productId]) {
        totals[item.productId] = { qty: 0, weight: 0 };
      }
      totals[item.productId].qty += item.quantity || 0;
      const w = item.weightKg || item.approxWeightKg || 0;
      totals[item.productId].weight += w;
    });
  });

  const lines = [];
  PRODUCT_DEFS.forEach(prod => {
    const t = totals[prod.id];
    if (!t || (t.qty === 0 && t.weight === 0)) return;
    const parts = [];
    if (t.qty > 0) parts.push(`${t.qty} unitats`);
    if (t.weight > 0) parts.push(`${round2(t.weight)} kg`);
    lines.push(`<div>${prod.label}: ${parts.join(" · ")}</div>`);
  });

  if (!lines.length) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = `
    <h3>Totals de tots els productes</h3>
    ${lines.join("")}
  `;
}

function renderOrderList() {
  const container = document.getElementById("order-list");
  container.innerHTML = "";

  if (!state.orders.length) {
    container.innerHTML = "<p>No hi ha comandes enregistrades.</p>";
    document.getElementById("order-totals").innerHTML = "";
    return;
  }

  const ordersSorted = [...state.orders].sort((a, b) => {
    if (a.status.paid && !b.status.paid) return 1;
    if (!a.status.paid && b.status.paid) return -1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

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

    const itemsSummary = buildItemsSummary(order);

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
        itemsSummary
          ? `<div class="order-row-items">${itemsSummary}</div>`
          : ""
      }
      ${
        order.notes
          ? `<div class="order-row-subtitle">Obs.: ${order.notes}</div>`
          : ""
      }
    `;

    if (order.status.paid) {
      div.classList.add("status-paid");
    } else if (order.status.delivered) {
      div.classList.add("status-delivered");
    } else if (order.status.prepared) {
      div.classList.add("status-prepared");
    }

    div.addEventListener("click", () => {
      openOrderEditor(order.id);
    });

    container.appendChild(div);
  });

  renderOrderTotals();
}

// --------- EDICIÓ COMANDA COMPLETA ---------

let currentEditOrderId = null;

function ensureAllItems(order) {
  PRODUCT_DEFS.forEach(prod => {
    let item = order.items.find(it => it.productId === prod.id);
    if (!item) {
      item = {
        productId: prod.id,
        quantity: 0,
        approxWeightKg: null,
        weightKg: null,
        lineTotal: 0
      };
      order.items.push(item);
    }
  });
}

function openOrderEditor(orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;

  currentEditOrderId = orderId;

  ensureAllItems(order);

  const clientInput = document.getElementById("edit-client-name");
  const notesInput = document.getElementById("edit-notes");
  const dateDiv = document.getElementById("edit-order-date");

  clientInput.value = order.clientName;
  notesInput.value = order.notes || "";

  const created = new Date(order.createdAt);
  const dateStr = created.toLocaleDateString("ca-ES", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
  dateDiv.textContent = `Data de la comanda: ${dateStr}`;

  const itemsDiv = document.getElementById("edit-order-items");
  itemsDiv.innerHTML = "";

  PRODUCT_DEFS.forEach(prod => {
    const item = order.items.find(it => it.productId === prod.id);
    const pricePerKg = state.settings.prices[prod.id] || 0;
    const qty = item.quantity || 0;
    const weight = item.weightKg || item.approxWeightKg || 0;

    if (!item.lineTotal && weight > 0 && pricePerKg > 0) {
      item.lineTotal = round2(weight * pricePerKg);
    }

    const row = document.createElement("div");
    row.className = "edit-item-row";
    row.innerHTML = `
      <div class="edit-item-row-title">${prod.label}</div>
      <div class="edit-item-row-subtitle">
        ${
          pricePerKg
            ? `Preu: ${pricePerKg.toFixed(2)} ${
                state.settings.currencySymbol || "€"
              }/kg`
            : "Preu no definit"
        }
      </div>
      <div class="edit-item-controls" data-product-id="${prod.id}">
        <div class="counter small-counter">
          <button type="button" class="counter-btn" data-action="minus">−</button>
          <span class="counter-value">${qty}</span>
          <button type="button" class="counter-btn" data-action="plus">+</button>
        </div>
        <div class="form-inline">
          <label>Pes (kg)</label>
          <input type="number" step="0.01" min="0"
                 class="edit-weight-input"
                 value="${weight ? weight : ""}" />
        </div>
      </div>
      <div class="edit-item-amount">
        Import: <span class="line-total" data-product-id="${prod.id}">${formatCurrency(
      item.lineTotal || 0
    )}</span>
      </div>
    `;
    itemsDiv.appendChild(row);
  });

  itemsDiv.querySelectorAll(".counter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = btn.getAttribute("data-action");
      const controls = btn.closest(".edit-item-controls");
      const productId = controls.getAttribute("data-product-id");
      const span = controls.querySelector(".counter-value");
      let value = parseInt(span.textContent, 10) || 0;
      if (action === "plus") value++;
      if (action === "minus" && value > 0) value--;
      span.textContent = String(value);
      updateEditLine(productId);
    });
  });

  itemsDiv.querySelectorAll(".edit-weight-input").forEach(input => {
    input.addEventListener("input", () => {
      const controls = input.closest(".edit-item-controls");
      const productId = controls.getAttribute("data-product-id");
      updateEditLine(productId);
    });
  });

  updateEditOrderTotal(orderId);
  showScreen("screen-edit-order");
}

function updateEditLine(productId) {
  if (currentEditOrderId == null) return;
  const order = state.orders.find(o => o.id === currentEditOrderId);
  if (!order) return;

  const item = order.items.find(it => it.productId === productId);
  if (!item) return;

  const itemsDiv = document.getElementById("edit-order-items");
  const controls = itemsDiv.querySelector(
    `.edit-item-controls[data-product-id="${productId}"]`
  );
  if (!controls) return;

  const qtySpan = controls.querySelector(".counter-value");
  const weightInput = controls.querySelector(".edit-weight-input");

  const qty = parseInt(qtySpan.textContent, 10) || 0;
  const weight = Number(weightInput.value) || 0;

  item.quantity = qty;
  item.weightKg = weight > 0 ? weight : null;

  const pricePerKg = state.settings.prices[productId] || 0;
  const lineTotal = weight > 0 && pricePerKg > 0 ? round2(weight * pricePerKg) : 0;
  item.lineTotal = lineTotal;

  const totalSpan = itemsDiv.querySelector(
    `.line-total[data-product-id="${productId}"]`
  );
  if (totalSpan) {
    totalSpan.textContent = formatCurrency(lineTotal);
  }

  touchOrders();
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
}

function setupEditOrderButtons() {
  const btnBack = document.getElementById("edit-order-back");
  const btnSave = document.getElementById("edit-order-save");

  btnBack.addEventListener("click", () => {
    currentEditOrderId = null;
    showScreen("screen-comanda");
  });

  btnSave.addEventListener("click", () => {
    if (currentEditOrderId == null) return;
    const order = state.orders.find(o => o.id === currentEditOrderId);
    if (!order) return;

    order.clientName =
      document.getElementById("edit-client-name").value.trim() || order.clientName;
    order.notes = document.getElementById("edit-notes").value.trim();

    order.items = order.items.filter(
      it =>
        (it.quantity || 0) > 0 ||
        (it.weightKg || 0) > 0 ||
        (it.approxWeightKg || 0) > 0
    );

    updateEditOrderTotal(order.id);
    touchOrders();
    saveState();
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

      const preparedCheckbox = div.querySelector(".cobro-prepared");
      const deliveredCheckbox = div.querySelector(".cobro-delivered");
      const amountInput = div.querySelector(".cobro-amount-input");

      preparedCheckbox.addEventListener("change", () => {
        order.status.prepared = preparedCheckbox.checked;
        touchOrders();
        saveState();
        renderOrderList();
      });

      deliveredCheckbox.addEventListener("change", () => {
        order.status.delivered = deliveredCheckbox.checked;
        touchOrders();
        saveState();
        renderOrderList();
      });

      amountInput.addEventListener("change", () => {
        const val = Number(amountInput.value) || 0;
        order.status.amountReceived = val;
        if (val > 0) {
          order.status.paid = true;
        } else {
          order.status.paid = false;
        }
        touchOrders();
        saveState();
        renderOrderList();
        renderCobroList();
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
          item.weightKg || item.approxWeightKg || "",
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

  // marcam que hem exportat després de l'última modificació
  state.lastExported = new Date().toISOString();
  saveState();
}

// Esborrar totes les comandes (només si export està al dia)
function handleDeleteAllOrders() {
  if (!state.orders.length) {
    alert("No hi ha comandes per esborrar.");
    return;
  }

  if (!state.lastExported) {
    alert("Abans d'esborrar, exporta les comandes a CSV.");
    return;
  }

  if (state.lastOrdersChange) {
    const lastExp = new Date(state.lastExported);
    const lastChange = new Date(state.lastOrdersChange);
    if (lastExp < lastChange) {
      alert(
        "Hi ha canvis recents que no s'han exportat.\n" +
        "Exporta de nou el CSV abans d'esborrar totes les comandes."
      );
      return;
    }
  }

  const ok = confirm(
    "Segur que vols esborrar TOTES les comandes?\n" +
    "Aquesta acció no es pot desfer."
  );
  if (!ok) return;

  state.orders = [];
  state.nextId = 1;
  touchOrders();
  saveState();
  renderOrderList();
  renderCobroList();
  alert("Totes les comandes s'han esborrat.");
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

  const deleteBtn = document.getElementById("delete-all-orders");
  deleteBtn.addEventListener("click", handleDeleteAllOrders);

  renderOrderList();
});
