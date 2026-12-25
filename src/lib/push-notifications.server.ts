import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
import type { SqlDatabase } from "./database.server";
import { formatBRL } from "./products";

type VapidKeys = { publicKey: string; privateKey: string };
type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};
type StoredSubscription = PushSubscriptionInput & { createdAt: string };

let cachedKeys: VapidKeys | undefined;

function isVapidKeys(value: unknown): value is VapidKeys {
  return (
    typeof value === "object" &&
    value !== null &&
    "publicKey" in value &&
    typeof value.publicKey === "string" &&
    "privateKey" in value &&
    typeof value.privateKey === "string"
  );
}

function readVapidKeys(path: string): VapidKeys {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isVapidKeys(value)) throw new Error("O arquivo de chaves VAPID está inválido.");
  return value;
}

function getVapidKeys(): VapidKeys {
  if (cachedKeys) return cachedKeys;

  const publicKey = process.env.VERDEMAR_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VERDEMAR_VAPID_PRIVATE_KEY?.trim();
  if (publicKey && privateKey) {
    cachedKeys = { publicKey, privateKey };
    return cachedKeys;
  }
  if (publicKey || privateKey) {
    throw new Error("Configure as duas chaves VAPID para habilitar as notificações.");
  }

  const configuredPath = process.env.VERDEMAR_VAPID_KEYS_PATH?.trim();
  const keyPath = configuredPath
    ? resolve(configuredPath)
    : resolve(process.cwd(), "data", "verdemar-vapid-keys.json");
  try {
    cachedKeys = readVapidKeys(keyPath);
    return cachedKeys;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const generatedKeys = generateVAPIDKeys();
  const keys = { publicKey: generatedKeys.publicKey, privateKey: generatedKeys.privateKey };
  mkdirSync(dirname(keyPath), { recursive: true });
  try {
    writeFileSync(keyPath, JSON.stringify(keys), { encoding: "utf8", flag: "wx", mode: 0o600 });
    cachedKeys = keys;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    cachedKeys = readVapidKeys(keyPath);
  }
  return cachedKeys;
}

export function getPushPublicKey(): string {
  return getVapidKeys().publicKey;
}

export async function savePushSubscription(
  db: SqlDatabase,
  subscription: PushSubscriptionInput,
): Promise<void> {
  const endpointUrl = new URL(subscription.endpoint);
  if (endpointUrl.protocol !== "https:") {
    throw new Error("O endpoint da assinatura push precisa usar HTTPS.");
  }
  await db.query(
    `INSERT INTO admin_push_subscriptions (endpoint, p256dh, auth, created_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
    [
      subscription.endpoint,
      subscription.keys.p256dh,
      subscription.keys.auth,
      new Date().toISOString(),
    ],
  );
}

export async function deletePushSubscription(db: SqlDatabase, endpoint: string): Promise<void> {
  await db.query("DELETE FROM admin_push_subscriptions WHERE endpoint = $1", [endpoint]);
}

export async function listPushSubscriptions(db: SqlDatabase): Promise<StoredSubscription[]> {
  const { rows } = await db.query<{
    endpoint: string;
    p256dh: string;
    auth: string;
    created_at: string;
  }>("SELECT endpoint, p256dh, auth, created_at FROM admin_push_subscriptions");
  return rows.map((row) => ({
    endpoint: row.endpoint,
    keys: { p256dh: row.p256dh, auth: row.auth },
    createdAt: row.created_at,
  }));
}

function statusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

export async function sendNewOrderPush(
  db: SqlDatabase,
  order: { number: string; totalCents: number },
): Promise<{ sent: number; failed: number }> {
  const subscriptions = await listPushSubscriptions(db);
  if (subscriptions.length === 0) return { sent: 0, failed: 0 };

  const vapidKeys = getVapidKeys();
  setVapidDetails(
    process.env.VERDEMAR_VAPID_SUBJECT?.trim() || "mailto:admin@localhost",
    vapidKeys.publicKey,
    vapidKeys.privateKey,
  );
  const payload = JSON.stringify({
    title: "Novo pedido no Verdemar",
    body: `Pedido ${order.number} · ${formatBRL(order.totalCents / 100)}`,
    url: "/painel?view=orders",
  });

  const results = await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: subscription.keys,
          },
          payload,
          { TTL: 60, timeout: 5_000 },
        );
        return true;
      } catch (error) {
        const code = statusCode(error);
        if (code === 404 || code === 410) {
          await deletePushSubscription(db, subscription.endpoint);
        } else {
          console.error("Não foi possível enviar notificação de novo pedido.", {
            statusCode: code,
            message: error instanceof Error ? error.message : "Erro desconhecido de envio push.",
          });
        }
        return false;
      }
    }),
  );
  const sent = results.filter(Boolean).length;
  return { sent, failed: results.length - sent };
}
