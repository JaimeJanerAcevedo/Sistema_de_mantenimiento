/**
 * ui.js — Utilidades compartidas de interfaz: toasts, modales, formateo y badges semánticos.
 */

export const STATUS_CONFIG = {
  BORRADOR: {
    label: "Borrador",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  COTIZACION: {
    label: "Cotización",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  EN_PROCESO: {
    label: "En Proceso",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    dotClass: "bg-blue-600",
  },
  ENTREGADO: {
    label: "Entregado",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-600",
  },
};

export function renderStatusBadge(estado) {
  const cfg = STATUS_CONFIG[estado] || STATUS_CONFIG.BORRADOR;
  return `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.badgeClass}">
      <span class="w-1.5 h-1.5 rounded-full ${cfg.dotClass}"></span>
      ${escapeHtml(cfg.label)}
    </span>
  `;
}

export function renderPaymentBadge(estadoPago) {
  if (estadoPago === "PAGADO") {
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Pagado</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">Pendiente pago</span>`;
}

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCurrency(amount) {
  const numeric = Number(amount || 0);
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(numeric) ? numeric : 0);
}

export function formatDate(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Muestra una notificación flotante (toast) elegante.
 * @param {string} message
 * @param {"success"|"error"|"warning"|"info"} type
 * @param {number} durationMs
 */
export function showToast(message, type = "info", durationMs = 4200) {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const palette = {
    success: {
      bg: "bg-slate-900 border-emerald-500/50 text-white",
      icon: `<svg class="w-5 h-5 text-emerald-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>`,
    },
    error: {
      bg: "bg-slate-900 border-rose-500/60 text-white",
      icon: `<svg class="w-5 h-5 text-rose-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"/></svg>`,
    },
    warning: {
      bg: "bg-slate-900 border-amber-500/60 text-white",
      icon: `<svg class="w-5 h-5 text-amber-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/></svg>`,
    },
    info: {
      bg: "bg-slate-900 border-slate-700 text-white",
      icon: `<svg class="w-5 h-5 text-orange-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/></svg>`,
    },
  };

  const style = palette[type] || palette.info;
  const toast = document.createElement("div");
  toast.className = `pointer-events-auto animate-toast-in flex items-start gap-3 px-4 py-3 rounded-xl border shadow-xl text-sm ${style.bg}`;
  toast.innerHTML = `
    ${style.icon}
    <p class="flex-1 leading-snug text-slate-100">${escapeHtml(message)}</p>
    <button type="button" class="text-slate-400 hover:text-white transition shrink-0" aria-label="Cerrar">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/></svg>
    </button>
  `;

  const removeToast = () => {
    toast.classList.add("opacity-0", "transition-opacity", "duration-150");
    setTimeout(() => toast.remove(), 160);
  };

  toast.querySelector("button")?.addEventListener("click", removeToast);
  container.appendChild(toast);

  if (durationMs > 0) {
    setTimeout(removeToast, durationMs);
  }
}

/**
 * Abre un modal limpio y accesible dentro de #modal-root.
 * Retorna una función `closeModal`.
 */
export function openModal({ title, subtitle = "", bodyHtml, maxWidth = "max-w-2xl", onClose = null }) {
  const root = document.getElementById("modal-root");
  if (!root) return () => {};

  root.innerHTML = `
    <div id="active-modal-overlay" class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
      <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${maxWidth} my-auto max-h-[92vh] flex flex-col animate-slide-up overflow-hidden" role="dialog" aria-modal="true">
        <div class="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white shrink-0">
          <div class="min-w-0">
            <h2 class="text-lg font-bold text-slate-900 truncate">${escapeHtml(title)}</h2>
            ${subtitle ? `<p class="text-xs text-slate-500 mt-0.5">${escapeHtml(subtitle)}</p>` : ""}
          </div>
          <button type="button" data-modal-close class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0" aria-label="Cerrar modal">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div id="active-modal-body" class="p-6 overflow-y-auto flex-1">
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;

  const closeModal = () => {
    document.removeEventListener("keydown", handleEsc);
    root.innerHTML = "";
    if (typeof onClose === "function") onClose();
  };

  const handleEsc = (e) => {
    if (e.key === "Escape") closeModal();
  };

  document.addEventListener("keydown", handleEsc);

  const overlay = root.querySelector("#active-modal-overlay");
  overlay?.addEventListener("mousedown", (e) => {
    if (e.target === overlay) closeModal();
  });
  root.querySelectorAll("[data-modal-close]").forEach((btn) => {
    btn.addEventListener("click", closeModal);
  });

  return closeModal;
}

export function closeActiveModal() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

/**
 * Abre una URL de WhatsApp de forma segura en una nueva pestaña.
 */
export function openWhatsAppUrl(url) {
  if (!url) {
    showToast("El cliente no tiene número de celular registrado para abrir WhatsApp.", "warning");
    return false;
  }
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}
