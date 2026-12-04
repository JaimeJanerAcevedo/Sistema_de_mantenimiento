/**
 * api.js — Cliente HTTP centralizado con manejo automático de JWT y errores 401.
 */

const TOKEN_STORAGE_KEY = "tallerpro_jwt_token";
const USER_STORAGE_KEY = "tallerpro_user_profile";

export function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setSession(token, user) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
  if (user) {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  }
}

export function getStoredUser() {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

/**
 * Extrae un mensaje de error legible desde la respuesta de FastAPI / Pydantic.
 */
function extractErrorMessage(payload, fallbackStatus) {
  if (!payload) {
    return `Error en la solicitud (HTTP ${fallbackStatus})`;
  }
  if (typeof payload === "string") {
    return payload;
  }
  if (typeof payload.detail === "string") {
    return payload.detail;
  }
  if (Array.isArray(payload.detail) && payload.detail.length > 0) {
    return payload.detail
      .map((err) => {
        const field = Array.isArray(err.loc) ? err.loc[err.loc.length - 1] : "";
        return field ? `${field}: ${err.msg}` : err.msg;
      })
      .join(" · ");
  }
  return `Error en la solicitud (HTTP ${fallbackStatus})`;
}

/**
 * Realiza una petición a la API inyectando el JWT y gestionando respuestas 401.
 */
export async function apiRequest(path, options = {}) {
  const {
    method = "GET",
    body = undefined,
    params = undefined,
    headers = {},
    skipAuth = false,
    isForm = false,
  } = options;

  let url = path;
  if (params && typeof params === "object") {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        searchParams.set(key, String(value).trim());
      }
    });
    const qs = searchParams.toString();
    if (qs) {
      url += (url.includes("?") ? "&" : "?") + qs;
    }
  }

  const finalHeaders = { ...headers };
  if (!skipAuth) {
    const token = getToken();
    if (token) {
      finalHeaders["Authorization"] = `Bearer ${token}`;
    }
  }

  let finalBody = body;
  if (body !== undefined && body !== null) {
    if (isForm) {
      finalHeaders["Content-Type"] = "application/x-www-form-urlencoded";
      finalBody = body instanceof URLSearchParams ? body.toString() : new URLSearchParams(body).toString();
    } else if (!(body instanceof FormData)) {
      finalHeaders["Content-Type"] = "application/json";
      finalBody = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: finalBody,
    });
  } catch {
    throw new Error("No se pudo conectar con el servidor. Verifica tu conexión.");
  }

  if (response.status === 401 && !skipAuth) {
    clearSession();
    window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";
  let payload = null;
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  } else {
    payload = await response.text().catch(() => null);
  }

  if (!response.ok) {
    throw new Error(extractErrorMessage(payload, response.status));
  }

  return payload;
}

/* Helpers de conveniencia */
export const api = {
  get: (path, params) => apiRequest(path, { method: "GET", params }),
  post: (path, body, opts = {}) => apiRequest(path, { method: "POST", body, ...opts }),
  patch: (path, body, opts = {}) => apiRequest(path, { method: "PATCH", body, ...opts }),
  delete: (path, opts = {}) => apiRequest(path, { method: "DELETE", ...opts }),
};
