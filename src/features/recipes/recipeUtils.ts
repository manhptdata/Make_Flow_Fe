import Decimal from "decimal.js";
import { z } from "zod";
import type { InventoryItem, Unit } from "@/features/catalog/types";
import type {
  RecipeComponent,
  RecipeComponentRequest,
  RecipeVersion,
  RecipeVersionRequest,
} from "./types";

/**
 * Schema validate cho từng dòng thành phần nguyên liệu / bao bì.
 */
export const recipeComponentFieldSchema = z.object({
  material_item_id: z.string().min(1, "Vui lòng chọn nguyên liệu hoặc bao bì"),
  unit_id: z.string().min(1, "Vui lòng chọn đơn vị tính"),
  quantity: z
    .string()
    .trim()
    .min(1, "Định lượng là bắt buộc")
    .refine((val) => {
      try {
        return new Decimal(val).gt(0);
      } catch {
        return false;
      }
    }, "Định lượng phải lớn hơn 0"),
  waste_percent: z
    .string()
    .trim()
    .min(1, "Nhập 0 nếu không có hao hụt")
    .refine((val) => {
      try {
        const d = new Decimal(val);
        return d.gte(0) && d.lte(99.99);
      } catch {
        return false;
      }
    }, "Tỷ lệ hao hụt phải từ 0% đến tối đa 99.99%"),
});

/**
 * Schema validate dùng chung cho phiên bản công thức (initialVersion, create draft, edit draft).
 */
export const recipeVersionFormSchema = z
  .object({
    output_unit_id: z.string().min(1, "Vui lòng chọn đơn vị đầu ra"),
    expected_output_qty: z
      .string()
      .trim()
      .min(1, "Sản lượng dự kiến là bắt buộc")
      .refine((val) => {
        try {
          return new Decimal(val).gt(0);
        } catch {
          return false;
        }
      }, "Sản lượng dự kiến phải lớn hơn 0"),
    effective_from: z.string().optional().or(z.literal("")),
    effective_to: z.string().optional().or(z.literal("")),
    recipe_components: z
      .array(recipeComponentFieldSchema)
      .min(1, "Công thức cần ít nhất 1 nguyên liệu hoặc bao bì")
      .superRefine((components, ctx) => {
        const seen = new Map<string, number>();
        components.forEach((comp, index) => {
          if (!comp.material_item_id) return;
          if (seen.has(comp.material_item_id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Mỗi nguyên liệu chỉ được xuất hiện 1 lần trong cùng phiên bản",
              path: [index, "material_item_id"],
            });
          } else {
            seen.set(comp.material_item_id, index);
          }
        });
      }),
  })
  .superRefine((data, ctx) => {
    const from = data.effective_from?.trim();
    const to = data.effective_to?.trim();
    if (!from && to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cần chọn thời điểm bắt đầu hiệu lực khi đã đặt thời điểm kết thúc",
        path: ["effective_from"],
      });
      return;
    }
    if (from && to) {
      const fromMs = new Date(from).getTime();
      const toMs = new Date(to).getTime();
      if (!Number.isNaN(fromMs) && !Number.isNaN(toMs) && toMs <= fromMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu",
          path: ["effective_to"],
        });
      }
    }
  });

export type RecipeVersionFormData = z.infer<typeof recipeVersionFormSchema>;

/**
 * Chuyển chuỗi datetime-local (UI) sang ISO-8601 UTC hoặc null nếu rỗng.
 */
