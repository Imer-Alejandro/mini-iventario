import Decimal from "decimal.js";
import { sendNotification, setVapidDetails } from "web-push";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface QueuedStockNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  url: string;
}

interface StockTransition {
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  minStock: string;
  previousStock: string | null;
  currentStock: string;
  previousMinStock?: string;
}

export type OperationNotificationType =
  | "OPERATION_SUCCESS"
  | "OPERATION_VALIDATION_ERROR"
  | "OPERATION_SYSTEM_ERROR"
  | "OPERATION_UNCONFIRMED";

export function classifyOperationResult(status: number): OperationNotificationType {
  if (status === 0) return "OPERATION_UNCONFIRMED";
  if (status >= 500) return "OPERATION_SYSTEM_ERROR";
  if (status >= 400) return "OPERATION_VALIDATION_ERROR";
  return "OPERATION_SUCCESS";
}

export function classifyStockTransition(transition: StockTransition): "STOCK_MINIMUM" | "STOCK_RECOVERED" | null {
  const currentStock = new Decimal(transition.currentStock);
  const minStock = new Decimal(transition.minStock);
  if (transition.previousStock === null) {
    return minStock.greaterThan(0) && currentStock.lessThanOrEqualTo(minStock) ? "STOCK_MINIMUM" : null;
  }
  const previousStock = new Decimal(transition.previousStock);
  const previousMinStock = new Decimal(transition.previousMinStock ?? transition.minStock);
  const wasBelowMinimum = previousMinStock.greaterThan(0) && previousStock.lessThanOrEqualTo(previousMinStock);
  const isBelowMinimum = minStock.greaterThan(0) && currentStock.lessThanOrEqualTo(minStock);
  if (!wasBelowMinimum && isBelowMinimum) return "STOCK_MINIMUM";
  if (wasBelowMinimum && !isBelowMinimum) return "STOCK_RECOVERED";
  return null;
}

export function getWebPushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

export async function queueStockTransitionNotification(
  tx: Prisma.TransactionClient,
  transition: StockTransition,
): Promise<QueuedStockNotification[]> {
  const currentStock = new Decimal(transition.currentStock);
  const minStock = new Decimal(transition.minStock);
  const transitionType = classifyStockTransition(transition);
  if (!transitionType) return [];
  const reachedMinimum = transitionType === "STOCK_MINIMUM";

  const title = reachedMinimum ? "Producto llegó al stock mínimo" : "Producto superó el stock mínimo";
  const message = reachedMinimum
    ? `${transition.productName} (${transition.productCode}) tiene ${currentStock.toFixed(3)} ${transition.unit}; mínimo: ${minStock.toFixed(3)}.`
    : `${transition.productName} (${transition.productCode}) se recuperó a ${currentStock.toFixed(3)} ${transition.unit}.`;
  const recipients = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        permissions: { some: { permission: { code: "INVENTARIO.LEER" } } },
      },
    },
    select: { id: true },
  });

  return Promise.all(recipients.map(async ({ id: userId }) => {
    const notification = await tx.notification.create({
      data: {
        userId,
        type: transitionType,
        title,
        message,
      },
      select: { id: true },
    });
    return { id: notification.id, userId, title, message, url: "/inventario?notifications=1" };
  }));
}

function getPushErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

export async function sendStockTransitionPushes(notifications: QueuedStockNotification[]): Promise<void> {
  if (notifications.length === 0) return;

  let subscriptions: Awaited<ReturnType<typeof prisma.pushSubscription.findMany>> = [];
  try {
    subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: { in: [...new Set(notifications.map(({ userId }) => userId))] } },
    });
  } catch (error) {
    console.error("No se pudieron cargar las suscripciones de push para alertas de inventario.", error);
    return;
  }
  if (subscriptions.length === 0) return;

  const config = getWebPushConfig();
  if (!config) {
    console.error("Hay dispositivos suscritos, pero falta configurar VAPID para entregar alertas de inventario.");
    return;
  }

  try {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
  } catch (error) {
    console.error("La configuración VAPID no es válida; no se pudieron enviar alertas de inventario.", error);
    return;
  }

  const notificationsByUser = new Map<string, QueuedStockNotification[]>();
  for (const notification of notifications) {
    const userNotifications = notificationsByUser.get(notification.userId) || [];
    userNotifications.push(notification);
    notificationsByUser.set(notification.userId, userNotifications);
  }

  for (const subscription of subscriptions) {
    const userNotifications = notificationsByUser.get(subscription.userId) || [];
    for (const notification of userNotifications) {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify({
            title: notification.title,
            body: notification.message,
            url: notification.url,
            notificationId: notification.id,
          }),
        );
      } catch (error) {
        const statusCode = getPushErrorStatus(error);
        if (statusCode === 404 || statusCode === 410) {
          try {
            await prisma.pushSubscription.deleteMany({ where: { id: subscription.id } });
          } catch (deleteError) {
            console.error("No se pudo eliminar una suscripción push vencida.", {
              userId: subscription.userId,
              deleteError,
            });
          }
          break;
        }
        console.error("No se pudo entregar una notificación push de inventario.", {
          userId: subscription.userId,
          statusCode,
          error,
        });
      }
    }
  }
}
