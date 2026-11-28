import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/server/services/auth.service";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const where = { userId: auth.user.id, readAt: null };
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({ where }),
  ]);
  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    if (body.all === true) {
      const result = await prisma.notification.updateMany({
        where: { userId: auth.user.id, readAt: null },
        data: { readAt: new Date() },
      });
      return NextResponse.json({ updated: result.count });
    }

    const id = typeof body.notificationId === "string" ? body.notificationId : "";
    if (!id) {
      return NextResponse.json({ error: "Indica la notificación que deseas marcar como leída." }, { status: 400 });
    }
    const notification = await prisma.notification.findFirst({
      where: { id, userId: auth.user.id },
      select: { id: true, readAt: true },
    });
    if (!notification) return NextResponse.json({ error: "No se encontró la notificación." }, { status: 404 });
    if (!notification.readAt) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { readAt: new Date() },
      });
    }
    return NextResponse.json({ updated: notification.readAt ? 0 : 1 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar la notificación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
