export type Payment = "pix" | "cartao" | "dinheiro";
export type CashChangeMode = "change" | "none" | null;
export type OrderStatus = "novo" | "separando" | "saiu_para_entrega" | "entregue" | "cancelado";

export type OrderForm = {
  nome: string;
  telefone: string;
  rua: string;
  numero: string;
  bairro: string;
  complemento: string;
};

export type PersistedOrder = {
  number: string;
  form: OrderForm;
  payment: Payment;
  cashChangeMode: CashChangeMode;
  cashAmountCents: number | null;
  items: {
    productId: string;
    name: string;
    unit: string;
    qty: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  couponCode: string | null;
  createdAt: string;
};

export type ManagedOrder = Omit<PersistedOrder, "createdAt"> & {
  status: OrderStatus;
  createdAt: string;
};
