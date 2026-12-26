import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ImagePlus, Pencil, Plus, Save, Trash2, Upload, X } from "lucide-react";
import {
  deleteBannerFn,
  getStoreSettingsFn,
  listManagedBannersFn,
  listManagedCouponsFn,
  saveBannerFn,
  saveCouponFn,
  saveStoreSettingsFn,
  setCouponActiveFn,
} from "@/lib/api/store-management.functions";
import { changeAdminPinFn } from "@/lib/api/admin-auth.functions";
import { downloadDatabaseBackupFn, restoreDatabaseBackupFn } from "@/lib/api/admin-data.functions";
import {
  deleteAdminPushSubscriptionFn,
  getAdminPushPublicKeyFn,
  saveAdminPushSubscriptionFn,
} from "@/lib/api/admin-push.functions";
import { categoryTabs, formatBRL } from "@/lib/products";
import type {
  ManagedBanner,
  ManagedCoupon,
  CouponCategoryScope,
  OpeningHours,
  StoreDay,
  StoreSettings,
} from "@/lib/store-types";
import { storeDays } from "@/lib/store-types";
import { couponCategoryScopes } from "@/lib/store-types";
import { AdminMobileNavigation, AdminNavigation } from "./AdminNavigation";

const fieldClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft";
const bannerImageLimit = 3_145_728;
const databaseBackupLimit = 25 * 1024 * 1024;

const emptyBanner = {
  title: "",
  imageDataUrl: null,
  mobileImageDataUrl: null,
  destination: "/produtos",
  startsAt: "",
  endsAt: "",
  active: true,
};

