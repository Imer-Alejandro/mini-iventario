import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/server/services/auth.service";
import { getWebPushConfig } from "@/server/services/notifications.service";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAllowedPushEndpoint(endpoint: URL): boolean {
  const hostname = endpoint.hostname.toLowerCase();
  return endpoint.protocol === "https:"
    && !endpoint.username
    && !endpoint.password
    && (hostname === "fcm.googleapis.com"
      || hostname === "updates.push.services.mozilla.com"
      || hostname === "web.push.apple.com"
      || hostname.endsWith(".notify.windows.com"));
}

export async function GET(request: Request) {
  const auth = await requirePermission(request, "INVENTARIO.LEER");
  if (!auth.ok) return auth.response;
  const config = getWebPushConfig();
  if (!config) {
    return NextResponse.json({ error: "Las notificaciones push no están configuradas en el servidor." }, { status: 503 });
  }
  const subscriptionCount = await prisma.pushSubscription.count({ where: { userId: auth.user.id } });
  return NextResponse.json({ publicKey: config.publicKey, subscriptionCount });
}

export async function POST(request: Request) {
  const auth = await requirePermission(request, "INVENTARIO.LEER");
  if (!auth.ok) return auth.response;
  if (!getWebPushConfig()) {
    return NextResponse.json({ error: "Las notificaciones push no están configuradas en el servidor." }, { status: 503 });
  }

  try {
    const body: unknown = await request.json();
    const subscription = isRecord(body) && isRecord(body.subscription) ? body.subscription : null;
    const keys = subscription && isRecord(subscription.keys) ? subscription.keys : null;
    const endpoint = subscription?.endpoint;
    const p256dh = keys?.p256dh;
    const authKey = keys?.auth;
    if (
      typeof endpoint !== "string" ||
      typeof p256dh !== "string" ||
      typeof authKey !== "string" ||
      !endpoint ||
      !p256dh ||
      !authKey
    ) {
      return NextResponse.json({ error: "La suscripción push está incompleta." }, { status: 400 });
    }

    let parsedEndpoint: URL;
    try {
      parsedEndpoint = new URL(endpoint);
    } catch {
      return NextResponse.json({ error: "La dirección de la suscripción push no es válida." }, { status: 400 });
    }
    if (!isAllowedPushEndpoint(parsedEndpoint)) {
      return NextResponse.json({ error: "El proveedor de push de la suscripción no está permitido." }, { status: 400 });
    }

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId: auth.user.id, endpoint, p256dh, auth: authKey },
      update: { userId: auth.user.id, p256dh, auth: authKey },
    });
    return NextResponse.json({ subscribed: true }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la suscripción push.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requirePermission(request, "INVENTARIO.LEER");
  if (!auth.ok) return auth.response;

  try {
    const body: unknown = await request.json();
    const endpoint = isRecord(body) && typeof body.endpoint === "string" ? body.endpoint : "";
    if (!endpoint) {
      return NextResponse.json({ error: "Indica la suscripción que deseas quitar." }, { status: 400 });
    }
    const result = await prisma.pushSubscription.deleteMany({
      where: { userId: auth.user.id, endpoint },
    });
    return NextResponse.json({ deleted: result.count });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "No se pudo quitar la suscripción push.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
