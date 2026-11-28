import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/server/services/auth.service";
import { classifyOperationResult } from "@/server/services/notifications.service";

const operationLabels: Array<{ pattern: RegExp; label: string }> = [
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

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const path = typeof body.path === "string" ? body.path : "";
    const method = typeof body.method === "string" ? body.method.toUpperCase() : "";
    const label = operationLabels.find(({ pattern }) => pattern.test(path))?.label;
    if (!label || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      return NextResponse.json({ error: "La operación no está habilitada para el monitoreo." }, { status: 400 });
    }

    const statusValue: unknown = body.httpStatus;
    const httpStatus = typeof statusValue === "number"
      && Number.isInteger(statusValue)
      && statusValue >= 0
      && statusValue <= 599
      ? statusValue
      : null;
    if (httpStatus === null || httpStatus === 401) {
      return NextResponse.json({ error: "El resultado de la operación no es válido." }, { status: 400 });
    }

    const detail = typeof body.message === "string" ? body.message.trim().slice(0, 500) : "";
    const type = classifyOperationResult(httpStatus);
    const title = httpStatus === 0
      ? `${label} sin confirmar`
      : httpStatus >= 500
        ? `Error técnico: ${label}`
        : httpStatus >= 400
          ? `Operación rechazada: ${label}`
          : `${label} completada`;
    const message = httpStatus === 0
      ? detail || "No se recibió respuesta del servidor. Verifica el resultado antes de repetir la operación."
      : httpStatus >= 500
        ? `Error técnico HTTP ${httpStatus}: ${detail || "el servidor no pudo completar la operación."}`
        : httpStatus >= 400
          ? `Validación o regla de negocio HTTP ${httpStatus}: ${detail || "la operación no fue aceptada."}`
          : detail || "La operación se completó correctamente.";

    const notification = await prisma.notification.create({
      data: {
        userId: auth.user.id,
        type,
        title,
        message,
        operationPath: `${method} ${path}`.slice(0, 255),
        httpStatus: httpStatus || null,
      },
    });
    return NextResponse.json(notification, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "No se pudo registrar el resultado de la operación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
