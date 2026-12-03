/// <reference types="vite/client" />

import { Capacitor, CapacitorHttp } from "@capacitor/core";

export async function apiFetch(path: string, method = "GET", data?: unknown) {
  const headers = data === undefined ? undefined : { "Content-Type": "application/json" };
  if (!Capacitor.isNativePlatform()) {
    return fetch(path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
  }

  const configured = import.meta.env.VITE_COACH_API_ORIGIN;
  if (!configured) throw Error("Set VITE_COACH_API_ORIGIN before building the native app.");
  const origin = new URL(configured);
  if (origin.protocol !== "https:" || origin.username || origin.password) {
    throw Error("The native app requires a secure HTTPS API origin.");
  }
  const response = await CapacitorHttp.request({
    url: new URL(path, origin.origin).href, method, headers, data,
    connectTimeout: 15000, readTimeout: 125000, responseType: "json", disableRedirects: true,
  });
  return new Response(response.status === 204 ? null : JSON.stringify(response.data ?? null), {
    status: response.status, headers: { "Content-Type": "application/json" },
  });
}