function dateToIso(value: string, endOfDay = false): string | null {
  if (!value) return null;
  const parsed = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}`);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function isoToDate(value: string | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "";
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("pt-BR") : "Sem data";
}

function AdminPageFrame({
  active,
  title,
  description,
  children,
}: {
  active: "banners" | "settings";
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <AdminNavigation active={active} />
      <main className="min-w-0 px-4 py-5 sm:px-7 sm:py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <header className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Painel</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          </header>
          <AdminMobileNavigation active={active} />
          {children}
        </div>
      </main>
    </div>
  );
}

type BannerDraft = Omit<ManagedBanner, "id" | "startsAt" | "endsAt" | "imageDataUrl"> & {
  id?: string;
  imageDataUrl: string | null;
  startsAt: string;
  endsAt: string;
};

export function BannerManagementPage() {
  const [banners, setBanners] = useState<ManagedBanner[]>([]);
  const [draft, setDraft] = useState<BannerDraft>(emptyBanner);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshBanners = useCallback(async () => {
    setPageError("");
    try {
      setBanners(await listManagedBannersFn({ data: {} }));
    } catch (error) {
      console.error("Não foi possível carregar os banners.", error);
      setPageError(
        "Não foi possível carregar os banners. Atualize a página para tentar novamente.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBanners();
  }, [refreshBanners]);

  const updateDraft = <K extends keyof BannerDraft>(key: K, value: BannerDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFormError("");
    setNotice("");
  };

  const uploadImage = (
    event: ChangeEvent<HTMLInputElement>,
    imageField: "imageDataUrl" | "mobileImageDataUrl",
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > bannerImageLimit
    ) {
      setFormError("Cada imagem deve ser JPG, PNG ou WEBP de até 3 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setFormError("Não foi possível ler a imagem. Tente outro arquivo.");
    reader.onload = () => {
      if (typeof reader.result === "string") updateDraft(imageField, reader.result);
      else setFormError("Não foi possível ler a imagem. Tente outro arquivo.");
    };
    reader.readAsDataURL(file);
  };

  const resetDraft = () => {
    setDraft(emptyBanner);
    setFormError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.imageDataUrl) {
      setFormError("Escolha a imagem do banner para PC.");
      return;
    }
    if (!draft.mobileImageDataUrl) {
      setFormError("Escolha a imagem do banner para celular.");
      return;
    }
    const startsAt = dateToIso(draft.startsAt);
    const endsAt = dateToIso(draft.endsAt, true);
    if ((draft.startsAt && !startsAt) || (draft.endsAt && !endsAt)) {
      setFormError("Confira as datas de início e fim.");
      return;
    }

    setIsSaving(true);
    setFormError("");
    setNotice("");
    try {
      const result = await saveBannerFn({
        data: {
          banner: {
            ...(draft.id ? { id: draft.id } : {}),
            title: draft.title,
            imageDataUrl: draft.imageDataUrl,
            mobileImageDataUrl: draft.mobileImageDataUrl,
            destination: draft.destination,
            startsAt,
            endsAt,
            active: draft.active,
          },
        },
      });
      if (!result.ok) {
        setFormError(
          result.errorCode === "invalid_image"
            ? "As duas imagens precisam ser JPG, PNG ou WEBP válidas e ter até 3 MB cada."
            : result.errorCode === "not_found"
              ? "Esse banner não existe mais. Atualize a lista."
              : "Confira título, destino e período do banner.",
        );
        return;
      }
      setNotice(draft.id ? "Banner atualizado." : "Banner cadastrado.");
      resetDraft();
      await refreshBanners();
    } catch (error) {
      console.error("Não foi possível salvar o banner.", error);
      setFormError("Não foi possível salvar o banner. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  const editBanner = (banner: ManagedBanner) => {
    setDraft({
      id: banner.id,
      title: banner.title,
      imageDataUrl: banner.imageDataUrl,
      mobileImageDataUrl: banner.mobileImageDataUrl,
      destination: banner.destination,
      startsAt: isoToDate(banner.startsAt),
      endsAt: isoToDate(banner.endsAt),
      active: banner.active,
    });
    setFormError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeBanner = async (banner: ManagedBanner) => {
    if (!window.confirm(`Excluir o banner “${banner.title}”?`)) return;
    setPageError("");
    setNotice("");
    try {
      const result = await deleteBannerFn({ data: { id: banner.id } });
      if (!result.ok) {
        setPageError("Esse banner não existe mais. Atualize a lista.");
        return;
      }
      if (draft.id === banner.id) resetDraft();
      setNotice("Banner excluído.");
      await refreshBanners();
    } catch (error) {
      console.error("Não foi possível excluir o banner.", error);
      setPageError("Não foi possível excluir o banner. Tente novamente.");
    }
  };

  return (
    <AdminPageFrame
      active="banners"
      title="Banners e cupons"
      description="Destaque campanhas da loja e configure descontos."
    >
      <div className="mb-5 flex gap-2 border-b border-border">
        <Link
          to="/painel"
          search={{ view: "banners" }}
          aria-current="page"
          className="border-b-2 border-primary px-4 py-3 text-sm font-semibold text-primary"
        >
          Banners
        </Link>
        <Link
          to="/painel"
          search={{ view: "coupons" }}
          className="border-b-2 border-transparent px-4 py-3 text-sm font-semibold text-muted-foreground hover:text-primary"
        >
          Cupons
        </Link>
      </div>

      {pageError && (
        <p
          className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {pageError}
        </p>
      )}
      {notice && (
        <p
          className="mb-4 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm text-accent-foreground"
          role="status"
        >
          {notice}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{draft.id ? "Editar banner" : "Novo banner"}</h2>
          {draft.id && (
            <button
              type="button"
              onClick={resetDraft}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-surface"
            >
              <X className="h-4 w-4" /> Cancelar
            </button>
          )}
        </div>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Título</span>
            <input
              value={draft.title}
              onChange={(event) => updateDraft("title", event.target.value)}
              required
              maxLength={120}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Destino (caminho da loja ou URL HTTPS)
            </span>
            <input
              value={draft.destination}
              onChange={(event) => updateDraft("destination", event.target.value)}
              required
              maxLength={500}
              placeholder="/produtos"
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Data de início (opcional)
            </span>
            <input
              type="date"
              value={draft.startsAt}
              onChange={(event) => updateDraft("startsAt", event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Data de fim (opcional)
            </span>
            <input
              type="date"
              value={draft.endsAt}
              onChange={(event) => updateDraft("endsAt", event.target.value)}
              className={fieldClass}
            />
          </label>
          <div className="sm:col-span-2">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Imagens JPG, PNG ou WEBP (até 3 MB cada)
            </span>
            <p className="mb-3 text-xs text-muted-foreground">
              Recomendado: PC 1920 × 640 px (proporção 3:1) e celular 1200 × 675 px (16:9).
              Aparelhos menores usam automaticamente a versão para celular.
            </p>
            {draft.id && !draft.mobileImageDataUrl && (
              <p className="mb-3 text-xs text-muted-foreground">
                Este banner antigo ainda não tem uma imagem própria para celular. Envie uma para
                atualizar o banner.
              </p>
            )}
            <div className="grid gap-4 rounded-lg border border-dashed border-input bg-background p-4 sm:grid-cols-2">
              {(
                [
                  {
                    field: "imageDataUrl",
                    title: "Banner para PC",
                    hint: "1920 × 640 px · 3:1",
                    label: "Imagem do banner para PC",
                    image: draft.imageDataUrl,
                  },
                  {
                    field: "mobileImageDataUrl",
                    title: "Banner para celular",
                    hint: "1200 × 675 px · 16:9",
                    label: "Imagem do banner para celular",
                    image: draft.mobileImageDataUrl,
                  },
                ] as const
              ).map(({ field, title, hint, label, image }) => (
                <div key={field} className="min-w-0">
                  <p className="mb-1 text-sm font-semibold">{title}</p>
                  <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
                  {image ? (
                    <img
                      src={image}
                      alt={`Prévia do ${title.toLowerCase()}`}
                      className={`w-full rounded-lg object-cover ${field === "imageDataUrl" ? "aspect-[3/1]" : "aspect-[16/9]"}`}
                    />
                  ) : (
                    <div
                      className={`grid w-full place-items-center rounded-lg bg-surface text-muted-foreground ${field === "imageDataUrl" ? "aspect-[3/1]" : "aspect-[16/9]"}`}
                    >
                      <ImagePlus className="h-7 w-7" />
                    </div>
                  )}
                  <label className="mt-3 inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-accent-foreground">
                    <Upload className="h-4 w-4" /> Escolher imagem
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label={label}
                      onChange={(event) => uploadImage(event, field)}
                      className="sr-only"
                    />
                  </label>
                  {image && (
                    <button
                      type="button"
                      onClick={() => updateDraft(field, null)}
                      className="ml-3 text-sm text-destructive underline"
                    >
                      Remover imagem
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(event) => updateDraft("active", event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Banner ativo
          </label>
          {formError && (
            <p
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-2"
              role="alert"
            >
              {formError}
            </p>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60 sm:col-span-2 sm:justify-self-start"
          >
            {draft.id ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {isSaving ? "Salvando..." : draft.id ? "Salvar alterações" : "Cadastrar banner"}
          </button>
        </form>
      </section>

      <section className="mt-7">
        <h2 className="mb-3 text-xl font-semibold">Banners cadastrados</h2>
        {isLoading ? (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            Carregando banners...
          </p>
        ) : banners.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            Ainda não há banners cadastrados.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {banners.map((banner) => (
              <article
                key={banner.id}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <img
                  src={banner.imageDataUrl}
                  alt={banner.title}
                  className="h-40 w-full object-cover"
                />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold">{banner.title}</h3>
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${banner.active ? "bg-primary-soft text-accent-foreground" : "bg-surface text-muted-foreground"}`}
                    >
                      {banner.active ? "Ativo" : "Pausado"}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-xs text-muted-foreground">
                    {banner.destination}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dateLabel(banner.startsAt)} – {dateLabel(banner.endsAt)}
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => editBanner(banner)}
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-primary px-3 text-xs font-semibold text-primary"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeBanner(banner)}
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-destructive px-3 text-xs font-semibold text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Excluir
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </AdminPageFrame>
  );
}

