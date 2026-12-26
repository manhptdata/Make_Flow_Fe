import Decimal from "decimal.js";
import { z } from "zod";
import type { InventoryItem, Unit } from "@/features/catalog/types";
import {
  filterMaterialInventoryItems,
  formatDateTimeVi,
  formatDecimalTrim,
  getCompatibleUnitsForItem,
  resolveConversionFactorToItemBase,
  toDateTimeLocalValue,
  toIsoOrNull,
} from "@/features/recipes/recipeUtils";
import type {
  CreateMaterialReceiptRequest,
  MaterialReceipt,
  MaterialReceiptLineRequest,
} from "./types";

export const MATERIAL_WAREHOUSE_STORAGE_KEY = "makeflow.material_warehouse_id";
export const DEFAULT_MOCK_MATERIAL_WAREHOUSE_ID = "019a4d89-6c49-7da3-8120-aaaaaaaa0001";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const materialReceiptLineFieldSchema = z.object({
  inventory_item_id: z.string().min(1, "Vui lòng chọn nguyên liệu hoặc bao bì"),
  entered_unit_id: z.string().min(1, "Vui lòng chọn đơn vị nhập"),
  entered_quantity: z
    .string()
    .trim()
    .min(1, "Số lượng nhập là bắt buộc")
    .refine((val) => {
      try {
        return new Decimal(val).gt(0);
      } catch {
        return false;
      }
    }, "Số lượng nhập phải lớn hơn 0"),
  unit_price: z
    .string()
    .trim()
    .min(1, "Đơn giá là bắt buộc")
    .refine((val) => {
      try {
        return new Decimal(val).gte(0);
      } catch {
        return false;
      }
    }, "Đơn giá phải lớn hơn hoặc bằng 0"),
});

export const materialReceiptFormSchema = z.object({
  warehouse_id: z
    .string()
    .trim()
    .min(1, "Kho nguyên liệu là bắt buộc")
    .regex(UUID_REGEX, "Mã kho nguyên liệu phải đúng định dạng UUID"),
  document_no: z
    .string()
    .trim()
    .min(1, "Số chứng từ là bắt buộc")
    .max(50, "Số chứng từ tối đa 50 ký tự"),
  receipt_date: z
    .string()
    .trim()
    .min(1, "Ngày nhập kho là bắt buộc")
    .refine((val) => !Number.isNaN(new Date(val).getTime()), "Ngày nhập kho không hợp lệ"),
  supplier_name: z
    .string()
    .trim()
    .min(1, "Tên nhà cung cấp là bắt buộc")
    .max(150, "Tên nhà cung cấp tối đa 150 ký tự"),
  currency: z
    .string()
    .trim()
    .min(1, "Tiền tệ là bắt buộc")
    .max(10, "Mã tiền tệ tối đa 10 ký tự"),
  reference: z
    .string()
    .trim()
    .max(150, "Tham chiếu tối đa 150 ký tự")
    .optional()
    .or(z.literal("")),
  lines: z
    .array(materialReceiptLineFieldSchema)
    .min(1, "Phiếu nhập phải có ít nhất 1 dòng nguyên liệu")
    .superRefine((lines, ctx) => {
      const seen = new Map<string, number>();
      lines.forEach((line, index) => {
        if (!line.inventory_item_id) return;
        if (seen.has(line.inventory_item_id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Mỗi nguyên liệu chỉ được xuất hiện 1 lần trong cùng phiếu nhập",
            path: [index, "inventory_item_id"],
          });
        } else {
          seen.set(line.inventory_item_id, index);
        }
      });
    }),
});

export type MaterialReceiptFormData = z.infer<typeof materialReceiptFormSchema>;

