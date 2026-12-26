import { useMemo } from "react";
import { Lock, Pencil, Trash2 } from "lucide-react";
import { Drawer } from "@/shared/ui/Drawer";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { ErrorState, LoadingState } from "@/shared/ui/PageState";
import { toProblemDetail } from "@/shared/lib/errors";
import { useGetInventoryItemsQuery, useGetUnitsQuery } from "@/features/catalog/api";
import { useGetMaterialReceiptByIdQuery } from "../api";
import {
  formatDateTimeVi,
  formatDecimalTrim,
  formatReceiptMoney,
  shortUuid,
} from "../receiptUtils";
import type { MaterialReceipt } from "../types";

interface MaterialReceiptDetailDrawerProps {
  open: boolean;
  receiptId?: string;
  fallbackReceipt?: MaterialReceipt;
  onClose: () => void;
  onEditDraft: (receipt: MaterialReceipt) => void;
  onRequestDeleteDraft: (receipt: MaterialReceipt) => void;
}

export function MaterialReceiptDetailDrawer({
  open,
  receiptId,
  fallbackReceipt,
  onClose,
  onEditDraft,
  onRequestDeleteDraft,
}: MaterialReceiptDetailDrawerProps) {
  const {
    data: fetchedReceipt,
    isLoading,
    error,
    refetch,
  } = useGetMaterialReceiptByIdQuery(receiptId ?? "", {
    skip: !open || !receiptId,
  });

  const { data: items = [] } = useGetInventoryItemsQuery();
  const { data: units = [] } = useGetUnitsQuery();

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const receipt = fetchedReceipt ?? fallbackReceipt;
  const isDraft = receipt?.status === "draft";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="xl"
      title={
        receipt
          ? `Chi tiết phiếu nhập · ${receipt.document_no}`
          : "Chi tiết phiếu nhập nguyên liệu"
      }
    >
      {isLoading && !receipt ? (
        <LoadingState />
      ) : error && !receipt ? (
        <ErrorState problem={toProblemDetail(error)} onRetry={refetch} />
      ) : !receipt ? null : (
        <div className="space-y-5">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge status={receipt.status} />
              <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs text-slate-600 ring-1 ring-slate-200">
                v{receipt.version}
              </span>
              {!isDraft && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  Phiếu đã khóa (chỉ đọc)
                </span>
              )}
            </div>

            {isDraft && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onEditDraft(receipt)}
                >
                  <Pencil className="h-4 w-4" />
                  Sửa bản nháp
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => onRequestDeleteDraft(receipt)}
                >
                  <Trash2 className="h-4 w-4" />
                  Xóa nháp
                </Button>
              </div>
            )}
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Số chứng từ</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {receipt.document_no}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Nhà cung cấp</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {receipt.supplier_name}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Ngày nhập kho</p>
              <p className="mt-0.5 text-sm text-slate-800">
                {formatDateTimeVi(receipt.receipt_date)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Kho nguyên liệu</p>
              <p className="mt-0.5 font-mono text-xs text-slate-700" title={receipt.warehouse_id}>
                {shortUuid(receipt.warehouse_id)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tham chiếu</p>
              <p className="mt-0.5 text-sm text-slate-800">{receipt.reference || "—"}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng giá trị ({receipt.currency})</p>
              <p className="mt-0.5 text-base font-bold text-sky-700">
                {formatReceiptMoney(receipt.total_amount, receipt.currency)}
              </p>
            </div>
          </div>

          {/* Lines table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Chi tiết nguyên liệu nhập ({receipt.lines.length} dòng)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Mặt hàng</th>
                    <th className="px-4 py-2.5 text-right">SL nhập</th>
                    <th className="px-4 py-2.5 text-right">Hệ số snapshot</th>
                    <th className="px-4 py-2.5 text-right">SL quy đổi gốc</th>
                    <th className="px-4 py-2.5 text-right">Đơn giá</th>
                    <th className="px-4 py-2.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipt.lines.map((line) => {
                    const item = itemMap.get(line.inventory_item_id);
                    const baseUnit = item ? unitMap.get(item.base_unit_id) : undefined;
                    return (
                      <tr key={line.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {item?.name ?? shortUuid(line.inventory_item_id)}
                          </p>
                          {item && (
                            <p className="font-mono text-xs text-slate-500">{item.code}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-800">
                          {formatDecimalTrim(line.entered_quantity)}{" "}
                          <span className="font-mono text-xs text-slate-500">
                            {line.entered_unit_code_snapshot}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">
                          ×{formatDecimalTrim(line.conversion_ratio_snapshot)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-sky-700">
                          {formatDecimalTrim(line.base_quantity)}{" "}
                          <span className="text-xs font-normal text-slate-500">
                            {baseUnit?.symbol ?? baseUnit?.code ?? ""}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">
                          {formatReceiptMoney(line.unit_price, receipt.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {formatReceiptMoney(line.amount, receipt.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50/80">
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-right text-xs font-bold uppercase text-slate-600">
                      Tổng cộng
                    </td>
                    <td className="px-4 py-3 text-right text-base font-bold text-sky-800">
                      {formatReceiptMoney(receipt.total_amount, receipt.currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Audit timestamps */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Tạo lúc: {formatDateTimeVi(receipt.created_at)}</span>
            <span>Cập nhật lần cuối: {formatDateTimeVi(receipt.updated_at)}</span>
          </div>
        </div>
      )}
    </Drawer>
  );
}
