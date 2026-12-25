import { createServerFn } from "@tanstack/react-start";
import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  assertAdminSession,
  authenticateAdminPin,
  changeAdminPin,
  endAdminSession,
  getAdminSession,
  startAdminSession,
} from "../admin-auth.server";

const emptySchema = z.object({});
const pinSchema = z.string().regex(/^\d{6}$/);

export const getAdminSessionFn = createServerFn({ method: "GET" }).handler(() => getAdminSession());

export const loginAdminFn = createServerFn({ method: "POST" })
  .validator(z.object({ pin: pinSchema }))
  .handler(async ({ data }) => {
    const result = authenticateAdminPin(data.pin, getRequestIP() ?? "unknown");
    if (!result.ok) return result;
    await startAdminSession();
    return { ok: true as const };
  });

export const logoutAdminFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await endAdminSession();
    return { ok: true as const };
  });

export const changeAdminPinFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      currentPin: pinSchema,
      newPin: pinSchema,
    }),
  )
  .handler(async ({ data }) => {
    await assertAdminSession();
    const changed = await changeAdminPin(data.currentPin, data.newPin);
    return { ok: changed };
  });
