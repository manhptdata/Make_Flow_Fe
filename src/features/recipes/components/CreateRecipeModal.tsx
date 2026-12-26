import { useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link } from "react-router-dom";
import { Modal } from "@/shared/ui/Modal";
import { Button } from "@/shared/ui/Button";
import { Input, Select } from "@/shared/ui/Field";
import { toProblemDetail } from "@/shared/lib/errors";
import {
  useGetInventoryItemsQuery,
  useGetProductsQuery,
  useGetUnitsQuery,
} from "@/features/catalog/api";
import { useCreateRecipeMutation, useGetRecipesQuery } from "../api";
import {
  filterMaterialInventoryItems,
  filterOutputInventoryItems,
  recipeVersionFormSchema,
  toRecipeVersionPayload,
} from "../recipeUtils";
import { RecipeVersionFields } from "./RecipeVersionFields";

const createRecipeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên công thức là bắt buộc")
    .max(255, "Tên công thức tối đa 255 ký tự"),
  output_inventory_item_id: z.string().min(1, "Vui lòng chọn thành phẩm đầu ra"),
  output_variant_id: z.string().optional().or(z.literal("")),
  initial_version: recipeVersionFormSchema,
});

type CreateRecipeFormData = z.infer<typeof createRecipeSchema>;

interface CreateRecipeModalProps {
  open: boolean;
  onClose: () => void;
}

export function CreateRecipeModal({ open, onClose }: CreateRecipeModalProps) {
  const [createRecipe, createState] = useCreateRecipeMutation();
  const { data: recipes = [] } = useGetRecipesQuery();
  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: products = [] } = useGetProductsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const existingOutputItemIds = useMemo(
    () => new Set(recipes.map((r) => r.output_inventory_item_id)),
    [recipes],
  );
  const outputItems = useMemo(() => filterOutputInventoryItems(items), [items]);
  const materialItems = useMemo(() => filterMaterialInventoryItems(items), [items]);

  const defaultOutputItem =
    outputItems.find((it) => !existingOutputItemIds.has(it.id)) ?? outputItems[0];
  const defaultMaterial = materialItems[0];

  const {
    control,
    register,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateRecipeFormData>({
    resolver: zodResolver(createRecipeSchema),
    defaultValues: {
      name: "",
      output_inventory_item_id: defaultOutputItem?.id ?? "",
      output_variant_id: "",
      initial_version: {
        output_unit_id: defaultOutputItem?.base_unit_id ?? "",
        expected_output_qty: "1",
        effective_from: "",
        effective_to: "",
        recipe_components: [
          {
            material_item_id: defaultMaterial?.id ?? "",
            unit_id: defaultMaterial?.base_unit_id ?? "",
            quantity: "",
            waste_percent: "0",
          },
        ],
      },
    },
  });

  const selectedOutputItemId = useWatch({ control, name: "output_inventory_item_id" });
  const selectedOutputItem = useMemo(
    () => items.find((it) => it.id === selectedOutputItemId),
    [items, selectedOutputItemId],
  );

  // Lọc các variant thuộc thành phẩm đang chọn
  const matchingVariants = useMemo(() => {
    if (!selectedOutputItemId) return [];
    const list: Array<{ id: string; sku: string; name: string; productName: string }> = [];
    for (const product of products) {
      for (const variant of product.variants ?? []) {
        if (variant.inventory_item_id === selectedOutputItemId && variant.status === "active") {
          list.push({
            id: variant.id,
            sku: variant.sku,
            name: variant.name,
            productName: product.name,
          });
        }
      }
    }
    return list;
  }, [products, selectedOutputItemId]);

  const handleOutputItemChange = (newItemId: string) => {
    setValue("output_inventory_item_id", newItemId, { shouldValidate: true });
    setValue("output_variant_id", "");
    const found = items.find((it) => it.id === newItemId);
    if (found) {
      setValue("initial_version.output_unit_id", found.base_unit_id, { shouldValidate: true });
    }
  };

  const problem = createState.error ? toProblemDetail(createState.error) : undefined;

  const onSubmit = async (data: CreateRecipeFormData) => {
    try {
      await createRecipe({
        name: data.name.trim(),
        output_inventory_item_id: data.output_inventory_item_id,
        output_variant_id: data.output_variant_id?.trim() ? data.output_variant_id.trim() : null,
        initial_version: toRecipeVersionPayload(data.initial_version),
      }).unwrap();
      onClose();
    } catch {
      // Problem banner handles API error
    }
  };

  return (
    <Modal open={open} size="xl" title="Tạo công thức sản xuất mới" onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {problem && (
          <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
            <p className="font-semibold">{problem.title}</p>
            <p className="mt-0.5">{problem.detail}</p>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">1. Thông tin công thức & Thành phẩm đầu ra</h3>

          <Input
            label="Tên công thức *"
            placeholder="VD: Công thức Bánh mì hoa cúc chuẩn, Cốt bông lan 20cm..."
            maxLength={255}
            {...register("name")}
            error={errors.name?.message}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Select
                label="Thành phẩm đầu ra *"
                {...register("output_inventory_item_id", {
                  onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                    handleOutputItemChange(e.target.value),
                })}
              >
                {outputItems.length === 0 ? (
                  <option value="">-- Chưa có mặt hàng Thành phẩm đang dùng --</option>
                ) : (
                  outputItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      [{it.code}] {it.name}
                      {existingOutputItemIds.has(it.id) ? " (Đã có công thức)" : ""}
                    </option>
                  ))
                )}
              </Select>
              {errors.output_inventory_item_id?.message && (
                <span className="mt-1 block text-xs text-rose-600">
                  {errors.output_inventory_item_id.message}
                </span>
              )}
              {selectedOutputItemId && existingOutputItemIds.has(selectedOutputItemId) && (
                <p className="mt-1 text-xs text-amber-700">
                  Thành phẩm này đã có công thức sản xuất (mỗi thành phẩm kho chỉ có 1 công thức).
                  Hãy vào công thức hiện có để tạo hoặc nhân bản phiên bản mới.
                </p>
              )}
              {outputItems.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  Cần tạo mặt hàng loại <strong>Thành phẩm</strong> đang hoạt động tại{" "}
                  <Link to="/catalog/items" className="font-semibold underline">
                    Mặt hàng kho
                  </Link>
                  .
                </p>
              )}
            </div>

            <div>
              <Select label="Biến thể bán hàng liên kết (tùy chọn)" {...register("output_variant_id")}>
                <option value="">-- Dùng chung theo mặt hàng thành phẩm --</option>
                {matchingVariants.map((v) => (
                  <option key={v.id} value={v.id}>
                    [{v.sku}] {v.productName} · {v.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">2. Phiên bản khởi tạo (v1 — Bản nháp)</h3>
            <p className="text-xs text-slate-500">
              Phiên bản mới tạo luôn ở trạng thái Bản nháp (Draft) để kiểm tra trước khi Phát hành.
            </p>
          </div>

          <RecipeVersionFields
            control={control}
            register={register}
            setValue={setValue}
            prefix="initial_version"
            versionErrors={errors.initial_version}
            outputItem={selectedOutputItem}
            materialItems={materialItems}
            units={units}
          />
        </section>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={createState.isLoading}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={createState.isLoading || outputItems.length === 0 || materialItems.length === 0}
          >
            {createState.isLoading ? "Đang tạo…" : "Tạo công thức"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
