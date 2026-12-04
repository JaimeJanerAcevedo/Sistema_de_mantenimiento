/**
 * dashboard.js — Vista 1: Dashboard inicial con métricas en vivo y resumen de órdenes activas.
 */

import { api } from "./api.js";
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  renderPaymentBadge,
  renderStatusBadge,
  showToast,
} from "./ui.js";

let callbacks = {
  onNewOrder: () => {},
  onOpenOrder: () => {},
  onNavigateOrders: () => {},
  onNavigateClientes: () => {},
};

export function initDashboard(handlers) {
  callbacks = { ...callbacks, ...handlers };
}

export function clearDashboard() {
  const container = document.getElementById("view-dashboard");
  if (container) container.innerHTML = "";
}

export async function renderDashboard() {
  const container = document.getElementById("view-dashboard");
  if (!container) return;

  container.innerHTML = renderSkeleton();

  try {
    const [metrics, orders, clients, assets] = await Promise.all([
      api.get("/api/dashboard/metrics"),
      api.get("/api/ordenes"),
      api.get("/api/clientes"),
      api.get("/api/clientes/assets"),
    ]);

    const clientsMap = new Map(clients.map((c) => [c.id, c]));
    const assetsMap = new Map(assets.map((a) => [a.id, a]));

    const activeOrders = orders.filter((o) => o.estado !== "ENTREGADO").slice(0, 8);
    const totalActiveAmount = activeOrders.reduce((acc, o) => acc + Number(o.precio_total || 0), 0);

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Banner superior de bienvenida y accesos rápidos -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-sm">
          <div>
            <h2 class="text-xl font-bold text-slate-900">Resumen Operativo del Taller</h2>
            <p class="text-sm text-slate-500 mt-0.5">
              Monitorea el flujo de órdenes en tiempo real y gestiona tus cotizaciones y entregas.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="dash-go-clientes-btn"
              class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
            >
              <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M18 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0ZM3 19.235v-.11a6.375 6.375 0 0 1 12.75 0v.109A12.318 12.318 0 0 1 9.374 21c-2.331 0-4.512-.645-6.374-1.766Z" />
              </svg>
              Clientes
            </button>
            <button
              type="button"
              id="dash-new-order-btn"
              class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Crear Nueva Orden
            </button>
          </div>
        </div>

        <!-- 5 Tarjetas de Métricas -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          ${renderMetricCard({
            label: "Sin cotizar",
            sublabel: "En borrador",
            value: metrics.sin_cotizar ?? 0,
            accentBorder: "border-l-slate-500",
            iconBg: "bg-slate-100 text-slate-600",
            actionAttr: 'data-jump-status="BORRADOR"',
            icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z"/></svg>`,
          })}
          ${renderMetricCard({
            label: "Cotizadas esperando",
            sublabel: "Pendiente aprobación",
            value: metrics.cotizadas_esperando ?? 0,
            accentBorder: "border-l-amber-500",
            iconBg: "bg-amber-50 text-amber-600",
            actionAttr: 'data-jump-status="COTIZACION"',
            icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>`,
          })}
          ${renderMetricCard({
            label: "En proceso",
            sublabel: "En reparación",
            value: metrics.en_proceso ?? 0,
            accentBorder: "border-l-blue-600",
            iconBg: "bg-blue-50 text-blue-600",
            actionAttr: 'data-jump-status="EN_PROCESO"',
            icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11.42 15.17 17.25 21A2.652 2.652 0 0 0 21 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 1 1-3.586-3.586l6.837-5.63"/></svg>`,
          })}
          ${renderMetricCard({
            label: "Completadas",
            sublabel: "Entregadas",
            value: metrics.completadas ?? 0,
            accentBorder: "border-l-emerald-600",
            iconBg: "bg-emerald-50 text-emerald-600",
            actionAttr: 'data-jump-status="ENTREGADO"',
            icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>`,
          })}
          ${renderMetricCard({
            label: "Total clientes",
            sublabel: "Registrados",
            value: metrics.total_clientes ?? 0,
            accentBorder: "border-l-orange-600",
            iconBg: "bg-orange-50 text-orange-600",
            actionAttr: 'data-jump-clientes="true"',
            icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Z"/></svg>`,
          })}
        </div>

        <!-- Resumen de Órdenes Activas más recientes -->
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-slate-900">Órdenes Activas Recientes</h3>
              <p class="text-xs text-slate-500">
                ${
                  activeOrders.length > 0
                    ? `Mostrando ${activeOrders.length} orden(es) en curso · Valor estimado: ${formatCurrency(totalActiveAmount)}`
                    : "Aquí aparecerán tus órdenes en borrador, cotización o en proceso."
                }
              </p>
            </div>
            <button
              type="button"
              id="dash-view-all-orders-btn"
              class="text-sm font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 self-start sm:self-auto"
            >
              <span>Ver todas las órdenes</span>
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
              </svg>
            </button>
          </div>

          ${
            activeOrders.length === 0
              ? renderEmptyActiveOrders()
              : `
                <div class="divide-y divide-slate-100">
                  ${activeOrders
                    .map((order) => {
                      const client = clientsMap.get(order.client_id);
                      const asset = order.asset_id ? assetsMap.get(order.asset_id) : null;
                      return `
                        <div class="px-5 sm:px-6 py-4 hover:bg-slate-50/80 transition flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div class="min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-2 mb-1">
                              <span class="text-xs font-bold text-slate-400 tabular-nums">#${order.id}</span>
                              ${renderStatusBadge(order.estado)}
                              ${renderPaymentBadge(order.estado_pago)}
                              <span class="text-xs text-slate-400">· ${formatDate(order.created_at)}</span>
                            </div>
                            <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(order.titulo)}</p>
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                              <span class="font-medium text-slate-700">${escapeHtml(client ? client.full_name : `Cliente #${order.client_id}`)}</span>
                              ${
                                asset
                                  ? `<span>· ${escapeHtml(asset.brand)} ${escapeHtml(asset.model)} (${escapeHtml(asset.plate_or_serial)})</span>`
                                  : ""
                              }
                              <span>· ${order.items?.length || 0} ítem(s)</span>
                            </div>
                          </div>
                          <div class="flex items-center justify-between md:justify-end gap-4 shrink-0">
                            <div class="text-left md:text-right">
                              <p class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Total</p>
                              <p class="text-base font-extrabold text-slate-900 tabular-nums">${formatCurrency(order.precio_total)}</p>
                            </div>
                            <button
                              type="button"
                              data-open-order="${order.id}"
                              class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:border-orange-500 hover:text-orange-600 text-xs font-semibold text-slate-700 transition"
                            >
                              Gestionar
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              `
          }
        </div>
      </div>
    `;

    bindDashboardEvents(container);
  } catch (error) {
    showToast(error.message || "Error al cargar el dashboard.", "error");
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-rose-200 p-8 text-center">
        <p class="text-rose-600 font-semibold mb-2">No se pudieron cargar las métricas del taller</p>
        <p class="text-sm text-slate-500 mb-4">${escapeHtml(error.message)}</p>
        <button type="button" id="dash-retry-btn" class="px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700">Reintentar</button>
      </div>
    `;
    container.querySelector("#dash-retry-btn")?.addEventListener("click", renderDashboard);
  }
}

function bindDashboardEvents(container) {
  container.querySelector("#dash-new-order-btn")?.addEventListener("click", () => callbacks.onNewOrder());
  container.querySelector("#dash-empty-new-order-btn")?.addEventListener("click", () => callbacks.onNewOrder());
  container.querySelector("#dash-go-clientes-btn")?.addEventListener("click", () => callbacks.onNavigateClientes());
  container.querySelector("#dash-view-all-orders-btn")?.addEventListener("click", () => callbacks.onNavigateOrders(""));

  container.querySelectorAll("[data-jump-status]").forEach((card) => {
    card.addEventListener("click", () => {
      callbacks.onNavigateOrders(card.dataset.jumpStatus);
    });
  });

  container.querySelectorAll("[data-jump-clientes]").forEach((card) => {
    card.addEventListener("click", () => {
      callbacks.onNavigateClientes();
    });
  });

  container.querySelectorAll("[data-open-order]").forEach((btn) => {
    btn.addEventListener("click", () => {
      callbacks.onOpenOrder(Number(btn.dataset.openOrder));
    });
  });
}

function renderMetricCard({ label, sublabel, value, accentBorder, iconBg, icon, actionAttr }) {
  return `
    <button
      type="button"
      ${actionAttr}
      class="text-left bg-white rounded-2xl border border-slate-200 border-l-4 ${accentBorder} p-4 sm:p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition group"
    >
      <div class="flex items-center justify-between gap-2 mb-3">
        <span class="text-xs font-semibold text-slate-500 leading-tight">${escapeHtml(label)}</span>
        <span class="w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center shrink-0">
          ${icon}
        </span>
      </div>
      <p class="text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">${value}</p>
      <p class="text-[11px] text-slate-400 mt-1 group-hover:text-orange-600 transition">${escapeHtml(sublabel)} →</p>
    </button>
  `;
}

function renderEmptyActiveOrders() {
  return `
    <div class="px-6 py-12 text-center">
      <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
        </svg>
      </div>
      <h4 class="text-sm font-bold text-slate-800">No tienes órdenes activas por ahora</h4>
      <p class="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
        Crea tu primera orden de mantenimiento para armar una cotización y enviarla al cliente por WhatsApp.
      </p>
      <button
        type="button"
        id="dash-empty-new-order-btn"
        class="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition"
      >
        + Crear primera orden
      </button>
    </div>
  `;
}

function renderSkeleton() {
  return `
    <div class="space-y-6 animate-pulse">
      <div class="h-24 bg-white rounded-2xl border border-slate-200"></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        ${Array.from({ length: 5 })
          .map(() => `<div class="h-32 bg-white rounded-2xl border border-slate-200"></div>`)
          .join("")}
      </div>
      <div class="h-64 bg-white rounded-2xl border border-slate-200"></div>
    </div>
  `;
}
