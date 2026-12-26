import { useMemo, useState } from "react";
import {
  Archive,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit,
  GitCompare,
  Lock,
  Plus,
  Power,
  PowerOff,
  Send,
  X,
} from "lucide-react";
import { Drawer } from "@/shared/ui/Drawer";
import { Button } from "@/shared/ui/Button";
import { Badge } from "@/shared/ui/Badge";
import { toProblemDetail } from "@/shared/lib/errors";
import {
  useGetInventoryItemsQuery,
  useGetProductsQuery,
  useGetUnitsQuery,
} from "@/features/catalog/api";
import {
  useActivateRecipeMutation,
  useCloneRecipeVersionMutation,
  useDeactivateRecipeMutation,
  useGetRecipeByIdQuery,
  useLazyGetEffectiveRecipeVersionQuery,
  useRetireRecipeVersionMutation,
  useUpdateRecipeMutation,
} from "../api";
import {
  formatDateTimeVi,
  formatDecimalTrim,
  isVersionEffectiveAt,
  toDateTimeLocalValue,
  toIsoOrNull,
  wasteRateToPercentText,
} from "../recipeUtils";
import type { Recipe, RecipeVersion } from "../types";
import { RecipeVersionFormModal } from "./RecipeVersionFormModal";
import { PublishRecipeVersionModal } from "./PublishRecipeVersionModal";
import { CloseEffectiveModal } from "./CloseEffectiveModal";
import { RecipeVersionCompareModal } from "./RecipeVersionCompareModal";

interface RecipeDetailDrawerProps {
  open: boolean;
  onClose: () => void;
  recipe?: Recipe;
}

