import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  Plus,
  Power,
  PowerOff,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/shared/ui/Button";
import { Badge } from "@/shared/ui/Badge";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/PageState";
import { ResourceWorkspace } from "@/shared/ui/ResourceWorkspace";
import { toProblemDetail } from "@/shared/lib/errors";
import {
  useGetInventoryItemsQuery,
  useGetProductsQuery,
  useGetUnitsQuery,
} from "@/features/catalog/api";
import {
  useActivateRecipeMutation,
  useDeactivateRecipeMutation,
  useGetRecipeRecordsQuery,
  useGetRecipesQuery,
} from "./api";
import { findEffectiveVersion, formatDateTimeVi, formatDecimalTrim } from "./recipeUtils";
import { CreateRecipeModal } from "./components/CreateRecipeModal";
import { RecipeDetailDrawer } from "./components/RecipeDetailDrawer";
import type { Recipe, RecipeStatus } from "./types";

type VersionFilter = "" | "has_effective" | "has_draft";

function EstimatesView() {
  const query = useGetRecipeRecordsQuery({ resource: "production/estimates" });
  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-none" />
        <div>
          <p className="font-semibold">Ước tính phụ thuộc dữ liệu tồn và giá hiện có</p>
          <p className="mt-1 text-amber-800">
            Dữ liệu tại {new Date().toLocaleString("vi-VN")} · Nguyên liệu giới hạn: Bơ lạt. Giá
            trị thiếu không được tự động coi là 0.
          </p>
        </div>
      </div>
      <ResourceWorkspace
        resource="production/estimates"
        title="Ước tính sản xuất"
        description="Ước tính số lượng có thể sản xuất, nguyên liệu giới hạn và giá thành tại một thời điểm."
        actionLabel="Tạo ước tính"
        query={query}
      />
    </div>
  );
}

