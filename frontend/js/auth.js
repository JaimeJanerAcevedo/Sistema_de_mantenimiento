/**
 * auth.js — Autenticación (Login, Registro de Taller/Técnico, verificación de sesión y Logout).
 */

import { api, clearSession, getToken, setSession } from "./api.js";
import { showToast } from "./ui.js";

/**
 * Inicializa los formularios y pestañas de la pantalla de autenticación.
 * @param {(user: object) => void} onAuthenticated
 */
export function initAuth(onAuthenticated) {
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");

  const setActiveTab = (tab) => {
    const isLogin = tab === "login";
    loginForm?.classList.toggle("hidden", !isLogin);
    registerForm?.classList.toggle("hidden", isLogin);

    if (tabLogin && tabRegister) {
      tabLogin.className = isLogin
        ? "py-2 text-sm font-semibold rounded-lg bg-white text-slate-900 shadow-sm transition"
        : "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
      tabRegister.className = !isLogin
        ? "py-2 text-sm font-semibold rounded-lg bg-white text-slate-900 shadow-sm transition"
        : "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
    }
  };

  tabLogin?.addEventListener("click", () => setActiveTab("login"));
  tabRegister?.addEventListener("click", () => setActiveTab("register"));

  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("login-submit-btn");
    const email = loginForm.email.value.trim();
    const password = loginForm.password.value;

    if (!email || !password) {
      showToast("Ingresa tu correo y contraseña.", "warning");
      return;
    }

    setButtonLoading(submitBtn, true, "Iniciando sesión...");
    try {
      const data = await loginWithCredentials(email, password);
      loginForm.reset();
      showToast(`Bienvenido a ${data.user.business_name}`, "success");
      onAuthenticated(data.user);
    } catch (error) {
      showToast(error.message || "Credenciales inválidas.", "error");
    } finally {
      setButtonLoading(submitBtn, false, "Entrar al panel");
    }
  });

  registerForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("register-submit-btn");

    const payload = {
      business_name: registerForm.business_name.value.trim(),
      full_name: registerForm.full_name.value.trim() || null,
      phone: registerForm.phone.value.trim() || null,
      email: registerForm.email.value.trim(),
      password: registerForm.password.value,
    };

    if (!payload.business_name || !payload.email || payload.password.length < 6) {
      showToast("Completa los campos obligatorios (contraseña mínimo 6 caracteres).", "warning");
      return;
    }

    setButtonLoading(submitBtn, true, "Creando cuenta...");
    try {
      await api.post("/api/auth/register", payload, { skipAuth: true });
      const loginData = await loginWithCredentials(payload.email, payload.password);
      registerForm.reset();
      setActiveTab("login");
      showToast(`Cuenta de ${loginData.user.business_name} creada con éxito.`, "success");
      onAuthenticated(loginData.user);
    } catch (error) {
      showToast(error.message || "No se pudo completar el registro.", "error");
    } finally {
      setButtonLoading(submitBtn, false, "Crear cuenta e iniciar");
    }
  });
}

async function loginWithCredentials(email, password) {
  const data = await api.post(
    "/api/auth/login",
    { username: email, password },
    { skipAuth: true, isForm: true }
  );
  setSession(data.access_token, data.user);
  return data;
}

/**
 * Verifica si existe un token válido en localStorage consultando /api/auth/me.
 * @returns {Promise<object|null>}
 */
export async function verifySession() {
  const token = getToken();
  if (!token) return null;
  try {
    const user = await api.get("/api/auth/me");
    setSession(token, user);
    return user;
  } catch {
    clearSession();
    return null;
  }
}

export function performLogout() {
  clearSession();
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  loginForm?.reset();
  registerForm?.reset();
}

function setButtonLoading(button, isLoading, text) {
  if (!button) return;
  button.disabled = isLoading;
  button.innerHTML = isLoading
    ? `<svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path></svg><span>${text}</span>`
    : `<span>${text}</span>`;
}
