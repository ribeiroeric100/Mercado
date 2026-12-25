import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import { getDatabase } from "../orders.server";
import {
  deletePushSubscription,
  getPushPublicKey,
  savePushSubscription,
} from "../push-notifications.server";

const emptySchema = z.object({});
const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((endpoint) => endpoint.startsWith("https://")),
  keys: z.object({
    p256dh: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/),
    auth: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/),
  }),
});

export const getAdminPushPublicKeyFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await assertAdminSession();
    return getPushPublicKey();
  });

export const saveAdminPushSubscriptionFn = createServerFn({ method: "POST" })
  .validator(subscriptionSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    await savePushSubscription(getDatabase(), data);
    return { ok: true as const };
  });

export const deleteAdminPushSubscriptionFn = createServerFn({ method: "POST" })
  .validator(z.object({ endpoint: z.string().url().max(2048) }))
  .handler(async ({ data }) => {
    await assertAdminSession();
    await deletePushSubscription(getDatabase(), data.endpoint);
    return { ok: true as const };
  });
