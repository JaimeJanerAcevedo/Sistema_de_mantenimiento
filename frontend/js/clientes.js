/**
 * clientes.js — Vista 2: Gestión de Clientes y sus Vehículos/Equipos (Assets).
 */

import { api } from "./api.js";
import { escapeHtml, formatDate, openModal, showToast } from "./ui.js";

let searchQuery = "";
let searchTimer = null;
let expandedClientIds = new Set();
let cachedClients = [];
let cachedAssetsByClient = new Map();

let callbacks = {
  onCreateOrderForClient: () => {},
};

export function initClientes(handlers = {}) {
  callbacks = { ...callbacks, ...handlers };
}

export function clearClientes() {
  searchQuery = "";
  expandedClientIds.clear();
  cachedClients = [];
  cachedAssetsByClient.clear();
  const container = document.getElementById("view-clientes");
  if (container) container.innerHTML = "";
}

export async function renderClientes() {
  const container = document.getElementById("view-clientes");
  if (!container) return;

  if (!container.querySelector("#clientes-layout")) {
    container.innerHTML = `
      <div id="clientes-layout" class="space-y-5">
        <!-- Cabecera y buscador -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="relative flex-1 max-w-md">
            <svg class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
            <input
              type="search"
              id="clientes-search-input"
              value="${escapeHtml(searchQuery)}"
              placeholder="Buscar cliente por nombre o documento..."
              class="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition"
            />
          </div>
          <div class="flex items-center gap-3">
            <span id="clientes-count-pill" class="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-full">
              Cargando...
            </span>
            <button
              type="button"
              id="btn-new-client"
              class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition shrink-0"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Nuevo Cliente
            </button>
          </div>
        </div>

        <!-- Lista de clientes -->
        <div id="clientes-list-container"></div>
      </div>
    `;

    const searchInput = container.querySelector("#clientes-search-input");
    searchInput?.addEventListener("input", (e) => {
      searchQuery = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => fetchAndRenderList(), 250);
    });

    container.querySelector("#btn-new-client")?.addEventListener("click", () => {
      openClientModal(null);
    });
  }

  await fetchAndRenderList();
}

