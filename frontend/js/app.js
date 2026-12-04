/**
 * app.js — Controlador principal SPA: navegación, sesión, cabecera y coordinación entre vistas.
 */

import { initAuth, performLogout, verifySession } from "./auth.js";
import { clearClientes, initClientes, renderClientes } from "./clientes.js";
import { clearDashboard, initDashboard, renderDashboard } from "./dashboard.js";
import {
  clearOrdenes,
  initOrdenes,
  openOrderModal,
  renderOrdenes,
  setOrdenesStatusFilter,
} from "./ordenes.js";
import { closeActiveModal, showToast } from "./ui.js";

const VIEW_TITLES = {
  dashboard: "Dashboard",
  ordenes: "Órdenes de Trabajo",
  clientes: "Clientes y Equipos",
};

let currentUser = null;
let activeView = "dashboard";

function showAuthScreen() {
  document.getElementById("app-shell")?.classList.add("hidden");
  document.getElementById("auth-screen")?.classList.remove("hidden");
}

function showAppShell(user) {
  currentUser = user;
  document.getElementById("auth-screen")?.classList.add("hidden");
  document.getElementById("app-shell")?.classList.remove("hidden");

  const businessName = user.business_name || "Mi Taller";
  const sidebarBiz = document.getElementById("sidebar-business-name");
  const headerBiz = document.getElementById("header-business-name");
  const sidebarEmail = document.getElementById("sidebar-user-email");

  if (sidebarBiz) sidebarBiz.textContent = businessName;
  if (headerBiz) headerBiz.textContent = businessName;
  if (sidebarEmail) sidebarEmail.textContent = user.email || "";
}

function clearAllVisualState() {
  currentUser = null;
  activeView = "dashboard";
  closeActiveModal();
  clearDashboard();
  clearClientes();
  clearOrdenes();

  const sidebarBiz = document.getElementById("sidebar-business-name");
  const headerBiz = document.getElementById("header-business-name");
  const sidebarEmail = document.getElementById("sidebar-user-email");
  if (sidebarBiz) sidebarBiz.textContent = "—";
  if (headerBiz) headerBiz.textContent = "—";
  if (sidebarEmail) sidebarEmail.textContent = "—";
}

async function navigateTo(viewName) {
  if (!VIEW_TITLES[viewName]) viewName = "dashboard";
  activeView = viewName;

  closeMobileSidebar();

  const titleEl = document.getElementById("header-view-title");
  if (titleEl) titleEl.textContent = VIEW_TITLES[viewName];

  // Actualizar secciones visibles
  ["dashboard", "clientes", "ordenes"].forEach((key) => {
    const section = document.getElementById(`view-${key}`);
    section?.classList.toggle("hidden", key !== viewName);
  });

  // Actualizar estilos del sidebar
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const isActive = btn.dataset.nav === viewName;
    btn.className = isActive
      ? "nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition text-left bg-orange-600 text-white shadow-sm shadow-orange-600/30"
      : "nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition text-left text-slate-300 hover:text-white hover:bg-slate-800";
  });

  if (viewName === "dashboard") {
    await renderDashboard();
  } else if (viewName === "clientes") {
    await renderClientes();
  } else if (viewName === "ordenes") {
    await renderOrdenes();
  }
}

function openMobileSidebar() {
  document.getElementById("sidebar")?.classList.remove("-translate-x-full");
  document.getElementById("sidebar-backdrop")?.classList.remove("hidden");
}

function closeMobileSidebar() {
  document.getElementById("sidebar")?.classList.add("-translate-x-full");
  document.getElementById("sidebar-backdrop")?.classList.add("hidden");
}

function handleLogout(notifyMessage = "Sesión cerrada correctamente.") {
  performLogout();
  clearAllVisualState();
  closeMobileSidebar();
  showAuthScreen();
  if (notifyMessage) {
    showToast(notifyMessage, "info");
  }
}

function bindGlobalEvents() {
  // Navegación del sidebar
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.nav === "ordenes") {
        setOrdenesStatusFilter("");
      }
      navigateTo(btn.dataset.nav);
    });
  });

  // Botón "+ Nueva Orden" de la cabecera
  document.getElementById("header-new-order-btn")?.addEventListener("click", () => {
    openOrderModal(null);
  });

  // Cerrar sesión
  document.getElementById("logout-btn")?.addEventListener("click", () => {
    handleLogout("Has cerrado sesión.");
  });

  // Menú móvil
  document.getElementById("open-sidebar-btn")?.addEventListener("click", openMobileSidebar);
  document.getElementById("close-sidebar-btn")?.addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);

  // Manejo automático de 401 desde api.js
  window.addEventListener("auth:unauthorized", () => {
    if (currentUser) {
      handleLogout("Tu sesión expiró. Por favor inicia sesión de nuevo.");
    } else {
      clearAllVisualState();
      showAuthScreen();
    }
  });
}

async function bootstrap() {
  initAuth(async (user) => {
    clearAllVisualState();
    showAppShell(user);
    await navigateTo("dashboard");
  });

  initDashboard({
    onNewOrder: () => openOrderModal(null),
    onOpenOrder: (orderId) => openOrderModal(orderId),
    onNavigateOrders: (status = "") => {
      setOrdenesStatusFilter(status);
      navigateTo("ordenes");
    },
    onNavigateClientes: () => navigateTo("clientes"),
  });

  initClientes({
    onCreateOrderForClient: (clientId) => openOrderModal(null, clientId),
  });

  initOrdenes({
    onDataChanged: () => {
      if (activeView === "dashboard") {
        renderDashboard();
      }
    },
    onGoToClientes: () => navigateTo("clientes"),
  });

  bindGlobalEvents();

  const user = await verifySession();
  if (user) {
    showAppShell(user);
    await navigateTo("dashboard");
  } else {
    showAuthScreen();
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
