import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

const pushKeyPair = createECDH("prime256v1");
pushKeyPair.generateKeys();
const serializedPushSubscription = {
  endpoint: "https://127.0.0.1:1/subscriptions/e2e",
  keys: {
    p256dh: pushKeyPair.getPublicKey("base64url", "uncompressed"),
    auth: randomBytes(16).toString("base64url"),
  },
};

async function addProductAndOpenCheckout(
  page: import("@playwright/test").Page,
  couponCode?: string,
) {
  await page.goto("/");
  await page.getByRole("link", { name: "Refrigerante E2E" }).first().click();
  await page.getByRole("button", { name: /Colocar na cesta/ }).click();
  await page.getByRole("button", { name: /Abrir cesta/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Refrigerante E2E");
  await page.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await expect(page.getByPlaceholder("Código do cupom")).toBeVisible();
  if (couponCode) {
    await page.getByPlaceholder("Código do cupom").fill(couponCode);
    await page.getByRole("button", { name: "Usar no pedido" }).click();
    await expect(page.getByText(`Cupom ${couponCode} aplicado.`)).toBeVisible();
  }
  await page.getByRole("link", { name: /Continuar/ }).click();
  await expect(page).toHaveURL(/\/checkout$/);
}

async function fillCheckout(page: import("@playwright/test").Page) {
  await page.getByLabel("Nome completo").fill("Cliente de Teste");
  await page.getByLabel("WhatsApp").fill("11999990000");
  await page.getByLabel("Rua").fill("Rua de Teste");
  await page.getByLabel("Número").fill("10");
  await page.getByLabel("Bairro").fill("Centro");
}

function getWhatsAppMessage(url: string) {
  return new URL(url).searchParams.get("text")?.replace(/\u00a0/g, " ") ?? "";
}

const desktopBannerDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkacAAAAASUVORK5CYII=";
const mobileBannerDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

async function loginAsAdmin(page: import("@playwright/test").Page) {
  await page.goto("/painel");
  await page.waitForLoadState("networkidle");
  const pin = page.getByLabel("PIN");
  await pin.click();
  await pin.pressSequentially("654321", { delay: 30 });
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(page.getByRole("heading", { name: "Produtos", exact: true })).toBeVisible();
}

test("cesta do produto permanece no modal e no checkout", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Refrigerante E2E" }).first().click();
  await page.getByRole("button", { name: /Colocar na cesta/ }).click();
  await page.getByRole("button", { name: /Abrir cesta/ }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Refrigerante E2E");
  await dialog.getByRole("button", { name: "Aumentar Refrigerante E2E" }).click();
  await expect(dialog).toContainText("R$ 10,50");
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();

  await expect(page).toHaveURL(/\/carrinho$/);
  await expect(page.getByPlaceholder("Código do cupom")).toBeVisible();
  await page.getByRole("link", { name: /Continuar/ }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByText(/2x Refrigerante E2E/)).toBeVisible();
  await expect(page.getByText("R$ 10,50").first()).toBeVisible();
});

test("site agrupa os dias úteis e mantém sábado e domingo separados", async ({ page }) => {
  await page.goto("/");
  const schedule = page.getByRole("heading", { name: "Horários" }).locator("..").locator("p");

  await expect(schedule.getByText("Segunda a sexta 09:00–18:00")).toBeVisible();
  await expect(schedule.getByText("Sábado 09:00–18:00")).toBeVisible();
  await expect(schedule.getByText("Domingo 09:00–18:00")).toBeVisible();
  await expect(schedule.locator("span")).toHaveCount(3);
});

test("cliente retorna do WhatsApp à confirmação sem cair em uma aba em branco", async ({
  page,
}) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);

  await page.getByRole("button", { name: /Confirmar pedido/ }).click();
  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
  const message = getWhatsAppMessage(page.url());
  await page.goBack();
  await expect(page).toHaveURL(/\/pedido-confirmado$/);
  await expect(page.getByRole("heading", { name: "Pedido registrado com sucesso!" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar ao site" })).toBeVisible();
  const receipt = page.getByRole("img", { name: /Comprovante do pedido/ });
  await expect(receipt).toBeVisible();
  await expect
    .poll(() => receipt.evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBe(768);
  await expect
    .poll(() => receipt.evaluate((image) => (image as HTMLImageElement).naturalHeight))
    .toBeGreaterThan(1_000);
  await expect(page.getByRole("link", { name: /Baixar imagem para anexar/ })).toHaveAttribute(
    "download",
    /^pedido-VM-.*\.png$/,
  );
  expect(message).toMatch(/^\*NOVO PEDIDO - VERDEMAR\*\nPedido VM-/);
  expect(message).toContain("*ITENS*\n1x Refrigerante E2E — R$ 5,25");
  expect(message).toContain("Subtotal: R$ 5,25");
  expect(message).toContain("*TOTAL: R$ 5,25*");
  expect(message).toContain("*ENTREGA*\nCliente de Teste\nRua de Teste, 10 - Centro");
  expect(message).toContain("*PAGAMENTO*\nPix");
  expect(message).not.toContain("Cupom");
});

test("mensagem do WhatsApp informa o cupom e o desconto usados", async ({ page }) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page, "E2E10");
  await fillCheckout(page);

  await page.getByRole("button", { name: /Confirmar pedido/ }).click();
  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
  const message = getWhatsAppMessage(page.url());
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Pedido registrado com sucesso!" })).toBeVisible();

  expect(message).toContain("Subtotal: R$ 5,25");
  expect(message).toContain("Cupom E2E10: -R$ 0,52");
  expect(message).toContain("*TOTAL: R$ 4,73*");
  expect(message).toContain("*PAGAMENTO*\nPix");
});

test("cupom de categoria desconta apenas os produtos elegíveis", async ({ page, browser }) => {
  await addProductAndOpenCheckout(page, "E2EBEBIDAS");
  await expect(page.getByText("Desconto E2EBEBIDAS")).toBeVisible();
  await expect(page.getByText("R$ 4,73").first()).toBeVisible();

  const isolatedContext = await browser.newContext();
  const breadPage = await isolatedContext.newPage();
  try {
    await breadPage.goto("/");
    await breadPage.getByRole("link", { name: "Pão E2E" }).first().click();
    await breadPage.getByRole("button", { name: /Colocar na cesta/ }).click();
    await breadPage.getByRole("button", { name: /Abrir cesta/ }).click();
    await breadPage.getByRole("button", { name: "Confirmar compra" }).click();
    await expect(breadPage).toHaveURL(/\/carrinho$/);
    await breadPage.getByPlaceholder("Código do cupom").fill("E2EBEBIDAS");
    await breadPage.getByRole("button", { name: "Usar no pedido" }).click();
    await expect(
      breadPage.getByText("O cupom não se aplica aos produtos desta cesta."),
    ).toBeVisible();
  } finally {
    await isolatedContext.close();
  }
});

test("pedido para retirada informa troco no WhatsApp sem endereço", async ({ page }) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: "Buscar na loja" }).click();
  await page.getByRole("button", { name: "Dinheiro" }).click();
  await page.getByRole("button", { name: "Preciso de troco", exact: true }).click();
  await page.getByLabel("Troco para quanto?").fill("100");

  await page.getByRole("button", { name: /Confirmar pedido/ }).click();
  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
  const message = getWhatsAppMessage(page.url());
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Pedido registrado com sucesso!" })).toBeVisible();
  await expect(page.getByText("Retirada na loja").first()).toBeVisible();
  expect(message).toContain("*ENTREGA*\nCliente de Teste\nRetirada na loja");
  expect(message).not.toContain("Rua de Teste");
  expect(message).toContain("Troco para R$ 100,00 (levar R$ 94,75)");
});

