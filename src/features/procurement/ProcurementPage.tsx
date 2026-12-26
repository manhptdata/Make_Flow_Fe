import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import {
  ArrowUpDown,
  Eye,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { Badge } from "@/shared/ui/Badge";
import { Modal } from "@/shared/ui/Modal";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/PageState";
import { toProblemDetail } from "@/shared/lib/errors";
import {
  useDeleteMaterialReceiptMutation,
  useGetMaterialReceiptsQuery,
  useGetWarehousesQuery,
} from "./api";
import {
  buildWarehouseOptions,
  formatDateTimeVi,
  formatReceiptMoney,
  shortUuid,
} from "./receiptUtils";
import { MaterialReceiptFormModal } from "./components/MaterialReceiptFormModal";
import { MaterialReceiptDetailDrawer } from "./components/MaterialReceiptDetailDrawer";
import type {
  MaterialReceipt,
  MaterialReceiptSortBy,
  MaterialReceiptSortDir,
  MaterialReceiptStatus,
} from "./types";

export default function ProcurementPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<MaterialReceiptStatus | "">("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [sortBy, setSortBy] = useState<MaterialReceiptSortBy>("created_at");
  const [sortDir, setSortDir] = useState<MaterialReceiptSortDir>("desc");

  const [formOpen, setFormOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<MaterialReceipt | undefined>(undefined);
  const [detailReceipt, setDetailReceipt] = useState<MaterialReceipt | undefined>(undefined);
  const [deletingReceipt, setDeletingReceipt] = useState<MaterialReceipt | undefined>(undefined);

  const queryArgs = useMemo(
    () => ({
      status: statusFilter || undefined,
      warehouseId: warehouseFilter || undefined,
      search: search.trim() || undefined,
      sortBy,
      sortDir,
    }),
    [statusFilter, warehouseFilter, search, sortBy, sortDir],
  );

  const {
    data: receipts = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetMaterialReceiptsQuery(queryArgs);

  const { data: materialWarehouses = [] } = useGetWarehousesQuery({
    type: "material",
    status: "active",
  });

  const [deleteReceipt, deleteState] = useDeleteMaterialReceiptMutation();

  const warehouseOptions = useMemo(() => {
    const apiOptions = materialWarehouses.map((w) => ({
      id: w.id,
      label: `${w.code} · ${w.name}`,
    }));
    const seen = new Set(apiOptions.map((o) => o.id));
    const fallbackOptions = buildWarehouseOptions(receipts).filter((o) => !seen.has(o.id));
    return [...apiOptions, ...fallbackOptions];
  }, [materialWarehouses, receipts]);

  const stats = useMemo(() => {
    let draftCount = 0;
    let postedCount = 0;
    let totalAmount = new Decimal(0);
    const currencies = new Set<string>();

    for (const r of receipts) {
      if (r.status === "draft") draftCount += 1;
      if (r.status === "posted") postedCount += 1;
      currencies.add(r.currency || "VND");
      try {
        totalAmount = totalAmount.plus(new Decimal(r.total_amount ?? 0));
      } catch {
        // Bỏ qua giá trị lỗi định dạng
      }
    }

    return {
      total: receipts.length,
      draftCount,
      postedCount,
      totalAmount,
      singleCurrency: currencies.size === 1 ? Array.from(currencies)[0] : "VND",
      multiCurrency: currencies.size > 1,
    };
  }, [receipts]);

  const handleOpenCreate = () => {
    setEditingReceipt(undefined);
    setFormOpen(true);
  };

  const handleOpenEdit = (receipt: MaterialReceipt) => {
    setDetailReceipt(undefined);
    setEditingReceipt(receipt);
    setFormOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingReceipt) return;
    try {
      await deleteReceipt(deletingReceipt.id).unwrap();
      if (detailReceipt?.id === deletingReceipt.id) {
        setDetailReceipt(undefined);
      }
      setDeletingReceipt(undefined);
    } catch {
      // Lỗi hiển thị trong banner
    }
  };

  const deleteProblem = deleteState.error ? toProblemDetail(deleteState.error) : undefined;

  return (
    <section className="space-y-5">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              <PackageCheck className="h-3.5 w-3.5" /> Mua hàng & Nhập kho nguyên liệu
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-slate-900 sm:text-3xl">
            Phiếu nhập nguyên liệu
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Lập và quản lý phiếu nhập nguyên liệu, bao bì vào kho nguyên liệu. Hệ thống tự động chốt
            snapshot đơn vị và quy đổi về đơn vị gốc.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" />
            Tạo phiếu nhập
          </Button>
        </div>
      </header>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Tổng số phiếu</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-amber-700">Bản nháp (Draft)</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{stats.draftCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-sky-700">Đã ghi sổ (Posted)</p>
          <p className="mt-1 text-2xl font-bold text-sky-700">{stats.postedCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-emerald-700">Tổng giá trị hiển thị</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {stats.multiCurrency
              ? "Đa tiền tệ"
              : formatReceiptMoney(stats.totalAmount, stats.singleCurrency)}
          </p>
        </div>
      </div>

      {deleteProblem && (
        <div
          className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700"
          role="alert"
        >
          <p className="font-semibold">{deleteProblem.title}</p>
          <p className="mt-0.5">{deleteProblem.detail}</p>
        </div>
      )}

      {/* Main Card */}
      <div className="card overflow-hidden">
        {/* Filters */}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <label className="relative block w-full sm:max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="field pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm số chứng từ, nhà cung cấp…"
              />
            </label>

            <select
              aria-label="Lọc theo trạng thái"
              className="field text-sm sm:w-auto"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as MaterialReceiptStatus | "")}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="draft">Bản nháp (draft)</option>
              <option value="posted">Đã ghi sổ (posted)</option>
              <option value="reversed">Đã đảo sổ (reversed)</option>
            </select>

            {warehouseOptions.length > 1 && (
              <select
                aria-label="Lọc theo kho"
                className="field text-sm sm:w-auto"
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
              >
                <option value="">Tất cả kho</option>
                {warehouseOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Sắp xếp theo"
                className="field text-sm sm:w-auto"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as MaterialReceiptSortBy)}
              >
                <option value="created_at">Ngày tạo</option>
                <option value="receipt_date">Ngày nhập</option>
                <option value="document_no">Số chứng từ</option>
              </select>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                title={sortDir === "desc" ? "Giảm dần" : "Tăng dần"}
                onClick={() => setSortDir((prev) => (prev === "desc" ? "asc" : "desc"))}
              >
                <ArrowUpDown className="h-4 w-4" />
                {sortDir === "desc" ? "Mới nhất" : "Cũ nhất"}
              </Button>
            </div>
          </div>

          <span className="text-xs font-medium text-slate-500">
            {isFetching ? "Đang đồng bộ…" : `${receipts.length} phiếu nhập`}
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
        ) : receipts.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="Chưa có phiếu nhập nguyên liệu nào phù hợp"
              action={<Button onClick={handleOpenCreate}>Tạo phiếu nhập đầu tiên</Button>}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Số chứng từ</th>
                  <th className="px-5 py-3">Nhà cung cấp & Kho</th>
                  <th className="px-5 py-3">Ngày nhập</th>
                  <th className="px-5 py-3 text-center">Số dòng</th>
                  <th className="px-5 py-3 text-right">Tổng tiền</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.map((receipt) => {
                  const isDraft = receipt.status === "draft";
                  return (
                    <tr
                      key={receipt.id}
                      className="bg-white transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setDetailReceipt(receipt)}
                          className="font-mono font-bold text-slate-900 transition hover:text-sky-700"
                        >
                          {receipt.document_no}
                        </button>
                        {receipt.reference && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            Tham chiếu: {receipt.reference}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-800">{receipt.supplier_name}</p>
                        <p
                          className="mt-0.5 font-mono text-[11px] text-slate-400"
                          title={receipt.warehouse_id}
                        >
                          Kho: {shortUuid(receipt.warehouse_id)}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {formatDateTimeVi(receipt.receipt_date)}
                      </td>

                      <td className="px-5 py-4 text-center">
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {receipt.lines.length} dòng
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right font-semibold text-slate-900">
                        {formatReceiptMoney(receipt.total_amount, receipt.currency)}
                      </td>

                      <td className="px-5 py-4">
                        <Badge status={receipt.status} />
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Xem chi tiết"
                            onClick={() => setDetailReceipt(receipt)}
                          >
                            <Eye className="h-4 w-4 text-sky-700" />
                          </Button>
                          {isDraft && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Sửa bản nháp"
                                onClick={() => handleOpenEdit(receipt)}
                              >
                                <Pencil className="h-4 w-4 text-slate-700" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Xóa phiếu nháp"
                                onClick={() => setDeletingReceipt(receipt)}
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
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

      {/* Create / Edit Draft Modal */}
      {formOpen && (
        <MaterialReceiptFormModal
          open={formOpen}
          editingReceipt={editingReceipt}
          warehouseOptions={warehouseOptions}
          onClose={() => {
            setFormOpen(false);
            setEditingReceipt(undefined);
          }}
        />
      )}

      {/* Detail Drawer */}
      {detailReceipt && (
        <MaterialReceiptDetailDrawer
          open={Boolean(detailReceipt)}
          receiptId={detailReceipt.id}
          fallbackReceipt={detailReceipt}
          onClose={() => setDetailReceipt(undefined)}
          onEditDraft={handleOpenEdit}
          onRequestDeleteDraft={(receipt) => setDeletingReceipt(receipt)}
        />
      )}

      {/* Delete Draft Confirm Modal */}
      <Modal
        open={Boolean(deletingReceipt)}
        onClose={() => setDeletingReceipt(undefined)}
        title="Xác nhận xóa phiếu nhập nháp"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Bạn có chắc chắn muốn xóa phiếu nhập nháp{" "}
            <strong className="font-mono text-slate-900">{deletingReceipt?.document_no}</strong>{" "}
            của nhà cung cấp{" "}
            <strong className="text-slate-900">{deletingReceipt?.supplier_name}</strong>? Hành động
            này không thể hoàn tác.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setDeletingReceipt(undefined)}
              disabled={deleteState.isLoading}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              onClick={handleConfirmDelete}
              disabled={deleteState.isLoading}
            >
              {deleteState.isLoading ? "Đang xóa…" : "Xác nhận xóa"}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
