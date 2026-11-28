"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CircleCheck,
  Info,
  X,
} from "lucide-react";

interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  operationPath: string | null;
  httpStatus: number | null;
  createdAt: string;
}

interface OperationToast {
  title: string;
  message: string;
  type: string;
}

interface NotificationCenterProps {
  userId: string;
  canReceiveStockPush: boolean;
}

const operationRoutes: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /^\/api\/sales\/[^/]+\/void$/, label: "Anulación de venta" },
  { pattern: /^\/api\/sales$/, label: "Venta" },
  { pattern: /^\/api\/inventory\/movements$/, label: "Movimiento de inventario" },
  { pattern: /^\/api\/inventory\/locations$/, label: "Ubicación" },
  { pattern: /^\/api\/products$/, label: "Producto" },
  { pattern: /^\/api\/categories$/, label: "Categoría" },
  { pattern: /^\/api\/cash$/, label: "Caja" },
  { pattern: /^\/api\/customers\/[^/]+\/payments$/, label: "Abono de cliente" },
  { pattern: /^\/api\/customers$/, label: "Cliente" },
  { pattern: /^\/api\/suppliers\/[^/]+\/ledger$/, label: "Movimiento de proveedor" },
  { pattern: /^\/api\/suppliers$/, label: "Proveedor" },
  { pattern: /^\/api\/users$/, label: "Usuario" },
  { pattern: /^\/api\/roles$/, label: "Rol" },
  { pattern: /^\/api\/sync\/push$/, label: "Sincronización" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAppNotification(value: unknown): value is AppNotification {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.type === "string"
    && typeof value.title === "string"
    && typeof value.message === "string"
    && (typeof value.operationPath === "string" || value.operationPath === null)
    && (typeof value.httpStatus === "number" || value.httpStatus === null)
    && typeof value.createdAt === "string";
}

function getOperationRequest(input: RequestInfo | URL, init?: RequestInit) {
  const requestUrl = input instanceof Request ? input.url : input.toString();
  const path = new URL(requestUrl, window.location.origin).pathname;
  const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return null;
  const label = operationRoutes.find(({ pattern }) => pattern.test(path))?.label;
  return label ? { path, method, label } : null;
}

function buildOperationToast(label: string, status: number, detail: string): OperationToast {
  if (status === 0) {
    return {
      title: `${label} sin confirmar`,
      message: detail || "No hubo respuesta del servidor; verifica el resultado antes de repetir la operación.",
      type: "OPERATION_UNCONFIRMED",
    };
  }
  if (status >= 500) {
    return {
      title: `Error técnico: ${label}`,
      message: `Error del servidor HTTP ${status}: ${detail || "no se pudo completar la operación."}`,
      type: "OPERATION_SYSTEM_ERROR",
    };
  }
  if (status >= 400) {
    return {
      title: `Operación rechazada: ${label}`,
      message: `Validación o regla de negocio HTTP ${status}: ${detail || "la operación no fue aceptada."}`,
      type: "OPERATION_VALIDATION_ERROR",
    };
  }
  return {
    title: `${label} completada`,
    message: "La operación se completó correctamente.",
    type: "OPERATION_SUCCESS",
  };
}

function urlBase64ToArrayBuffer(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return buffer;
}

function getLocalNotificationPreference(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`local-stock-notifications:${userId}`) === "true";
  } catch (error) {
    console.error("No se pudo leer la preferencia de notificaciones locales.", error);
    return false;
  }
}

