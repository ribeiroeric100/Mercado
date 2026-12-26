import { createFileRoute } from "@tanstack/react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { z } from "zod";
import {
  getDashboardReportFn,
  listOrdersForAdminFn,
  updateOrderStatusFn,
} from "@/lib/api/orders-admin.functions";
import { getAdminSessionFn } from "@/lib/api/admin-auth.functions";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { AdminMobileNavigation, AdminNavigation } from "@/components/admin/AdminNavigation";
import {
  BannerManagementPage,
  CouponManagementPage,
  StoreSettingsPage,
} from "@/components/admin/AdminStorePages";
import {
  deleteProductFn,
  listManagedProductsFn,
  saveProductFn,
} from "@/lib/api/products.functions";
import { useCart } from "@/lib/cart";
import { categories, formatBRL, type Product } from "@/lib/products";
import type { DashboardCategory, DashboardPeriod, DashboardReport } from "@/lib/dashboard.server";
import type { ManagedOrder, OrderStatus } from "@/lib/order-types";

export const Route = createFileRoute("/painel")({
  validateSearch: z.object({
    view: z.enum(["dashboard", "products", "orders", "banners", "coupons", "settings"]).optional(),
  }),
  loader: async () => ({ authenticated: await getAdminSessionFn() }),
  head: () => ({
    meta: [
      { title: "Gestão · Verdemar" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { authenticated: initialAuthentication } = Route.useLoaderData();
  const [authenticated, setAuthenticated] = useState(initialAuthentication);
  if (!authenticated) return <AdminLogin onAuthenticated={() => setAuthenticated(true)} />;
  return <ProductManagementPage />;
}

type ProductDraft = {
  name: string;
  description: string;
  price: string;
  promoPrice: string;
  category: string;
  unit: string;
  stock: string;
  imageDataUrl: string | null;
  active: boolean;
};

const emptyDraft: ProductDraft = {
  name: "",
  description: "",
  price: "",
  promoPrice: "",
  category: categories[0].id,
  unit: "un",
  stock: "0",
  imageDataUrl: null,
  active: true,
};

const maximumImageSize = 1_048_576;
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];
const inputClass =
  "h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:bg-card focus:ring-4 focus:ring-primary-soft";

function draftFromProduct(product: Product): ProductDraft {
  return {
    name: product.name,
    description: product.description,
    price: (product.oldPrice ?? product.price).toFixed(2),
    promoPrice: product.oldPrice ? product.price.toFixed(2) : "",
    category: product.category,
    unit: product.unit,
    stock: String(product.stock),
    imageDataUrl: product.imageUrl ?? null,
    active: product.active,
  };
}

function ProductManagementPage() {
  const { view = "products" } = Route.useSearch();
  if (view === "dashboard") return <SalesDashboardPage />;
  if (view === "orders") return <OrderManagementPage />;
  if (view === "banners") return <BannerManagementPage />;
  if (view === "coupons") return <CouponManagementPage />;
  if (view === "settings") return <StoreSettingsPage />;
  return <ProductManagementContent />;
}

function ProductManagementContent() {
  const { refreshProducts } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showCategoryFilter, setShowCategoryFilter] = useState(false);
  const [updatingProductId, setUpdatingProductId] = useState<string | null>(null);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const filteredProducts = products.filter((product) => {
    const matchesText = product.name
      .toLocaleLowerCase("pt-BR")
      .includes(searchTerm.toLocaleLowerCase("pt-BR"));
    return matchesText && (categoryFilter === "all" || product.category === categoryFilter);
  });

  const refreshManagedProducts = useCallback(async () => {
    setPageError("");
    try {
      const managed = await listManagedProductsFn({ data: {} });
      setProducts(managed);
    } catch (error) {
      console.error("Não foi possível carregar os produtos cadastrados.", error);
      setPageError(
        "Não foi possível carregar os produtos. Recarregue a página para tentar novamente.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshManagedProducts();
  }, [refreshManagedProducts]);

  const resetForm = () => {
    setDraft(emptyDraft);
    setEditingId(null);
    setFormError("");
    setIsFormVisible(false);
  };

  const updateDraft = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFormError("");
    setNotice("");
  };

  const uploadImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!allowedImageTypes.includes(file.type) || file.size > maximumImageSize) {
      setFormError("Envie uma imagem JPG, PNG ou WEBP de até 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setFormError("Não foi possível ler a imagem. Tente outro arquivo.");
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateDraft("imageDataUrl", reader.result);
      } else {
        setFormError("Não foi possível ler a imagem. Tente outro arquivo.");
      }
    };
    reader.readAsDataURL(file);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const stock = Number(draft.stock);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      setFormError("Informe um estoque inteiro igual ou maior que zero.");
      return;
    }

    setIsSaving(true);
    setFormError("");
    setNotice("");
    try {
      const result = await saveProductFn({
        data: {
          product: {
            ...(editingId ? { id: editingId } : {}),
            ...draft,
            stock,
          },
        },
      });
      if (!result.ok) {
        setFormError(
          result.errorCode === "invalid_image"
            ? "A imagem precisa ser JPG, PNG ou WEBP válida e ter até 1 MB."
            : result.errorCode === "invalid_price"
              ? "Confira o preço e o preço promocional."
              : "Esse produto não existe mais. Atualize a lista e tente novamente.",
        );
        return;
      }
      const wasEditing = Boolean(editingId);
      resetForm();
      setNotice(wasEditing ? "Produto atualizado." : "Produto cadastrado.");
      try {
        await refreshProducts();
        await refreshManagedProducts();
      } catch (error) {
        console.error("O produto foi salvo, mas a loja não atualizou o catálogo.", error);
        setPageError("O produto foi salvo, mas não foi possível atualizar o catálogo agora.");
      }
    } catch (error) {
      console.error("Não foi possível salvar o produto.", error);
      setFormError("Não foi possível salvar o produto. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  const editProduct = (product: Product) => {
    setDraft(draftFromProduct(product));
    setEditingId(product.id);
    setIsFormVisible(true);
    setFormError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeProduct = async (product: Product) => {
    if (!window.confirm(`Excluir “${product.name}” do catálogo?`)) return;
    setPageError("");
    setNotice("");
    try {
      const result = await deleteProductFn({ data: { id: product.id } });
      if (!result.ok) {
        setPageError("Esse produto não existe mais. Atualize a lista.");
        return;
      }
      if (editingId === product.id) resetForm();
      setNotice("Produto excluído.");
      await Promise.all([refreshProducts(), refreshManagedProducts()]);
    } catch (error) {
      console.error("Não foi possível excluir o produto.", error);
      setPageError("Não foi possível excluir o produto. Tente novamente.");
    }
  };

  const toggleProduct = async (product: Product) => {
    setPageError("");
    setNotice("");
    setUpdatingProductId(product.id);
    try {
      const result = await saveProductFn({
        data: {
          product: {
            id: product.id,
            ...draftFromProduct(product),
            active: !product.active,
            stock: product.stock,
          },
        },
      });
      if (!result.ok) {
        setPageError("Não foi possível alterar a disponibilidade do produto.");
        return;
      }
      await Promise.all([refreshProducts(), refreshManagedProducts()]);
    } catch (error) {
      console.error("Não foi possível alterar a disponibilidade do produto.", error);
      setPageError("Não foi possível alterar a disponibilidade do produto. Tente novamente.");
    } finally {
      setUpdatingProductId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <AdminNavigation active="products" />

      <main id="produtos" className="min-w-0 px-4 py-5 sm:px-7 sm:py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Painel</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Produtos</h1>
              <p className="mt-2 text-sm text-muted-foreground">Gerencie o catálogo da loja.</p>
            </div>
            <button
              type="button"
              onClick={() => setIsFormVisible(true)}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:brightness-110"
            >
              <Plus className="h-4 w-4" /> Adicionar produto
            </button>
          </header>

          <AdminMobileNavigation active="products" />

          {pageError && (
            <p
              className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {pageError}
            </p>
          )}
          {notice && (
            <p className="mb-4 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm text-accent-foreground">
              {notice}
            </p>
          )}

          {isFormVisible && (
            <section className="mb-7 rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">
                  {editingId ? "Editar produto" : "Novo produto"}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-surface"
                  >
                    <X className="h-4 w-4" /> Cancelar edição
                  </button>
                )}
              </div>

              <form
                id="product-form"
                onSubmit={submit}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <TextField
                  label="Nome"
                  value={draft.name}
                  onChange={(value) => updateDraft("name", value)}
                  required
                />
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Categoria
                  </span>
                  <select
                    value={draft.category}
                    onChange={(event) => updateDraft("category", event.target.value)}
                    className={inputClass}
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>

                <TextField
                  label="Unidade ou quilo"
                  value={draft.unit}
                  onChange={(value) => updateDraft("unit", value)}
                  placeholder="un, kg, maço"
                  required
                />
                <TextField
                  label="Preço (R$)"
                  value={draft.price}
                  onChange={(value) => updateDraft("price", value)}
                  inputMode="decimal"
                  placeholder="0,00"
                  required
                />
                <TextField
                  label="Preço promocional (R$)"
                  value={draft.promoPrice}
                  onChange={(value) => updateDraft("promoPrice", value)}
                  inputMode="decimal"
                  placeholder="Opcional"
                />
                <TextField
                  label="Estoque"
                  type="number"
                  value={draft.stock}
                  onChange={(value) => updateDraft("stock", value)}
                  min="0"
                  step="1"
                  required
                />

                <label className="block sm:col-span-2 lg:col-span-4">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Descrição
                  </span>
                  <textarea
                    value={draft.description}
                    onChange={(event) => updateDraft("description", event.target.value)}
                    maxLength={500}
                    rows={3}
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-3 text-sm outline-none focus:border-primary focus:bg-card focus:ring-4 focus:ring-primary-soft"
                  />
                </label>

                <div className="sm:col-span-2 lg:col-span-4">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Foto do produto (JPG, PNG ou WEBP, até 1 MB)
                  </span>
                  <div className="flex min-h-28 flex-wrap items-center gap-4 rounded-lg border border-dashed border-input bg-background p-4">
                    {draft.imageDataUrl ? (
                      <img
                        src={draft.imageDataUrl}
                        alt="Prévia do produto"
                        className="h-20 w-20 rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <div className="grid h-20 w-20 place-items-center rounded-xl border border-dashed border-border bg-surface text-muted-foreground">
                        <ImagePlus className="h-6 w-6" />
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={uploadImage}
                      className="max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:text-xs file:font-semibold file:text-accent-foreground"
                    />
                    {draft.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateDraft("imageDataUrl", null)}
                        className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-surface"
                      >
                        Remover foto
                      </button>
                    )}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
                  <input
                    type="checkbox"
                    checked={draft.active}
                    onChange={(event) => updateDraft("active", event.target.checked)}
                    className="accent-primary"
                  />
                  Produto ativo na loja
                </label>

                {formError && (
                  <p
                    className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-2"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-wait disabled:opacity-60 sm:col-span-2 sm:justify-self-start lg:col-span-4"
                >
                  {editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {isSaving ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar produto"}
                </button>
              </form>
            </section>
          )}

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Lista de produtos</h2>
              <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Buscar produto..."
                  aria-label="Buscar produto"
                  className={`${inputClass} pl-10`}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowCategoryFilter((visible) => !visible)}
                className="h-11 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-surface"
              >
                Categorias
              </button>
            </div>
            {showCategoryFilter && (
              <label className="mb-4 block max-w-xs">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                  Filtrar categoria
                </span>
                <select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  className={inputClass}
                >
                  <option value="all">Todas as categorias</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isLoading ? (
              <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
                Carregando produtos...
              </p>
            ) : products.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
                Ainda não há produtos. Use “Adicionar produto” para cadastrar o primeiro.
              </p>
            ) : filteredProducts.length === 0 ? (
              <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Nenhum produto corresponde à busca.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full min-w-[850px] border-collapse text-left text-sm">
                  <thead className="bg-surface text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Produto</th>
                      <th className="px-4 py-3 font-semibold">Categoria</th>
                      <th className="px-4 py-3 font-semibold">Preço</th>
                      <th className="px-4 py-3 font-semibold">Promoção</th>
                      <th className="px-4 py-3 font-semibold">Estoque</th>
                      <th className="px-4 py-3 font-semibold">Disponível</th>
                      <th className="px-4 py-3 font-semibold">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredProducts.map((product) => (
                      <tr key={product.id} className="align-middle">
                        <td className="px-4 py-3">
                          <div className="flex min-w-48 items-center gap-3">
                            {product.imageUrl ? (
                              <img
                                src={product.imageUrl}
                                alt=""
                                className="h-11 w-11 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="grid h-11 w-11 place-items-center rounded-lg bg-surface text-muted-foreground">
                                <ImagePlus className="h-4 w-4" />
                              </div>
                            )}
                            <span className="font-semibold">{product.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {categories.find((category) => category.id === product.category)?.name ??
                            product.category}
                        </td>
                        <td className="px-4 py-3">
                          {formatBRL(product.oldPrice ?? product.price)}
                        </td>
                        <td className="px-4 py-3">
                          {product.oldPrice ? formatBRL(product.price) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          {product.stock} {product.unit}
                        </td>
                        <td className="px-4 py-3">
                          <label className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={product.active}
                              disabled={updatingProductId === product.id}
                              onChange={() => void toggleProduct(product)}
                              aria-label={`Disponibilidade de ${product.name}`}
                              className="h-4 w-4 accent-primary"
                            />
                            <span className="text-xs">{product.active ? "Sim" : "Não"}</span>
                          </label>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => editProduct(product)}
                              className="rounded-md border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeProduct(product)}
                              className="rounded-md border border-destructive px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground"
                            >
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

const dashboardCategories: { id: DashboardCategory; label: string }[] = [
  { id: "hortifruti", label: "Hortifruti" },
  { id: "carnes", label: "Açougue" },
  { id: "padaria", label: "Padaria" },
  { id: "laticinios", label: "Frios e laticínios" },
  { id: "mercearia", label: "Mercearia" },
  { id: "bebidas", label: "Bebidas" },
  { id: "limpeza", label: "Limpeza" },
];

function getBrazilDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function moveDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function formatBrazilDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00-03:00`).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}

function getOrderDateRange(
  mode: "all" | "day" | "month" | "year",
  selectedDay: string,
  selectedMonth: string,
  selectedYear: string,
): { from: string; to: string } | null {
  if (mode === "day" && selectedDay) {
    const nextDay = moveDateKey(selectedDay, 1);
    return {
      from: new Date(`${selectedDay}T00:00:00-03:00`).toISOString(),
      to: new Date(`${nextDay}T00:00:00-03:00`).toISOString(),
    };
  }
  if (mode === "month" && /^\d{4}-\d{2}$/.test(selectedMonth)) {
    const nextMonth = new Date(`${selectedMonth}-01T00:00:00.000Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const nextMonthKey = nextMonth.toISOString().slice(0, 7);
    return {
      from: new Date(`${selectedMonth}-01T00:00:00-03:00`).toISOString(),
      to: new Date(`${nextMonthKey}-01T00:00:00-03:00`).toISOString(),
    };
  }
  const year = Number(selectedYear);
  const currentYear = Number(getBrazilDateKey().slice(0, 4));
  if (mode === "year" && /^\d{4}$/.test(selectedYear) && year >= 2000 && year <= currentYear) {
    const nextYear = String(year + 1);
    return {
      from: new Date(`${selectedYear}-01-01T00:00:00-03:00`).toISOString(),
      to: new Date(`${nextYear}-01-01T00:00:00-03:00`).toISOString(),
    };
  }
  return null;
}

function SalesDashboardPage() {
  const [period, setPeriod] = useState<DashboardPeriod>("daily");
  const [anchorDate, setAnchorDate] = useState(getBrazilDateKey());
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pageError, setPageError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const refreshReport = useCallback(async () => {
    setPageError("");
    try {
      setReport(await getDashboardReportFn({ data: { period, anchorDate } }));
    } catch (error) {
      console.error("Não foi possível carregar o faturamento do painel.", error);
      setPageError("Não foi possível carregar os dados de faturamento. Tente atualizar.");
    } finally {
      setIsLoading(false);
    }
  }, [period, anchorDate]);

  useEffect(() => {
    void refreshReport();
  }, [refreshReport]);

  const chartData = useMemo(() => {
    if (!report) return [];
    const keys: string[] = [];
    for (let date = report.startDate; date <= report.endDate; date = moveDateKey(date, 1)) {
      keys.push(date);
    }
    const totals = new Map<string, { revenueCents: number; orders: number }>(
      report.dailyRevenue.map((day) => [
        day.date,
        { revenueCents: day.revenueCents, orders: day.orders },
      ]),
    );
    return keys.map((key) => {
      const totalsForKey = totals.get(key) ?? { revenueCents: 0, orders: 0 };
      const dateLabel = formatBrazilDate(key).slice(0, 5);
      return { key, dateLabel, ...totalsForKey };
    });
  }, [report]);

  useEffect(() => {
    setSelectedIndex(Math.max(0, chartData.length - 1));
  }, [chartData]);

  const totalRevenueCents = chartData.reduce((sum, item) => sum + item.revenueCents, 0);
  const totalOrders = chartData.reduce((sum, item) => sum + item.orders, 0);
  const selectedBar = chartData[selectedIndex];
  const rangeLabel =
    report && chartData.length
      ? `${formatBrazilDate(report.startDate)} a ${formatBrazilDate(report.endDate)}`
      : "";
  const today = getBrazilDateKey();
  const currentWeek = mondayDateKey(today);
  const currentMonth = `${today.slice(0, 7)}-01`;
  const isCurrentPeriod =
    period === "weekly"
      ? anchorDate === currentWeek
      : period === "monthly"
        ? anchorDate === currentMonth
        : true;
  const periodOptions =
    period === "weekly"
      ? Array.from({ length: 104 }, (_, offset) => {
          const start = moveDateKey(currentWeek, -offset * 7);
          return {
            value: start,
            label: `Semana de ${formatBrazilDate(start)} a ${formatBrazilDate(moveDateKey(start, 6))}`,
          };
        })
      : period === "monthly"
        ? Array.from({ length: 36 }, (_, offset) => {
            const month = new Date(`${currentMonth}T00:00:00.000Z`);
            month.setUTCMonth(month.getUTCMonth() - offset);
            const value = month.toISOString().slice(0, 7) + "-01";
            return {
              value,
              label: new Date(`${value}T12:00:00.000Z`).toLocaleDateString("pt-BR", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              }),
            };
          })
        : [];
  const moveSelectedPeriod = (amount: number) => {
    if (period === "weekly") setAnchorDate(moveDateKey(anchorDate, amount * 7));
    if (period === "monthly") {
      const month = new Date(`${anchorDate}T00:00:00.000Z`);
      month.setUTCMonth(month.getUTCMonth() + amount);
      setAnchorDate(`${month.toISOString().slice(0, 7)}-01`);
    }
  };
  const topCategoryCards = dashboardCategories
    .map((category) => ({
      ...category,
      revenueCents:
        report?.categoryTotals.find((total) => total.category === category.id)?.revenueCents ?? 0,
      products:
        report?.topProducts.filter((product) => product.category === category.id).slice(0, 5) ?? [],
    }))
    .sort((left, right) => right.revenueCents - left.revenueCents);

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <AdminNavigation active="dashboard" />
      <main className="min-w-0 px-4 py-5 sm:px-7 sm:py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-7xl">
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Painel</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Dashboard</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Vendas e produtos mais pedidos no período selecionado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshReport()}
              disabled={isLoading}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-surface disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </header>

          <AdminMobileNavigation active="dashboard" />

          <section
            aria-label="Período do faturamento"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3"
          >
            <div className="flex rounded-xl bg-surface p-1">
              {(
                [
                  ["daily", "Diário"],
                  ["weekly", "Semanal"],
                  ["monthly", "Mensal"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={period === value}
                  onClick={() => {
                    setPeriod(value);
                    setAnchorDate(
                      value === "weekly" ? currentWeek : value === "monthly" ? currentMonth : today,
                    );
                  }}
                  className={`h-11 rounded-lg px-4 text-sm font-semibold transition ${
                    period === value
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-card"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {period !== "daily" && (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => moveSelectedPeriod(-1)}
                  aria-label={period === "weekly" ? "Semana anterior" : "Mês anterior"}
                  className="grid h-11 w-11 place-items-center rounded-lg border border-primary text-primary hover:bg-primary-soft"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  aria-label={period === "weekly" ? "Selecionar semana" : "Selecionar mês"}
                  value={period === "weekly" ? mondayDateKey(anchorDate) : anchorDate}
                  onChange={(event) => setAnchorDate(event.target.value)}
                  className="h-11 min-w-52 max-w-full rounded-lg border border-border bg-card px-3 text-sm font-semibold sm:min-w-72"
                >
                  {periodOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => moveSelectedPeriod(1)}
                  disabled={isCurrentPeriod}
                  aria-label={period === "weekly" ? "Próxima semana" : "Próximo mês"}
                  className="grid h-11 w-11 place-items-center rounded-lg border border-primary text-primary hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAnchorDate(period === "weekly" ? currentWeek : currentMonth)}
                  disabled={isCurrentPeriod}
                  className="h-11 rounded-lg border border-primary px-4 text-sm font-semibold text-primary hover:bg-primary-soft disabled:cursor-default disabled:opacity-50"
                >
                  {period === "weekly" ? "Esta semana" : "Este mês"}
                </button>
              </div>
            )}
          </section>

          {pageError && (
            <p
              className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {pageError}
            </p>
          )}

          <p className="mb-4 text-sm text-muted-foreground">
            {rangeLabel}
            {rangeLabel ? " · " : ""}
            Receita de pedidos não cancelados
          </p>

          <section className="mb-5 grid gap-3 md:grid-cols-3">
            {[
              { label: "Faturamento", value: formatBRL(totalRevenueCents / 100) },
              { label: "Pedidos", value: totalOrders.toLocaleString("pt-BR") },
              {
                label: "Média por pedido",
                value: formatBRL(totalOrders ? totalRevenueCents / totalOrders / 100 : 0),
              },
            ].map((metric) => (
              <article key={metric.label} className="rounded-xl border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">{metric.label}</p>
                <p className="mt-2 text-2xl font-bold">{metric.value}</p>
              </article>
            ))}
          </section>

          <section className="mb-6 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="text-lg font-bold">
              {period === "daily" ? "Por dia" : period === "weekly" ? "Por semana" : "Por mês"}
            </h2>
            {selectedBar && (
              <p className="mt-2 font-semibold">
                {period === "weekly" ? `Semana de ${selectedBar.dateLabel}` : selectedBar.dateLabel}
                : {formatBRL(selectedBar.revenueCents / 100)} em{" "}
                {selectedBar.orders.toLocaleString("pt-BR")} pedidos
              </p>
            )}
            <div
              className="mt-4 h-72 w-full sm:h-96"
              role="img"
              aria-label="Gráfico de faturamento"
            >
              {isLoading ? (
                <p className="grid h-full place-items-center text-sm text-muted-foreground">
                  Carregando faturamento...
                </p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 12, right: 12, left: 8, bottom: 4 }}
                    onClick={(event) => {
                      if (typeof event?.activeTooltipIndex === "number") {
                        setSelectedIndex(event.activeTooltipIndex);
                      }
                    }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="dateLabel"
                      interval={period === "monthly" ? 3 : 0}
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis
                      width={76}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(value: number) =>
                        value === 0 ? "0" : formatBRL(value / 100)
                      }
                    />
                    <Tooltip
                      formatter={(value) => [formatBRL(Number(value ?? 0) / 100), "Faturamento"]}
                      labelFormatter={(_label, payload) => {
                        const dateKey = payload[0]?.payload?.key;
                        if (typeof dateKey !== "string") return "";
                        return period === "monthly"
                          ? new Date(`${dateKey}-01T12:00:00.000Z`).toLocaleDateString("pt-BR", {
                              month: "long",
                              year: "numeric",
                              timeZone: "UTC",
                            })
                          : formatBrazilDate(dateKey);
                      }}
                    />
                    <Bar dataKey="revenueCents" radius={[4, 4, 0, 0]} cursor="pointer">
                      {chartData.map((item, index) => (
                        <Cell
                          key={item.key}
                          fill={index === selectedIndex ? "var(--primary)" : "var(--chart-1)"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          <section aria-labelledby="top-products-heading">
            <h2 id="top-products-heading" className="mb-4 text-xl font-bold">
              Mais vendidos por categoria
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {topCategoryCards.map((category) => {
                const maxRevenue = Math.max(
                  1,
                  ...category.products.map((product) => product.revenueCents),
                );
                return (
                  <article
                    key={category.id}
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    <header className="flex items-center justify-between gap-3 bg-primary px-5 py-4 text-primary-foreground">
                      <h3 className="text-lg font-bold">{category.label}</h3>
                      <span className="shrink-0 text-sm font-bold">
                        {formatBRL(category.revenueCents / 100)}
                      </span>
                    </header>
                    {category.products.length ? (
                      <ol className="space-y-5 p-5">
                        {category.products.map((product, index) => (
                          <li
                            key={`${product.productId}-${product.name}`}
                            className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3 gap-y-1"
                          >
                            <span
                              className={`row-span-3 grid h-9 w-9 place-items-center rounded-full text-sm font-bold ${
                                index === 0
                                  ? "bg-accent text-accent-foreground"
                                  : "bg-surface text-foreground"
                              }`}
                            >
                              {index + 1}
                            </span>
                            <div className="flex min-w-0 items-baseline justify-between gap-2 text-sm">
                              <span className="truncate font-semibold">{product.name}</span>
                              <span className="shrink-0">
                                {product.quantity.toLocaleString("pt-BR")} vendidos
                              </span>
                            </div>
                            <div
                              className="h-1.5 overflow-hidden rounded-full bg-surface"
                              aria-label={`${Math.round((product.revenueCents / maxRevenue) * 100)}% do maior faturamento na categoria`}
                            >
                              <div
                                className="h-full rounded-full bg-chart-1"
                                style={{
                                  width: `${Math.max(3, (product.revenueCents / maxRevenue) * 100)}%`,
                                }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {formatBRL(product.revenueCents / 100)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="p-5 text-sm text-muted-foreground">
                        Nenhuma venda neste período.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

const orderStatusLabels: Record<OrderStatus, string> = {
  novo: "Novo",
  separando: "Separando",
  saiu_para_entrega: "Saiu para entrega",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const paymentLabels = {
  pix: "Pix",
  cartao: "Cartão na entrega",
  dinheiro: "Dinheiro",
};

function OrderManagementPage() {
  const [orders, setOrders] = useState<ManagedOrder[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todos" | OrderStatus>("todos");
  const [dateMode, setDateMode] = useState<"all" | "day" | "month" | "year">("all");
  const [selectedDay, setSelectedDay] = useState(getBrazilDateKey());
  const [selectedMonth, setSelectedMonth] = useState(getBrazilDateKey().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(getBrazilDateKey().slice(0, 4));
  const [pageError, setPageError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [updatingNumber, setUpdatingNumber] = useState<string | null>(null);
  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const knownOrderNumbers = useRef<Set<string> | null>(null);

  const refreshOrders = useCallback(async () => {
    setPageError("");
    setIsRefreshing(true);
    try {
      const range = getOrderDateRange(dateMode, selectedDay, selectedMonth, selectedYear);
      if (dateMode !== "all" && !range) {
        setOrders([]);
        setPageError(
          dateMode === "day"
            ? "Escolha um dia válido para filtrar."
            : dateMode === "month"
              ? "Escolha um mês válido."
              : "Informe um ano válido.",
        );
        return;
      }
      const currentOrders = await listOrdersForAdminFn({
        data: { from: range?.from ?? null, to: range?.to ?? null },
      });
      if (knownOrderNumbers.current) {
        const newCount = currentOrders.filter(
          (order) => order.status === "novo" && !knownOrderNumbers.current?.has(order.number),
        ).length;
        if (newCount > 0) setNewOrdersCount((count) => count + newCount);
      }
      knownOrderNumbers.current = new Set(currentOrders.map((order) => order.number));
      setOrders(currentOrders);
      setLastUpdated(new Date());
    } catch (error) {
      console.error("Não foi possível carregar os pedidos.", error);
      setPageError("Não foi possível carregar os pedidos. Tente atualizar a lista.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [dateMode, selectedDay, selectedMonth, selectedYear]);

  useEffect(() => {
    void refreshOrders();
    const timer = window.setInterval(() => void refreshOrders(), 20_000);
    return () => window.clearInterval(timer);
  }, [refreshOrders]);

  const changeStatus = async (order: ManagedOrder, status: Exclude<OrderStatus, "novo">) => {
    if (status === "cancelado" && !window.confirm(`Cancelar o pedido ${order.number}?`)) return;
    setPageError("");
    setUpdatingNumber(order.number);
    try {
      const result = await updateOrderStatusFn({
        data: { orderNumber: order.number, status },
      });
      if (!result.ok) {
        setPageError(
          result.errorCode === "not_found"
            ? `O pedido ${order.number} não foi encontrado. Atualize a lista.`
            : "Essa mudança de situação não é permitida.",
        );
        return;
      }
      await refreshOrders();
    } catch (error) {
      console.error(`Não foi possível atualizar o pedido ${order.number}.`, error);
      setPageError("Não foi possível atualizar a situação do pedido. Tente novamente.");
    } finally {
      setUpdatingNumber(null);
    }
  };

  const filteredOrders = orders.filter((order) => {
    const matchesStatus = statusFilter === "todos" || order.status === statusFilter;
    const query = searchTerm.trim().toLocaleLowerCase("pt-BR");
    const matchesQuery =
      !query ||
      `${order.number} ${order.form.nome} ${order.form.telefone}`
        .toLocaleLowerCase("pt-BR")
        .includes(query);
    return matchesStatus && matchesQuery;
  });
  const newOrderCount = orders.filter((order) => order.status === "novo").length;

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <AdminNavigation active="orders" />

      <main id="pedidos" className="min-w-0 px-4 py-5 sm:px-7 sm:py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <header className="print:hidden mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Painel</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Pedidos</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Acompanhe os pedidos e atualize cada etapa.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-surface"
              >
                <Printer className="h-4 w-4" /> Imprimir
              </button>
              <button
                type="button"
                onClick={() => void refreshOrders()}
                disabled={isRefreshing}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
                Atualizar
              </button>
            </div>
          </header>

          <AdminMobileNavigation active="orders" />

          {newOrdersCount > 0 && (
            <div
              className="print:hidden mb-5 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft p-4 text-sm"
              role="status"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Bell className="h-5 w-5" />
                {newOrdersCount === 1
                  ? "Chegou um pedido novo."
                  : `Chegaram ${newOrdersCount} pedidos novos.`}
              </span>
              <button
                type="button"
                onClick={() => setNewOrdersCount(0)}
                className="rounded-md px-2 py-1 text-xs font-semibold hover:bg-white/40"
              >
                Entendi
              </button>
            </div>
          )}

          {pageError && (
            <p
              className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {pageError}
            </p>
          )}

          <section className="print:hidden mb-5 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {newOrderCount} {newOrderCount === 1 ? "pedido novo" : "pedidos novos"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {lastUpdated
                    ? `Atualizado às ${lastUpdated.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                    : "Atualizando pedidos..."}
                </p>
              </div>
              <div className="flex min-w-[240px] flex-1 gap-2 sm:max-w-xl">
                <label className="relative min-w-0 flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Buscar número ou cliente"
                    aria-label="Buscar pedido"
                    className={`${inputClass} pl-10`}
                  />
                </label>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as "todos" | OrderStatus)}
                  aria-label="Filtrar por situação"
                  className={`${inputClass} max-w-44`}
                >
                  <option value="todos">Todas as situações</option>
                  {Object.entries(orderStatusLabels).map(([status, label]) => (
                    <option key={status} value={status}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="block min-w-48">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                  Período dos pedidos
                </span>
                <select
                  value={dateMode}
                  onChange={(event) => {
                    knownOrderNumbers.current = null;
                    setDateMode(event.target.value as "all" | "day" | "month" | "year");
                  }}
                  aria-label="Filtrar pedidos por período"
                  className={inputClass}
                >
                  <option value="all">Mais recentes</option>
                  <option value="day">Dia específico</option>
                  <option value="month">Mês específico</option>
                  <option value="year">Ano inteiro</option>
                </select>
              </label>
              {dateMode === "day" && (
                <label className="block min-w-48">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Dia
                  </span>
                  <input
                    type="date"
                    value={selectedDay}
                    onChange={(event) => {
                      knownOrderNumbers.current = null;
                      setSelectedDay(event.target.value);
                    }}
                    aria-label="Escolher dia dos pedidos"
                    className={inputClass}
                  />
                </label>
              )}
              {dateMode === "month" && (
                <label className="block min-w-48">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Mês
                  </span>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(event) => {
                      knownOrderNumbers.current = null;
                      setSelectedMonth(event.target.value);
                    }}
                    aria-label="Escolher mês dos pedidos"
                    className={inputClass}
                  />
                </label>
              )}
              {dateMode === "year" && (
                <label className="block min-w-36">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    Ano
                  </span>
                  <input
                    type="number"
                    min="2000"
                    max="9999"
                    value={selectedYear}
                    onChange={(event) => {
                      knownOrderNumbers.current = null;
                      setSelectedYear(event.target.value);
                    }}
                    aria-label="Escolher ano dos pedidos"
                    className={inputClass}
                  />
                </label>
              )}
            </div>
          </section>

          {isLoading ? (
            <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
              Carregando pedidos...
            </p>
          ) : filteredOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
              {orders.length === 0
                ? "Ainda não há pedidos registrados."
                : "Nenhum pedido corresponde à busca ou situação."}
            </p>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => (
                <article
                  key={order.number}
                  className="break-inside-avoid rounded-xl border border-border bg-card p-4 sm:p-5"
                >
                  <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <p className="text-base font-bold">{order.number}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {new Date(order.createdAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <label className="print:hidden block min-w-44">
                      <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                        Situação
                      </span>
                      <select
                        value={order.status}
                        disabled={
                          updatingNumber === order.number ||
                          order.status === "entregue" ||
                          order.status === "cancelado"
                        }
                        onChange={(event) =>
                          void changeStatus(
                            order,
                            event.target.value as Exclude<OrderStatus, "novo">,
                          )
                        }
                        aria-label={`Situação do pedido ${order.number}`}
                        className={inputClass}
                      >
                        {Object.entries(orderStatusLabels).map(([status, label]) => (
                          <option
                            key={status}
                            value={status}
                            disabled={
                              status === "novo" ||
                              (status === "cancelado" && order.status === "entregue")
                            }
                          >
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="hidden print:inline rounded-full border border-border px-3 py-1 text-sm font-semibold">
                      {orderStatusLabels[order.status]}
                    </span>
                  </header>

                  <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr]">
                    <div>
                      <h2 className="text-sm font-bold">{order.form.nome}</h2>
                      <a
                        href={`tel:${order.form.telefone.replace(/[^\d+]/g, "")}`}
                        className="mt-1 inline-block text-sm text-primary underline underline-offset-2"
                      >
                        {order.form.telefone}
                      </a>
                      <p className="mt-2 text-sm leading-5">
                        <strong>
                          {order.deliveryMethod === "pickup" ? "Retirada na loja" : "Entrega"}
                        </strong>
                        {order.deliveryMethod === "delivery" && (
                          <>
                            <br />
                            {order.form.rua}, {order.form.numero}
                            <br />
                            {order.form.bairro}
                            {order.form.complemento ? ` · ${order.form.complemento}` : ""}
                          </>
                        )}
                      </p>
                      <p className="mt-3 text-sm">
                        Pagamento: <strong>{paymentLabels[order.payment]}</strong>
                      </p>
                      {order.payment === "dinheiro" && (
                        <div className="mt-2 rounded-lg bg-primary-soft p-3">
                          <p className="text-xs font-semibold uppercase tracking-wide">Troco</p>
                          <p className="mt-1 text-lg font-bold">
                            {order.cashChangeMode === "none"
                              ? "Não precisa"
                              : formatBRL((order.cashAmountCents ?? 0) / 100)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Itens do pedido
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {order.items.map((item, index) => (
                          <li
                            key={`${item.productId}-${index}`}
                            className="flex justify-between gap-3"
                          >
                            <span className="min-w-0">
                              {item.qty}x {item.name} ({item.unit})
                            </span>
                            <span className="shrink-0 font-medium">
                              {formatBRL(item.lineTotalCents / 100)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {order.discountCents > 0 && (
                        <p className="mt-2 text-sm text-muted-foreground">
                          Desconto{order.couponCode ? ` (${order.couponCode})` : ""}: -
                          {formatBRL(order.discountCents / 100)}
                        </p>
                      )}
                      <p className="mt-3 border-t border-border pt-2 text-right text-lg font-bold">
                        Total: {formatBRL(order.totalCents / 100)}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  required,
  type = "text",
  inputMode,
  placeholder,
  min,
  step,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  inputMode?: "decimal";
  placeholder?: string;
  min?: string;
  step?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</span>
      <input
        type={type}
        inputMode={inputMode}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        placeholder={placeholder}
        min={min}
        step={step}
        className={inputClass}
      />
    </label>
  );
}
