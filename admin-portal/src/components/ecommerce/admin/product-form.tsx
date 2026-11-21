"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImageUploader } from "../shared/image-uploader";
import { api } from "@/lib/client-api";
import type { Category, Product } from "@/types";

// Product API responses carry lowStockThreshold; it is not on the shared Product type yet.
type ProductWithStockMeta = Product & { lowStockThreshold?: number };

// Editable variant row (priceDelta is edited in ₹, stored/transmitted in paise)
type VariantRow = {
  id?: string; // existing variant id — undefined creates a new row
  label: string;
  sku: string;
  priceDelta: string;
  stock: string;
  active: boolean;
};

export function ProductForm({
  product,
  categories,
  onDone,
  onCancel,
}: {
  product: Product | null;
  categories: Category[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price / 100) : "",
    mrp: product ? String(product.mrp / 100) : "",
    stock: product ? String(product.stock) : "0",
    lowStockThreshold: String((product as ProductWithStockMeta | null)?.lowStockThreshold ?? 5),
    sku: product?.sku ?? "",
    categoryId: product?.category.id ?? categories[0]?.id ?? "",
    images: product?.images ?? [] as string[],
    tags: (product?.tags ?? []).join(", "),
    brand: product?.brand ?? "",
    warranty: product?.warranty ?? "",
    highlights: (product?.highlights ?? []).join("\n"),
    featured: product?.featured ?? false,
    status: product?.status ?? "ACTIVE",
  });
  // Specs: array of {key, value} pairs for easy editing
  const [specs, setSpecs] = useState<{ key: string; value: string }[]>(() => {
    const obj = product?.specifications ?? {};
    return Object.entries(obj).map(([key, value]) => ({ key, value: String(value) }));
  });

  // ---- Variants (size / color / storage…) ----
  const [variantGroup, setVariantGroup] = useState(
    product?.variants?.find((v) => v.groupName)?.groupName ?? ""
  );
  const [variantRows, setVariantRows] = useState<VariantRow[]>(() =>
    (product?.variants ?? []).map((v) => ({
      id: v.id,
      label: v.label,
      sku: v.sku ?? "",
      priceDelta: String(v.priceDelta / 100),
      stock: String(v.stock),
      active: v.active,
    }))
  );
  const activeVariantStock = variantRows
    .filter((r) => r.active)
    .reduce((s, r) => s + (Math.max(0, Math.round(Number(r.stock) || 0))), 0);
  const hasActiveVariants = variantRows.some((r) => r.active);

  function updateVariantRow(index: number, patch: Partial<VariantRow>) {
    setVariantRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function moveVariantRow(index: number, dir: -1 | 1) {
    setVariantRows((rows) => {
      const next = [...rows];
      const target = index + dir;
      if (target < 0 || target >= next.length) return rows;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.categoryId) {
      toast.error("Create a category first");
      return;
    }
    setBusy(true);
    try {
      if (variantRows.some((r) => !r.label.trim())) {
        toast.error("Every variant needs a label");
        setBusy(false);
        return;
      }
      const specsObj: Record<string, string> = {};
      specs.forEach((s) => { if (s.key.trim()) specsObj[s.key.trim()] = s.value.trim(); });
      const payload = {
        name: form.name,
        description: form.description,
        price: Math.round(Number(form.price) * 100),
        mrp: Math.round(Number(form.mrp || form.price) * 100),
        stock: Number(form.stock) || 0,
        lowStockThreshold:
          form.lowStockThreshold.trim() === ""
            ? 5
            : Math.max(0, Math.round(Number(form.lowStockThreshold)) || 0),
        sku: form.sku || undefined,
        categoryId: form.categoryId,
        images: form.images,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
        brand: form.brand || undefined,
        warranty: form.warranty || undefined,
        highlights: form.highlights.split("\n").map((h) => h.trim()).filter(Boolean),
        specifications: specsObj,
        featured: form.featured,
        status: form.status,
        // Full variant set — the server upserts by id, deletes missing rows,
        // and recomputes product.stock as the sum of ACTIVE variant stocks.
        variants: variantRows.map((r, i) => ({
          ...(r.id ? { id: r.id } : {}),
          label: r.label.trim(),
          groupName: variantGroup.trim() || null,
          sku: r.sku.trim() || null,
          priceDelta: Math.round(Number(r.priceDelta || 0) * 100),
          stock: Math.max(0, Math.round(Number(r.stock) || 0)),
          active: r.active,
          position: i,
        })),
      };
      if (product) {
        await api(`/admin/products/${product.id}`, { method: "PUT", body: JSON.stringify(payload) });
        toast.success("Product updated");
      } else {
        await api("/admin/products", { method: "POST", body: JSON.stringify(payload) });
        toast.success("Product created");
      }
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save product");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="p-name">Product name</Label>
        <Input id="p-name" required minLength={3} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. SonicWave Pro Headphones" />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="p-desc">Description</Label>
        <Textarea id="p-desc" required rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Full product description customers will see…" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-price">Selling price (₹)</Label>
        <Input id="p-price" required type="number" min="1" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="2999" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-mrp">MRP (₹)</Label>
        <Input id="p-mrp" type="number" min="1" step="0.01" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} placeholder="4999" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-stock">Stock quantity</Label>
        <Input
          id="p-stock"
          required
          type="number"
          min="0"
          value={hasActiveVariants ? String(activeVariantStock) : form.stock}
          onChange={(e) => setForm({ ...form, stock: e.target.value })}
          disabled={hasActiveVariants}
        />
        {hasActiveVariants && (
          <p className="text-xs text-muted-foreground">
            Auto-computed as the sum of active variant stocks.
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-sku">SKU (optional)</Label>
        <Input id="p-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="Auto-generated if empty" />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="p-low-stock">Low-stock alert threshold</Label>
        <Input
          id="p-low-stock"
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          value={form.lowStockThreshold}
          onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          Show low-stock warnings when quantity drops to or below this number.
        </p>
      </div>

      {/* Variants (size / color / storage…) */}
      <div className="space-y-2 rounded-lg border p-3 sm:col-span-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-48 flex-1 space-y-1.5">
            <Label htmlFor="p-variant-group">Variants — group name (optional)</Label>
            <Input
              id="p-variant-group"
              value={variantGroup}
              onChange={(e) => setVariantGroup(e.target.value)}
              placeholder="e.g. Size, Color, Storage"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVariantRows((rows) => [...rows, { label: "", sku: "", priceDelta: "", stock: "0", active: true }])}
          >
            + Add variant
          </Button>
        </div>
        {variantRows.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No variants — the product sells as a single unit with the stock quantity above. Add rows
            for sizes, colors or storage tiers with their own stock and price delta.
          </p>
        ) : (
          <div className="space-y-2">
            {variantRows.map((row, i) => (
              <div key={row.id ?? `new-${i}`} className="flex flex-wrap items-center gap-1.5 rounded-md border bg-muted/20 p-2">
                <Input
                  className="h-8 min-w-24 flex-1"
                  placeholder="Label (e.g. XL, Black, 128 GB)"
                  value={row.label}
                  onChange={(e) => updateVariantRow(i, { label: e.target.value })}
                  aria-label={`Variant ${i + 1} label`}
                />
                <Input
                  className="h-8 min-w-20 flex-1"
                  placeholder="SKU (optional)"
                  value={row.sku}
                  onChange={(e) => updateVariantRow(i, { sku: e.target.value })}
                  aria-label={`Variant ${i + 1} SKU`}
                />
                <Input
                  className="h-8 w-24"
                  type="number"
                  step="0.01"
                  placeholder="± ₹0"
                  value={row.priceDelta}
                  onChange={(e) => updateVariantRow(i, { priceDelta: e.target.value })}
                  aria-label={`Variant ${i + 1} price delta in rupees`}
                  title="Price delta added to the base price (₹, can be negative)"
                />
                <Input
                  className="h-8 w-20"
                  type="number"
                  min="0"
                  step="1"
                  value={row.stock}
                  onChange={(e) => updateVariantRow(i, { stock: e.target.value })}
                  aria-label={`Variant ${i + 1} stock`}
                />
                <Switch
                  checked={row.active}
                  onCheckedChange={(v) => updateVariantRow(i, { active: v })}
                  aria-label={`Variant ${row.label || i + 1} active`}
                />
                <div className="flex items-center">
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => moveVariantRow(i, -1)} disabled={i === 0} aria-label="Move variant up">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => moveVariantRow(i, 1)} disabled={i === variantRows.length - 1} aria-label="Move variant down">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setVariantRows((rows) => rows.filter((_, j) => j !== i))} aria-label="Remove variant">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Columns: label · SKU · price delta (₹) · stock · active. Total stock ={" "}
              <span className="font-semibold text-foreground">{activeVariantStock}</span> (active variants).
            </p>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label>Category</Label>
        <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
          <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
          <SelectContent>
            {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>Status</Label>
        <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ACTIVE">Active (visible in store)</SelectItem>
            <SelectItem value="DRAFT">Draft (hidden)</SelectItem>
            <SelectItem value="ARCHIVED">Archived</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label>Images</Label>
        <ImageUploader images={form.images} onChange={(images) => setForm({ ...form, images })} max={6} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-brand">Brand</Label>
        <Input id="p-brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="e.g. SonicWave" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-warranty">Warranty</Label>
        <Input id="p-warranty" value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} placeholder="e.g. 1 year manufacturer warranty" />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="p-tags">Tags (comma separated)</Label>
        <Input id="p-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="audio, wireless, bestseller" />
      </div>

      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="p-highlights">Key highlights (one per line)</Label>
        <Textarea id="p-highlights" rows={4} value={form.highlights} onChange={(e) => setForm({ ...form, highlights: e.target.value })} placeholder={"40-hour battery life\nActive noise cancellation\nBluetooth 5.3"} />
        <p className="text-xs text-muted-foreground">Shown as bullet points on the product page</p>
      </div>

      <div className="space-y-2 sm:col-span-2">
        <Label>Specifications</Label>
        <div className="space-y-2 rounded-lg border p-3">
          {specs.map((s, i) => (
            <div key={i} className="flex gap-2">
              <Input className="flex-1" placeholder="Key (e.g. Color)" value={s.key} onChange={(e) => setSpecs(specs.map((x, j) => j === i ? { ...x, key: e.target.value } : x))} />
              <Input className="flex-1" placeholder="Value (e.g. Black)" value={s.value} onChange={(e) => setSpecs(specs.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
              <Button type="button" variant="outline" size="icon" onClick={() => setSpecs(specs.filter((_, j) => j !== i))} aria-label="Remove spec">&times;</Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setSpecs([...specs, { key: "", value: "" }])}>+ Add spec</Button>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
        <div className="flex items-center gap-2">
          <Star className="h-4 w-4 text-amber-500" />
          <Label htmlFor="p-featured" className="cursor-pointer">Show in Featured section</Label>
        </div>
        <Switch id="p-featured" checked={form.featured} onCheckedChange={(v) => setForm({ ...form, featured: v })} />
      </div>

      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {product ? "Save changes" : "Create product"}
        </Button>
      </div>
    </form>
  );
}