export function NotificationCenter({ userId, canReceiveStockPush }: NotificationCenterProps) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [toast, setToast] = useState<OperationToast | null>(null);
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null);
  const [pushState, setPushState] = useState<"loading" | "unsupported" | "disabled" | "enabled" | "unavailable">("loading");
  const [pushError, setPushError] = useState<string | null>(null);
  const [isSavingPush, setIsSavingPush] = useState(false);
  const [localNotificationsEnabled, setLocalNotificationsEnabled] = useState(() => getLocalNotificationPreference(userId));
  const previousNotificationIds = useRef<Set<string> | null>(null);

  useEffect(() => {
    previousNotificationIds.current = null;
  }, [userId]);

  useEffect(() => {
    const nativeFetch = window.fetch.bind(window);
    const monitoredFetch: typeof window.fetch = async (input, init) => {
      const operation = getOperationRequest(input, init);
      if (!operation) return nativeFetch(input, init);

      let response: Response;
      try {
        response = await nativeFetch(input, init);
      } catch (error) {
        const result = buildOperationToast(operation.label, 0, "");
        window.dispatchEvent(new CustomEvent<OperationToast>("mini-inventario:operation-result", { detail: result }));
        void nativeFetch("/api/notifications/operations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: operation.path,
            method: operation.method,
            httpStatus: 0,
            message: result.message,
          }),
        }).catch((recordError: unknown) => {
          console.error("No se pudo guardar el resultado de una operación sin conexión.", recordError);
        });
        throw error;
      }

      if (response.status === 401) {
        const result = buildOperationToast(operation.label, 401, "La sesión no está autenticada; vuelve a iniciar sesión.");
        window.dispatchEvent(new CustomEvent<OperationToast>("mini-inventario:operation-result", { detail: result }));
        return response;
      }
      let detail = "";
      if (response.headers.get("content-type")?.includes("application/json")) {
        try {
          const body: unknown = await response.clone().json();
          if (isRecord(body) && typeof body.error === "string") detail = body.error;
        } catch (error) {
          console.error("No se pudo interpretar la respuesta de una operación.", error);
          detail = "El servidor devolvió una respuesta que no se pudo interpretar.";
        }
      }
      const result = buildOperationToast(operation.label, response.status, detail);
      window.dispatchEvent(new CustomEvent<OperationToast>("mini-inventario:operation-result", { detail: result }));

      void nativeFetch("/api/notifications/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: operation.path,
          method: operation.method,
          httpStatus: response.status,
          message: detail,
        }),
      }).then(async (recordResponse) => {
        if (!recordResponse.ok) {
          const failure: unknown = await recordResponse.json();
          console.error("No se pudo guardar el resultado de una operación.", failure);
          return;
        }
        window.dispatchEvent(new Event("mini-inventario:notifications-updated"));
      }).catch((error: unknown) => {
        console.error("No se pudo guardar el resultado de una operación.", error);
      });

      return response;
    };

    window.fetch = monitoredFetch;
    return () => {
      if (window.fetch === monitoredFetch) window.fetch = nativeFetch;
    };
  }, [userId]);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      if (active) setIsLoading(true);
      try {
        const response = await fetch("/api/notifications", { cache: "no-store" });
        const body: unknown = await response.json();
        if (!response.ok) {
          const message = isRecord(body) && typeof body.error === "string" ? body.error : "No se pudieron cargar las notificaciones.";
          throw new Error(message);
        }
        if (
          !isRecord(body) ||
          !Array.isArray(body.notifications) ||
          !body.notifications.every(isAppNotification) ||
          typeof body.unreadCount !== "number"
        ) {
          throw new Error("La respuesta de notificaciones no tiene un formato válido.");
        }
        if (active) {
          const previousIds = previousNotificationIds.current;
          if (previousIds && localNotificationsEnabled && pushState !== "enabled" && "Notification" in window && Notification.permission === "granted") {
            for (const notification of body.notifications) {
              if (
                !previousIds.has(notification.id) &&
                (notification.type === "STOCK_MINIMUM" || notification.type === "STOCK_RECOVERED")
              ) {
                new Notification(notification.title, { body: notification.message, icon: "/korta-logo.png" });
              }
            }
          }
          previousNotificationIds.current = new Set(body.notifications.map(({ id }) => id));
          setNotifications(body.notifications);
          setUnreadCount(body.unreadCount);
          setNotificationError(null);
        }
      } catch (error) {
        if (active) setNotificationError(error instanceof Error ? error.message : "No se pudieron cargar las notificaciones.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    const refreshAfterChange = () => void refresh();
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 20000);
    window.addEventListener("mini-inventario:notifications-updated", refreshAfterChange);
    const openFromPush = new URLSearchParams(window.location.search).get("notifications") === "1"
      ? window.setTimeout(() => setIsOpen(true), 0)
      : null;
    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (openFromPush !== null) window.clearTimeout(openFromPush);
      window.removeEventListener("mini-inventario:notifications-updated", refreshAfterChange);
    };
  }, [localNotificationsEnabled, pushState, userId]);

  useEffect(() => {
    const handleOperationResult = (event: Event) => {
      if (!(event instanceof CustomEvent) || !isRecord(event.detail)) return;
      setToast({
        title: typeof event.detail.title === "string" ? event.detail.title : "Resultado de operación",
        message: typeof event.detail.message === "string" ? event.detail.message : "",
        type: typeof event.detail.type === "string" ? event.detail.type : "OPERATION_SUCCESS",
      });
    };
    window.addEventListener("mini-inventario:operation-result", handleOperationResult);
    return () => window.removeEventListener("mini-inventario:operation-result", handleOperationResult);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeoutId = window.setTimeout(() => setToast(null), 6500);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  useEffect(() => {
    if (!isOpen || !canReceiveStockPush) return;
    let active = true;

    const loadPushSettings = async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        if (active) setPushState("unsupported");
        return;
      }

      try {
        setPushError(null);
        setPushState("loading");
        const response = await fetch("/api/push-subscriptions", { cache: "no-store" });
        const body: unknown = await response.json();
        if (!response.ok || !isRecord(body) || typeof body.publicKey !== "string") {
          const message = isRecord(body) && typeof body.error === "string"
            ? body.error
            : "No se pudo preparar la recepción de alertas push.";
          throw new Error(message);
        }
        const registration = await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const saveResponse = await fetch("/api/push-subscriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subscription: subscription.toJSON() }),
          });
          if (!saveResponse.ok) {
            const saveBody: unknown = await saveResponse.json();
            throw new Error(isRecord(saveBody) && typeof saveBody.error === "string"
              ? saveBody.error
              : "No se pudo sincronizar la suscripción push.");
          }
        }
        if (active) {
          setPushPublicKey(body.publicKey);
          setPushState(subscription ? "enabled" : "disabled");
        }
      } catch (error) {
        if (active) {
          setPushError(error instanceof Error ? error.message : "No se pudo preparar la recepción de alertas push.");
          setPushState("unavailable");
        }
      }
    };

    void loadPushSettings();
    return () => {
      active = false;
    };
  }, [canReceiveStockPush, isOpen, userId]);

  const markRead = async (notificationId?: string) => {
    try {
      setNotificationError(null);
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId ? { notificationId } : { all: true }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "No se pudo marcar como leída.");
      }
      window.dispatchEvent(new Event("mini-inventario:notifications-updated"));
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : "No se pudo marcar como leída.");
    }
  };

  const enablePush = async () => {
    if (!pushPublicKey) {
      setPushError("La clave pública de push no está disponible.");
      return;
    }

    try {
      setIsSavingPush(true);
      setPushError(null);
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== "granted") {
        throw new Error("Permite las notificaciones del sistema en la configuración del navegador.");
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToArrayBuffer(pushPublicKey),
      });
      const response = await fetch("/api/push-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "No se pudo activar el push.");
      }
      setPushState("enabled");
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "No se pudo activar el push.");
    } finally {
      setIsSavingPush(false);
    }
  };

  const disablePush = async () => {
    try {
      setIsSavingPush(true);
      setPushError(null);
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setPushState("disabled");
        return;
      }
      const response = await fetch("/api/push-subscriptions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "No se pudo desactivar el push.");
      }
      const unsubscribed = await subscription.unsubscribe();
      if (!unsubscribed) throw new Error("El navegador no pudo cancelar la suscripción push.");
      setPushState("disabled");
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "No se pudo desactivar el push.");
    } finally {
      setIsSavingPush(false);
    }
  };

  const toggleLocalNotifications = async () => {
    try {
      if (localNotificationsEnabled) {
        localStorage.removeItem(`local-stock-notifications:${userId}`);
        setLocalNotificationsEnabled(false);
        return;
      }
      if (!("Notification" in window)) throw new Error("Este sistema no admite notificaciones de escritorio.");
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== "granted") {
        throw new Error("Permite las notificaciones del sistema en la configuración del navegador.");
      }
      localStorage.setItem(`local-stock-notifications:${userId}`, "true");
      setLocalNotificationsEnabled(true);
      setPushError(null);
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "No se pudieron activar las notificaciones locales.");
    }
  };

  const toastIsError = toast?.type !== "OPERATION_SUCCESS";

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`Notificaciones pendientes: ${unreadCount}`}
        title="Notificaciones pendientes"
        className="fixed bottom-4 right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#0B192C] text-white shadow-xl transition hover:bg-slate-800 lg:bottom-6 lg:right-6"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {toast && (
        <div
          role={toastIsError ? "alert" : "status"}
          className={`fixed right-4 top-20 z-[90] flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-2xl border p-4 shadow-xl ${
            toastIsError ? "border-rose-200 bg-rose-50 text-rose-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {toastIsError ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> : <CircleCheck className="mt-0.5 h-5 w-5 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{toast.title}</p>
            <p className="mt-1 break-words text-xs">{toast.message}</p>
          </div>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setToast(null)} className="rounded-lg p-1 hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-center-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/80 bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200/70 bg-slate-50/80 p-5 sm:p-6">
              <div>
                <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">Monitoreo</span>
                <h2 id="notification-center-title" className="mt-1 text-xl font-black text-slate-900">Notificaciones pendientes</h2>
                <p className="mt-1 text-xs text-slate-500">Resultados de operaciones y alertas importantes del inventario.</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Cerrar notificaciones" className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
              {canReceiveStockPush && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 p-4">
                  <div className="flex items-start gap-2.5">
                    <Bell className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                    <div>
                      <p className="text-xs font-bold text-sky-950">Alertas de stock en el sistema</p>
                      <p className="mt-0.5 text-[11px] text-sky-800">Recibe avisos al llegar al mínimo y al recuperar existencias.</p>
                    </div>
                  </div>
                  {pushState === "enabled" ? (
                    <button type="button" onClick={() => void disablePush()} disabled={isSavingPush} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-bold text-sky-900 disabled:opacity-60">
                      {isSavingPush ? "Guardando..." : "Desactivar"}
                    </button>
                  ) : pushState === "unsupported" ? (
                    <span className="text-xs font-semibold text-slate-500">No compatible en este navegador</span>
                  ) : (
                    <button type="button" onClick={() => void enablePush()} disabled={isSavingPush || pushState === "loading" || pushState === "unavailable"} className="rounded-lg bg-sky-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
                      {isSavingPush ? "Activando..." : pushState === "loading" ? "Verificando..." : "Activar push"}
                    </button>
                  )}
                  {(pushState === "unsupported" || pushState === "unavailable") && (
                    <button
                      type="button"
                      onClick={() => void toggleLocalNotifications()}
                      className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-bold text-sky-900"
                    >
                      {localNotificationsEnabled ? "Desactivar aviso local" : "Avisos locales"}
                    </button>
                  )}
                  {localNotificationsEnabled && (
                    <p className="w-full text-[11px] text-sky-800">
                      Los avisos locales funcionan mientras Mini Inventario siga activo en la bandeja.
                    </p>
                  )}
                  {pushError && <p role="alert" className="w-full text-xs font-medium text-rose-700">{pushError}</p>}
                </div>
              )}

              {notificationError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{notificationError}</p>}
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-600">{unreadCount} pendientes</span>
                {unreadCount > 0 && (
                  <button type="button" onClick={() => void markRead()} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50">
                    <CheckCheck className="h-3.5 w-3.5" />
                    Marcar todas como leídas
                  </button>
                )}
              </div>

              {isLoading ? (
                <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Cargando notificaciones...</p>
              ) : notifications.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
                  <Check className="mx-auto h-6 w-6 text-emerald-600" />
                  <p className="mt-2 text-sm font-bold text-slate-700">No tienes notificaciones pendientes</p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {notifications.map((notification) => {
                    const isOperationError = notification.type === "OPERATION_VALIDATION_ERROR"
                      || notification.type === "OPERATION_SYSTEM_ERROR"
                      || notification.type === "OPERATION_UNCONFIRMED";
                    const isStock = notification.type === "STOCK_MINIMUM" || notification.type === "STOCK_RECOVERED";
                    const Icon = isOperationError || notification.type === "STOCK_MINIMUM"
                      ? AlertTriangle
                      : isStock
                        ? CircleCheck
                        : Info;
                    return (
                      <li key={notification.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${isOperationError || notification.type === "STOCK_MINIMUM" ? "text-amber-600" : "text-emerald-600"}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-extrabold text-slate-900">{notification.title}</p>
                            <time className="text-[10px] text-slate-400">{new Date(notification.createdAt).toLocaleString("es-DO")}</time>
                          </div>
                          <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">{notification.message}</p>
                          {notification.operationPath && <p className="mt-1 font-mono text-[10px] text-slate-400">{notification.operationPath}</p>}
                        </div>
                        <button
                          type="button"
                          aria-label={`Marcar como leída: ${notification.title}`}
                          onClick={() => void markRead(notification.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
