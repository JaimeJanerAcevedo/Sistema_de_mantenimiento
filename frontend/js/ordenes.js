/**
 * ordenes.js — Vista 3: Órdenes de Trabajo, filtros combinables, editor dinámico de ítems y flujo WhatsApp.
 */

import { api, getToken } from "./api.js";
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  formatDateTime,
  openModal,
  openWhatsAppUrl,
  renderPaymentBadge,
  renderStatusBadge,
  showToast,
} from "./ui.js";

const FILTER_TABS = [
  { key: "", label: "Todas" },
  { key: "BORRADOR", label: "Borrador" },
  { key: "COTIZACION", label: "Cotización" },
  { key: "EN_PROCESO", label: "En Proceso" },
  { key: "ENTREGADO", label: "Entregadas" },
];

let filters = {
  estado: "",
  nombre_cliente: "",
  fecha_inicio: "",
  fecha_fin: "",
};

let searchTimer = null;
let clientsMap = new Map();
let assetsMap = new Map();
let cachedOrders = [];

let callbacks = {
  onDataChanged: () => {},
  onGoToClientes: () => {},
};

export function initOrdenes(handlers = {}) {
  callbacks = { ...callbacks, ...handlers };
}

export function setOrdenesStatusFilter(estado = "") {
  filters.estado = estado || "";
}

export function clearOrdenes() {
  filters = { estado: "", nombre_cliente: "", fecha_inicio: "", fecha_fin: "" };
  clientsMap.clear();
  assetsMap.clear();
  cachedOrders = [];
  const container = document.getElementById("view-ordenes");
  if (container) container.innerHTML = "";
}

export async function renderOrdenes() {
  const container = document.getElementById("view-ordenes");
  if (!container) return;

  container.innerHTML = `
    <div id="ordenes-layout" class="space-y-5">
      <!-- Barra de filtros combinables -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <!-- Pestañas de estado -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div id="ordenes-status-tabs" class="flex flex-wrap items-center gap-1.5" role="tablist">
            ${FILTER_TABS.map((tab) => renderStatusTabButton(tab)).join("")}
          </div>
          <button
            type="button"
            id="ordenes-new-btn"
            class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition shrink-0"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Nueva Orden
          </button>
        </div>

        <!-- Buscador por cliente y rango de fechas -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-3 border-t border-slate-100">
          <div class="lg:col-span-5 relative">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Cliente</label>
            <div class="relative">
              <svg class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
              </svg>
              <input
                type="search"
                id="filter-client-name"
                value="${escapeHtml(filters.nombre_cliente)}"
                placeholder="Buscar por nombre del cliente..."
                class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div class="lg:col-span-3">
            <label for="filter-date-start" class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Desde</label>
            <input
              type="date"
              id="filter-date-start"
              value="${escapeHtml(filters.fecha_inicio)}"
              class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div class="lg:col-span-3">
            <label for="filter-date-end" class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Hasta</label>
            <input
              type="date"
              id="filter-date-end"
              value="${escapeHtml(filters.fecha_fin)}"
              class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div class="lg:col-span-1 flex items-end">
            <button
              type="button"
              id="filter-clear-btn"
              title="Limpiar filtros"
              class="w-full py-2 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              Limpiar
            </button>
          </div>
        </div>
      </div>

      <!-- Listado de órdenes -->
      <div id="ordenes-list-container"></div>
    </div>
  `;

  bindFilterEvents(container);
  await fetchAndRenderOrders();
}

function renderStatusTabButton(tab) {
  const isActive = filters.estado === tab.key;
  const activeClass = "bg-slate-900 text-white shadow-sm";
  const inactiveClass = "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900";
  return `
    <button
      type="button"
      data-status-tab="${tab.key}"
      class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${isActive ? activeClass : inactiveClass}"
    >
      ${escapeHtml(tab.label)}
    </button>
  `;
}

function bindFilterEvents(container) {
  container.querySelector("#ordenes-new-btn")?.addEventListener("click", () => openOrderModal(null));

  container.querySelectorAll("[data-status-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filters.estado = btn.dataset.statusTab;
      container.querySelectorAll("[data-status-tab]").forEach((el) => {
        const active = el.dataset.statusTab === filters.estado;
        el.className = `px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
          active
            ? "bg-slate-900 text-white shadow-sm"
            : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
        }`;
      });
      fetchAndRenderOrders();
    });
  });

  container.querySelector("#filter-client-name")?.addEventListener("input", (e) => {
    filters.nombre_cliente = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => fetchAndRenderOrders(), 250);
  });

  container.querySelector("#filter-date-start")?.addEventListener("change", (e) => {
    filters.fecha_inicio = e.target.value;
    fetchAndRenderOrders();
  });

  container.querySelector("#filter-date-end")?.addEventListener("change", (e) => {
    filters.fecha_fin = e.target.value;
    fetchAndRenderOrders();
  });

  container.querySelector("#filter-clear-btn")?.addEventListener("click", () => {
    filters = { estado: "", nombre_cliente: "", fecha_inicio: "", fecha_fin: "" };
    renderOrdenes();
  });
}

