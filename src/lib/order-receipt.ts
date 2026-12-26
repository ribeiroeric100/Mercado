import { formatBRL } from "./products";
import type { PersistedOrder } from "./order-types";

const receiptWidth = 768;
const contentX = 80;
const contentWidth = 608;
const colors = {
  background: "#f5f2e8",
  card: "#fffefa",
  surface: "#eee9da",
  text: "#171b17",
  muted: "#666b63",
  green: "#075d35",
  border: "#dcd9ca",
  separator: "#d9d4c3",
};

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

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawSuccessIcon(context: CanvasRenderingContext2D, centerX: number, centerY: number) {
  context.fillStyle = colors.green;
  context.beginPath();
  context.arc(centerX, centerY, 58, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = colors.card;
  context.lineWidth = 11;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(centerX - 24, centerY + 1);
  context.lineTo(centerX - 7, centerY + 19);
  context.lineTo(centerX + 29, centerY - 20);
  context.stroke();
}

function drawLocationIcon(context: CanvasRenderingContext2D, x: number, y: number) {
  context.strokeStyle = colors.muted;
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(x, y + 18);
  context.bezierCurveTo(x - 4, y + 10, x - 12, y, x - 12, y - 7);
  context.bezierCurveTo(x - 12, y - 14, x - 7, y - 20, x, y - 20);
  context.bezierCurveTo(x + 7, y - 20, x + 12, y - 14, x + 12, y - 7);
  context.bezierCurveTo(x + 12, y, x + 4, y + 10, x, y + 18);
  context.stroke();
  context.beginPath();
  context.arc(x, y - 7, 3, 0, Math.PI * 2);
  context.stroke();
}

function drawPaymentIcon(context: CanvasRenderingContext2D, x: number, y: number) {
  context.strokeStyle = colors.muted;
  context.lineWidth = 4;
  roundedRect(context, x - 14, y - 11, 28, 22, 4);
  context.stroke();
  context.beginPath();
  context.moveTo(x - 12, y - 3);
  context.lineTo(x + 12, y - 3);
  context.stroke();
}

function drawLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  baseline: number,
  lineHeight: number,
  alignment: CanvasTextAlign = "left",
) {
  context.textAlign = alignment;
  lines.forEach((line, index) => context.fillText(line, x, baseline + index * lineHeight));
}

function drawLineItem(
  context: CanvasRenderingContext2D,
  label: string,
  amount: string,
  x: number,
  baseline: number,
  labelWidth: number,
  amountX: number,
  font: string,
  color: string,
  lineHeight: number,
) {
  const lines = wrapText(context, label, font, labelWidth);
  context.font = font;
  context.fillStyle = color;
  drawLines(context, lines, x, baseline, lineHeight);
  context.textAlign = "right";
  context.fillText(amount, amountX, baseline);
  return Math.max(lines.length, 1) * lineHeight;
}

