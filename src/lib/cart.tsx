import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { listProductsFn } from "./api/products.functions";
import type { Product } from "./products";

type CartItem = { id: string; qty: number };
type CartCtx = {
  items: CartItem[];
  products: Product[];
  ready: boolean;
  catalogError: string | null;
  refreshProducts: () => Promise<Product[]>;
  add: (id: string, qty?: number) => void;
  remove: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  count: number;
  subtotal: number;
  detailed: (CartItem & { product: Product })[];
};

const Ctx = createContext<CartCtx | null>(null);
const KEY = "mercado_cart_v1";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ready, setReady] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const refreshProducts = useCallback(async () => {
    try {
      const catalog = await listProductsFn();
      setProducts(catalog);
      setItems((current) =>
        current.flatMap((item) => {
          const product = catalog.find((candidate) => candidate.id === item.id);
          return product && product.stock > 0
            ? [{ ...item, qty: Math.min(item.qty, product.stock) }]
            : [];
        }),
      );
      setCatalogError(null);
      return catalog;
    } catch (error) {
      console.error("Não foi possível carregar o catálogo.", error);
      setCatalogError("Não foi possível carregar os produtos. Tente recarregar.");
      throw error;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadCatalog = async () => {
      try {
        const catalog = await refreshProducts();
        if (cancelled) return;
        try {
          const raw = localStorage.getItem(KEY);
          if (raw) {
            const availableProducts = new Map(catalog.map((product) => [product.id, product]));
            const storedItems: unknown = JSON.parse(raw);
            if (Array.isArray(storedItems)) {
              setItems(
                storedItems.flatMap((item) => {
                  if (
                    typeof item !== "object" ||
                    item === null ||
                    !("id" in item) ||
                    !("qty" in item) ||
                    typeof item.id !== "string" ||
                    typeof item.qty !== "number" ||
                    !Number.isSafeInteger(item.qty) ||
                    item.qty <= 0
                  ) {
                    return [];
                  }
                  const product = availableProducts.get(item.id);
                  return product && product.stock > 0
                    ? [{ id: product.id, qty: Math.min(item.qty, product.stock) }]
                    : [];
                }),
              );
            }
          }
        } catch (error) {
          console.error("Não foi possível restaurar a cesta salva.", error);
        }
      } catch (error) {
        if (!cancelled) console.error("Falha ao inicializar o catálogo.", error);
      } finally {
        if (!cancelled) setReady(true);
      }
    };
    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [refreshProducts]);

  useEffect(() => {
    if (!ready || catalogError) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch (error) {
      console.error("Não foi possível salvar a cesta neste dispositivo.", error);
    }
  }, [items, ready, catalogError]);

  const value = useMemo<CartCtx>(() => {
    const detailed = items.flatMap((item) => {
      const product = products.find((candidate) => candidate.id === item.id);
      return product ? [{ ...item, product }] : [];
    });
    const subtotal = detailed.reduce((s, i) => s + i.product.price * i.qty, 0);
    const count = items.reduce((s, i) => s + i.qty, 0);
    return {
      items,
      products,
      ready,
      catalogError,
      refreshProducts,
      detailed,
      subtotal,
      count,
      add: (id, qty = 1) =>
        setItems((current) => {
          const product = products.find((candidate) => candidate.id === id);
          if (!product || product.stock <= 0) return current;
          const ex = current.find((item) => item.id === id);
          if (ex) {
            return current.map((item) =>
              item.id === id ? { ...item, qty: Math.min(product.stock, item.qty + qty) } : item,
            );
          }
          return [...current, { id, qty: Math.min(product.stock, qty) }];
        }),
      remove: (id) => setItems((cur) => cur.filter((i) => i.id !== id)),
      setQty: (id, qty) =>
        setItems((current) =>
          qty <= 0
            ? current.filter((item) => item.id !== id)
            : current.map((item) => {
                if (item.id !== id) return item;
                const product = products.find((candidate) => candidate.id === id);
                return product ? { ...item, qty: Math.min(product.stock, qty) } : item;
              }),
        ),
      clear: () => setItems([]),
    };
  }, [items, products, ready, catalogError, refreshProducts]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCart = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart outside provider");
  return c;
};