async function fetchAndRenderList() {
  const listContainer = document.getElementById("clientes-list-container");
  const countPill = document.getElementById("clientes-count-pill");
  if (!listContainer) return;

  listContainer.innerHTML = `
    <div class="grid grid-cols-1 gap-4 animate-pulse">
      <div class="h-28 bg-white rounded-2xl border border-slate-200"></div>
      <div class="h-28 bg-white rounded-2xl border border-slate-200"></div>
    </div>
  `;

  try {
    const [clients, allAssets] = await Promise.all([
      api.get("/api/clientes", searchQuery ? { search: searchQuery } : undefined),
      api.get("/api/clientes/assets"),
    ]);

    cachedClients = clients;
    cachedAssetsByClient = new Map();
    for (const asset of allAssets) {
      if (!cachedAssetsByClient.has(asset.client_id)) {
        cachedAssetsByClient.set(asset.client_id, []);
      }
      cachedAssetsByClient.get(asset.client_id).push(asset);
    }

    if (countPill) {
      countPill.textContent = `${clients.length} cliente${clients.length === 1 ? "" : "s"}`;
    }

    if (clients.length === 0) {
      listContainer.innerHTML = renderEmptyClients(Boolean(searchQuery.trim()));
      listContainer.querySelector("#empty-new-client-btn")?.addEventListener("click", () => openClientModal(null));
      return;
    }

    listContainer.innerHTML = `
      <div class="space-y-3">
        ${clients.map((client) => renderClientCard(client)).join("")}
      </div>
    `;

    bindClientListEvents(listContainer);
  } catch (error) {
    showToast(error.message || "Error al cargar clientes.", "error");
    listContainer.innerHTML = `
      <div class="bg-white rounded-2xl border border-rose-200 p-6 text-center">
        <p class="text-sm text-rose-600 font-semibold">${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

function renderClientCard(client) {
  const assets = cachedAssetsByClient.get(client.id) || [];
  const isExpanded = expandedClientIds.has(client.id);

  return `
    <article class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden transition hover:border-slate-300">
      <div class="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <h3 class="text-base font-bold text-slate-900">${escapeHtml(client.full_name)}</h3>
            ${
              client.document_id
                ? `<span class="text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">Doc: ${escapeHtml(client.document_id)}</span>`
                : ""
            }
            <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
              ${assets.length} equipo${assets.length === 1 ? "" : "s"}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-2">
            <span class="inline-flex items-center gap-1">
              <svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z"/></svg>
              ${client.phone ? escapeHtml(client.phone) : '<span class="italic text-slate-400">Sin teléfono</span>'}
            </span>
            <span class="inline-flex items-center gap-1">
              <svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/></svg>
              ${client.email ? escapeHtml(client.email) : '<span class="italic text-slate-400">Sin correo</span>'}
            </span>
            ${
              client.address
                ? `<span class="inline-flex items-center gap-1">· ${escapeHtml(client.address)}</span>`
                : ""
            }
            <span class="text-slate-400">· Registro: ${formatDate(client.created_at)}</span>
          </div>
          ${
            client.notes
              ? `<p class="text-xs text-slate-600 mt-2 bg-slate-50 border border-slate-100 rounded-lg px-3 py-1.5">${escapeHtml(client.notes)}</p>`
              : ""
          }
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-toggle-assets="${client.id}"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
          >
            <svg class="w-4 h-4 text-slate-500 transition-transform ${isExpanded ? "rotate-180" : ""}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
            </svg>
            Vehículos / Equipos (${assets.length})
          </button>
          <button
            type="button"
            data-order-client="${client.id}"
            class="px-3 py-2 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-xs font-semibold transition"
          >
            + Orden
          </button>
          <button
            type="button"
            data-edit-client="${client.id}"
            class="px-3 py-2 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            Editar
          </button>
          <button
            type="button"
            data-delete-client="${client.id}"
            class="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
            title="Eliminar cliente"
            aria-label="Eliminar cliente"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Sección desplegable de Vehículos / Equipos -->
      <div class="${isExpanded ? "" : "hidden"} border-t border-slate-200 bg-slate-50/70 px-4 sm:px-5 py-4">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Vehículos y Equipos de ${escapeHtml(client.full_name)}</h4>
          <button
            type="button"
            data-add-asset="${client.id}"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
          >
            + Agregar Vehículo / Equipo
          </button>
        </div>

        ${
          assets.length === 0
            ? `
              <div class="bg-white rounded-xl border border-dashed border-slate-300 p-4 text-center">
                <p class="text-xs text-slate-500">Este cliente aún no tiene vehículos ni equipos registrados.</p>
              </div>
            `
            : `
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${assets
                  .map(
                    (asset) => `
                  <div class="bg-white rounded-xl border border-slate-200 p-3.5 flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">${escapeHtml(asset.asset_type)}</span>
                        <span class="text-xs font-extrabold text-orange-600 tracking-wide">${escapeHtml(asset.plate_or_serial)}</span>
                      </div>
                      <p class="text-sm font-bold text-slate-900 mt-1">
                        ${escapeHtml(asset.brand)} ${escapeHtml(asset.model)} ${asset.year ? `(${asset.year})` : ""}
                      </p>
                      <div class="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                        ${asset.color ? `<span>Color: ${escapeHtml(asset.color)}</span>` : ""}
                        ${asset.notes ? `<span>· ${escapeHtml(asset.notes)}</span>` : ""}
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-edit-asset="${asset.id}"
                        data-asset-client="${client.id}"
                        class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                        title="Editar equipo"
                      >
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z"/></svg>
                      </button>
                      <button
                        type="button"
                        data-delete-asset="${asset.id}"
                        data-asset-client="${client.id}"
                        class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Eliminar equipo"
                      >
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"/></svg>
                      </button>
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>
            `
        }
      </div>
    </article>
  `;
}

function bindClientListEvents(container) {
  container.querySelectorAll("[data-toggle-assets]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.toggleAssets);
      if (expandedClientIds.has(id)) {
        expandedClientIds.delete(id);
      } else {
        expandedClientIds.add(id);
      }
      fetchAndRenderList();
    });
  });

  container.querySelectorAll("[data-order-client]").forEach((btn) => {
    btn.addEventListener("click", () => {
      callbacks.onCreateOrderForClient(Number(btn.dataset.orderClient));
    });
  });

  container.querySelectorAll("[data-edit-client]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const client = cachedClients.find((c) => c.id === Number(btn.dataset.editClient));
      if (client) openClientModal(client);
    });
  });

  container.querySelectorAll("[data-delete-client]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.deleteClient);
      const client = cachedClients.find((c) => c.id === id);
      if (!confirm(`¿Eliminar al cliente "${client?.full_name || id}" y sus vehículos asociados?`)) return;
      try {
        await api.delete(`/api/clientes/${id}`);
        expandedClientIds.delete(id);
        showToast("Cliente eliminado correctamente.", "success");
        await fetchAndRenderList();
      } catch (error) {
        showToast(error.message || "No se pudo eliminar el cliente.", "error");
      }
    });
  });

  container.querySelectorAll("[data-add-asset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const clientId = Number(btn.dataset.addAsset);
      const client = cachedClients.find((c) => c.id === clientId);
      openAssetModal(client, null);
    });
  });

  container.querySelectorAll("[data-edit-asset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const clientId = Number(btn.dataset.assetClient);
      const assetId = Number(btn.dataset.editAsset);
      const client = cachedClients.find((c) => c.id === clientId);
      const asset = (cachedAssetsByClient.get(clientId) || []).find((a) => a.id === assetId);
      if (client && asset) openAssetModal(client, asset);
    });
  });

  container.querySelectorAll("[data-delete-asset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const clientId = Number(btn.dataset.assetClient);
      const assetId = Number(btn.dataset.deleteAsset);
      if (!confirm("¿Eliminar este vehículo/equipo?")) return;
      try {
        await api.delete(`/api/clientes/${clientId}/assets/${assetId}`);
        showToast("Vehículo/equipo eliminado.", "success");
        await fetchAndRenderList();
      } catch (error) {
        showToast(error.message || "No se pudo eliminar el equipo.", "error");
      }
    });
  });
}