export function toIsoOrNull(localDateTime?: string | null): string | null {
  const trimmed = localDateTime?.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Chuyển ISO-8601 UTC từ Backend sang chuỗi `YYYY-MM-DDTHH:mm` cho input `datetime-local`.
 */
export function toDateTimeLocalValue(isoString?: string | null): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/**
 * Quy đổi % hao hụt (0..99.99) sang decimal string (0..0.9999) theo constraint Backend.
 */
export function wastePercentToRate(percent: string | number): string {
  return new Decimal(percent || 0).dividedBy(100).toDecimalPlaces(4).toString();
}

/**
 * Quy đổi waste_rate (0..0.9999) sang % hiển thị trên UI.
 */
export function wasteRateToPercentText(rate: string | number | null | undefined): string {
  if (rate === null || rate === undefined || rate === "") return "0";
  return new Decimal(rate).times(100).toDecimalPlaces(2).toString();
}

/**
 * Chuyển dữ liệu form phiên bản thành payload gửi API.
 */
export function toRecipeVersionPayload(data: RecipeVersionFormData): RecipeVersionRequest {
  const components: RecipeComponentRequest[] = data.recipe_components.map((c) => ({
    material_item_id: c.material_item_id,
    unit_id: c.unit_id,
    quantity: new Decimal(c.quantity).toDecimalPlaces(6).toString(),
    waste_rate: wastePercentToRate(c.waste_percent),
  }));

  return {
    output_unit_id: data.output_unit_id,
    expected_output_qty: new Decimal(data.expected_output_qty).toDecimalPlaces(6).toString(),
    effective_from: toIsoOrNull(data.effective_from),
    effective_to: toIsoOrNull(data.effective_to),
    recipe_components: components,
  };
}

/**
 * Lọc các mặt hàng thành phẩm có thể làm đầu ra cho công thức mới.
 */
export function filterOutputInventoryItems(
  items: InventoryItem[],
  currentItemId?: string,
): InventoryItem[] {
  return items.filter(
    (it) =>
      (it.status === "active" && it.item_type === "finished_good") ||
      (Boolean(currentItemId) && it.id === currentItemId),
  );
}

/**
 * Lọc các mặt hàng nguyên liệu / bao bì hợp lệ làm component của công thức.
 */
export function filterMaterialInventoryItems(
  items: InventoryItem[],
  includeItemIds?: Set<string>,
): InventoryItem[] {
  return items.filter(
    (it) =>
      (it.status === "active" && (it.item_type === "material" || it.item_type === "packaging")) ||
      Boolean(includeItemIds?.has(it.id)),
  );
}

/**
 * Trả về danh sách đơn vị tương thích cho một InventoryItem:
 * gồm base unit, các unit active cùng dimension với base unit, và các quy cách đóng gói (item_units) active.
 */
export function getCompatibleUnitsForItem(
  item: InventoryItem | undefined,
  allUnits: Unit[],
  currentUnitId?: string,
): Unit[] {
  if (!item) return [];
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const baseUnit = unitMap.get(item.base_unit_id);
  const packagingUnitIds = new Set(
    (item.item_units ?? []).filter((iu) => iu.status === "active").map((iu) => iu.unit_id),
  );

  return allUnits.filter((u) => {
    if (u.id === currentUnitId) return true;
    if (u.status !== "active") return false;
    if (u.id === item.base_unit_id) return true;
    if (packagingUnitIds.has(u.id)) return true;
    if (baseUnit && u.dimension === baseUnit.dimension) return true;
    return false;
  });
}

/**
 * Tính hệ số quy đổi từ unitId về đơn vị gốc của mặt hàng (chỉ dùng xem trước tham khảo trên UI / mock).
 * Trả về null nếu đơn vị ngừng dùng hoặc không tương thích.
 */
export function resolveConversionFactorToItemBase(
  item: InventoryItem | undefined,
  unitId: string,
  allUnits: Unit[],
): Decimal | null {
  if (!item || !unitId) return null;

  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const targetUnit = unitMap.get(unitId);
  if (!targetUnit || targetUnit.status !== "active") return null;

  if (unitId === item.base_unit_id) return new Decimal(1);

  const activePackaging = (item.item_units ?? []).find(
    (iu) => iu.status === "active" && iu.unit_id === unitId,
  );
  if (activePackaging) {
    return new Decimal(activePackaging.factor_to_item_base);
  }

  const baseUnit = unitMap.get(item.base_unit_id);
  if (!baseUnit || baseUnit.dimension !== targetUnit.dimension) {
    return null;
  }

  const targetRatio = new Decimal(targetUnit.ratio_to_base ?? targetUnit.ratioToBase ?? 1);
  const baseRatio = new Decimal(baseUnit.ratio_to_base ?? baseUnit.ratioToBase ?? 1);
  if (baseRatio.lte(0) || targetRatio.lte(0)) return null;
  return targetRatio.dividedBy(baseRatio);
}

/**
 * Kiểm tra phiên bản có đang hiệu lực tại thời điểm asOf theo khoảng nửa mở [effective_from, effective_to).
 */
export function isVersionEffectiveAt(version: RecipeVersion, asOf: Date = new Date()): boolean {
  if (version.status !== "published" || !version.effective_from) return false;
  const targetMs = asOf.getTime();
  const fromMs = new Date(version.effective_from).getTime();
  if (Number.isNaN(fromMs) || targetMs < fromMs) return false;
  if (version.effective_to) {
    const toMs = new Date(version.effective_to).getTime();
    if (!Number.isNaN(toMs) && targetMs >= toMs) return false;
  }
  return true;
}

/**
 * Tìm phiên bản đang hiệu lực tại thời điểm asOf.
 */
export function findEffectiveVersion(
  versions: RecipeVersion[] = [],
  asOf: Date = new Date(),
): RecipeVersion | undefined {
  return versions.find((v) => isVersionEffectiveAt(v, asOf));
}

/**
 * Kiểm tra khoảng [candidateFrom, candidateTo) có chồng lấn với các bản published khác không.
 */
export function findOverlappingPublishedVersions(
  versions: RecipeVersion[],
  candidateFromIso: string,
  candidateToIso?: string | null,
  excludeVersionId?: string,
): RecipeVersion[] {
  const fromMs = new Date(candidateFromIso).getTime();
  if (Number.isNaN(fromMs)) return [];
  const toMs = candidateToIso ? new Date(candidateToIso).getTime() : null;

  return versions.filter((v) => {
    if (v.id === excludeVersionId || v.status !== "published" || !v.effective_from) return false;
    const vFromMs = new Date(v.effective_from).getTime();
    const vToMs = v.effective_to ? new Date(v.effective_to).getTime() : null;

    if (toMs !== null && toMs <= vFromMs) return false;
    if (vToMs !== null && fromMs >= vToMs) return false;
    return true;
  });
}

export function formatDateTimeVi(iso?: string | null, emptyLabel = "—"): string {
  if (!iso) return emptyLabel;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return emptyLabel;
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDecimalTrim(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  try {
    return new Decimal(value).toString();
  } catch {
    return String(value);
  }
}

export type ComponentDiffKind = "added" | "removed" | "changed" | "unchanged";

export interface RecipeComponentDiffRow {
  material_item_id: string;
  kind: ComponentDiffKind;
  before?: RecipeComponent;
  after?: RecipeComponent;
  changedFields: Array<"quantity" | "unit_id" | "waste_rate">;
}

/**
 * So sánh danh sách thành phần giữa 2 phiên bản (base -> target).
 */
export function diffRecipeComponents(
  baseComponents: RecipeComponent[],
  targetComponents: RecipeComponent[],
): RecipeComponentDiffRow[] {
  const baseMap = new Map(baseComponents.map((c) => [c.material_item_id, c]));
  const targetMap = new Map(targetComponents.map((c) => [c.material_item_id, c]));
  const allMaterialIds = Array.from(new Set([...baseMap.keys(), ...targetMap.keys()]));

  return allMaterialIds.map((materialId) => {
    const before = baseMap.get(materialId);
    const after = targetMap.get(materialId);

    if (!before && after) {
      return {
        material_item_id: materialId,
        kind: "added",
        after,
        changedFields: [],
      };
    }

    if (before && !after) {
      return {
        material_item_id: materialId,
        kind: "removed",
        before,
        changedFields: [],
      };
    }

    const changedFields: Array<"quantity" | "unit_id" | "waste_rate"> = [];
    if (before && after) {
      if (!new Decimal(before.quantity).eq(new Decimal(after.quantity))) {
        changedFields.push("quantity");
      }
      if (before.unit_id !== after.unit_id) {
        changedFields.push("unit_id");
      }
      if (!new Decimal(before.waste_rate || 0).eq(new Decimal(after.waste_rate || 0))) {
        changedFields.push("waste_rate");
      }
    }

    return {
      material_item_id: materialId,
      kind: changedFields.length > 0 ? "changed" : "unchanged",
      before,
      after,
      changedFields,
    };
  });
}