async function fetchAndRenderOrders() {
  const listContainer = document.getElementById("ordenes-list-container");
  if (!listContainer) return;

  listContainer.innerHTML = `
    <div class="space-y-3 animate-pulse">
      <div class="h-36 bg-white rounded-2xl border border-slate-200"></div>
      <div class="h-36 bg-white rounded-2xl border border-slate-200"></div>
    </div>
  `;

  try {
    const queryParams = {};
    if (filters.estado) queryParams.estado = filters.estado;
    if (filters.nombre_cliente.trim()) queryParams.nombre_cliente = filters.nombre_cliente.trim();
    if (filters.fecha_inicio) queryParams.fecha_inicio = filters.fecha_inicio;
    if (filters.fecha_fin) queryParams.fecha_fin = filters.fecha_fin;

    const [orders, clients, assets] = await Promise.all([
      api.get("/api/ordenes", queryParams),
      api.get("/api/clientes"),
      api.get("/api/clientes/assets"),
    ]);

    cachedOrders = orders;
    clientsMap = new Map(clients.map((c) => [c.id, c]));
    assetsMap = new Map(assets.map((a) => [a.id, a]));

    if (orders.length === 0) {
      const hasFilters = Boolean(
        filters.estado || filters.nombre_cliente.trim() || filters.fecha_inicio || filters.fecha_fin
      );
      listContainer.innerHTML = renderEmptyOrders(hasFilters);
      listContainer.querySelector("#empty-create-order-btn")?.addEventListener("click", () => openOrderModal(null));
      return;
    }

    listContainer.innerHTML = `
      <div class="space-y-4">
        ${orders.map((order) => renderOrderCard(order)).join("")}
      </div>
    `;

    bindOrderCardEvents(listContainer);
  } catch (error) {
    showToast(error.message || "No se pudieron cargar las órdenes.", "error");
    listContainer.innerHTML = `
      <div class="bg-white rounded-2xl border border-rose-200 p-6 text-center">
        <p class="text-sm font-semibold text-rose-600">${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

function renderOrderCard(order) {
  const client = clientsMap.get(order.client_id);
  const asset = order.asset_id ? assetsMap.get(order.asset_id) : null;
  const items = order.items || [];

  return `
    <article class="bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-slate-300 transition overflow-hidden">
      <div class="p-4 sm:p-5">
        <!-- Fila superior: ID, estado, fecha y total -->
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2 mb-1.5">
              <span class="text-xs font-extrabold text-slate-400 tabular-nums">ORDEN #${order.id}</span>
              ${renderStatusBadge(order.estado)}
              ${renderPaymentBadge(order.estado_pago)}
              <span class="text-xs text-slate-400">· ${formatDateTime(order.created_at)}</span>
            </div>

            <h3 class="text-base font-bold text-slate-900 leading-snug">${escapeHtml(order.titulo)}</h3>

            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1.5">
              <span class="font-semibold text-slate-800">
                ${escapeHtml(client ? client.full_name : `Cliente #${order.client_id}`)}
              </span>
              ${client?.phone ? `<span class="text-slate-500">· ${escapeHtml(client.phone)}</span>` : ""}
              ${
                asset
                  ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      ${escapeHtml(asset.brand)} ${escapeHtml(asset.model)} · <strong>${escapeHtml(asset.plate_or_serial)}</strong>
                    </span>`
                  : ""
              }
            </div>

            ${
              order.diagnostico_general
                ? `<p class="text-xs text-slate-500 mt-2 line-clamp-2">${escapeHtml(order.diagnostico_general)}</p>`
                : ""
            }
          </div>

          <div class="sm:text-right shrink-0 flex sm:flex-col items-baseline sm:items-end justify-between border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
            <span class="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Total orden</span>
            <p class="text-2xl font-extrabold text-slate-900 tabular-nums">${formatCurrency(order.precio_total)}</p>
          </div>
        </div>

        <!-- Resumen rápido de ítems -->
        ${
          items.length > 0
            ? `
              <div class="mt-4 pt-3 border-t border-slate-100">
                <div class="flex flex-wrap gap-2">
                  ${items
                    .slice(0, 4)
                    .map(
                      (item) => `
                    <span class="inline-flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-slate-700">
                      <span class="font-medium">${escapeHtml(item.nombre)}</span>
                      <span class="text-slate-400">·</span>
                      <span class="font-bold tabular-nums text-slate-900">${formatCurrency(item.precio)}</span>
                    </span>
                  `
                    )
                    .join("")}
                  ${
                    items.length > 4
                      ? `<span class="text-xs text-slate-400 self-center">+${items.length - 4} más</span>`
                      : ""
                  }
                </div>
              </div>
            `
            : `<p class="mt-3 pt-3 border-t border-slate-100 text-xs italic text-slate-400">Sin ítems desglosados aún.</p>`
        }
      </div>

      <!-- Barra de acciones de flujo + edición -->
      <div class="bg-slate-50 border-t border-slate-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          ${renderWorkflowButtons(order)}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-download-pdf="${order.id}"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-slate-900 hover:bg-slate-900 hover:text-white text-xs font-semibold text-slate-700 transition"
            title="Descargar PDF de la orden"
          >
            ${pdfIcon()}
            Descargar PDF
          </button>
          <button
            type="button"
            data-toggle-payment="${order.id}"
            class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 transition"
            title="Cambiar estado de pago"
          >
            ${order.estado_pago === "PAGADO" ? "Marcar no pagado" : "Marcar pagado"}
          </button>
          <button
            type="button"
            data-edit-order="${order.id}"
            class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-orange-500 hover:text-orange-600 text-xs font-semibold text-slate-700 transition"
          >
            Ver / Editar
          </button>
          <button
            type="button"
            data-delete-order="${order.id}"
            class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
            title="Eliminar orden"
            aria-label="Eliminar orden"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderWorkflowButtons(order) {
  if (order.estado === "BORRADOR") {
    return `
      <button
        type="button"
        data-action-cotizar="${order.id}"
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm transition"
      >
        ${whatsappIcon()}
        Cotizar por WhatsApp
      </button>
    `;
  }

  if (order.estado === "COTIZACION") {
    return `
      <button
        type="button"
        data-action-iniciar="${order.id}"
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z"/></svg>
        Iniciar Trabajo
      </button>
      <button
        type="button"
        data-action-resend="${order.id}"
        data-resend-type="COTIZACION"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 border border-emerald-200 text-xs font-semibold transition"
      >
        ${whatsappIcon()}
        Reenviar WhatsApp
      </button>
    `;
  }

  if (order.estado === "EN_PROCESO") {
    return `
      <button
        type="button"
        data-action-entregar="${order.id}"
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
      >
        ${whatsappIcon()}
        Entregar Vehículo/Equipo
      </button>
    `;
  }

  // ENTREGADO
  return `
    <button
      type="button"
      data-action-resend="${order.id}"
      data-resend-type="ENTREGA"
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 border border-emerald-200 text-xs font-semibold transition"
    >
      ${whatsappIcon()}
      Reenviar WhatsApp de entrega
    </button>
  `;
}

function bindOrderCardEvents(container) {
  container.querySelectorAll("[data-edit-order]").forEach((btn) => {
    btn.addEventListener("click", () => openOrderModal(Number(btn.dataset.editOrder)));
  });

  container.querySelectorAll("[data-download-pdf]").forEach((btn) => {
    btn.addEventListener("click", () => handleDownloadPdf(Number(btn.dataset.downloadPdf), btn));
  });

  container.querySelectorAll("[data-action-cotizar]").forEach((btn) => {
    btn.addEventListener("click", () => handleCotizar(Number(btn.dataset.actionCotizar), btn));
  });

  container.querySelectorAll("[data-action-iniciar]").forEach((btn) => {
    btn.addEventListener("click", () => handleIniciar(Number(btn.dataset.actionIniciar), btn));
  });

  container.querySelectorAll("[data-action-entregar]").forEach((btn) => {
    btn.addEventListener("click", () => handleEntregar(Number(btn.dataset.actionEntregar), btn));
  });

  container.querySelectorAll("[data-action-resend]").forEach((btn) => {
    btn.addEventListener("click", () =>
      handleResendWhatsApp(Number(btn.dataset.actionResend), btn.dataset.resendType, btn)
    );
  });

  container.querySelectorAll("[data-toggle-payment]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const orderId = Number(btn.dataset.togglePayment);
      const order = cachedOrders.find((o) => o.id === orderId);
      if (!order) return;
      const nextStatus = order.estado_pago === "PAGADO" ? "NO_PAGADO" : "PAGADO";
      btn.disabled = true;
      try {
        await api.patch(`/api/ordenes/${orderId}`, { estado_pago: nextStatus });
        showToast(
          nextStatus === "PAGADO" ? `Orden #${orderId} marcada como PAGADA.` : `Orden #${orderId} marcada como pendiente de pago.`,
          "success"
        );
        await fetchAndRenderOrders();
        callbacks.onDataChanged();
      } catch (error) {
        showToast(error.message || "Error al actualizar estado de pago.", "error");
      } finally {
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll("[data-delete-order]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const orderId = Number(btn.dataset.deleteOrder);
      if (!confirm(`¿Eliminar la orden #${orderId} y todos sus ítems?`)) return;
      try {
        await api.delete(`/api/ordenes/${orderId}`);
        showToast(`Orden #${orderId} eliminada.`, "success");
        await fetchAndRenderOrders();
        callbacks.onDataChanged();
      } catch (error) {
        showToast(error.message || "No se pudo eliminar la orden.", "error");
      }
    });
  });
}

