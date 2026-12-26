export type MaterialReceiptStatus = "draft" | "posted" | "reversed";

export type MaterialReceiptSortBy = "created_at" | "receipt_date" | "document_no";
export type MaterialReceiptSortDir = "asc" | "desc";

export interface MaterialReceiptLine {
  tenant_id: string;
  id: string;
  receipt_id: string;
  inventory_item_id: string;
  entered_unit_id: string;
  entered_unit_code_snapshot: string;
  conversion_ratio_snapshot: string | number;
  entered_quantity: string | number;
  base_quantity: string | number;
  unit_price: string | number;
  amount: string | number;
  created_at: string;
  updated_at: string;
}

export interface MaterialReceipt {
  tenant_id: string;
  id: string;
  branch_id: string;
  warehouse_id: string;
  document_no: string;
  status: MaterialReceiptStatus;
  receipt_date: string;
  supplier_name: string;
  currency: string;
  version: number;
  reference: string | null;
  total_amount: string | number;
  created_at: string;
  updated_at: string;
  lines: MaterialReceiptLine[];
}

export interface MaterialReceiptLineRequest {
  inventory_item_id: string;
  entered_unit_id: string;
  entered_quantity: string;
  unit_price: string;
}

export interface CreateMaterialReceiptRequest {
  warehouse_id: string;
  document_no: string;
  receipt_date: string;
  supplier_name: string;
  currency: string;
  reference?: string | null;
  lines: MaterialReceiptLineRequest[];
}

export interface UpdateMaterialReceiptRequest extends CreateMaterialReceiptRequest {
  version: number;
}

export interface MaterialReceiptFilterQuery {
  status?: MaterialReceiptStatus | "";
  warehouseId?: string;
  search?: string;
  sortBy?: MaterialReceiptSortBy;
  sortDir?: MaterialReceiptSortDir;
}

export interface WarehouseOptionDto {
  id: string;
  branch_id: string;
  code: string;
  name: string;
  type: "material" | "finished_goods" | string;
  status: "active" | "inactive" | string;
}

export interface WarehouseFilterQuery {
  type?: "material" | "finished_goods";
  status?: "active" | "inactive";
}
