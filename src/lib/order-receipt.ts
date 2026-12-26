import { formatBRL } from "./products";
import type { PersistedOrder } from "./order-types";

type ReceiptLine = {
  text: string;
  font: string;
  color: string;
  gapAfter?: number;
};

const receiptWidth = 900;
const padding = 56;

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  font: string,
  maximumWidth: number,
): string[] {
  context.font = font;
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maximumWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function createOrderReceiptImage(order: PersistedOrder): Promise<Blob> {
  const measureCanvas = document.createElement("canvas");
  const measureContext = measureCanvas.getContext("2d");
  if (!measureContext) throw new Error("Não foi possível preparar a imagem do pedido.");

  const lines: ReceiptLine[] = [];
  const add = (text: string, font: string, color = "#173d2c", gapAfter = 8) =>
    lines.push({ text, font, color, gapAfter });
  add("NOVO PEDIDO - VERDEMAR", "bold 30px Arial", "#1b5d3b", 12);
  add(`Pedido ${order.number}`, "bold 22px Arial", "#173d2c", 24);
  add("ITENS", "bold 21px Arial", "#1b5d3b", 10);
  for (const item of order.items) {
    add(
      `${item.qty}x ${item.name} (${item.unit}) — ${formatBRL(item.lineTotalCents / 100)}`,
      "20px Arial",
      "#222222",
      4,
    );
  }
  add("", "16px Arial", "#222222", 8);
  add(`Subtotal: ${formatBRL(order.subtotalCents / 100)}`, "19px Arial", "#333333", 4);
  if (order.couponCode && order.discountCents > 0) {
    add(
      `Cupom ${order.couponCode}: -${formatBRL(order.discountCents / 100)}`,
      "19px Arial",
      "#333333",
      4,
    );
  }
  add(`TOTAL: ${formatBRL(order.totalCents / 100)}`, "bold 25px Arial", "#1b5d3b", 24);
  add("ENTREGA", "bold 21px Arial", "#1b5d3b", 8);
  add(order.form.nome, "20px Arial", "#222222", 4);
  add(
    order.deliveryMethod === "pickup"
      ? "Retirada na loja"
      : `${order.form.rua}, ${order.form.numero} - ${order.form.bairro}${
          order.form.complemento ? ` (${order.form.complemento})` : ""
        }`,
    "19px Arial",
    "#333333",
    20,
  );
  add("PAGAMENTO", "bold 21px Arial", "#1b5d3b", 8);
  add(
    order.payment === "pix" ? "Pix" : order.payment === "cartao" ? "Cartão na entrega" : "Dinheiro",
    "20px Arial",
    "#222222",
    4,
  );
  if (order.payment === "dinheiro") {
    add(
      order.cashChangeMode === "none"
        ? "Sem troco"
        : `Troco para ${formatBRL((order.cashAmountCents ?? order.totalCents) / 100)} (levar ${formatBRL(
            Math.max(0, (order.cashAmountCents ?? order.totalCents) - order.totalCents) / 100,
          )})`,
      "19px Arial",
      "#333333",
      8,
    );
  }

  const renderedLines = lines.flatMap((line) => {
    const wrapped = line.text
      ? wrapText(measureContext, line.text, line.font, receiptWidth - padding * 2)
      : [""];
    return wrapped.map((text, index) => ({
      text,
      font: line.font,
      color: line.color,
      gapAfter: index === wrapped.length - 1 ? (line.gapAfter ?? 0) : 3,
    }));
  });
  const height = padding * 2 + renderedLines.reduce((sum, line) => sum + 30 + line.gapAfter, 0);
  const canvas = document.createElement("canvas");
  canvas.width = receiptWidth;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível gerar a imagem do pedido.");
  context.fillStyle = "#f3f0e8";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.fillRect(24, 24, canvas.width - 48, canvas.height - 48);

  let y = padding + 20;
  for (const line of renderedLines) {
    context.font = line.font;
    context.fillStyle = line.color;
    context.fillText(line.text, padding, y, receiptWidth - padding * 2);
    y += 30 + line.gapAfter;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível gerar o arquivo de imagem do pedido."));
    }, "image/png");
  });
}
