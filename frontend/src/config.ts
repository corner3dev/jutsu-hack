const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "";
const wsBaseUrl = import.meta.env.VITE_WS_BASE_URL || "";
const fishjamHost = import.meta.env.VITE_FISHJAM_HOST || "";
const fishjamPort = import.meta.env.VITE_FISHJAM_PORT || "5002";

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path}`;
}

export function wsUrl(path: string): string {
  if (wsBaseUrl) {
    return `${wsBaseUrl}${path}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export function fishjamSignaling(): { protocol: string; host: string } {
  if (fishjamHost) {
    return {
      protocol: fishjamHost.startsWith("localhost") ? "ws" : "wss",
      host: fishjamHost,
    };
  }
  return {
    protocol: window.location.protocol === "https:" ? "wss" : "ws",
    host: `${window.location.hostname}:${fishjamPort}`,
  };
}