function openClientModal(client) {
  const isEdit = Boolean(client);
  const closeModal = openModal({
    title: isEdit ? "Editar Cliente" : "Nuevo Cliente",
    subtitle: isEdit ? `Actualiza los datos de ${client.full_name}` : "Registra un nuevo cliente en tu taller.",
    maxWidth: "max-w-lg",
    bodyHtml: `
      <form id="client-form" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Nombre completo *</label>
          <input name="full_name" type="text" required minlength="2" maxlength="150"
            value="${escapeHtml(client?.full_name || "")}"
            placeholder="Ej. María Fernanda Gómez"
            class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Documento / NIT</label>
            <input name="document_id" type="text" maxlength="50"
              value="${escapeHtml(client?.document_id || "")}"
              placeholder="Ej. 1020304050"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Celular / WhatsApp</label>
            <input name="phone" type="tel" maxlength="30"
              value="${escapeHtml(client?.phone || "")}"
              placeholder="Ej. +57 310 555 1234"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Correo electrónico</label>
            <input name="email" type="email" maxlength="255"
              value="${escapeHtml(client?.email || "")}"
              placeholder="cliente@correo.com"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Dirección</label>
            <input name="address" type="text" maxlength="255"
              value="${escapeHtml(client?.address || "")}"
              placeholder="Calle 10 # 20-30"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Notas internas</label>
          <textarea name="notes" rows="2" placeholder="Observaciones del cliente..."
            class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500">${escapeHtml(client?.notes || "")}</textarea>
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button type="button" data-cancel-modal class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
          <button type="submit" id="save-client-btn" class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition">
            ${isEdit ? "Guardar cambios" : "Crear cliente"}
          </button>
        </div>
      </form>
    `,
  });

  const form = document.getElementById("client-form");
  form?.querySelector("[data-cancel-modal]")?.addEventListener("click", closeModal);

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("save-client-btn");
    const payload = {
      full_name: form.full_name.value.trim(),
      document_id: form.document_id.value.trim() || null,
      phone: form.phone.value.trim() || null,
      email: form.email.value.trim() || null,
      address: form.address.value.trim() || null,
      notes: form.notes.value.trim() || null,
    };

    if (btn) btn.disabled = true;
    try {
      if (isEdit) {
        await api.patch(`/api/clientes/${client.id}`, payload);
        showToast("Cliente actualizado correctamente.", "success");
      } else {
        const created = await api.post("/api/clientes", payload);
        expandedClientIds.add(created.id);
        showToast("Cliente creado. Ahora puedes agregarle vehículos o equipos.", "success");
      }
      closeModal();
      await fetchAndRenderList();
    } catch (error) {
      showToast(error.message || "Error al guardar cliente.", "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

function openAssetModal(client, asset) {
  const isEdit = Boolean(asset);
  const closeModal = openModal({
    title: isEdit ? "Editar Vehículo / Equipo" : "Agregar Vehículo / Equipo",
    subtitle: `Cliente: ${client?.full_name || ""}`,
    maxWidth: "max-w-lg",
    bodyHtml: `
      <form id="asset-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Tipo *</label>
            <select name="asset_type" class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500">
              ${["Moto", "Automóvil", "Camioneta", "Equipo", "Maquinaria", "Otro"]
                .map((opt) => {
                  const selected = (asset?.asset_type || "Moto").toLowerCase() === opt.toLowerCase() ? "selected" : "";
                  return `<option value="${opt}" ${selected}>${opt}</option>`;
                })
                .join("")}
            </select>
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Placa o Serial *</label>
            <input name="plate_or_serial" type="text" required maxlength="100"
              value="${escapeHtml(asset?.plate_or_serial || "")}"
              placeholder="Ej. ABC-123 o SN-9842"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Marca *</label>
            <input name="brand" type="text" required maxlength="100"
              value="${escapeHtml(asset?.brand || "")}"
              placeholder="Ej. Yamaha, Toyota, Dell"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Modelo *</label>
            <input name="model" type="text" required maxlength="100"
              value="${escapeHtml(asset?.model || "")}"
              placeholder="Ej. FZ-25, Corolla, Latitude"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Año</label>
            <input name="year" type="number" min="1900" max="2100"
              value="${asset?.year ?? ""}"
              placeholder="Ej. 2023"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Color</label>
            <input name="color" type="text" maxlength="50"
              value="${escapeHtml(asset?.color || "")}"
              placeholder="Ej. Negro mate"
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Observaciones</label>
          <textarea name="notes" rows="2" placeholder="Kilometraje, detalles estéticos, accesorios..."
            class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500">${escapeHtml(asset?.notes || "")}</textarea>
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button type="button" data-cancel-modal class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
          <button type="submit" id="save-asset-btn" class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition">
            ${isEdit ? "Guardar cambios" : "Agregar equipo"}
          </button>
        </div>
      </form>
    `,
  });

  const form = document.getElementById("asset-form");
  form?.querySelector("[data-cancel-modal]")?.addEventListener("click", closeModal);

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("save-asset-btn");
    const yearRaw = form.year.value.trim();
    const payload = {
      asset_type: form.asset_type.value.trim(),
      brand: form.brand.value.trim(),
      model: form.model.value.trim(),
      year: yearRaw ? Number(yearRaw) : null,
      plate_or_serial: form.plate_or_serial.value.trim(),
      color: form.color.value.trim() || null,
      notes: form.notes.value.trim() || null,
    };

    if (btn) btn.disabled = true;
    try {
      if (isEdit) {
        await api.patch(`/api/clientes/${client.id}/assets/${asset.id}`, payload);
        showToast("Vehículo/equipo actualizado.", "success");
      } else {
        await api.post(`/api/clientes/${client.id}/assets`, payload);
        expandedClientIds.add(client.id);
        showToast("Vehículo/equipo registrado.", "success");
      }
      closeModal();
      await fetchAndRenderList();
    } catch (error) {
      showToast(error.message || "No se pudo guardar el vehículo/equipo.", "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

function renderEmptyClients(hasSearch) {
  return `
    <div class="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
      <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Z" />
        </svg>
      </div>
      <h3 class="text-base font-bold text-slate-900">
        ${hasSearch ? "Sin resultados para tu búsqueda" : "Aún no tienes clientes registrados"}
      </h3>
      <p class="text-sm text-slate-500 mt-1 max-w-md mx-auto">
        ${
          hasSearch
            ? "Intenta con otro nombre o documento, o registra un nuevo cliente."
            : "Registra tu primer cliente y asocia sus vehículos o equipos para crear órdenes rápidamente."
        }
      </p>
      <button
        type="button"
        id="empty-new-client-btn"
        class="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition"
      >
        + Registrar cliente
      </button>
    </div>
  `;
}
