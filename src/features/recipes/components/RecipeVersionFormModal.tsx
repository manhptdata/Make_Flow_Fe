import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Decimal from "decimal.js";
import { Modal } from "@/shared/ui/Modal";
import { Button } from "@/shared/ui/Button";
import { toProblemDetail } from "@/shared/lib/errors";
import { useGetInventoryItemsQuery, useGetUnitsQuery } from "@/features/catalog/api";
import { useCreateRecipeVersionMutation, useUpdateRecipeVersionMutation } from "../api";
import {
  filterMaterialInventoryItems,
  recipeVersionFormSchema,
  toDateTimeLocalValue,
  toRecipeVersionPayload,
  wasteRateToPercentText,
  type RecipeVersionFormData,
} from "../recipeUtils";
import type { Recipe, RecipeVersion } from "../types";
import { RecipeVersionFields } from "./RecipeVersionFields";

interface RecipeVersionFormModalProps {
  open: boolean;
  onClose: () => void;
  recipe: Recipe;
  draftVersion?: RecipeVersion;
}

export function RecipeVersionFormModal({
  open,
  onClose,
  recipe,
  draftVersion,
}: RecipeVersionFormModalProps) {
  const isEdit = Boolean(draftVersion);
  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const [createVersion, createState] = useCreateRecipeVersionMutation();
  const [updateVersion, updateState] = useUpdateRecipeVersionMutation();

  const outputItem = useMemo(
    () => items.find((it) => it.id === recipe.output_inventory_item_id),
    [items, recipe.output_inventory_item_id],
  );

  const usedMaterialIds = useMemo(
    () => new Set(draftVersion?.recipe_components.map((c) => c.material_item_id) ?? []),
    [draftVersion],
  );
  const materialItems = useMemo(
    () => filterMaterialInventoryItems(items, usedMaterialIds),
    [items, usedMaterialIds],
  );

  const defaultMaterial = materialItems[0];

  const {
    control,
    register,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<RecipeVersionFormData>({
    resolver: zodResolver(recipeVersionFormSchema),
    defaultValues: draftVersion
      ? {
          output_unit_id: draftVersion.output_unit_id,
          expected_output_qty: new Decimal(draftVersion.expected_output_qty).toString(),
          effective_from: toDateTimeLocalValue(draftVersion.effective_from),
          effective_to: toDateTimeLocalValue(draftVersion.effective_to),
          recipe_components: draftVersion.recipe_components.map((c) => ({
            material_item_id: c.material_item_id,
            unit_id: c.unit_id,
            quantity: new Decimal(c.quantity).toString(),
            waste_percent: wasteRateToPercentText(c.waste_rate),
          })),
        }
      : {
          output_unit_id: outputItem?.base_unit_id ?? "",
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
  });

  const activeState = isEdit ? updateState : createState;
  const problem = activeState.error ? toProblemDetail(activeState.error) : undefined;

  const onSubmit = async (data: RecipeVersionFormData) => {
    const payload = toRecipeVersionPayload(data);
    try {
      if (isEdit && draftVersion) {
        await updateVersion({
          recipeId: recipe.id,
          versionId: draftVersion.id,
          body: {
            ...payload,
            version: draftVersion.version,
          },
        }).unwrap();
      } else {
        await createVersion({
          recipeId: recipe.id,
          body: payload,
        }).unwrap();
      }
      onClose();
    } catch {
      // Problem banner displays API error
    }
  };

  return (
    <Modal
      open={open}
      size="xl"
      title={
        isEdit && draftVersion
          ? `Chỉnh sửa bản nháp v${draftVersion.version_no} — ${recipe.name}`
          : `Tạo bản nháp phiên bản mới — ${recipe.name}`
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {problem && (
          <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
            <p className="font-semibold">{problem.title}</p>
            <p className="mt-0.5">{problem.detail}</p>
          </div>
        )}

        <RecipeVersionFields
          control={control}
          register={register}
          setValue={setValue}
          versionErrors={errors}
          outputItem={outputItem}
          materialItems={materialItems}
          units={units}
        />

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={activeState.isLoading}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={activeState.isLoading}>
            {activeState.isLoading
              ? "Đang lưu…"
              : isEdit
                ? "Lưu bản nháp"
                : "Tạo bản nháp mới"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