test("pedido em dinheiro sem necessidade de troco pode ser confirmado", async ({ page }) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: "Dinheiro" }).click();
  await page.getByRole("button", { name: "Não preciso de troco" }).click();
  await page.getByRole("button", { name: /Confirmar pedido/ }).click();

  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
  const message = getWhatsAppMessage(page.url());
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Pedido registrado com sucesso!" })).toBeVisible();
  expect(message).toContain("*PAGAMENTO*\nDinheiro\nSem troco");
});

test("confirmação mantém os botões de WhatsApp e de retorno ao site", async ({ page }) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: /Confirmar pedido/ }).click();

  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Pedido registrado com sucesso!" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir WhatsApp e enviar pedido" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/15551234567/,
  );
  await expect(page.getByRole("link", { name: "Voltar ao site" })).toHaveAttribute("href", "/");
});

test("dashboard agrega vendas e pedidos podem ser filtrados por dia e ano", async ({ page }) => {
  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: /Confirmar pedido/ }).click();
  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);

  const adminPage = await page.context().newPage();
  await loginAsAdmin(adminPage);
  await expect(adminPage.getByRole("img", { name: "Verdemar" })).toHaveAttribute(
    "src",
    "/logo-verdemar.png",
  );
  await adminPage.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(adminPage.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(adminPage.getByText("Faturamento", { exact: true }).first()).toBeVisible();
  const beverages = adminPage
    .getByRole("heading", { name: "Bebidas" })
    .locator("xpath=ancestor::article[1]");
  await expect(beverages.getByText("Refrigerante E2E")).toBeVisible();
  await expect(beverages.getByText(/\d+ vendidos/)).toBeVisible();

  await adminPage.getByRole("button", { name: "Semanal" }).click();
  await expect(adminPage.getByRole("heading", { name: "Por semana" })).toBeVisible();
  await adminPage.getByRole("button", { name: "Mensal" }).click();
  await expect(adminPage.getByRole("heading", { name: "Por mês" })).toBeVisible();
  await expect(adminPage.getByLabel("Selecionar mês")).toBeVisible();

  await adminPage.getByRole("link", { name: "Pedidos", exact: true }).click();
  await adminPage.getByLabel("Filtrar pedidos por período").selectOption("year");
  await expect(adminPage.getByText("Cliente de Teste").first()).toBeVisible();
  await adminPage.getByLabel("Filtrar pedidos por período").selectOption("month");
  await expect(adminPage.getByLabel("Escolher mês dos pedidos")).toBeVisible();
  await expect(adminPage.getByText("Cliente de Teste").first()).toBeVisible();
  await adminPage.getByLabel("Filtrar pedidos por período").selectOption("day");
  await expect(adminPage.getByLabel("Escolher dia dos pedidos")).toBeVisible();
  await expect(adminPage.getByText("Cliente de Teste").first()).toBeVisible();
});