async function handleCotizar(orderId, btn) {
  if (btn) btn.disabled = true;
  try {
    const result = await api.post(`/api/ordenes/${orderId}/cotizar`);
    showToast(`Orden #${orderId} enviada a Cotización.`, "success");
    if (result.email_status?.detail) {
      showToast(`Correo: ${result.email_status.detail}`, result.email_status.sent ? "success" : "info", 5000);
    }
    openWhatsAppUrl(result.whatsapp_url);
    await refreshActiveView();
    callbacks.onDataChanged();
  } catch (error) {
    showToast(error.message || "No se pudo cotizar la orden.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleIniciar(orderId, btn) {
  if (btn) btn.disabled = true;
  try {
    await api.post(`/api/ordenes/${orderId}/iniciar`);
    showToast(`Orden #${orderId} ahora está EN PROCESO.`, "success");
    await refreshActiveView();
    callbacks.onDataChanged();
  } catch (error) {
    showToast(error.message || "No se pudo iniciar el trabajo.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleEntregar(orderId, btn) {
  if (btn) btn.disabled = true;
  try {
    const result = await api.post(`/api/ordenes/${orderId}/entregar`);
    showToast(`Orden #${orderId} marcada como ENTREGADA.`, "success");
    if (result.email_status?.detail) {
      showToast(
        `Notificación de correo (${result.email_status.status}): ${result.email_status.detail}`,
        result.email_status.sent ? "success" : "info",
        5500
      );
    }
    openWhatsAppUrl(result.whatsapp_url);
    await refreshActiveView();
    callbacks.onDataChanged();
  } catch (error) {
    showToast(error.message || "No se pudo entregar la orden.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleResendWhatsApp(orderId, tipo, btn) {
  if (btn) btn.disabled = true;
  try {
    const result = await api.post(`/api/notificaciones/ordenes/${orderId}`, { tipo });
    if (openWhatsAppUrl(result.whatsapp_url)) {
      showToast(`Enlace de WhatsApp (${tipo.toLowerCase()}) abierto.`, "info");
    }
  } catch (error) {
    showToast(error.message || "No se pudo generar el enlace de WhatsApp.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleDownloadPdf(orderId, btn) {
  if (btn) btn.disabled = true;
  try {
    const token = getToken();
    const response = await fetch(`/api/ordenes/${orderId}/pdf`, {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
      throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
    }
    if (!response.ok) {
      throw new Error("No se pudo generar el PDF de la orden.");
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `orden_${orderId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    showToast(`PDF de la orden #${orderId} descargado.`, "success");
  } catch (error) {
    showToast(error.message || "Error al descargar el PDF.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function refreshActiveView() {
  if (document.getElementById("ordenes-list-container")) {
    await fetchAndRenderOrders();
  }
}

/**
 * Abre el modal para crear una nueva orden o editar una existente con ítems dinámicos y total en vivo.
 * @param {number|null} orderId
 * @param {number|null} presetClientId
 */
export async function openOrderModal(orderId = null, presetClientId = null) {
  const isEdit = Boolean(orderId);

  let clients = [];
  let order = null;
  try {
    if (isEdit) {
      [clients, order] = await Promise.all([
        api.get("/api/clientes"),
        api.get(`/api/ordenes/${orderId}`),
      ]);
    } else {
      clients = await api.get("/api/clientes");
    }
  } catch (error) {
    showToast(error.message || "Error al preparar el formulario de orden.", "error");
    return;
  }

  const initialClientId = order ? order.client_id : presetClientId || (clients[0]?.id ?? null);
  const originalItems = order ? order.items || [] : [];

  const renderClientOptions = (list, selectedId) => {
    if (!list.length) {
      return `<option value="">Sin clientes — usa "+ Nuevo cliente"</option>`;
    }
    return list
      .map(
        (c) =>
          `<option value="${c.id}" ${Number(c.id) === Number(selectedId) ? "selected" : ""}>${escapeHtml(c.full_name)}${c.phone ? ` (${escapeHtml(c.phone)})` : ""}</option>`
      )
      .join("");
  };

  const closeModal = openModal({
    title: isEdit ? `Orden #${order.id} — Editar y Gestionar` : "Nueva Orden de Trabajo",
    subtitle: isEdit
      ? `Estado actual: ${order.estado} · Creada el ${formatDate(order.created_at)}`
      : "Selecciona cliente, equipo y agrega los ítems del servicio para calcular el total en vivo.",
    maxWidth: "max-w-3xl",
    bodyHtml: `
      <form id="order-form" class="space-y-5">
        ${
          isEdit
            ? `
              <div class="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div class="flex items-center gap-2">
                  ${renderStatusBadge(order.estado)}
                  ${renderPaymentBadge(order.estado_pago)}
                </div>
                <div id="modal-workflow-actions" class="flex flex-wrap items-center gap-2">
                  ${renderWorkflowButtons(order)}
                  <button
                    type="button"
                    data-download-pdf="${order.id}"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-slate-900 hover:bg-slate-900 hover:text-white text-xs font-semibold text-slate-700 transition"
                  >
                    ${pdfIcon()}
                    Descargar PDF
                  </button>
                </div>
              </div>
            `
            : ""
        }

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <label for="order-client-select" class="block text-sm font-medium text-slate-700">Cliente *</label>
              <button
                type="button"
                id="toggle-quick-client-btn"
                class="text-xs font-semibold text-orange-600 hover:text-orange-700 transition"
              >
                + Nuevo cliente
              </button>
            </div>
            <select
              id="order-client-select"
              name="client_id"
              required
              class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              ${renderClientOptions(clients, initialClientId)}
            </select>

            <!-- Sub-panel compacto: Crear Cliente rápido -->
            <div id="quick-client-panel" class="hidden mt-2.5 p-3.5 rounded-xl bg-orange-50/70 border border-orange-200 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-slate-800">Registro rápido de cliente</span>
                <button type="button" id="quick-client-cancel" class="text-xs text-slate-500 hover:text-slate-800">Cerrar</button>
              </div>
              <div>
                <label for="quick-client-name" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Nombre completo *</label>
                <input
                  id="quick-client-name"
                  type="text"
                  maxlength="150"
                  placeholder="Ej. Juan Carlos Rodríguez"
                  class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label for="quick-client-phone" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Celular / WhatsApp *</label>
                <input
                  id="quick-client-phone"
                  type="tel"
                  maxlength="30"
                  placeholder="Ej. +57 310 555 1234"
                  class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label for="quick-client-email" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Correo electrónico (opcional)</label>
                <input
                  id="quick-client-email"
                  type="email"
                  maxlength="255"
                  placeholder="cliente@correo.com"
                  class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div class="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  id="quick-client-save"
                  class="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60"
                >
                  Guardar cliente
                </button>
              </div>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <label for="order-asset-select" class="block text-sm font-medium text-slate-700">Vehículo / Equipo</label>
              <button
                type="button"
                id="toggle-quick-asset-btn"
                ${initialClientId ? "" : "disabled"}
                class="text-xs font-semibold text-orange-600 hover:text-orange-700 disabled:text-slate-400 disabled:cursor-not-allowed transition"
              >
                + Nuevo vehículo
              </button>
            </div>
            <select
              id="order-asset-select"
              name="asset_id"
              class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              <option value="">${initialClientId ? "Cargando equipos..." : "Selecciona un cliente primero"}</option>
            </select>

            <!-- Sub-panel compacto: Crear Vehículo/Equipo rápido -->
            <div id="quick-asset-panel" class="hidden mt-2.5 p-3.5 rounded-xl bg-slate-100/90 border border-slate-300 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-slate-800">Registro rápido de vehículo / equipo</span>
                <button type="button" id="quick-asset-cancel" class="text-xs text-slate-500 hover:text-slate-800">Cerrar</button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="quick-asset-type" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Tipo</label>
                  <select
                    id="quick-asset-type"
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="Moto">Moto</option>
                    <option value="Automóvil">Automóvil</option>
                    <option value="Equipo">Equipo</option>
                  </select>
                </div>
                <div>
                  <label for="quick-asset-plate" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Placa / Serial *</label>
                  <input
                    id="quick-asset-plate"
                    type="text"
                    maxlength="100"
                    placeholder="Ej. ABC-123"
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs uppercase focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="quick-asset-brand" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Marca *</label>
                  <input
                    id="quick-asset-brand"
                    type="text"
                    maxlength="100"
                    placeholder="Ej. Yamaha"
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label for="quick-asset-model" class="block text-[11px] font-semibold text-slate-600 mb-0.5">Modelo *</label>
                  <input
                    id="quick-asset-model"
                    type="text"
                    maxlength="100"
                    placeholder="Ej. FZ-25"
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  id="quick-asset-save"
                  class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60"
                >
                  Guardar vehículo
                </button>
              </div>
            </div>
          </div>
        </div>

        <div>
          <label for="order-titulo" class="block text-sm font-medium text-slate-700 mb-1">Título del trabajo *</label>
          <input
            id="order-titulo"
            name="titulo"
            type="text"
            required
            minlength="2"
            maxlength="200"
            value="${escapeHtml(order?.titulo || "")}"
            placeholder="Ej. Mantenimiento preventivo 10.000 km / Cambio de frenos"
            class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div>
          <label for="order-diagnostico" class="block text-sm font-medium text-slate-700 mb-1">Diagnóstico general / Observaciones</label>
          <textarea
            id="order-diagnostico"
            name="diagnostico_general"
            rows="2"
            placeholder="Describe los hallazgos técnicos, fallas reportadas o recomendaciones..."
            class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          >${escapeHtml(order?.diagnostico_general || "")}</textarea>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="order-payment-status" class="block text-sm font-medium text-slate-700 mb-1">Estado de pago</label>
            <select
              id="order-payment-status"
              name="estado_pago"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              <option value="NO_PAGADO" ${order?.estado_pago !== "PAGADO" ? "selected" : ""}>No pagado</option>
              <option value="PAGADO" ${order?.estado_pago === "PAGADO" ? "selected" : ""}>Pagado</option>
            </select>
          </div>
          <div>
            <label for="order-payment-link" class="block text-sm font-medium text-slate-700 mb-1">Link de pago (opcional)</label>
            <input
              id="order-payment-link"
              name="link_pago"
              type="url"
              maxlength="500"
              value="${escapeHtml(order?.link_pago || "")}"
              placeholder="https://..."
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
        </div>

        <!-- Sección dinámica de Ítems -->
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Ítems y Repuestos</h3>
              <p class="text-xs text-slate-500">El total se calcula automáticamente mientras escribes.</p>
            </div>
            <button
              type="button"
              id="add-order-item-btn"
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
            >
              + Agregar ítem
            </button>
          </div>

          <div id="order-items-list" class="p-4 space-y-3 bg-white"></div>

          <div class="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between">
            <span class="text-xs uppercase tracking-wider font-semibold text-slate-300">Total estimado</span>
            <span id="order-live-total" class="text-xl font-extrabold tabular-nums text-orange-400">$0</span>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button type="button" data-cancel-order class="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="submit"
            id="save-order-btn"
            class="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition"
          >
            ${isEdit ? "Guardar cambios" : "Guardar Borrador"}
          </button>
        </div>
      </form>
    `,
  });

  const form = document.getElementById("order-form");
  const clientSelect = document.getElementById("order-client-select");
  const assetSelect = document.getElementById("order-asset-select");
  const itemsList = document.getElementById("order-items-list");
  const liveTotalEl = document.getElementById("order-live-total");

  const toggleQuickClientBtn = document.getElementById("toggle-quick-client-btn");
  const quickClientPanel = document.getElementById("quick-client-panel");
  const quickClientCancelBtn = document.getElementById("quick-client-cancel");
  const quickClientSaveBtn = document.getElementById("quick-client-save");

  const toggleQuickAssetBtn = document.getElementById("toggle-quick-asset-btn");
  const quickAssetPanel = document.getElementById("quick-asset-panel");
  const quickAssetCancelBtn = document.getElementById("quick-asset-cancel");
  const quickAssetSaveBtn = document.getElementById("quick-asset-save");

  const updateQuickAssetAvailability = () => {
    const hasClient = Boolean(clientSelect?.value);
    if (toggleQuickAssetBtn) toggleQuickAssetBtn.disabled = !hasClient;
    if (!hasClient) {
      quickAssetPanel?.classList.add("hidden");
    }
  };

  const loadClientAssets = async (clientId, selectedAssetId = null) => {
    if (!assetSelect) return;
    if (!clientId) {
      assetSelect.innerHTML = `<option value="">Selecciona un cliente primero</option>`;
      return;
    }
    assetSelect.innerHTML = `<option value="">Cargando equipos...</option>`;
    try {
      const assets = await api.get(`/api/clientes/${clientId}/assets`);
      assets.forEach((a) => assetsMap.set(a.id, a));
      if (assets.length === 0) {
        assetSelect.innerHTML = `<option value="">Sin vehículo/equipo asignado</option>`;
        return;
      }
      assetSelect.innerHTML = `
        <option value="">Sin vehículo/equipo específico</option>
        ${assets
          .map(
            (a) =>
              `<option value="${a.id}" ${Number(a.id) === Number(selectedAssetId) ? "selected" : ""}>${escapeHtml(a.asset_type)} — ${escapeHtml(a.brand)} ${escapeHtml(a.model)} (${escapeHtml(a.plate_or_serial)})</option>`
          )
          .join("")}
      `;
    } catch {
      assetSelect.innerHTML = `<option value="">No se pudieron cargar los equipos</option>`;
    }
  };

  const recalculateLiveTotal = () => {
    if (!itemsList || !liveTotalEl) return;
    let sum = 0;
    itemsList.querySelectorAll("[data-item-precio]").forEach((input) => {
      const val = parseFloat(input.value);
      if (Number.isFinite(val) && val > 0) sum += val;
    });
    liveTotalEl.textContent = formatCurrency(sum);
  };

  const addItemRow = (item = null) => {
    if (!itemsList) return;
    const row = document.createElement("div");
    row.className = "order-item-row grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start p-3 rounded-xl bg-slate-50 border border-slate-200";
    if (item?.id) row.dataset.itemId = String(item.id);

    row.innerHTML = `
      <div class="sm:col-span-4">
        <label class="block text-[11px] font-semibold text-slate-500 mb-1">Concepto / Servicio *</label>
        <input
          type="text"
          data-item-nombre
          required
          maxlength="150"
          value="${escapeHtml(item?.nombre || "")}"
          placeholder="Ej. Cambio de aceite"
          class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
      </div>
      <div class="sm:col-span-4">
        <label class="block text-[11px] font-semibold text-slate-500 mb-1">Descripción</label>
        <input
          type="text"
          data-item-descripcion
          value="${escapeHtml(item?.descripcion || "")}"
          placeholder="Detalle o referencia"
          class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
      </div>
      <div class="sm:col-span-3">
        <label class="block text-[11px] font-semibold text-slate-500 mb-1">Precio *</label>
        <input
          type="number"
          data-item-precio
          required
          min="0"
          step="0.01"
          value="${item?.precio !== undefined ? item.precio : ""}"
          placeholder="0"
          class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
      </div>
      <div class="sm:col-span-1 flex sm:flex-col items-end sm:items-center justify-end sm:pt-5">
        <button
          type="button"
          data-remove-item
          class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
          title="Quitar ítem"
          aria-label="Quitar ítem"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    `;

    row.querySelector("[data-item-precio]")?.addEventListener("input", recalculateLiveTotal);
    row.querySelector("[data-remove-item]")?.addEventListener("click", () => {
      row.remove();
      recalculateLiveTotal();
    });

    itemsList.appendChild(row);
    recalculateLiveTotal();
  };

  // Cargar ítems iniciales (o 1 fila vacía al crear)
  if (originalItems.length > 0) {
    originalItems.forEach((item) => addItemRow(item));
  } else if (!isEdit) {
    addItemRow();
  }
  recalculateLiveTotal();

  // Cargar equipos del cliente seleccionado
  updateQuickAssetAvailability();
  await loadClientAssets(initialClientId, order?.asset_id ?? null);

  clientSelect?.addEventListener("change", () => {
    updateQuickAssetAvailability();
    quickAssetPanel?.classList.add("hidden");
    loadClientAssets(clientSelect.value ? Number(clientSelect.value) : null, null);
  });

  // --- Creación rápida de Cliente ---
  toggleQuickClientBtn?.addEventListener("click", () => {
    const willOpen = quickClientPanel?.classList.contains("hidden");
    quickClientPanel?.classList.toggle("hidden");
    if (willOpen) {
      document.getElementById("quick-client-name")?.focus();
    }
  });

  quickClientCancelBtn?.addEventListener("click", () => {
    quickClientPanel?.classList.add("hidden");
  });

  quickClientSaveBtn?.addEventListener("click", async () => {
    const nameInput = document.getElementById("quick-client-name");
    const phoneInput = document.getElementById("quick-client-phone");
    const emailInput = document.getElementById("quick-client-email");

    const full_name = nameInput?.value.trim() || "";
    const phone = phoneInput?.value.trim() || "";
    const email = emailInput?.value.trim() || null;

    if (full_name.length < 2) {
      showToast("Ingresa el nombre completo del cliente (mínimo 2 caracteres).", "warning");
      nameInput?.focus();
      return;
    }
    if (!phone) {
      showToast("Ingresa el número de celular / WhatsApp del cliente.", "warning");
      phoneInput?.focus();
      return;
    }

    quickClientSaveBtn.disabled = true;
    try {
      const created = await api.post("/api/clientes", { full_name, phone, email });
      const updatedClients = await api.get("/api/clientes");
      clientsMap = new Map(updatedClients.map((c) => [c.id, c]));

      if (clientSelect) {
        clientSelect.innerHTML = renderClientOptions(updatedClients, created.id);
        clientSelect.value = String(created.id);
      }

      if (nameInput) nameInput.value = "";
      if (phoneInput) phoneInput.value = "";
      if (emailInput) emailInput.value = "";
      quickClientPanel?.classList.add("hidden");

      updateQuickAssetAvailability();
      await loadClientAssets(created.id, null);
      showToast(`Cliente "${created.full_name}" creado y seleccionado.`, "success");
    } catch (error) {
      showToast(error.message || "No se pudo crear el cliente.", "error");
    } finally {
      quickClientSaveBtn.disabled = false;
    }
  });

  // --- Creación rápida de Vehículo / Equipo ---
  toggleQuickAssetBtn?.addEventListener("click", () => {
    if (!clientSelect?.value) {
      showToast("Primero selecciona o crea un cliente.", "warning");
      return;
    }
    const willOpen = quickAssetPanel?.classList.contains("hidden");
    quickAssetPanel?.classList.toggle("hidden");
    if (willOpen) {
      document.getElementById("quick-asset-plate")?.focus();
    }
  });

  quickAssetCancelBtn?.addEventListener("click", () => {
    quickAssetPanel?.classList.add("hidden");
  });

  quickAssetSaveBtn?.addEventListener("click", async () => {
    const clientId = clientSelect?.value ? Number(clientSelect.value) : null;
    if (!clientId) {
      showToast("Selecciona un cliente antes de agregar un vehículo.", "warning");
      return;
    }

    const typeInput = document.getElementById("quick-asset-type");
    const plateInput = document.getElementById("quick-asset-plate");
    const brandInput = document.getElementById("quick-asset-brand");
    const modelInput = document.getElementById("quick-asset-model");

    const asset_type = typeInput?.value || "Moto";
    const plate_or_serial = plateInput?.value.trim() || "";
    const brand = brandInput?.value.trim() || "";
    const model = modelInput?.value.trim() || "";

    if (!plate_or_serial) {
      showToast("Ingresa la placa o serial del vehículo/equipo.", "warning");
      plateInput?.focus();
      return;
    }
    if (!brand || !model) {
      showToast("Ingresa la marca y el modelo del vehículo/equipo.", "warning");
      (!brand ? brandInput : modelInput)?.focus();
      return;
    }

    quickAssetSaveBtn.disabled = true;
    try {
      const createdAsset = await api.post(`/api/clientes/${clientId}/assets`, {
        asset_type,
        plate_or_serial,
        brand,
        model,
      });

      if (plateInput) plateInput.value = "";
      if (brandInput) brandInput.value = "";
      if (modelInput) modelInput.value = "";
      quickAssetPanel?.classList.add("hidden");

      await loadClientAssets(clientId, createdAsset.id);
      showToast(`Vehículo "${createdAsset.brand} ${createdAsset.model}" agregado y seleccionado.`, "success");
    } catch (error) {
      showToast(error.message || "No se pudo registrar el vehículo/equipo.", "error");
    } finally {
      quickAssetSaveBtn.disabled = false;
    }
  });

  document.getElementById("add-order-item-btn")?.addEventListener("click", () => addItemRow());
  form?.querySelector("[data-cancel-order]")?.addEventListener("click", closeModal);

  // Botones de flujo dentro del modal de edición
  const modalWorkflow = document.getElementById("modal-workflow-actions");
  if (modalWorkflow && isEdit) {
    modalWorkflow.querySelector("[data-action-cotizar]")?.addEventListener("click", async (e) => {
      await handleCotizar(order.id, e.currentTarget);
      closeModal();
    });
    modalWorkflow.querySelector("[data-action-iniciar]")?.addEventListener("click", async (e) => {
      await handleIniciar(order.id, e.currentTarget);
      closeModal();
    });
    modalWorkflow.querySelector("[data-action-entregar]")?.addEventListener("click", async (e) => {
      await handleEntregar(order.id, e.currentTarget);
      closeModal();
    });
    modalWorkflow.querySelector("[data-action-resend]")?.addEventListener("click", async (e) => {
      await handleResendWhatsApp(order.id, e.currentTarget.dataset.resendType, e.currentTarget);
    });
    modalWorkflow.querySelector("[data-download-pdf]")?.addEventListener("click", async (e) => {
      await handleDownloadPdf(order.id, e.currentTarget);
    });
  }

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-order-btn");

    const rows = Array.from(itemsList?.querySelectorAll(".order-item-row") || []);
    const parsedItems = [];
    for (const row of rows) {
      const nombre = row.querySelector("[data-item-nombre]")?.value.trim() || "";
      const descripcion = row.querySelector("[data-item-descripcion]")?.value.trim() || null;
      const precioVal = parseFloat(row.querySelector("[data-item-precio]")?.value);
      if (!nombre) {
        showToast("Cada ítem debe tener un nombre o concepto.", "warning");
        return;
      }
      if (!Number.isFinite(precioVal) || precioVal < 0) {
        showToast("Ingresa un precio válido (mayor o igual a 0) para cada ítem.", "warning");
        return;
      }
      parsedItems.push({
        id: row.dataset.itemId ? Number(row.dataset.itemId) : null,
        nombre,
        descripcion,
        precio: Math.round(precioVal * 100) / 100,
      });
    }

    if (!clientSelect?.value) {
      showToast("Selecciona o registra un cliente antes de guardar la orden.", "warning");
      return;
    }

    const basePayload = {
      client_id: Number(clientSelect.value),
      asset_id: assetSelect.value ? Number(assetSelect.value) : null,
      titulo: form.titulo.value.trim(),
      diagnostico_general: form.diagnostico_general.value.trim() || null,
      estado_pago: form.estado_pago.value,
      link_pago: form.link_pago.value.trim() || null,
    };

    if (saveBtn) saveBtn.disabled = true;
    try {
      if (!isEdit) {
        await api.post("/api/ordenes", {
          ...basePayload,
          items: parsedItems.map(({ nombre, descripcion, precio }) => ({ nombre, descripcion, precio })),
        });
        showToast("Orden creada en estado BORRADOR.", "success");
      } else {
        await api.patch(`/api/ordenes/${order.id}`, basePayload);

        const keptIds = new Set(parsedItems.filter((i) => i.id).map((i) => i.id));
        const originalById = new Map(originalItems.map((i) => [i.id, i]));

        // 1. Eliminar ítems removidos
        for (const orig of originalItems) {
          if (!keptIds.has(orig.id)) {
            await api.delete(`/api/ordenes/${order.id}/items/${orig.id}`);
          }
        }

        // 2. Actualizar ítems existentes que hayan cambiado y crear nuevos
        for (const item of parsedItems) {
          if (item.id) {
            const orig = originalById.get(item.id);
            const changed =
              !orig ||
              orig.nombre !== item.nombre ||
              (orig.descripcion || null) !== item.descripcion ||
              Number(orig.precio) !== Number(item.precio);
            if (changed) {
              await api.patch(`/api/ordenes/${order.id}/items/${item.id}`, {
                nombre: item.nombre,
                descripcion: item.descripcion,
                precio: item.precio,
              });
            }
          } else {
            await api.post(`/api/ordenes/${order.id}/items`, {
              nombre: item.nombre,
              descripcion: item.descripcion,
              precio: item.precio,
            });
          }
        }

        showToast(`Orden #${order.id} actualizada correctamente.`, "success");
      }

      closeModal();
      await refreshActiveView();
      callbacks.onDataChanged();
    } catch (error) {
      showToast(error.message || "Error al guardar la orden.", "error");
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
}

function renderEmptyOrders(hasFilters) {
  return `
    <div class="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
      <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
        </svg>
      </div>
      <h3 class="text-base font-bold text-slate-900">
        ${hasFilters ? "No hay órdenes que coincidan con los filtros" : "Aún no tienes órdenes de trabajo"}
      </h3>
      <p class="text-sm text-slate-500 mt-1 max-w-md mx-auto">
        ${
          hasFilters
            ? "Prueba limpiando los filtros o ampliando el rango de fechas."
            : "Crea tu primera orden para cotizar servicios y hacer seguimiento hasta la entrega."
        }
      </p>
      <button
        type="button"
        id="empty-create-order-btn"
        class="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition"
      >
        + Nueva Orden
      </button>
    </div>
  `;
}

function pdfIcon() {
  return `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m.75 12 3 3m0 0 3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/></svg>`;
}

function whatsappIcon() {
  return `<svg class="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.46 0 .09 5.37.09 11.97c0 2.11.55 4.17 1.6 5.99L0 24l6.21-1.63a11.93 11.93 0 0 0 5.85 1.5h.01c6.6 0 11.97-5.37 11.97-11.97 0-3.2-1.25-6.2-3.52-8.42ZM12.07 21.85h-.01a9.9 9.9 0 0 1-5.05-1.38l-.36-.22-3.68.97.98-3.59-.24-.37a9.89 9.89 0 0 1-1.52-5.29c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.45 9.88-9.92 9.88Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/></svg>`;
}