export function RecipeDetailDrawer({ open, onClose, recipe }: RecipeDetailDrawerProps) {
  const { data: latestRecipe = recipe } = useGetRecipeByIdQuery(recipe?.id ?? "", {
    skip: !recipe?.id,
  });

  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: products = [] } = useGetProductsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const [updateRecipe, updateRecipeState] = useUpdateRecipeMutation();
  const [activateRecipe, activateRecipeState] = useActivateRecipeMutation();
  const [deactivateRecipe, deactivateRecipeState] = useDeactivateRecipeMutation();
  const [cloneVersion, cloneState] = useCloneRecipeVersionMutation();
  const [retireVersion, retireState] = useRetireRecipeVersionMutation();
  const [triggerEffectiveLookup, effectiveLookupState] = useLazyGetEffectiveRecipeVersionQuery();

  // State sửa tên công thức
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [lookupAsOf, setLookupAsOf] = useState(() =>
    toDateTimeLocalValue(new Date().toISOString()),
  );

  // Sub-modals
  const [versionModalState, setVersionModalState] = useState<{
    open: boolean;
    draft?: RecipeVersion;
  }>({ open: false });
  const [publishTarget, setPublishTarget] = useState<RecipeVersion | undefined>(undefined);
  const [closeEffectiveTarget, setCloseEffectiveTarget] = useState<RecipeVersion | undefined>(
    undefined,
  );
  const [compareOpen, setCompareOpen] = useState(false);

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const variantMap = useMemo(() => {
    const map = new Map<string, { sku: string; name: string; productName: string }>();
    for (const p of products) {
      for (const v of p.variants ?? []) {
        map.set(v.id, { sku: v.sku, name: v.name, productName: p.name });
      }
    }
    return map;
  }, [products]);

  const sortedVersions = useMemo(() => {
    return [...(latestRecipe?.recipe_versions ?? [])].sort(
      (a, b) => b.version_no - a.version_no,
    );
  }, [latestRecipe]);

  if (!latestRecipe) return null;

  const outputItem = itemMap.get(latestRecipe.output_inventory_item_id);
  const outputVariant = latestRecipe.output_variant_id
    ? variantMap.get(latestRecipe.output_variant_id)
    : undefined;

  const actionError =
    updateRecipeState.error ??
    activateRecipeState.error ??
    deactivateRecipeState.error ??
    cloneState.error ??
    retireState.error;
  const actionProblem = actionError ? toProblemDetail(actionError) : undefined;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    try {
      await updateRecipe({
        id: latestRecipe.id,
        body: {
          name: nameInput.trim(),
          version: latestRecipe.version,
        },
      }).unwrap();
      setEditingName(false);
    } catch {
      // Problem banner handles error
    }
  };

  const handleToggleRecipeStatus = async () => {
    try {
      if (latestRecipe.status === "active") {
        await deactivateRecipe(latestRecipe.id).unwrap();
      } else {
        await activateRecipe(latestRecipe.id).unwrap();
      }
    } catch {
      // Problem banner handles error
    }
  };

  const handleClone = async (ver: RecipeVersion) => {
    try {
      await cloneVersion({ recipeId: latestRecipe.id, versionId: ver.id }).unwrap();
    } catch {
      // Problem banner handles error
    }
  };

  const handleRetire = async (ver: RecipeVersion) => {
    try {
      await retireVersion({ recipeId: latestRecipe.id, versionId: ver.id }).unwrap();
    } catch {
      // Problem banner handles error
    }
  };

  const handleLookupEffective = async (e: React.FormEvent) => {
    e.preventDefault();
    const asOfIso = toIsoOrNull(lookupAsOf);
    await triggerEffectiveLookup({
      recipeId: latestRecipe.id,
      asOf: asOfIso ?? undefined,
    });
  };

  return (
    <>
      <Drawer
        open={open}
        size="xl"
        title={`Chi tiết công thức: ${latestRecipe.name}`}
        onClose={onClose}
      >
        <div className="space-y-6">
          {actionProblem && (
            <div
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
              role="alert"
            >
              <p className="font-semibold">{actionProblem.title}</p>
              <p className="mt-0.5">{actionProblem.detail}</p>
            </div>
          )}

          {/* Header Summary Card */}
          <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">
                  Công thức sản xuất
                </p>
                {editingName ? (
                  <form onSubmit={handleSaveName} className="mt-1.5 flex items-center gap-2">
                    <input
                      className="field text-sm font-semibold"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      maxLength={255}
                      autoFocus
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={updateRecipeState.isLoading || !nameInput.trim()}
                      title="Lưu tên công thức"
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingName(false)}
                      title="Hủy"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </form>
                ) : (
                  <div className="mt-1 flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{latestRecipe.name}</h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Sửa tên công thức"
                      onClick={() => {
                        setNameInput(latestRecipe.name);
                        setEditingName(true);
                      }}
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Badge status={latestRecipe.status} />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleToggleRecipeStatus}
                  disabled={activateRecipeState.isLoading || deactivateRecipeState.isLoading}
                >
                  {latestRecipe.status === "active" ? (
                    <>
                      <PowerOff className="h-3.5 w-3.5 text-amber-600" />
                      Ngừng dùng
                    </>
                  ) : (
                    <>
                      <Power className="h-3.5 w-3.5 text-emerald-600" />
                      Kích hoạt
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 border-t border-sky-200/60 pt-3 text-xs text-slate-700 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Thành phẩm kho đầu ra: </span>
                <strong className="text-slate-900">
                  {outputItem ? `[${outputItem.code}] ${outputItem.name}` : "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Biến thể liên kết: </span>
                <strong className="text-slate-900">
                  {outputVariant
                    ? `[${outputVariant.sku}] ${outputVariant.name}`
                    : "Áp dụng chung thành phẩm"}
                </strong>
              </div>
            </div>
          </div>

          {/* Versions Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Lịch sử phiên bản ({sortedVersions.length})
              </h3>
              <p className="text-xs text-slate-500">
                Chỉ bản nháp (Draft) được phép chỉnh sửa. Để thay đổi công thức đã phát hành, hãy
                nhân bản thành phiên bản mới.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sortedVersions.length >= 2 && (
                <Button variant="secondary" size="sm" onClick={() => setCompareOpen(true)}>
                  <GitCompare className="h-4 w-4" />
                  So sánh phiên bản
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => setVersionModalState({ open: true, draft: undefined })}
              >
                <Plus className="h-4 w-4" />
                Tạo bản nháp mới
              </Button>
            </div>
          </div>

          {/* Tra cứu phiên bản hiệu lực theo thời điểm (GET /recipes/:id/versions/effective?as_of=) */}
          <form
            onSubmit={handleLookupEffective}
            className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <label className="block flex-1 text-xs font-medium text-slate-700">
                Kiểm tra phiên bản hiệu lực tại thời điểm (as_of)
                <input
                  type="datetime-local"
                  className="field mt-1 text-xs"
                  value={lookupAsOf}
                  onChange={(e) => setLookupAsOf(e.target.value)}
                />
              </label>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={effectiveLookupState.isFetching}
              >
                <CalendarClock className="h-4 w-4" />
                {effectiveLookupState.isFetching ? "Đang tra cứu…" : "Tra cứu hiệu lực"}
              </Button>
            </div>

            {effectiveLookupState.isError && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {toProblemDetail(effectiveLookupState.error).detail}
              </p>
            )}

            {effectiveLookupState.isSuccess && effectiveLookupState.data && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                <span>
                  Phiên bản hiệu lực:{" "}
                  <strong className="font-mono">v{effectiveLookupState.data.version_no}</strong> ·{" "}
                  Sản lượng{" "}
                  <strong>
                    {formatDecimalTrim(effectiveLookupState.data.expected_output_qty)}{" "}
                    {unitMap.get(effectiveLookupState.data.output_unit_id)?.symbol ?? ""}
                  </strong>
                </span>
                <span className="text-emerald-700">
                  [{formatDateTimeVi(effectiveLookupState.data.effective_from)} →{" "}
                  {effectiveLookupState.data.effective_to
                    ? formatDateTimeVi(effectiveLookupState.data.effective_to)
                    : "Không giới hạn"}
                  )
                </span>
              </div>
            )}
          </form>

          {/* Versions List */}
          <div className="space-y-4">
            {sortedVersions.map((ver) => {
              const outputUnit = unitMap.get(ver.output_unit_id);
              const outputBaseUnit = outputItem
                ? unitMap.get(outputItem.base_unit_id)
                : undefined;
              const effectiveNow = isVersionEffectiveAt(ver);
              const isImmutable = ver.status !== "draft";

              return (
                <article
                  key={ver.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    effectiveNow
                      ? "border-emerald-300 bg-emerald-50/20"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  {/* Version Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-slate-900">
                          v{ver.version_no}
                        </span>
                        <Badge status={ver.status} />
                        {effectiveNow && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Đang hiệu lực
                          </span>
                        )}
                        {isImmutable && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            <Lock className="h-3 w-3" /> Bất biến
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>
                          Sản lượng chuẩn:{" "}
                          <strong className="text-slate-900">
                            {formatDecimalTrim(ver.expected_output_qty)} {outputUnit?.symbol ?? ""}
                          </strong>
                          {ver.normalized_output_base_qty && (
                            <span className="ml-1 text-slate-500">
                              (Snapshot: {formatDecimalTrim(ver.normalized_output_base_qty)}{" "}
                              {outputBaseUnit?.symbol ?? ""}, hệ số{" "}
                              {formatDecimalTrim(ver.output_conversion_factor_snapshot)})
                            </span>
                          )}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600">
                        Hiệu lực:{" "}
                        <strong className="text-slate-800">
                          {ver.effective_from ? formatDateTimeVi(ver.effective_from) : "Chưa đặt"} →{" "}
                          {ver.effective_to ? formatDateTimeVi(ver.effective_to) : "Không giới hạn"}
                        </strong>
                        {ver.published_at && (
                          <span className="ml-2 text-slate-400">
                            · Phát hành lúc {formatDateTimeVi(ver.published_at)}
                          </span>
                        )}
                      </p>
                    </div>

                    {/* Version Lifecycle Actions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ver.status === "draft" && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setVersionModalState({ open: true, draft: ver })}
                          >
                            <Edit className="h-3.5 w-3.5" />
                            Sửa bản nháp
                          </Button>
                          <Button size="sm" onClick={() => setPublishTarget(ver)}>
                            <Send className="h-3.5 w-3.5" />
                            Phát hành
                          </Button>
                        </>
                      )}

                      {ver.status === "published" && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={cloneState.isLoading}
                            onClick={() => handleClone(ver)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Nhân bản thành nháp
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setCloseEffectiveTarget(ver)}
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            Đóng hiệu lực
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            disabled={retireState.isLoading}
                            onClick={() => handleRetire(ver)}
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Ngừng hiệu lực
                          </Button>
                        </>
                      )}

                      {ver.status === "retired" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={cloneState.isLoading}
                          onClick={() => handleClone(ver)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Nhân bản thành nháp
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Components Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Nguyên liệu / Bao bì</th>
                          <th className="px-3 py-2">Định lượng</th>
                          <th className="px-3 py-2">Hao hụt</th>
                          {isImmutable && <th className="px-3 py-2">Snapshot chuẩn hóa</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(ver.recipe_components ?? []).map((comp) => {
                          const mat = itemMap.get(comp.material_item_id);
                          const unit = unitMap.get(comp.unit_id);
                          const matBaseUnit = mat ? unitMap.get(mat.base_unit_id) : undefined;
                          return (
                            <tr key={comp.id} className="bg-white">
                              <td className="px-3 py-2">
                                <span className="font-semibold text-slate-900">
                                  {mat?.name ?? comp.material_item_id}
                                </span>
                                {mat && (
                                  <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                                    ({mat.code})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-semibold text-slate-800">
                                {formatDecimalTrim(comp.quantity)} {unit?.symbol ?? ""}
                              </td>
                              <td className="px-3 py-2 text-slate-600">
                                {wasteRateToPercentText(comp.waste_rate)}%
                              </td>
                              {isImmutable && (
                                <td className="px-3 py-2 font-mono text-slate-700">
                                  {comp.normalized_base_qty ? (
                                    <span>
                                      {formatDecimalTrim(comp.normalized_base_qty)}{" "}
                                      {matBaseUnit?.symbol ?? ""} (×
                                      {formatDecimalTrim(comp.conversion_factor_snapshot)})
                                    </span>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </Drawer>

      {/* Modals */}
      {versionModalState.open && (
        <RecipeVersionFormModal
          open={versionModalState.open}
          onClose={() => setVersionModalState({ open: false })}
          recipe={latestRecipe}
          draftVersion={versionModalState.draft}
        />
      )}

      {publishTarget && (
        <PublishRecipeVersionModal
          open={Boolean(publishTarget)}
          onClose={() => setPublishTarget(undefined)}
          recipe={latestRecipe}
          version={publishTarget}
        />
      )}

      {closeEffectiveTarget && (
        <CloseEffectiveModal
          open={Boolean(closeEffectiveTarget)}
          onClose={() => setCloseEffectiveTarget(undefined)}
          recipe={latestRecipe}
          version={closeEffectiveTarget}
        />
      )}

      {compareOpen && (
        <RecipeVersionCompareModal
          open={compareOpen}
          onClose={() => setCompareOpen(false)}
          recipe={latestRecipe}
          items={items}
          units={units}
        />
      )}
    </>
  );
}