test("permite ativar avisos push no dispositivo do administrador", async ({ page }) => {
  await page.addInitScript((savedSubscription) => {
    const subscription = {
      endpoint: savedSubscription.endpoint,
      toJSON: () => savedSubscription,
      unsubscribe: async () => true,
    };
    const registration = {
      pushManager: {
        getSubscription: async () => null,
        subscribe: async () => subscription,
      },
    };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: async () => registration,
        register: async () => registration,
      },
    });
    Object.defineProperty(window, "PushManager", { configurable: true, value: class {} });
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: class {
        static permission = "granted";
        static requestPermission = async () => "granted";
      },
    });
  }, serializedPushSubscription);

  await loginAsAdmin(page);
  await page.getByRole("link", { name: "Configurações" }).first().click();
  await page.getByRole("button", { name: "Ativar avisos neste dispositivo" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Avisos de novos pedidos ativados neste dispositivo.",
  );

  await page
    .context()
    .route("https://wa.me/**", (route) =>
      route.fulfill({ status: 200, body: "WhatsApp test target" }),
    );
  await addProductAndOpenCheckout(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: /Confirmar pedido/ }).click();
  await expect(page).toHaveURL(/^https:\/\/wa\.me\/15551234567/);
});

test("painel salva banners para PC e celular e a loja seleciona pela tela", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("link", { name: "Banners e cupons" }).first().click();
  await page.getByLabel("Título").fill("Banner responsivo E2E");
  await page.getByPlaceholder("/produtos").fill("/produtos");
  await page.getByLabel("Imagem do banner para PC").setInputFiles({
    name: "banner-pc.png",
    mimeType: "image/png",
    buffer: Buffer.from(desktopBannerDataUrl.split(",")[1], "base64"),
  });
  await page.getByLabel("Imagem do banner para celular").setInputFiles({
    name: "banner-celular.png",
    mimeType: "image/png",
    buffer: Buffer.from(mobileBannerDataUrl.split(",")[1], "base64"),
  });
  await page.getByRole("button", { name: "Cadastrar banner" }).click();
  await expect(page.getByRole("status")).toContainText("Banner cadastrado.");

  await page.getByLabel("Título").fill("Segundo banner E2E");
  await page.getByPlaceholder("/produtos").fill("/produtos");
  await page.getByLabel("Imagem do banner para PC").setInputFiles({
    name: "banner-pc-2.png",
    mimeType: "image/png",
    buffer: Buffer.from(desktopBannerDataUrl.split(",")[1], "base64"),
  });
  await page.getByLabel("Imagem do banner para celular").setInputFiles({
    name: "banner-celular-2.png",
    mimeType: "image/png",
    buffer: Buffer.from(mobileBannerDataUrl.split(",")[1], "base64"),
  });
  await page.getByRole("button", { name: "Cadastrar banner" }).click();
  await expect(page.getByRole("status")).toContainText("Banner cadastrado.");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const secondBannerDot = page.getByRole("button", { name: "Exibir banner 2" });
  await expect(secondBannerDot).toBeVisible();
  await secondBannerDot.click();
  await expect(page.getByRole("link", { name: "Segundo banner E2E" })).toBeVisible();
  await page.getByRole("button", { name: "Exibir banner 1" }).click();
  const banner = page.getByRole("link", { name: "Banner responsivo E2E" });
  const image = banner.locator("img");
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).currentSrc))
    .toBe(mobileBannerDataUrl);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).currentSrc))
    .toBe(desktopBannerDataUrl);
});