export async function createOrderReceiptImage(order: PersistedOrder): Promise<Blob> {
  const measureCanvas = document.createElement("canvas");
  const measureContext = measureCanvas.getContext("2d");
  if (!measureContext) throw new Error("Não foi possível preparar a imagem do pedido.");

  const titleFont = 'bold 48px Georgia, Cambria, "Times New Roman", serif';
  const introFont = "25px Arial, sans-serif";
  const sectionFont = 'bold 24px Georgia, Cambria, "Times New Roman", serif';
  const itemFont = "25px Arial, sans-serif";
  const summaryFont = "24px Arial, sans-serif";
  const boldSummaryFont = "bold 30px Arial, sans-serif";
  const cardFont = "25px Arial, sans-serif";

  const titleLines = wrapText(
    measureContext,
    "Pedido registrado com sucesso!",
    titleFont,
    contentWidth,
  );
  const intro = `O pedido ${order.number} foi registrado. Abrimos o WhatsApp para você enviar a mensagem à loja. Depois, volte aqui para conferir os detalhes ou retornar ao site.`;
  const introLines = wrapText(measureContext, intro, introFont, contentWidth);
  const itemRows = order.items.map((item) => ({
    label: `${item.qty}x ${item.name} (${item.unit})`,
    amount: formatBRL(item.lineTotalCents / 100),
  }));
  const itemLabelWidth = contentWidth - 2 * 30 - 144 - 14;
  const itemRowLines = itemRows.map((item) =>
    wrapText(measureContext, item.label, itemFont, itemLabelWidth),
  );
  const addressLines =
    order.deliveryMethod === "pickup"
      ? ["Retirada na loja"]
      : [
          ...wrapText(
            measureContext,
            `${order.form.rua}, ${order.form.numero}`,
            cardFont,
            contentWidth - 56,
          ),
          ...wrapText(
            measureContext,
            `${order.form.bairro}${order.form.complemento ? ` · ${order.form.complemento}` : ""}`,
            cardFont,
            contentWidth - 56,
          ),
        ];
  const customerLines = wrapText(measureContext, order.form.nome, cardFont, contentWidth - 56);
  const paymentLabel =
    order.payment === "pix" ? "Pix" : order.payment === "cartao" ? "Cartão na entrega" : "Dinheiro";
  const cashDetails =
    order.payment !== "dinheiro"
      ? []
      : [
          order.cashChangeMode === "none"
            ? "Sem troco"
            : `Troco para ${formatBRL((order.cashAmountCents ?? order.totalCents) / 100)} (levar ${formatBRL(
                Math.max(0, (order.cashAmountCents ?? order.totalCents) - order.totalCents) / 100,
              )})`,
        ];
  const cashLines = cashDetails.flatMap((line) =>
    wrapText(measureContext, line, cardFont, contentWidth - 56),
  );

  let cursor = 192;
  const titleBaseline = cursor + 46;
  cursor += titleLines.length * 58 + 22;
  const introBaseline = cursor + 26;
  cursor += introLines.length * 38 + 34;

  const summaryTop = cursor;
  const summaryHeaderBaseline = summaryTop + 48;
  cursor = summaryTop + 94;
  itemRowLines.forEach((lines) => {
    cursor += Math.max(lines.length, 1) * 38 + 10;
  });
  const dividerY = cursor + 4;
  cursor = dividerY + 43;
  const subtotalBaseline = cursor;
  cursor += 42;
  const discountBaseline = order.discountCents > 0 ? cursor : 0;
  if (discountBaseline) cursor += 42;
  const totalBaseline = cursor + 3;
  cursor += 42;
  const summaryBottom = cursor + 22;

  const deliveryTop = summaryBottom + 32;
  const deliveryHeaderBaseline = deliveryTop + 46;
  const customerBaseline = deliveryTop + 100;
  const addressBaseline = customerBaseline + customerLines.length * 36 + 4;
  const deliveryHeight = addressBaseline - deliveryTop + addressLines.length * 36 + 28;

  const paymentTop = deliveryTop + deliveryHeight + 24;
  const paymentHeaderBaseline = paymentTop + 46;
  const paymentBaseline = paymentTop + 100;
  const cashBaseline = cashLines.length ? paymentBaseline + 38 : 0;
  const paymentHeight =
    (cashBaseline || paymentBaseline) -
    paymentTop +
    Math.max(cashLines.length, 1) * (cashLines.length ? 36 : 0) +
    28;
  const receiptHeight = paymentTop + paymentHeight + 34;

  const canvas = document.createElement("canvas");
  canvas.width = receiptWidth;
  canvas.height = receiptHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível gerar a imagem do pedido.");

  context.fillStyle = colors.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  roundedRect(context, 30, 20, canvas.width - 60, canvas.height - 40, 34);
  context.fillStyle = colors.card;
  context.fill();
  context.strokeStyle = colors.border;
  context.lineWidth = 2;
  context.stroke();

  drawSuccessIcon(context, receiptWidth / 2, 100);
  context.fillStyle = colors.text;
  context.font = titleFont;
  drawLines(context, titleLines, receiptWidth / 2, titleBaseline, 58, "center");

  context.fillStyle = colors.muted;
  context.font = introFont;
  drawLines(context, introLines, receiptWidth / 2, introBaseline, 38, "center");

  roundedRect(context, contentX, summaryTop, contentWidth, summaryBottom - summaryTop, 40);
  context.fillStyle = colors.surface;
  context.fill();
  context.fillStyle = colors.muted;
  context.font = sectionFont;
  context.textAlign = "center";
  context.fillText("RESUMO DO PEDIDO", receiptWidth / 2, summaryHeaderBaseline);

  let itemBaseline = summaryTop + 102;
  itemRows.forEach((item, index) => {
    const rowHeight = drawLineItem(
      context,
      item.label,
      item.amount,
      contentX + 30,
      itemBaseline,
      itemLabelWidth,
      contentX + contentWidth - 30,
      itemFont,
      colors.text,
      36,
    );
    itemBaseline += rowHeight + 10;
  });

  context.strokeStyle = colors.separator;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(contentX + 30, dividerY);
  context.lineTo(contentX + contentWidth - 30, dividerY);
  context.stroke();

  context.font = summaryFont;
  context.fillStyle = colors.muted;
  context.textAlign = "left";
  context.fillText("Subtotal", contentX + 30, subtotalBaseline);
  context.textAlign = "right";
  context.fillText(
    formatBRL(order.subtotalCents / 100),
    contentX + contentWidth - 30,
    subtotalBaseline,
  );
  if (discountBaseline) {
    context.textAlign = "left";
    context.fillText(`Desconto (${order.couponCode})`, contentX + 30, discountBaseline);
    context.textAlign = "right";
    context.fillText(
      `-${formatBRL(order.discountCents / 100)}`,
      contentX + contentWidth - 30,
      discountBaseline,
    );
  }
  context.font = boldSummaryFont;
  context.fillStyle = colors.text;
  context.textAlign = "left";
  context.fillText("Total", contentX + 30, totalBaseline);
  context.textAlign = "right";
  context.fillText(formatBRL(order.totalCents / 100), contentX + contentWidth - 30, totalBaseline);

  roundedRect(context, contentX, deliveryTop, contentWidth, deliveryHeight, 38);
  context.fillStyle = colors.card;
  context.fill();
  context.strokeStyle = colors.border;
  context.lineWidth = 2;
  context.stroke();
  drawLocationIcon(context, contentX + 40, deliveryHeaderBaseline - 8);
  context.fillStyle = colors.muted;
  context.font = "bold 24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(
    order.deliveryMethod === "pickup" ? "Retirada na loja" : "Entrega",
    contentX + 68,
    deliveryHeaderBaseline,
  );
  context.fillStyle = colors.text;
  context.font = cardFont;
  drawLines(context, customerLines, contentX + 28, customerBaseline, 36);
  context.fillStyle = colors.muted;
  drawLines(context, addressLines, contentX + 28, addressBaseline, 36);

  roundedRect(context, contentX, paymentTop, contentWidth, paymentHeight, 38);
  context.fillStyle = colors.card;
  context.fill();
  context.strokeStyle = colors.border;
  context.lineWidth = 2;
  context.stroke();
  drawPaymentIcon(context, contentX + 40, paymentHeaderBaseline - 8);
  context.fillStyle = colors.muted;
  context.font = "bold 24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("Pagamento", contentX + 68, paymentHeaderBaseline);
  context.fillStyle = colors.text;
  context.font = cardFont;
  context.fillText(paymentLabel, contentX + 28, paymentBaseline);
  if (cashLines.length) {
    context.fillStyle = colors.muted;
    drawLines(context, cashLines, contentX + 28, cashBaseline, 36);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível gerar o arquivo de imagem do pedido."));
    }, "image/png");
  });
}
