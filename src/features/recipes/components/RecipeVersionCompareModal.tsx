import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Modal } from "@/shared/ui/Modal";
import { Badge } from "@/shared/ui/Badge";
import { Select } from "@/shared/ui/Field";
import type { InventoryItem, Unit } from "@/features/catalog/types";
import {
  diffRecipeComponents,
  formatDateTimeVi,
  formatDecimalTrim,
  wasteRateToPercentText,
  type ComponentDiffKind,
} from "../recipeUtils";
import type { Recipe, RecipeComponent } from "../types";

interface RecipeVersionCompareModalProps {
  open: boolean;
  onClose: () => void;
  recipe: Recipe;
  items: InventoryItem[];
  units: Unit[];
  initialBaseVersionId?: string;
  initialTargetVersionId?: string;
}

const diffBadges: Record<ComponentDiffKind, { label: string; className: string }> = {
  added: { label: "Thêm mới", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  removed: { label: "Đã bỏ", className: "bg-rose-50 text-rose-700 border-rose-200" },
  changed: { label: "Thay đổi", className: "bg-amber-50 text-amber-700 border-amber-200" },
  unchanged: { label: "Giữ nguyên", className: "bg-slate-50 text-slate-500 border-slate-200" },
};

export function RecipeVersionCompareModal({
  open,
  onClose,
  recipe,
  items,
  units,
  initialBaseVersionId,
  initialTargetVersionId,
}: RecipeVersionCompareModalProps) {
  const sortedAsc = useMemo(
    () => [...(recipe.recipe_versions ?? [])].sort((a, b) => a.version_no - b.version_no),
    [recipe.recipe_versions],
  );

  const defaultBaseId = initialBaseVersionId ?? sortedAsc[0]?.id ?? "";
  const defaultTargetId =
    initialTargetVersionId ?? sortedAsc[sortedAsc.length - 1]?.id ?? sortedAsc[0]?.id ?? "";

  const [baseId, setBaseId] = useState(defaultBaseId);
  const [targetId, setTargetId] = useState(defaultTargetId);

  const baseVersion = sortedAsc.find((v) => v.id === baseId) ?? sortedAsc[0];
  const targetVersion =
    sortedAsc.find((v) => v.id === targetId) ?? sortedAsc[sortedAsc.length - 1];

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const diffRows = useMemo(() => {
    if (!baseVersion || !targetVersion) return [];
    return diffRecipeComponents(
      baseVersion.recipe_components ?? [],
      targetVersion.recipe_components ?? [],
    );
  }, [baseVersion, targetVersion]);

  const formatComponentCell = (comp?: RecipeComponent) => {
    if (!comp) return <span className="text-slate-400">—</span>;
    const unit = unitMap.get(comp.unit_id);
    const wastePct = wasteRateToPercentText(comp.waste_rate);
    return (
      <div className="space-y-0.5">
        <p className="font-semibold text-slate-900">
          {formatDecimalTrim(comp.quantity)} {unit?.symbol ?? ""}
          {wastePct !== "0" && (
            <span className="ml-1.5 text-xs font-normal text-amber-700">
              (hao hụt {wastePct}%)
            </span>
          )}
        </p>
        {comp.normalized_base_qty && (
          <p className="text-xs text-slate-500">
            Chuẩn hóa: {formatDecimalTrim(comp.normalized_base_qty)} (hệ số{" "}
            {formatDecimalTrim(comp.conversion_factor_snapshot)})
          </p>
        )}
      </div>
    );
  };

  if (!baseVersion || !targetVersion) return null;

  const baseOutputUnit = unitMap.get(baseVersion.output_unit_id);
  const targetOutputUnit = unitMap.get(targetVersion.output_unit_id);

  return (
    <Modal open={open} size="xl" title={`So sánh phiên bản — ${recipe.name}`} onClose={onClose}>
      <div className="space-y-5">
        {/* Selectors */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-11 sm:items-end">
          <div className="sm:col-span-5">
            <Select
              label="Phiên bản gốc (A)"
              value={baseVersion.id}
              onChange={(e) => setBaseId(e.target.value)}
            >
              {sortedAsc.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version_no} ({v.status})
                </option>
              ))}
            </Select>
          </div>
          <div className="hidden sm:flex sm:col-span-1 sm:justify-center sm:pb-2.5">
            <ArrowRight className="h-5 w-5 text-slate-400" />
          </div>
          <div className="sm:col-span-5">
            <Select
              label="Phiên bản đối chiếu (B)"
              value={targetVersion.id}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {sortedAsc.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version_no} ({v.status})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Summary Output & Effective Comparison */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { title: `Phiên bản gốc v${baseVersion.version_no}`, ver: baseVersion, outUnit: baseOutputUnit },
            { title: `Phiên bản đối chiếu v${targetVersion.version_no}`, ver: targetVersion, outUnit: targetOutputUnit },
          ].map(({ title, ver, outUnit }) => (
            <div key={ver.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">{title}</span>
                <Badge status={ver.status} />
              </div>
              <p className="text-xs text-slate-600">
                Sản lượng chuẩn:{" "}
                <strong className="text-slate-900">
                  {formatDecimalTrim(ver.expected_output_qty)} {outUnit?.symbol ?? ""}
                </strong>
                {ver.normalized_output_base_qty && (
                  <span className="ml-1 text-slate-500">
                    (gốc: {formatDecimalTrim(ver.normalized_output_base_qty)})
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-600">
                Hiệu lực:{" "}
                <strong className="text-slate-800">
                  {ver.effective_from ? formatDateTimeVi(ver.effective_from) : "Chưa đặt"} →{" "}
                  {ver.effective_to ? formatDateTimeVi(ver.effective_to) : "Không giới hạn"}
                </strong>
              </p>
            </div>
          ))}
        </div>

        {/* Components diff table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Nguyên liệu / Bao bì</th>
                <th className="px-4 py-3">Phiên bản v{baseVersion.version_no}</th>
                <th className="px-4 py-3">Phiên bản v{targetVersion.version_no}</th>
                <th className="px-4 py-3 text-right">Thay đổi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {diffRows.map((row) => {
                const mat = itemMap.get(row.material_item_id);
                const badge = diffBadges[row.kind];
                return (
                  <tr
                    key={row.material_item_id}
                    className={
                      row.kind === "added"
                        ? "bg-emerald-50/30"
                        : row.kind === "removed"
                          ? "bg-rose-50/30"
                          : row.kind === "changed"
                            ? "bg-amber-50/30"
                            : "bg-white"
                    }
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{mat?.name ?? row.material_item_id}</p>
                      {mat && <p className="font-mono text-xs text-slate-500">{mat.code}</p>}
                    </td>
                    <td className="px-4 py-3 text-sm">{formatComponentCell(row.before)}</td>
                    <td className="px-4 py-3 text-sm">{formatComponentCell(row.after)}</td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
