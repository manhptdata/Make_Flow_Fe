import { useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/shared/ui/Modal";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/Field";
import { toProblemDetail } from "@/shared/lib/errors";
import { useGetInventoryItemsQuery, useGetUnitsQuery } from "@/features/catalog/api";
import {
  useCreateMaterialReceiptMutation,
  useUpdateMaterialReceiptMutation,
} from "../api";
import {
  calculateLinePreview,
  filterMaterialInventoryItems,
  formatDecimalTrim,
  formatReceiptMoney,
  getCompatibleUnitsForItem,
  materialReceiptFormSchema,
  saveMaterialWarehouseId,
  suggestDocumentNo,
  toDateTimeLocalValue,
  toMaterialReceiptPayload,
  type MaterialReceiptFormData,
  type WarehouseOption,
} from "../receiptUtils";
import type { MaterialReceipt } from "../types";

interface MaterialReceiptFormModalProps {
  open: boolean;
  onClose: () => void;
  editingReceipt?: MaterialReceipt;
  warehouseOptions: WarehouseOption[];
  onSaved?: (receipt: MaterialReceipt) => void;
}

export function MaterialReceiptFormModal({
  open,
  onClose,
  editingReceipt,
  warehouseOptions,
  onSaved,
}: MaterialReceiptFormModalProps) {
  const isEdit = Boolean(editingReceipt);
  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const [createReceipt, createState] = useCreateMaterialReceiptMutation();
  const [updateReceipt, updateState] = useUpdateMaterialReceiptMutation();

  const [manualWarehouseMode, setManualWarehouseMode] = useState(() => {
    const initialWarehouseId = editingReceipt?.warehouse_id ?? warehouseOptions[0]?.id ?? "";
    const hasSelectedInOptions = warehouseOptions.some((opt) => opt.id === initialWarehouseId);
    return warehouseOptions.length === 0 || (!hasSelectedInOptions && Boolean(initialWarehouseId));
  });

  const includeItemIds = useMemo(
    () => new Set((editingReceipt?.lines ?? []).map((l) => l.inventory_item_id)),
    [editingReceipt],
  );

  const materialItems = useMemo(
    () => filterMaterialInventoryItems(items, includeItemIds),
    [items, includeItemIds],
  );

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const defaultValues = useMemo<MaterialReceiptFormData>(() => {
    if (editingReceipt) {
      return {
        warehouse_id: editingReceipt.warehouse_id,
        document_no: editingReceipt.document_no,
        receipt_date: toDateTimeLocalValue(editingReceipt.receipt_date),
        supplier_name: editingReceipt.supplier_name,
        currency: editingReceipt.currency || "VND",
        reference: editingReceipt.reference ?? "",
        lines: editingReceipt.lines.map((line) => ({
          inventory_item_id: line.inventory_item_id,
          entered_unit_id: line.entered_unit_id,
          entered_quantity: formatDecimalTrim(line.entered_quantity),
          unit_price: formatDecimalTrim(line.unit_price),
        })),
      };
    }

    const firstItem = materialItems[0];
    return {
      warehouse_id: warehouseOptions[0]?.id ?? "",
      document_no: suggestDocumentNo(),
      receipt_date: toDateTimeLocalValue(new Date().toISOString()),
      supplier_name: "",
      currency: "VND",
      reference: "",
      lines: [
        {
          inventory_item_id: firstItem?.id ?? "",
          entered_unit_id: firstItem?.base_unit_id ?? "",
          entered_quantity: "",
          unit_price: "",
        },
      ],
    };
  }, [editingReceipt, materialItems, warehouseOptions]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<MaterialReceiptFormData>({
    resolver: zodResolver(materialReceiptFormSchema),
    defaultValues,
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "lines",
  });

  // Đồng bộ form khi mở modal hoặc khi chuyển phiếu đang sửa
  useEffect(() => {
    if (!open) return;
    reset(defaultValues);
    const targetWarehouseId = editingReceipt?.warehouse_id ?? warehouseOptions[0]?.id ?? "";
    const inOptions = warehouseOptions.some((opt) => opt.id === targetWarehouseId);
    setManualWarehouseMode(
      warehouseOptions.length === 0 || (!inOptions && Boolean(targetWarehouseId)),
    );
  }, [open, editingReceipt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tự chọn kho đầu tiên và chuyển về dropdown nếu danh sách kho load xong sau khi mở modal
  useEffect(() => {
    if (!open || warehouseOptions.length === 0) return;
    const currentWarehouseId = getValues("warehouse_id");
    if (!isEdit && !currentWarehouseId) {
      setValue("warehouse_id", warehouseOptions[0].id, { shouldValidate: true });
      setManualWarehouseMode(false);
    } else if (warehouseOptions.some((opt) => opt.id === currentWarehouseId)) {
      setManualWarehouseMode(false);
    }
  }, [open, isEdit, warehouseOptions, getValues, setValue]);

  // Tự chọn item đầu tiên nếu mở modal trước khi catalog items load xong
  useEffect(() => {
    if (!open || isEdit || materialItems.length === 0) return;
    const currentLines = getValues("lines");
    if (currentLines.length === 1 && !currentLines[0].inventory_item_id) {
      setValue("lines.0.inventory_item_id", materialItems[0].id);
      setValue("lines.0.entered_unit_id", materialItems[0].base_unit_id);
    }
  }, [open, isEdit, materialItems, getValues, setValue]);

  const rawWatchedLines = useWatch({ control, name: "lines" });
  const watchedLines = useMemo(() => rawWatchedLines ?? [], [rawWatchedLines]);
  const watchedCurrency = useWatch({ control, name: "currency" }) || "VND";
  const watchedWarehouseId = useWatch({ control, name: "warehouse_id" }) || "";

  const linePreviews = useMemo(
    () =>
      watchedLines.map((line) => {
        const item = itemMap.get(line?.inventory_item_id ?? "");
        return calculateLinePreview(
          item,
          line?.entered_unit_id ?? "",
          line?.entered_quantity ?? "",
          line?.unit_price ?? "",
          units,
        );
      }),
    [watchedLines, itemMap, units],
  );

  const previewTotalAmount = useMemo(() => {
    return linePreviews
      .reduce((acc, row) => (row.amount ? acc.plus(row.amount) : acc), new Decimal(0))
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }, [linePreviews]);

  const handleAddLine = () => {
    const usedIds = new Set(watchedLines.map((l) => l?.inventory_item_id).filter(Boolean));
    const nextItem = materialItems.find((it) => !usedIds.has(it.id)) ?? materialItems[0];
    append({
      inventory_item_id: nextItem?.id ?? "",
      entered_unit_id: nextItem?.base_unit_id ?? "",
      entered_quantity: "",
      unit_price: "",
    });
  };

  const onSubmit = handleSubmit(async (data) => {
    const payload = toMaterialReceiptPayload(data);
    try {
      let saved: MaterialReceipt;
      if (editingReceipt) {
        saved = await updateReceipt({
          id: editingReceipt.id,
          body: {
            ...payload,
            version: editingReceipt.version,
          },
        }).unwrap();
      } else {
        saved = await createReceipt(payload).unwrap();
      }
      saveMaterialWarehouseId(payload.warehouse_id);
      onSaved?.(saved);
      onClose();
    } catch {
      // Lỗi được hiển thị qua ProblemDetail banner bên dưới
    }
  });

  const mutationError = isEdit ? updateState.error : createState.error;
  const problem = mutationError ? toProblemDetail(mutationError) : undefined;
  const isSubmitting = createState.isLoading || updateState.isLoading;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        isEdit
          ? `Chỉnh sửa phiếu nhập nháp · ${editingReceipt?.document_no}`
          : "Tạo phiếu nhập nguyên liệu mới"
      }
    >
      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        {problem && (
          <div
            className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700"
            role="alert"
          >
            <p className="font-semibold">{problem.title}</p>
            <p className="mt-0.5">{problem.detail}</p>
            {problem.code === "stale_material_receipt_version" && (
              <p className="mt-1 text-xs font-medium">
                Phiếu vừa được cập nhật ở nơi khác. Hãy đóng cửa sổ và mở lại để lấy phiên bản mới
                nhất.
              </p>
            )}
          </div>
        )}

        {/* Header thông tin chứng từ */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Số chứng từ *"
            placeholder="VD: PN-20261226-0001"
            maxLength={50}
            error={errors.document_no?.message}
            {...register("document_no")}
          />

          <Input
            label="Ngày nhập kho *"
            type="datetime-local"
            error={errors.receipt_date?.message}
            {...register("receipt_date")}
          />

          <Input
            label="Nhà cung cấp *"
            placeholder="VD: Công ty TNHH Minh Phát"
            maxLength={150}
            error={errors.supplier_name?.message}
            {...register("supplier_name")}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="receipt-warehouse-input"
                className="block text-sm font-semibold text-slate-700"
              >
                Kho nguyên liệu *
              </label>
              {warehouseOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManualWarehouseMode((prev) => !prev)}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  {manualWarehouseMode ? "Chọn từ danh sách" : "Nhập UUID khác"}
                </button>
              )}
            </div>

            {!manualWarehouseMode && warehouseOptions.length > 0 ? (
              <select
                id="receipt-warehouse-input"
                className="field text-sm"
                value={watchedWarehouseId}
                onChange={(e) =>
                  setValue("warehouse_id", e.target.value, { shouldValidate: true })
                }
              >
                <option value="">-- Chọn kho nguyên liệu --</option>
                {warehouseOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="receipt-warehouse-input"
                className="field font-mono text-xs"
                placeholder="Nhập UUID kho nguyên liệu (VD: 019a...)"
                {...register("warehouse_id")}
              />
            )}

            {errors.warehouse_id && (
              <span className="block text-xs text-rose-600">{errors.warehouse_id.message}</span>
            )}
          </div>

          <Input
            label="Tiền tệ *"
            placeholder="VND"
            maxLength={10}
            error={errors.currency?.message}
            {...register("currency")}
          />

          <Input
            label="Tham chiếu (HĐ / PO)"
            placeholder="VD: HD-2026-0098 (tùy chọn)"
            maxLength={150}
            error={errors.reference?.message}
            {...register("reference")}
          />
        </div>

        {/* Chi tiết dòng nguyên liệu */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Danh sách nguyên liệu / bao bì nhập ({fields.length} dòng)
              </h3>
              <p className="text-xs text-slate-500">
                Chỉ áp dụng cho mặt hàng loại Nguyên liệu hoặc Bao bì đang hoạt động. Hệ số quy đổi
                sẽ được chốt snapshot từ hệ thống khi lưu.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddLine}
              disabled={materialItems.length === 0}
            >
              <Plus className="h-4 w-4" />
              Thêm dòng
            </Button>
          </div>

          {typeof errors.lines?.message === "string" && (
            <p className="text-xs font-medium text-rose-600">{errors.lines.message}</p>
          )}

          {materialItems.length === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Chưa có mặt hàng loại Nguyên liệu (material) hoặc Bao bì (packaging) nào đang hoạt
              động trong danh mục.
            </div>
          )}

          <div className="space-y-3">
            {fields.map((field, index) => {
              const currentItemId = watchedLines[index]?.inventory_item_id ?? "";
              const currentUnitId = watchedLines[index]?.entered_unit_id ?? "";
              const selectedItem = itemMap.get(currentItemId);
              const baseUnit = selectedItem ? unitMap.get(selectedItem.base_unit_id) : undefined;
              const compatibleUnits = getCompatibleUnitsForItem(selectedItem, units, currentUnitId);
              const preview = linePreviews[index];
              const lineErrors = errors.lines?.[index];

              return (
                <div
                  key={field.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    {/* Nguyên liệu */}
                    <div className="md:col-span-4">
                      <label
                        htmlFor={`line-item-${index}`}
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Nguyên liệu / Bao bì *
                      </label>
                      <select
                        id={`line-item-${index}`}
                        className="field text-sm"
                        {...register(`lines.${index}.inventory_item_id`, {
                          onChange: (e) => {
                            const nextItem = itemMap.get(e.target.value);
                            if (nextItem) {
                              setValue(`lines.${index}.entered_unit_id`, nextItem.base_unit_id, {
                                shouldValidate: true,
                              });
                            }
                          },
                        })}
                      >
                        <option value="">-- Chọn nguyên liệu --</option>
                        {materialItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.code} · {it.name}
                          </option>
                        ))}
                      </select>
                      {lineErrors?.inventory_item_id && (
                        <p className="mt-1 text-xs text-rose-600">
                          {lineErrors.inventory_item_id.message}
                        </p>
                      )}
                    </div>

                    {/* Đơn vị nhập */}
                    <div className="md:col-span-3">
                      <label
                        htmlFor={`line-unit-${index}`}
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Đơn vị nhập *
                      </label>
                      <select
                        id={`line-unit-${index}`}
                        className="field text-sm"
                        {...register(`lines.${index}.entered_unit_id`)}
                        disabled={!selectedItem}
                      >
                        <option value="">-- Chọn đơn vị --</option>
                        {compatibleUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} ({u.name})
                          </option>
                        ))}
                      </select>
                      {lineErrors?.entered_unit_id && (
                        <p className="mt-1 text-xs text-rose-600">
                          {lineErrors.entered_unit_id.message}
                        </p>
                      )}
                    </div>

                    {/* Số lượng nhập */}
                    <div className="md:col-span-2">
                      <label
                        htmlFor={`line-qty-${index}`}
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Số lượng *
                      </label>
                      <input
                        id={`line-qty-${index}`}
                        type="text"
                        inputMode="decimal"
                        placeholder="VD: 10"
                        className="field text-sm"
                        {...register(`lines.${index}.entered_quantity`)}
                      />
                      {lineErrors?.entered_quantity && (
                        <p className="mt-1 text-xs text-rose-600">
                          {lineErrors.entered_quantity.message}
                        </p>
                      )}
                    </div>

                    {/* Đơn giá */}
                    <div className="md:col-span-2">
                      <label
                        htmlFor={`line-price-${index}`}
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Đơn giá ({watchedCurrency.toUpperCase()}) *
                      </label>
                      <input
                        id={`line-price-${index}`}
                        type="text"
                        inputMode="decimal"
                        placeholder="VD: 25000"
                        className="field text-sm"
                        {...register(`lines.${index}.unit_price`)}
                      />
                      {lineErrors?.unit_price && (
                        <p className="mt-1 text-xs text-rose-600">
                          {lineErrors.unit_price.message}
                        </p>
                      )}
                    </div>

                    {/* Xóa dòng */}
                    <div className="flex items-end justify-end md:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title="Xóa dòng"
                        disabled={fields.length <= 1}
                        onClick={() => remove(index)}
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Preview quy đổi và thành tiền dòng */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-3">
                      {preview?.conversionFactor ? (
                        <span>
                          Quy đổi:{" "}
                          <strong className="text-slate-700">
                            ×{formatDecimalTrim(preview.conversionFactor.toString())}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-amber-700">Chưa xác định hệ số quy đổi</span>
                      )}

                      {preview?.baseQuantity && (
                        <span>
                          Số lượng gốc:{" "}
                          <strong className="text-sky-700">
                            {formatDecimalTrim(preview.baseQuantity.toString())}{" "}
                            {baseUnit?.symbol ?? baseUnit?.code ?? ""}
                          </strong>
                        </span>
                      )}
                    </div>

                    <div>
                      Thành tiền:{" "}
                      <strong className="text-slate-900">
                        {preview?.amount
                          ? formatReceiptMoney(preview.amount, watchedCurrency)
                          : "—"}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tổng cộng phiếu */}
          <div className="flex items-center justify-between rounded-xl bg-sky-50/80 px-4 py-3 text-sm">
            <span className="font-semibold text-slate-700">Tổng giá trị phiếu (tạm tính)</span>
            <span className="text-lg font-bold text-sky-800">
              {formatReceiptMoney(previewTotalAmount, watchedCurrency)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "Đang lưu…"
              : isEdit
                ? "Lưu thay đổi nháp"
                : "Tạo phiếu nháp"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