export function readSavedMaterialWarehouseId(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(MATERIAL_WAREHOUSE_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveMaterialWarehouseId(warehouseId: string): void {
  if (typeof window === "undefined" || !UUID_REGEX.test(warehouseId.trim())) return;
  try {
    window.localStorage.setItem(MATERIAL_WAREHOUSE_STORAGE_KEY, warehouseId.trim());
  } catch {
    // Bỏ qua nếu storage bị chặn
  }
}

export interface WarehouseOption {
  id: string;
  label: string;
}

/**
 * Tổng hợp danh sách kho gợi ý từ các phiếu đã có, localStorage và kho mẫu mock.
 */
export function buildWarehouseOptions(receipts: MaterialReceipt[]): WarehouseOption[] {
  const seen = new Map<string, string>();
  const saved = readSavedMaterialWarehouseId();
  if (saved && UUID_REGEX.test(saved)) {
    seen.set(saved, `Kho nguyên liệu gần nhất (${shortUuid(saved)})`);
  }

  for (const r of receipts) {
    if (r.warehouse_id && !seen.has(r.warehouse_id)) {
      const isMockDefault = r.warehouse_id === DEFAULT_MOCK_MATERIAL_WAREHOUSE_ID;
      seen.set(
        r.warehouse_id,
        isMockDefault
          ? `Kho Nguyên liệu chính (${shortUuid(r.warehouse_id)})`
          : `Kho nguyên liệu (${shortUuid(r.warehouse_id)})`,
      );
    }
  }

  if (
    import.meta.env.VITE_ENABLE_MOCKS === "true" &&
    !seen.has(DEFAULT_MOCK_MATERIAL_WAREHOUSE_ID)
  ) {
    seen.set(
      DEFAULT_MOCK_MATERIAL_WAREHOUSE_ID,
      `Kho Nguyên liệu chính (${shortUuid(DEFAULT_MOCK_MATERIAL_WAREHOUSE_ID)})`,
    );
  }

  return Array.from(seen.entries()).map(([id, label]) => ({ id, label }));
}

export function shortUuid(uuid?: string | null): string {
  if (!uuid) return "—";
  if (uuid.length <= 12) return uuid;
  return `${uuid.slice(0, 8)}…${uuid.slice(-4)}`;
}

export function suggestDocumentNo(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const randomPart = String(Math.floor(1000 + Math.random() * 9000));
  return `PN-${datePart}-${randomPart}`;
}

export function toMaterialReceiptPayload(
  data: MaterialReceiptFormData,
): CreateMaterialReceiptRequest {
  const lines: MaterialReceiptLineRequest[] = data.lines.map((line) => ({
    inventory_item_id: line.inventory_item_id,
    entered_unit_id: line.entered_unit_id,
    entered_quantity: new Decimal(line.entered_quantity).toDecimalPlaces(6).toString(),
    unit_price: new Decimal(line.unit_price).toDecimalPlaces(4).toString(),
  }));

  const trimmedRef = data.reference?.trim() ?? "";

  return {
    warehouse_id: data.warehouse_id.trim(),
    document_no: data.document_no.trim(),
    receipt_date: toIsoOrNull(data.receipt_date) ?? new Date().toISOString(),
    supplier_name: data.supplier_name.trim(),
    currency: data.currency.trim().toUpperCase(),
    reference: trimmedRef.length > 0 ? trimmedRef : null,
    lines,
  };
}

export interface LinePreviewMetrics {
  conversionFactor: Decimal | null;
  baseQuantity: Decimal | null;
  amount: Decimal | null;
}

/**
 * Tính xem trước quy đổi đơn vị gốc (scale 6) và thành tiền dòng (scale 4) khớp Backend.
 */
export function calculateLinePreview(
  item: InventoryItem | undefined,
  enteredUnitId: string,
  enteredQuantityText: string,
  unitPriceText: string,
  allUnits: Unit[],
): LinePreviewMetrics {
  const conversionFactor = resolveConversionFactorToItemBase(item, enteredUnitId, allUnits);
  let qty: Decimal | null = null;
  let price: Decimal | null = null;

  try {
    if (enteredQuantityText.trim()) {
      const parsed = new Decimal(enteredQuantityText.trim());
      if (parsed.gt(0)) qty = parsed;
    }
  } catch {
    qty = null;
  }

  try {
    if (unitPriceText.trim()) {
      const parsed = new Decimal(unitPriceText.trim());
      if (parsed.gte(0)) price = parsed;
    }
  } catch {
    price = null;
  }

  const baseQuantity =
    qty && conversionFactor
      ? qty.times(conversionFactor).toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
      : null;

  const amount =
    qty && price ? qty.times(price).toDecimalPlaces(4, Decimal.ROUND_HALF_UP) : null;

  return { conversionFactor, baseQuantity, amount };
}

export function formatReceiptMoney(
  value: string | number | Decimal | null | undefined,
  currency = "VND",
): string {
  if (value === null || value === undefined || value === "") return "—";
  try {
    const num = new Decimal(value).toNumber();
    const safeCurrency = currency.trim().toUpperCase() || "VND";
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: safeCurrency,
      maximumFractionDigits: safeCurrency === "VND" ? 0 : 4,
    }).format(num);
  } catch {
    return `${formatDecimalTrim(String(value))} ${currency}`;
  }
}

export {
  filterMaterialInventoryItems,
  formatDateTimeVi,
  formatDecimalTrim,
  getCompatibleUnitsForItem,
  resolveConversionFactorToItemBase,
  toDateTimeLocalValue,
  toIsoOrNull,
};
