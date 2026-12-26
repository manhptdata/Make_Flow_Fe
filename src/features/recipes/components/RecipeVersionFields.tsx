import {
  useFieldArray,
  useWatch,
  type ArrayPath,
  type Control,
  type FieldArray,
  type FieldErrors,
  type FieldValues,
  type Path,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import Decimal from "decimal.js";
import { Button } from "@/shared/ui/Button";
import { Input, Select } from "@/shared/ui/Field";
import type { InventoryItem, Unit } from "@/features/catalog/types";
import {
  formatDecimalTrim,
  getCompatibleUnitsForItem,
  resolveConversionFactorToItemBase,
  type RecipeVersionFormData,
} from "../recipeUtils";

interface RecipeVersionFieldsProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  register: UseFormRegister<TFieldValues>;
  setValue: UseFormSetValue<TFieldValues>;
  /**
   * Prefix đường dẫn form: "" khi sửa trực tiếp RecipeVersionFormData,
   * hoặc "initial_version" khi lồng trong CreateRecipeFormData.
   */
  prefix?: string;
  versionErrors?: FieldErrors<RecipeVersionFormData>;
  outputItem?: InventoryItem;
  materialItems: InventoryItem[];
  units: Unit[];
}

export function RecipeVersionFields<TFieldValues extends FieldValues>({
  control,
  register,
  setValue,
  prefix = "",
  versionErrors,
  outputItem,
  materialItems,
  units,
}: RecipeVersionFieldsProps<TFieldValues>) {
  const pathOf = (subPath: string) =>
    (prefix ? `${prefix}.${subPath}` : subPath) as Path<TFieldValues>;

  const arrayName = pathOf("recipe_components") as ArrayPath<TFieldValues>;
  const { fields, append, remove } = useFieldArray({
    control,
    name: arrayName,
  });

  const watchedVersion = useWatch({
    control,
    name: (prefix || undefined) as Path<TFieldValues>,
  }) as RecipeVersionFormData | undefined;

  const watchedComponents = useWatch({
    control,
    name: pathOf("recipe_components"),
  }) as RecipeVersionFormData["recipe_components"] | undefined;

  const unitMap = new Map(units.map((u) => [u.id, u]));
  const materialMap = new Map(materialItems.map((m) => [m.id, m]));

  const outputCompatibleUnits = getCompatibleUnitsForItem(
    outputItem,
    units,
    watchedVersion?.output_unit_id,
  );
  const outputBaseUnit = outputItem ? unitMap.get(outputItem.base_unit_id) : undefined;
  const outputFactor = resolveConversionFactorToItemBase(
    outputItem,
    watchedVersion?.output_unit_id ?? "",
    units,
  );

  let outputBasePreview: string | null = null;
  if (outputFactor && watchedVersion?.expected_output_qty) {
    try {
      const qty = new Decimal(watchedVersion.expected_output_qty);
      if (qty.gt(0)) {
        outputBasePreview = qty.times(outputFactor).toDecimalPlaces(6).toString();
      }
    } catch {
      outputBasePreview = null;
    }
  }

  const handleAppendComponent = () => {
    const usedIds = new Set((watchedComponents ?? []).map((c) => c.material_item_id));
    const nextMaterial = materialItems.find((m) => !usedIds.has(m.id)) ?? materialItems[0];
    const row = {
      material_item_id: nextMaterial?.id ?? "",
      unit_id: nextMaterial?.base_unit_id ?? "",
      quantity: "",
      waste_percent: "0",
    };
    append(row as FieldArray<TFieldValues, ArrayPath<TFieldValues>>);
  };

  const handleMaterialChange = (index: number, newMaterialId: string) => {
    setValue(pathOf(`recipe_components.${index}.material_item_id`), newMaterialId as never, {
      shouldValidate: true,
    });
    const newMaterial = materialMap.get(newMaterialId);
    if (newMaterial) {
      const currentUnitId = watchedComponents?.[index]?.unit_id;
      const compatible = getCompatibleUnitsForItem(newMaterial, units);
      const stillCompatible = compatible.some((u) => u.id === currentUnitId);
      if (!stillCompatible) {
        setValue(
          pathOf(`recipe_components.${index}.unit_id`),
          (newMaterial.base_unit_id || compatible[0]?.id || "") as never,
          { shouldValidate: true },
        );
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Đầu ra & Sản lượng chuẩn */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Đầu ra & Hiệu lực</h3>
          {outputBaseUnit && (
            <span className="text-xs text-slate-500">
              Đơn vị gốc thành phẩm:{" "}
              <strong className="font-mono text-slate-800">
                {outputBaseUnit.name} ({outputBaseUnit.symbol})
              </strong>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Sản lượng chuẩn mỗi mẻ *"
            type="number"
            min="0"
            step="any"
            placeholder="VD: 10, 24..."
            {...register(pathOf("expected_output_qty"))}
            error={versionErrors?.expected_output_qty?.message}
          />

          <div>
            <Select label="Đơn vị đầu ra *" {...register(pathOf("output_unit_id"))}>
              {outputCompatibleUnits.length === 0 ? (
                <option value="">-- Chọn thành phẩm đầu ra trước --</option>
              ) : (
                outputCompatibleUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.symbol}) — {u.code}
                  </option>
                ))
              )}
            </Select>
            {versionErrors?.output_unit_id?.message && (
              <span className="mt-1 block text-xs text-rose-600">
                {versionErrors.output_unit_id.message}
              </span>
            )}
          </div>
        </div>

        {outputBasePreview && outputBaseUnit && (
          <p className="rounded-xl bg-white px-3 py-2 text-xs text-slate-600 border border-slate-200/80">
            Quy đổi đầu ra tham khảo:{" "}
            <strong className="text-sky-700">
              {formatDecimalTrim(outputBasePreview)} {outputBaseUnit.symbol}
            </strong>{" "}
            (hệ số {formatDecimalTrim(outputFactor?.toString())})
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Hiệu lực từ (tùy chọn cho bản nháp)"
            type="datetime-local"
            {...register(pathOf("effective_from"))}
            error={versionErrors?.effective_from?.message}
          />
          <Input
            label="Hiệu lực đến (nửa khoảng, tùy chọn)"
            type="datetime-local"
            {...register(pathOf("effective_to"))}
            error={versionErrors?.effective_to?.message}
          />
        </div>
      </section>

      {/* Thành phần nguyên liệu / bao bì */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Định mức nguyên liệu & Bao bì ({fields.length})
            </h3>
            <p className="text-xs text-slate-500">
              Mỗi nguyên liệu chỉ xuất hiện một lần trong một phiên bản công thức.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleAppendComponent}
            disabled={materialItems.length === 0}
          >
            <Plus className="h-4 w-4" />
            Thêm nguyên liệu
          </Button>
        </div>

        {versionErrors?.recipe_components?.root?.message && (
          <p className="text-xs text-rose-600">{versionErrors.recipe_components.root.message}</p>
        )}
        {typeof versionErrors?.recipe_components?.message === "string" && (
          <p className="text-xs text-rose-600">{versionErrors.recipe_components.message}</p>
        )}

        <div className="space-y-3">
          {fields.map((field, index) => {
            const compErrors = versionErrors?.recipe_components?.[index];
            const currentRow = watchedComponents?.[index];
            const selectedMaterial = currentRow?.material_item_id
              ? materialMap.get(currentRow.material_item_id)
              : undefined;
            const compatibleUnits = getCompatibleUnitsForItem(
              selectedMaterial,
              units,
              currentRow?.unit_id,
            );
            const matBaseUnit = selectedMaterial
              ? unitMap.get(selectedMaterial.base_unit_id)
              : undefined;
            const matFactor = resolveConversionFactorToItemBase(
              selectedMaterial,
              currentRow?.unit_id ?? "",
              units,
            );

            let normalizedPreview: string | null = null;
            if (matFactor && currentRow?.quantity) {
              try {
                const qty = new Decimal(currentRow.quantity);
                if (qty.gt(0)) {
                  normalizedPreview = qty.times(matFactor).toDecimalPlaces(6).toString();
                }
              } catch {
                normalizedPreview = null;
              }
            }

            return (
              <div
                key={field.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                    Thành phần #{index + 1}
                  </span>
                  {fields.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      onClick={() => remove(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Xóa
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Select
                      label="Nguyên liệu / Bao bì *"
                      {...register(pathOf(`recipe_components.${index}.material_item_id`), {
                        onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                          handleMaterialChange(index, e.target.value),
                      })}
                    >
                      <option value="">-- Chọn nguyên liệu --</option>
                      {materialItems.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.code}] {m.name} ({m.item_type === "packaging" ? "Bao bì" : "Nguyên liệu"})
                        </option>
                      ))}
                    </Select>
                    {compErrors?.material_item_id?.message && (
                      <span className="mt-1 block text-xs text-rose-600">
                        {compErrors.material_item_id.message}
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-3">
                    <Input
                      label="Định lượng *"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="VD: 2.5"
                      {...register(pathOf(`recipe_components.${index}.quantity`))}
                      error={compErrors?.quantity?.message}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Select
                      label="Đơn vị *"
                      {...register(pathOf(`recipe_components.${index}.unit_id`))}
                    >
                      {compatibleUnits.length === 0 ? (
                        <option value="">--</option>
                      ) : (
                        compatibleUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.symbol} ({u.code})
                          </option>
                        ))
                      )}
                    </Select>
                    {compErrors?.unit_id?.message && (
                      <span className="mt-1 block text-xs text-rose-600">
                        {compErrors.unit_id.message}
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <Input
                      label="Hao hụt (%)"
                      type="number"
                      min="0"
                      max="99.99"
                      step="0.01"
                      placeholder="0"
                      {...register(pathOf(`recipe_components.${index}.waste_percent`))}
                      error={compErrors?.waste_percent?.message}
                    />
                  </div>
                </div>

                {normalizedPreview && matBaseUnit && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                    <span>
                      Quy đổi gốc:{" "}
                      <strong className="text-slate-900">
                        {formatDecimalTrim(normalizedPreview)} {matBaseUnit.symbol}
                      </strong>
                    </span>
                    <span>Hệ số quy đổi: {formatDecimalTrim(matFactor?.toString())}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
