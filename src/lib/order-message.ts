import { formatBRL } from "./products";
import type { PersistedOrder } from "./order-types";

const paymentLabel = { pix: "Pix", cartao: "Cartão na entrega", dinheiro: "Dinheiro" };

export function buildOrderWhatsAppMessage(order: PersistedOrder): string {
  return (
    `*Novo pedido ${order.number}*\n` +
    `Cliente: ${order.form.nome} (${order.form.telefone})\n` +
    `Endereço: ${order.form.rua}, ${order.form.numero} - ${order.form.bairro}` +
    (order.form.complemento ? ` (${order.form.complemento})` : "") +
    `\n\n` +
    order.items
      .map(
        (item) =>
          `• ${item.qty}x ${item.name} (${item.unit}) — ${formatBRL(item.lineTotalCents / 100)}`,
      )
      .join("\n") +
    `\n\nSubtotal: ${formatBRL(order.subtotalCents / 100)}` +
    (order.discountCents > 0
      ? `\nDesconto (${order.couponCode}): -${formatBRL(order.discountCents / 100)}`
      : "") +
    `\n*Total: ${formatBRL(order.totalCents / 100)}*\n\n` +
    `Pagamento: ${paymentLabel[order.payment]}` +
    (order.payment === "dinheiro"
      ? order.cashChangeMode === "none"
        ? "\nTroco: não precisa"
        : `\nTroco para: ${formatBRL((order.cashAmountCents ?? 0) / 100)}`
      : "")
  );
}

export function buildOrderWhatsAppUrl(phone: string, order: PersistedOrder): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildOrderWhatsAppMessage(order))}`;
}
