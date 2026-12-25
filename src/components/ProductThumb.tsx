import type { Product } from "@/lib/products";
import { Image } from "lucide-react";

export function ProductThumb({
  product,
  size = "md",
}: {
  product: Product;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const sizes = {
    sm: "h-16 w-16 text-3xl",
    md: "h-40 w-full sm:h-44",
    lg: "h-40 w-full",
    xl: "h-72 w-full",
  };
  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-xl bg-card text-muted-foreground ${sizes[size]}`}
    >
      {product.imageUrl ? (
        <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2 text-xs">
          <Image className="h-8 w-8" aria-hidden="true" />
          <span>Foto indisponível</span>
        </div>
      )}
    </div>
  );
}
