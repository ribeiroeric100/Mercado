export type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  oldPrice?: number;
  unit: string;
  category: string;
  imageUrl?: string;
  tag?: "promo" | "novo";
  stock: number;
  active: boolean;
};

export const categories = [
  { id: "frutas", name: "Frutas", emoji: "🍎" },
  { id: "verduras", name: "Verduras", emoji: "🥬" },
  { id: "carnes", name: "Carnes", emoji: "🥩" },
  { id: "padaria", name: "Padaria", emoji: "🥖" },
  { id: "laticinios", name: "Laticínios", emoji: "🥛" },
  { id: "bebidas", name: "Bebidas", emoji: "🧃" },
  { id: "mercearia", name: "Mercearia", emoji: "🍚" },
  { id: "limpeza", name: "Limpeza", emoji: "🧴" },
];

export const categoryTabs = [
  { id: "ofertas", name: "Ofertas" },
  { id: "hortifruti", name: "Hortifruti" },
  { id: "carnes", name: "Açougue" },
  { id: "padaria", name: "Padaria" },
  { id: "laticinios", name: "Frios e laticínios" },
  { id: "mercearia", name: "Mercearia" },
  { id: "bebidas", name: "Bebidas" },
  { id: "limpeza", name: "Limpeza" },
];

export const formatBRL = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
