import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { clearSession, getSession, updateSession } from "@tanstack/react-start/server";

type AdminSession = { authenticated: boolean };
type LoginAttempt = {
  count: number;
  startedAt: number;
  blockedUntil: number;
};

const pinLength = 6;
const attemptWindowMs = 15 * 60 * 1000;
const maximumAttempts = 5;
const lockoutMs = 15 * 60 * 1000;
const loginAttempts = new Map<string, LoginAttempt>();

let cachedSessionSecret: string | undefined;

function adminDataPath(fileName: string): string {
  return resolve(process.env.VERDEMAR_ADMIN_DATA_DIR?.trim() || "data", fileName);
}

function readSecret(path: string, pattern: RegExp): string | undefined {
  try {
    const secret = readFileSync(path, "utf8").trim();
    if (!pattern.test(secret)) throw new Error("Um arquivo de acesso do painel está inválido.");
    return secret;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function createSecretFile(path: string, value: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, { encoding: "utf8", flag: "wx", mode: 0o600 });
}

function getAdminPin(): string {
  const pinPath = adminDataPath("admin-pin.txt");
  let pin = readSecret(pinPath, /^\d{6}$/);

  if (!pin) {
    const configuredPin = process.env.VERDEMAR_ADMIN_PIN?.trim();
    if (configuredPin && !/^\d{6}$/.test(configuredPin)) {
      throw new Error("VERDEMAR_ADMIN_PIN precisa conter exatamente seis dígitos.");
    }
    const generatedPin =
      configuredPin ?? randomInt(0, 1_000_000).toString().padStart(pinLength, "0");
    try {
      createSecretFile(pinPath, generatedPin);
      pin = generatedPin;
      console.info("[Verdemar] PIN inicial do painel criado em data/admin-pin.txt.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      pin = readSecret(pinPath, /^\d{6}$/);
      if (!pin) throw new Error("Não foi possível inicializar o PIN do painel.");
    }
  }

  return pin;
}

function setAdminPin(pin: string): void {
  const pinPath = adminDataPath("admin-pin.txt");
  mkdirSync(dirname(pinPath), { recursive: true });
  writeFileSync(pinPath, pin, { encoding: "utf8", mode: 0o600 });
}

function getSessionSecret(): string {
  if (cachedSessionSecret) return cachedSessionSecret;
  const secretPath = adminDataPath("admin-session-secret.txt");
  let secret = readSecret(secretPath, /^[a-f0-9]{64}$/);

  if (!secret) {
    const configuredSecret = process.env.VERDEMAR_ADMIN_SESSION_SECRET?.trim();
    if (configuredSecret && configuredSecret.length < 32) {
      throw new Error("VERDEMAR_ADMIN_SESSION_SECRET precisa conter ao menos 32 caracteres.");
    }
    const generatedSecret = configuredSecret ?? randomBytes(32).toString("hex");
    try {
      createSecretFile(secretPath, generatedSecret);
      secret = generatedSecret;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      secret = readSecret(secretPath, /^[a-f0-9]{64}$/);
      if (!secret) throw new Error("Não foi possível inicializar a sessão do painel.");
    }
  }

  cachedSessionSecret = secret;
  return secret;
}

function sessionConfig() {
  return {
    name: "verdemar-admin",
    password: getSessionSecret(),
    maxAge: 60 * 60 * 24 * 7,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
    },
  };
}

function matchesPin(candidate: string, expected: string): boolean {
  const candidateHash = createHash("sha256").update(candidate).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(candidateHash, expectedHash);
}

export function ensureAdminPin(): void {
  getAdminPin();
}

export function authenticateAdminPin(
  pin: string,
  clientAddress: string,
): { ok: true } | { ok: false; locked: boolean } {
  const now = Date.now();
  let attempt = loginAttempts.get(clientAddress);

  if (attempt?.blockedUntil && attempt.blockedUntil > now) {
    return { ok: false, locked: true };
  }

  if (!attempt || now - attempt.startedAt >= attemptWindowMs) {
    attempt = { count: 0, startedAt: now, blockedUntil: 0 };
  }

  if (matchesPin(pin, getAdminPin())) {
    loginAttempts.delete(clientAddress);
    return { ok: true };
  }

  attempt.count += 1;
  if (attempt.count >= maximumAttempts) attempt.blockedUntil = now + lockoutMs;
  loginAttempts.set(clientAddress, attempt);

  if (loginAttempts.size > 500) {
    for (const [address, entry] of loginAttempts) {
      if (entry.blockedUntil <= now && now - entry.startedAt >= attemptWindowMs) {
        loginAttempts.delete(address);
      }
    }
  }

  return { ok: false, locked: attempt.blockedUntil > now };
}

export async function getAdminSession(): Promise<boolean> {
  ensureAdminPin();
  const session = await getSession<AdminSession>(sessionConfig());
  return session.data.authenticated === true;
}

export async function startAdminSession(): Promise<void> {
  await updateSession<AdminSession>(sessionConfig(), { authenticated: true });
}

export async function endAdminSession(): Promise<void> {
  await clearSession(sessionConfig());
}

export async function assertAdminSession(): Promise<void> {
  if (!(await getAdminSession())) throw new Error("A sessão do painel não foi autorizada.");
}

export async function changeAdminPin(currentPin: string, nextPin: string): Promise<boolean> {
  if (!matchesPin(currentPin, getAdminPin())) return false;
  setAdminPin(nextPin);
  return true;
}