function RecipesView() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RecipeStatus | "">("");
  const [versionFilter, setVersionFilter] = useState<VersionFilter>("");

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | undefined>(undefined);

  const {
    data: recipes = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetRecipesQuery(statusFilter ? { status: statusFilter } : undefined);

  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: products = [] } = useGetProductsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const [activateRecipe, activateState] = useActivateRecipeMutation();
  const [deactivateRecipe, deactivateState] = useDeactivateRecipeMutation();

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const variantMap = useMemo(() => {
    const map = new Map<string, { sku: string; name: string }>();
    for (const p of products) {
      for (const v of p.variants ?? []) {
        map.set(v.id, { sku: v.sku, name: v.name });
      }
    }
    return map;
  }, [products]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((recipe) => {
      const outputItem = itemMap.get(recipe.output_inventory_item_id);
      const variant = recipe.output_variant_id
        ? variantMap.get(recipe.output_variant_id)
        : undefined;

      const matchesSearch =
        !q ||
        recipe.name.toLowerCase().includes(q) ||
        (outputItem ? outputItem.name.toLowerCase().includes(q) || outputItem.code.toLowerCase().includes(q) : false) ||
        (variant ? variant.sku.toLowerCase().includes(q) || variant.name.toLowerCase().includes(q) : false);

      if (!matchesSearch) return false;

      if (versionFilter === "has_effective") {
        return Boolean(findEffectiveVersion(recipe.recipe_versions));
      }
      if (versionFilter === "has_draft") {
        return (recipe.recipe_versions ?? []).some((v) => v.status === "draft");
      }
      return true;
    });
  }, [recipes, search, versionFilter, itemMap, variantMap]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let effectiveCount = 0;
    let draftCount = 0;

    for (const r of recipes) {
      if (r.status === "active") activeCount += 1;
      if (findEffectiveVersion(r.recipe_versions)) effectiveCount += 1;
      if ((r.recipe_versions ?? []).some((v) => v.status === "draft")) draftCount += 1;
    }

    return {
      total: recipes.length,
      activeCount,
      effectiveCount,
      draftCount,
    };
  }, [recipes]);

  const handleToggleStatus = async (recipe: Recipe) => {
    try {
      if (recipe.status === "active") {
        await deactivateRecipe(recipe.id).unwrap();
      } else {
        await activateRecipe(recipe.id).unwrap();
      }
    } catch {
      // Problem banner handles error
    }
  };

  const actionError = activateState.error ?? deactivateState.error;
  const actionProblem = actionError ? toProblemDetail(actionError) : undefined;

  return (
    <section className="space-y-5">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Quản lý Sản xuất & Định mức
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-slate-900 sm:text-3xl">
            Công thức & Phiên bản bất biến
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Quản lý định mức nguyên liệu theo từng phiên bản hiệu lực. Phiên bản đã phát hành luôn
            bất biến và lưu snapshot quy đổi để truy vết giá vốn lịch sử.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button onClick={() => setCreateModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Tạo công thức
          </Button>
        </div>
      </header>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Tổng công thức</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Đang kích hoạt</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.activeCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-emerald-700">Có bản đang hiệu lực</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{stats.effectiveCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-amber-700">Có bản nháp (Draft)</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{stats.draftCount}</p>
        </div>
      </div>

      {actionProblem && (
        <div
          className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700"
          role="alert"
        >
          <p className="font-semibold">{actionProblem.title}</p>
          <p className="mt-0.5">{actionProblem.detail}</p>
        </div>
      )}

      {/* Main Card */}
      <div className="card overflow-hidden">
        {/* Filters */}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block w-full sm:max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="field pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên công thức, thành phẩm, SKU…"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RecipeStatus | "")}
              >
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang dùng (active)</option>
                <option value="inactive">Ngừng dùng (inactive)</option>
              </select>

              <select
                className="field text-sm"
                value={versionFilter}
                onChange={(e) => setVersionFilter(e.target.value as VersionFilter)}
              >
                <option value="">Mọi phiên bản</option>
                <option value="has_effective">Đang có bản hiệu lực</option>
                <option value="has_draft">Đang có bản nháp</option>
              </select>
            </div>
          </div>

          <span className="text-xs font-medium text-slate-500">
            {isFetching ? "Đang đồng bộ…" : `${filteredRecipes.length} công thức`}
          </span>
        </div>

        {/* Table / States */}
        {isLoading ? (
          <div className="p-8">
            <LoadingState />
          </div>
        ) : error ? (
          <div className="p-8">
            <ErrorState problem={toProblemDetail(error)} onRetry={refetch} />
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="Chưa có công thức sản xuất nào phù hợp"
              action={<Button onClick={() => setCreateModalOpen(true)}>Tạo công thức mới</Button>}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Công thức & Đầu ra</th>
                  <th className="px-5 py-3">Phiên bản hiệu lực</th>
                  <th className="px-5 py-3">Lịch sử phiên bản</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecipes.map((recipe) => {
                  const outputItem = itemMap.get(recipe.output_inventory_item_id);
                  const outputVariant = recipe.output_variant_id
                    ? variantMap.get(recipe.output_variant_id)
                    : undefined;
                  const versions = recipe.recipe_versions ?? [];
                  const effectiveVer = findEffectiveVersion(versions);
                  const latestVer = [...versions].sort((a, b) => b.version_no - a.version_no)[0];
                  const effectiveUnit = effectiveVer
                    ? unitMap.get(effectiveVer.output_unit_id)
                    : undefined;
                  const hasDraft = versions.some((v) => v.status === "draft");

                  return (
                    <tr key={recipe.id} className="bg-white hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setSelectedRecipe(recipe)}
                          className="text-left font-semibold text-slate-900 hover:text-sky-700 transition"
                        >
                          {recipe.name}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          {outputItem && (
                            <span>
                              Thành phẩm: <strong className="text-slate-700">{outputItem.name}</strong>{" "}
                              <span className="font-mono">({outputItem.code})</span>
                            </span>
                          )}
                          {outputVariant && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                              SKU: {outputVariant.sku}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        {effectiveVer ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />v{effectiveVer.version_no}
                              </span>
                              <span className="text-xs font-semibold text-slate-800">
                                {formatDecimalTrim(effectiveVer.expected_output_qty)}{" "}
                                {effectiveUnit?.symbol ?? ""}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Từ {formatDateTimeVi(effectiveVer.effective_from)}
                              {effectiveVer.effective_to
                                ? ` → ${formatDateTimeVi(effectiveVer.effective_to)}`
                                : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-amber-700 font-medium">
                            Chưa có bản hiệu lực
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setSelectedRecipe(recipe)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700 transition"
                        >
                          <GitBranch className="h-3.5 w-3.5" />
                          {versions.length} phiên bản
                          {latestVer ? ` · Mới nhất v${latestVer.version_no}` : ""}
                        </button>
                        {hasDraft && (
                          <span className="ml-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                            Có nháp
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <Badge status={recipe.status} />
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Quản lý phiên bản & định mức"
                            onClick={() => setSelectedRecipe(recipe)}
                          >
                            <Layers className="h-4 w-4 text-sky-700" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title={recipe.status === "active" ? "Ngừng dùng" : "Kích hoạt"}
                            disabled={activateState.isLoading || deactivateState.isLoading}
                            onClick={() => handleToggleStatus(recipe)}
                            className={
                              recipe.status === "active"
                                ? "text-amber-600 hover:text-amber-700"
                                : "text-emerald-600 hover:text-emerald-700"
                            }
                          >
                            {recipe.status === "active" ? (
                              <PowerOff className="h-4 w-4" />
                            ) : (
                              <Power className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Recipe Modal */}
      {createModalOpen && (
        <CreateRecipeModal open={createModalOpen} onClose={() => setCreateModalOpen(false)} />
      )}

      {/* Recipe Detail & Versions Drawer */}
      {selectedRecipe && (
        <RecipeDetailDrawer
          open={Boolean(selectedRecipe)}
          onClose={() => setSelectedRecipe(undefined)}
          recipe={selectedRecipe}
        />
      )}
    </section>
  );
}

export default function RecipesPage() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/estimates")) {
    return <EstimatesView />;
  }
  return <RecipesView />;
}