test("explica que notificações push exigem uma origem segura", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
  });
  await loginAsAdmin(page);
  await page.getByRole("link", { name: "Configurações" }).first().click();

  await expect(page.getByRole("status")).toContainText(
    "Notificações push exigem HTTPS ou localhost",
  );
  await expect(page.getByRole("button", { name: /Ativar avisos neste dispositivo/ })).toHaveCount(
    0,
  );
});

test("backup SQLite baixado pode restaurar os dados do banco", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("link", { name: "Configurações" }).first().click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar backup do banco" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^verdemar-backup-.*\.sqlite$/);

  const backupPath = await download.path();
  if (!backupPath) throw new Error("O navegador não disponibilizou o arquivo do backup.");
  const restorePath = join(tmpdir(), `verdemar-restore-${randomUUID()}.sqlite`);
  const backupDb = new DatabaseSync(backupPath, { readOnly: true });
  let restoredDb: DatabaseSync | undefined;
  try {
    await backup(backupDb, restorePath);
    restoredDb = new DatabaseSync(restorePath, { readOnly: true });
    const product = restoredDb
      .prepare("SELECT name FROM products WHERE id = ?")
      .get("test-drink") as { name: string } | undefined;
    expect(product?.name).toBe("Refrigerante E2E");
    const tables = restoredDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orders'")
      .get();
    expect(tables).toBeTruthy();
  } finally {
    restoredDb?.close();
    backupDb.close();
    rmSync(restorePath, { force: true });
  }

  const liveDatabase = new DatabaseSync(resolve("data", "e2e.sqlite"));
  liveDatabase
    .prepare("UPDATE products SET name = ? WHERE id = ?")
    .run("Produto alterado após backup", "test-drink");
  liveDatabase.close();

  await page.getByLabel("Arquivo de backup do banco").setInputFiles({
    name: download.suggestedFilename(),
    mimeType: "application/vnd.sqlite3",
    buffer: readFileSync(backupPath),
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Restaurar banco" }).click();
  await expect(page.getByRole("status")).toContainText("Banco restaurado.");

  const restoredDatabase = new DatabaseSync(resolve("data", "e2e.sqlite"), { readOnly: true });
  try {
    const product = restoredDatabase
      .prepare("SELECT name FROM products WHERE id = ?")
      .get("test-drink") as { name: string } | undefined;
    expect(product?.name).toBe("Refrigerante E2E");
  } finally {
    restoredDatabase.close();
  }

  await page.getByLabel("Arquivo de backup do banco").setInputFiles({
    name: "backup-invalido.sqlite",
    mimeType: "application/vnd.sqlite3",
    buffer: Buffer.from("not a SQLite database"),
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Restaurar banco" }).click();
  await expect(page.getByRole("alert")).toContainText("não é um backup do sistema válido");

  const unchangedDatabase = new DatabaseSync(resolve("data", "e2e.sqlite"), { readOnly: true });
  try {
    const product = unchangedDatabase
      .prepare("SELECT name FROM products WHERE id = ?")
      .get("test-drink") as { name: string } | undefined;
    expect(product?.name).toBe("Refrigerante E2E");
  } finally {
    unchangedDatabase.close();
  }
});