type CouponDraft = {
  code: string;
  categoryScope: CouponCategoryScope;
  discountType: "percent" | "fixed";
  discountValue: string;
  minimumOrder: string;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  active: boolean;
};

const emptyCoupon: CouponDraft = {
  code: "",
  categoryScope: "all",
  discountType: "percent",
  discountValue: "",
  minimumOrder: "0",
  startsAt: "",
  endsAt: "",
  usageLimit: "",
  active: true,
};

export function CouponManagementPage() {
  const [coupons, setCoupons] = useState<ManagedCoupon[]>([]);
  const [draft, setDraft] = useState<CouponDraft>(emptyCoupon);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshCoupons = useCallback(async () => {
    setPageError("");
    try {
      setCoupons(await listManagedCouponsFn({ data: {} }));
    } catch (error) {
      console.error("Não foi possível carregar os cupons.", error);
      setPageError("Não foi possível carregar os cupons. Atualize a página para tentar novamente.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCoupons();
  }, [refreshCoupons]);

  const updateDraft = <K extends keyof CouponDraft>(key: K, value: CouponDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFormError("");
    setNotice("");
  };

  const resetDraft = () => {
    setDraft(emptyCoupon);
    setEditingCode(null);
    setFormError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const startsAt = dateToIso(draft.startsAt);
    const endsAt = dateToIso(draft.endsAt, true);
    const usageLimit = draft.usageLimit === "" ? null : Number(draft.usageLimit);
    if ((draft.startsAt && !startsAt) || (draft.endsAt && !endsAt) || Number.isNaN(usageLimit)) {
      setFormError("Confira o período de validade e o limite de usos.");
      return;
    }
    setIsSaving(true);
    setFormError("");
    setNotice("");
    try {
      const result = await saveCouponFn({
        data: {
          coupon: {
            code: draft.code,
            categoryScope: draft.categoryScope,
            discountType: draft.discountType,
            discountValue: draft.discountValue,
            minimumOrder: draft.minimumOrder,
            startsAt,
            endsAt,
            usageLimit,
            active: draft.active,
          },
        },
      });
      if (!result.ok) {
        setFormError(
          result.errorCode === "not_found"
            ? "Esse cupom não existe mais. Atualize a lista."
            : "Confira o código, desconto, pedido mínimo, período e limite de usos.",
        );
        return;
      }
      setNotice(editingCode ? "Cupom atualizado." : "Cupom cadastrado.");
      resetDraft();
      await refreshCoupons();
    } catch (error) {
      console.error("Não foi possível salvar o cupom.", error);
      setFormError("Não foi possível salvar o cupom. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  const editCoupon = (coupon: ManagedCoupon) => {
    setEditingCode(coupon.code);
    setDraft({
      code: coupon.code,
      categoryScope: coupon.categoryScope,
      discountType: coupon.discountType,
      discountValue:
        coupon.discountType === "percent"
          ? String(coupon.discountValue)
          : (coupon.discountValue / 100).toFixed(2),
      minimumOrder: (coupon.minimumOrderCents / 100).toFixed(2),
      startsAt: isoToDate(coupon.startsAt),
      endsAt: isoToDate(coupon.endsAt),
      usageLimit: coupon.usageLimit === null ? "" : String(coupon.usageLimit),
      active: coupon.active,
    });
    setFormError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleCoupon = async (coupon: ManagedCoupon) => {
    setPageError("");
    setNotice("");
    try {
      const result = await setCouponActiveFn({
        data: { code: coupon.code, active: !coupon.active },
      });
      if (!result.ok) {
        setPageError("Esse cupom não existe mais. Atualize a lista.");
        return;
      }
      setNotice(coupon.active ? "Cupom desativado." : "Cupom ativado.");
      await refreshCoupons();
    } catch (error) {
      console.error(`Não foi possível alterar o cupom ${coupon.code}.`, error);
      setPageError("Não foi possível alterar o cupom. Tente novamente.");
    }
  };

  return (
    <AdminPageFrame
      active="banners"
      title="Banners e cupons"
      description="Configure descontos e acompanhe o uso dos cupons."
    >
      <div className="mb-5 flex gap-2 border-b border-border">
        <Link
          to="/painel"
          search={{ view: "banners" }}
          className="border-b-2 border-transparent px-4 py-3 text-sm font-semibold text-muted-foreground hover:text-primary"
        >
          Banners
        </Link>
        <Link
          to="/painel"
          search={{ view: "coupons" }}
          aria-current="page"
          className="border-b-2 border-primary px-4 py-3 text-sm font-semibold text-primary"
        >
          Cupons
        </Link>
      </div>
      {pageError && (
        <p
          className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {pageError}
        </p>
      )}
      {notice && (
        <p
          className="mb-4 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm text-accent-foreground"
          role="status"
        >
          {notice}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {editingCode ? `Editar cupom ${editingCode}` : "Novo cupom"}
          </h2>
          {editingCode && (
            <button
              type="button"
              onClick={resetDraft}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-surface"
            >
              <X className="h-4 w-4" /> Cancelar
            </button>
          )}
        </div>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Código</span>
            <input
              value={draft.code}
              onChange={(event) => updateDraft("code", event.target.value.toUpperCase())}
              required
              minLength={3}
              maxLength={40}
              disabled={Boolean(editingCode)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Produtos válidos
            </span>
            <select
              value={draft.categoryScope}
              onChange={(event) => {
                const scope = couponCategoryScopes.find(
                  (categoryScope) => categoryScope === event.target.value,
                );
                if (scope) updateDraft("categoryScope", scope);
              }}
              className={fieldClass}
            >
              <option value="all">Todo o site</option>
              {categoryTabs
                .filter((category) => category.id !== "ofertas")
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    Somente {category.name.toLocaleLowerCase("pt-BR")}
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Tipo de desconto
            </span>
            <select
              value={draft.discountType}
              onChange={(event) =>
                updateDraft("discountType", event.target.value as CouponDraft["discountType"])
              }
              className={fieldClass}
            >
              <option value="percent">Porcentagem (%)</option>
              <option value="fixed">Valor em reais (R$)</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              {draft.discountType === "percent" ? "Desconto (%)" : "Desconto (R$)"}
            </span>
            <input
              type="number"
              min={draft.discountType === "percent" ? "1" : "0.01"}
              max={draft.discountType === "percent" ? "100" : undefined}
              step={draft.discountType === "percent" ? "1" : "0.01"}
              inputMode="decimal"
              value={draft.discountValue}
              onChange={(event) => updateDraft("discountValue", event.target.value)}
              required
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Pedido mínimo (R$)
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={draft.minimumOrder}
              onChange={(event) => updateDraft("minimumOrder", event.target.value)}
              required
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Início da validade (opcional)
            </span>
            <input
              type="date"
              value={draft.startsAt}
              onChange={(event) => updateDraft("startsAt", event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Fim da validade (opcional)
            </span>
            <input
              type="date"
              value={draft.endsAt}
              onChange={(event) => updateDraft("endsAt", event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Limite de usos (opcional)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={draft.usageLimit}
              onChange={(event) => updateDraft("usageLimit", event.target.value)}
              placeholder="Sem limite"
              className={fieldClass}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(event) => updateDraft("active", event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Cupom ativo
          </label>
          {formError && (
            <p
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-2 lg:col-span-3"
              role="alert"
            >
              {formError}
            </p>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60 sm:col-span-2 lg:col-span-3 lg:justify-self-start"
          >
            {editingCode ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {isSaving ? "Salvando..." : editingCode ? "Salvar alterações" : "Cadastrar cupom"}
          </button>
        </form>
      </section>

      <section className="mt-7">
        <h2 className="mb-3 text-xl font-semibold">Cupons cadastrados</h2>
        {isLoading ? (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            Carregando cupons...
          </p>
        ) : coupons.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            Ainda não há cupons cadastrados.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-surface text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Desconto</th>
                  <th className="px-4 py-3">Mínimo</th>
                  <th className="px-4 py-3">Validade</th>
                  <th className="px-4 py-3">Usos</th>
                  <th className="px-4 py-3">Ativo</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {coupons.map((coupon) => (
                  <tr key={coupon.code}>
                    <td className="px-4 py-3 font-bold">{coupon.code}</td>
                    <td className="px-4 py-3">
                      {coupon.discountType === "percent"
                        ? `${coupon.discountValue}%`
                        : formatBRL(coupon.discountValue / 100)}
                    </td>
                    <td className="px-4 py-3">{formatBRL(coupon.minimumOrderCents / 100)}</td>
                    <td className="px-4 py-3">
                      {dateLabel(coupon.startsAt)} – {dateLabel(coupon.endsAt)}
                    </td>
                    <td className="px-4 py-3">
                      {coupon.usageCount}
                      {coupon.usageLimit === null ? " / ∞" : ` / ${coupon.usageLimit}`}
                    </td>
                    <td className="px-4 py-3">{coupon.active ? "Sim" : "Não"}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => editCoupon(coupon)}
                          className="rounded-md border border-primary px-3 py-1.5 text-xs font-semibold text-primary"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleCoupon(coupon)}
                          className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold"
                        >
                          {coupon.active ? "Desativar" : "Ativar"}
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
    </AdminPageFrame>
  );
}

const dayLabels: Record<StoreDay, string> = {
  segunda: "Segunda-feira",
  terca: "Terça-feira",
  quarta: "Quarta-feira",
  quinta: "Quinta-feira",
  sexta: "Sexta-feira",
  sabado: "Sábado",
  domingo: "Domingo",
};

const initialHours = Object.fromEntries(
  storeDays.map((day) => [day, { open: false, opensAt: "09:00", closesAt: "18:00" }]),
) as OpeningHours;

export function StoreSettingsPage() {
  const [settings, setSettings] = useState<StoreSettings>({
    phone: "",
    hours: initialHours,
    hoursConfigured: false,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getStoreSettingsFn()
      .then((loadedSettings) => {
        if (active) setSettings(loadedSettings);
      })
      .catch((error) => {
        console.error("Não foi possível carregar as configurações da loja.", error);
        if (active)
          setPageError("Não foi possível carregar as configurações. Tente atualizar a página.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateHours = (
    day: StoreDay,
    key: keyof OpeningHours[StoreDay],
    value: string | boolean,
  ) => {
    setSettings((current) => ({
      ...current,
      hours: { ...current.hours, [day]: { ...current.hours[day], [key]: value } },
    }));
    setPageError("");
    setNotice("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setPageError("");
    setNotice("");
    try {
      const result = await saveStoreSettingsFn({
        data: {
          settings: { phone: settings.phone, hours: settings.hours },
        },
      });
      if (!result.ok) {
        setPageError(
          result.errorCode === "invalid_phone"
            ? "Informe um telefone com DDD válido, incluindo o código do país se necessário."
            : "Confira os horários. A abertura deve ser anterior ao fechamento.",
        );
        return;
      }
      setSettings(result.settings);
      setNotice("Configurações salvas.");
    } catch (error) {
      console.error("Não foi possível salvar as configurações da loja.", error);
      setPageError("Não foi possível salvar as configurações. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminPageFrame
      active="settings"
      title="Configurações"
      description="Informe o WhatsApp e os horários de atendimento."
    >
      {pageError && (
        <p
          className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {pageError}
        </p>
      )}
      {notice && (
        <p
          className="mb-4 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm text-accent-foreground"
          role="status"
        >
          {notice}
        </p>
      )}
      {isLoading ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          Carregando configurações...
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="text-lg font-semibold">Contato</h2>
            <label className="mt-4 block max-w-xl">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                WhatsApp da loja
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={settings.phone}
                onChange={(event) => {
                  setSettings((current) => ({ ...current, phone: event.target.value }));
                  setPageError("");
                  setNotice("");
                }}
                placeholder="+55 (11) 99999-9999"
                className={fieldClass}
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                Esse número será usado no link de envio do pedido pelo WhatsApp.
              </span>
            </label>
          </section>

          <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="text-lg font-semibold">Horários de atendimento</h2>
            <div className="mt-4 space-y-3">
              {storeDays.map((day) => {
                const hours = settings.hours[day];
                return (
                  <div
                    key={day}
                    className="grid items-center gap-3 rounded-lg bg-background p-3 sm:grid-cols-[180px_120px_1fr_1fr]"
                  >
                    <span className="text-sm font-semibold">{dayLabels[day]}</span>
                    <label className="inline-flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={hours.open}
                        onChange={(event) => updateHours(day, "open", event.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      Aberto
                    </label>
                    <label className="block">
                      <span className="sr-only">Abre às {dayLabels[day]}</span>
                      <input
                        type="time"
                        value={hours.opensAt}
                        disabled={!hours.open}
                        onChange={(event) => updateHours(day, "opensAt", event.target.value)}
                        className={`${fieldClass} disabled:opacity-50`}
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">Fecha às {dayLabels[day]}</span>
                      <input
                        type="time"
                        value={hours.closesAt}
                        disabled={!hours.open}
                        onChange={(event) => updateHours(day, "closesAt", event.target.value)}
                        className={`${fieldClass} disabled:opacity-50`}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </section>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Check className="h-4 w-4" /> {isSaving ? "Salvando..." : "Salvar configurações"}
          </button>
        </form>
      )}
      <AdminPushSettings />
      <DatabaseBackup />
      {!isLoading && <AdminPinSettings />}
    </AdminPageFrame>
  );
}

function vapidPublicKeyBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function AdminPushSettings() {
  const [supported, setSupported] = useState(false);
  const [supportMessage, setSupportMessage] = useState("");
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const hasPushApis =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const canPush = window.isSecureContext && hasPushApis;
    setSupported(canPush);
    setSupportMessage(
      !window.isSecureContext
        ? "Notificações push exigem HTTPS ou localhost. Neste computador, abra o painel por http://127.0.0.1:8080."
        : !hasPushApis
          ? "Este navegador não oferece notificações push."
          : "",
    );
    if (!canPush) return;

    let active = true;
    void navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.pushManager.getSubscription() ?? null)
      .then((currentSubscription) => {
        if (active) setSubscription(currentSubscription);
      })
      .catch((loadError) => {
        console.error("Não foi possível verificar a assinatura de notificações.", loadError);
        if (active) setError("Não foi possível verificar as notificações neste dispositivo.");
      });
    return () => {
      active = false;
    };
  }, []);

  const enableNotifications = async () => {
    setIsWorking(true);
    setError("");
    setNotice("");
    try {
      const permissionRequest =
        Notification.permission === "granted"
          ? Promise.resolve<NotificationPermission>("granted")
          : Notification.requestPermission();
      const permission = await permissionRequest;
      if (permission !== "granted") {
        setError(
          permission === "denied"
            ? "Notificações bloqueadas pelo navegador. Libere a permissão nas configurações do site."
            : "Permita notificações para ativar os avisos de pedidos.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.register("/push-sw.js");
      const publicKey = await getAdminPushPublicKeyFn({ data: {} });
      const currentSubscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidPublicKeyBytes(publicKey),
        }));
      const saved = currentSubscription.toJSON();
      if (!saved.endpoint || !saved.keys?.auth || !saved.keys.p256dh) {
        throw new Error("O navegador retornou uma assinatura de notificações incompleta.");
      }
      await saveAdminPushSubscriptionFn({
        data: {
          endpoint: saved.endpoint,
          keys: { auth: saved.keys.auth, p256dh: saved.keys.p256dh },
        },
      });
      setSubscription(currentSubscription);
      setNotice("Avisos de novos pedidos ativados neste dispositivo.");
    } catch (enableError) {
      console.error("Não foi possível ativar as notificações de pedidos.", enableError);
      setError("Não foi possível ativar os avisos. Confira a conexão e tente novamente.");
    } finally {
      setIsWorking(false);
    }
  };

  const disableNotifications = async () => {
    setIsWorking(true);
    setError("");
    setNotice("");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const currentSubscription =
        subscription ?? (await registration?.pushManager.getSubscription());
      if (currentSubscription) {
        await deleteAdminPushSubscriptionFn({
          data: { endpoint: currentSubscription.endpoint },
        });
        await currentSubscription.unsubscribe();
      }
      setSubscription(null);
      setNotice("Avisos desativados neste dispositivo.");
    } catch (disableError) {
      console.error("Não foi possível desativar as notificações de pedidos.", disableError);
      setError("Não foi possível desativar os avisos. Tente novamente.");
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <section className="mt-5 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Avisos de novos pedidos</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Ative notificações gratuitas neste navegador para receber avisos mesmo quando o painel não
        estiver aberto. Requer HTTPS (ou localhost) e permissão do navegador.
      </p>
      {!supported && (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {supportMessage}
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 text-sm text-primary" role="status">
          {notice}
        </p>
      )}
      {supported && (
        <button
          type="button"
          onClick={() => void (subscription ? disableNotifications() : enableNotifications())}
          disabled={isWorking}
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {isWorking
            ? "Atualizando..."
            : subscription
              ? "Desativar avisos neste dispositivo"
              : "Ativar avisos neste dispositivo"}
        </button>
      )}
    </section>
  );
}

function DatabaseBackup() {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const downloadBackup = async () => {
    setIsDownloading(true);
    setError("");
    setNotice("");
    try {
      const backup = await downloadDatabaseBackupFn({ data: {} });
      const binary = atob(backup.contentBase64);
      const buffer = new ArrayBuffer(binary.length);
      const bytes = new Uint8Array(buffer);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.sqlite3" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = backup.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setNotice("Backup baixado. Guarde o arquivo em um local seguro.");
    } catch (downloadError) {
      console.error("Não foi possível gerar o backup do banco.", downloadError);
      setError("Não foi possível baixar o backup. Tente novamente.");
    } finally {
      setIsDownloading(false);
    }
  };

  const selectRestoreFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setError("");
    setNotice("");
    if (file && (!file.name.toLowerCase().endsWith(".sqlite") || file.size > databaseBackupLimit)) {
      setRestoreFile(null);
      event.target.value = "";
      setError("Escolha um arquivo .sqlite válido de até 25 MB.");
      return;
    }
    setRestoreFile(file);
  };

  const restoreBackup = async () => {
    if (!restoreFile) return;
    if (
      !window.confirm(
        "Restaurar este backup substituirá todos os dados atuais do sistema. Deseja continuar?",
      )
    ) {
      return;
    }

    setIsRestoring(true);
    setError("");
    setNotice("");
    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () =>
          reject(reader.error ?? new Error("Não foi possível ler o arquivo de backup."));
        reader.onload = () => {
          if (typeof reader.result !== "string") {
            reject(new Error("O arquivo de backup não pôde ser lido."));
            return;
          }
          const separator = reader.result.indexOf(",");
          if (separator < 0) {
            reject(new Error("O arquivo de backup tem um formato inválido."));
            return;
          }
          resolve(reader.result.slice(separator + 1));
        };
        reader.readAsDataURL(restoreFile);
      });
      const result = await restoreDatabaseBackupFn({ data: { contentBase64 } });
      if (!result.ok) {
        setError("O arquivo não é um backup do sistema válido ou está danificado.");
        return;
      }
      setRestoreFile(null);
      setNotice("Banco restaurado. Os dados agora correspondem ao backup selecionado.");
    } catch (restoreError) {
      console.error("Não foi possível restaurar o banco de dados.", restoreError);
      setError(
        "A restauração não foi concluída. Confira se o painel continua acessível antes de tentar novamente.",
      );
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <section className="mt-5 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Backup do sistema</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Baixe uma cópia do banco de dados. O arquivo contém dados pessoais de clientes; guarde-o em
        local protegido. Restaurar um backup substitui todos os dados atuais. As chaves de
        assinatura push do servidor devem ser preservadas à parte.
      </p>
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 text-sm text-primary" role="status">
          {notice}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void downloadBackup()}
          disabled={isDownloading}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {isDownloading ? "Gerando backup..." : "Baixar backup do banco"}
        </button>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-border px-4 text-sm font-semibold hover:bg-surface">
          Selecionar backup (.sqlite)
          <input
            type="file"
            accept=".sqlite,application/vnd.sqlite3,application/x-sqlite3"
            aria-label="Arquivo de backup do banco"
            onChange={selectRestoreFile}
            className="sr-only"
          />
        </label>
        {restoreFile && (
          <>
            <span className="max-w-full truncate text-xs text-muted-foreground">
              {restoreFile.name}
            </span>
            <button
              type="button"
              onClick={() => void restoreBackup()}
              disabled={isRestoring}
              className="inline-flex h-11 items-center rounded-lg border border-destructive px-4 text-sm font-semibold text-destructive disabled:opacity-60"
            >
              {isRestoring ? "Restaurando..." : "Restaurar banco"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function AdminPinSettings() {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) {
      setError("Informe seis números no PIN atual e no novo PIN.");
      return;
    }

    setIsSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await changeAdminPinFn({ data: { currentPin, newPin } });
      if (!result.ok) {
        setError("O PIN atual não confere. Confira e tente novamente.");
        return;
      }
      setCurrentPin("");
      setNewPin("");
      setNotice("PIN atualizado. Use o novo PIN na próxima vez que entrar.");
    } catch (saveError) {
      console.error("Não foi possível atualizar o PIN do painel.", saveError);
      setError("Não foi possível atualizar o PIN. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  const updatePin = (setter: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
    setter(event.target.value.replace(/\D/g, "").slice(0, 6));
    setError("");
    setNotice("");
  };

  return (
    <form
      onSubmit={submit}
      className="mt-5 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div>
        <h2 className="text-lg font-semibold">PIN de acesso</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Troque o PIN e compartilhe o novo somente com quem administra a loja.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">PIN atual</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={currentPin}
            onChange={updatePin(setCurrentPin)}
            className={fieldClass}
            required
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">Novo PIN</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={newPin}
            onChange={updatePin(setNewPin)}
            className={fieldClass}
            required
          />
        </label>
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-sm text-primary" role="status">
          {notice}
        </p>
      )}
      <button
        type="submit"
        disabled={isSaving || currentPin.length !== 6 || newPin.length !== 6}
        className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        <Save className="h-4 w-4" />
        {isSaving ? "Atualizando..." : "Alterar PIN"}
      </button>
    </form>
  );
}
