import { formatBRL } from "./products";
import type { PersistedOrder } from "./order-types";

const paymentLabel = { pix: "Pix", cartao: "Cartão na entrega", dinheiro: "Dinheiro" };

export function buildOrderWhatsAppMessage(order: PersistedOrder): string {
  return (
    `Olá! Fiz o pedido *${order.number}*.\n` +
    `Meu nome é ${order.form.nome} e meu WhatsApp é ${order.form.telefone}.\n\n` +
    `*Itens do pedido:*\n` +
    order.items
      .map(
        (item) =>
          `• ${item.qty}x ${item.name} (${item.unit}) — ${formatBRL(item.lineTotalCents / 100)}`,
      )
      .join("\n") +
    `\n\n*Endereço de entrega:*\n${order.form.rua}, ${order.form.numero} - ${order.form.bairro}` +
    (order.form.complemento ? ` (${order.form.complemento})` : "") +
    `\n\n*Subtotal:* ${formatBRL(order.subtotalCents / 100)}` +
    `\n*Cupom utilizado:* ${order.couponCode ?? "Não utilizei"}` +
    (order.discountCents > 0 ? `\n*Desconto:* -${formatBRL(order.discountCents / 100)}` : "") +
    `\n*Total:* ${formatBRL(order.totalCents / 100)}` +
    `\n*Forma de pagamento:* ${paymentLabel[order.payment]}` +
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
