import type { ListItem, SessionUser } from "@/shared/types/api";
import type { InventoryItem, Product, Unit } from "@/features/catalog/types";
import type { Recipe } from "@/features/recipes/types";
import type { MaterialReceipt } from "@/features/procurement/types";

const now = new Date().toISOString();
const item = (
  code: string,
  name: string,
  description: string,
  quantity?: string,
  unit?: string,
  amount?: string,
  status: ListItem["status"] = "active",
): ListItem => ({
  id: crypto.randomUUID(),
  code,
  name,
  description,
  quantity,
  unit,
  amount,
  status,
  updated_at: now,
});

export const sessionUser: SessionUser = {
  id: "019a4d89-6c49-7da3-8120-001122334455",
  full_name: "Nguyễn Minh",
  email: "owner@makeflow.local",
  role: "owner",
  permissions: ["*"],
  workspace: {
    id: "019a4d89-6c49-7da3-8120-667788990011",
    name: "MakeFlow Demo",
    branch_name: "Cửa hàng trung tâm",
  },
};

const catalogUnits = [
  item("KG", "Kilogram", "Đơn vị khối lượng cơ sở"),
  item("G", "Gram", "1 kg = 1.000 g"),
  item("PCS", "Chiếc", "Đơn vị đếm thành phẩm"),
];
const catalogItems = [
  item("NL-BOT-01", "Bột mì số 13", "Nguyên liệu chính", "12.5", "kg", "312500"),
  item("NL-BO-01", "Bơ lạt", "Bảo quản mát", "8.2", "kg", "1476000"),
  item("NL-DUONG", "Đường trắng", "Nguyên liệu", "25", "kg", "750000"),
];
const catalogProducts = [
  item("SP-BMB-01", "Bánh mì bơ", "Thành phẩm bán tại quầy", "96", "chiếc", "1728000"),
  item("SP-BSC-01", "Bánh sừng bò", "Thành phẩm", "42", "chiếc", "1260000"),
  item("SP-BQN-01", "Bánh quy nguyên cám", "Gói 200 g", "28", "gói", "980000"),
];

export const resources: Record<string, ListItem[]> = {
  "catalog/units": catalogUnits,
  "catalog/items": catalogItems,
  "catalog/products": catalogProducts,
  recipes: [
    item(
      "CT-BMB-V3",
      "Bánh mì bơ · Phiên bản 3",
      "5 kg bột cho 100 chiếc",
      undefined,
      undefined,
      "365000",
      "active",
    ),
    item(
      "CT-BSC-V2",
      "Bánh sừng bò · Phiên bản 2",
      "Công thức đang áp dụng",
      undefined,
      undefined,
      "620000",
      "active",
    ),
  ],
  "production/estimates": [
    item(
      "EST-0021",
      "Ước tính Bánh mì bơ",
      "Tối đa 250 chiếc · Giới hạn bởi bơ lạt",
      "250",
      "chiếc",
      "912500",
      "completed",
    ),
  ],
  "inventory/receipts": [
    item("GR-0026", "Nhập nguyên liệu Minh Phát", "3 dòng nguyên liệu", "75", "kg", "2850000", "draft"),
    item("GR-0025", "Nhập bột và đường", "Đã ghi sổ", "120", "kg", "3960000", "posted"),
  ],
  "inventory/balances": [...catalogItems, ...catalogProducts],
  "inventory/movements": [
    item("MOV-0089", "Nhập kho từ GR-0025", "Bột mì +50 kg", "50", "kg", "1250000", "posted"),
    item("MOV-0090", "Tiêu hao cho WO-0018", "Bột mì -5 kg", "-5", "kg", "125000", "posted"),
  ],
  "inventory/adjustments": [
    item("ADJ-0004", "Điều chỉnh kiểm kê tháng 10", "Lệch thực tế 0,5 kg", "-0.5", "kg", "12500", "posted"),
  ],
  "production/batches": [
    item(
      "WO-0018",
      "Sản xuất Bánh mì bơ",
      "100 kế hoạch · 96 đạt · 4 hỏng",
      "100",
      "chiếc",
      "365000",
      "rejected",
    ),
    item("WO-0019", "Sản xuất Bánh sừng bò", "Đang thực hiện", "60", "chiếc", "620000", "pending"),
  ],
  "sales/orders": [
    item("SO-0109", "Đơn tại quầy #0109", "Tiền mặt · 3 sản phẩm", "3", "sản phẩm", "105000", "completed"),
    item("SO-0108", "Đơn tại quầy #0108", "Chuyển khoản", "2", "sản phẩm", "65000", "completed"),
  ],
  "admin/users": [
    item(
      "USR-001",
      "Nguyễn Minh",
      "Chủ cửa hàng · owner@makeflow.local",
      undefined,
      undefined,
      undefined,
      "active",
    ),
    item("USR-002", "Trần Lan", "Nhân viên sản xuất", undefined, undefined, undefined, "active"),
  ],
  "admin/roles": [
    item("ROLE-OWNER", "Chủ cửa hàng", "Toàn quyền"),
    item("ROLE-PRODUCER", "Nhân viên sản xuất", "Xem và hoàn thành lệnh sản xuất"),
    item("ROLE-CASHIER", "Thu ngân", "Bán hàng tại POS"),
  ],
  "admin/settings": [
    item("SET-CURRENCY", "Tiền tệ cơ sở", "VND"),
    item("SET-TIMEZONE", "Múi giờ", "Asia/Ho_Chi_Minh"),
    item("SET-COST", "Phương pháp giá vốn", "Bình quân di động"),
  ],
  "reports/inventory": [
    item(
      "RPT-STOCK-01",
      "Bột mì sắp dưới tồn tối thiểu",
      "12,5 kg · Ngưỡng 15 kg",
      "12.5",
      "kg",
      "312500",
      "pending",
    ),
  ],
  "reports/quality": [
    item(
      "RPT-QUALITY-01",
      "Bánh mì bơ · Tháng 10",
      "1.240 đạt · 38 hỏng · 2,97%",
      "38",
      "chiếc",
      "144476",
      "rejected",
    ),
  ],
  "reports/gross-profit": [
    item(
      "RPT-GP-01",
      "Lợi nhuận gộp · Tháng 10",
      "Doanh thu 86,5 triệu · Giá vốn 48,2 triệu",
      undefined,
      undefined,
      "38300000",
      "completed",
    ),
  ],
  "audit/events": [
    item(
      "AUD-0102",
      "Nguyễn Minh đã ghi sổ GR-0025",
      "POST inventory receipt · 10:21",
      undefined,
      undefined,
      undefined,
      "completed",
    ),
    item(
      "AUD-0101",
      "Trần Lan hoàn thành WO-0018",
      "96 đạt · 4 hỏng",
      undefined,
      undefined,
      undefined,
      "completed",
    ),
  ],
  jobs: [
    item(
      "JOB-IMP-019",
      "Nhập danh mục nguyên liệu",
      "145/145 dòng · Hoàn thành",
      "145",
      "dòng",
      undefined,
      "completed",
    ),
    item("JOB-RPT-020", "Xuất báo cáo tồn kho", "Đang xử lý 62%", "62", "%", undefined, "pending"),
  ],
  imports: [
    item(
      "IMP-0019",
      "materials-2026-11.xlsx",
      "145 thành công · 0 lỗi",
      "145",
      "dòng",
      undefined,
      "completed",
    ),
  ],
};

export const posProducts = catalogProducts.map((record, index) => ({
  id: record.id,
  code: record.code,
  name: record.name,
  price: ["18000", "30000", "35000"][index],
  stock: record.quantity ?? "0",
  unit: record.unit ?? "chiếc",
}));

export const mockUnits: Unit[] = [
  {
    id: "019a4d89-6c49-7da3-8120-111111111111",
    code: "KG",
    name: "Kilogram",
    symbol: "kg",
    dimension: "mass",
    ratio_to_base: "1",
    scale: 3,
    is_base: true,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-6c49-7da3-8120-222222222222",
    code: "G",
    name: "Gram",
    symbol: "g",
    dimension: "mass",
    ratio_to_base: "0.001",
    scale: 2,
    is_base: false,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-6c49-7da3-8120-333333333333",
    code: "L",
    name: "Lít",
    symbol: "l",
    dimension: "volume",
    ratio_to_base: "1",
    scale: 3,
    is_base: true,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-6c49-7da3-8120-444444444444",
    code: "ML",
    name: "Mililít",
    symbol: "ml",
    dimension: "volume",
    ratio_to_base: "0.001",
    scale: 2,
    is_base: false,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-6c49-7da3-8120-555555555555",
    code: "PCS",
    name: "Chiếc",
    symbol: "cái",
    dimension: "count",
    ratio_to_base: "1",
    scale: 0,
    is_base: true,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-6c49-7da3-8120-666666666666",
    code: "BOX",
    name: "Hộp 10 chiếc",
    symbol: "hộp",
    dimension: "count",
    ratio_to_base: "10",
    scale: 0,
    is_base: false,
    status: "active",
    created_at: now,
    updated_at: now,
    version: 1,
  },
];

export const mockInventoryItems: InventoryItem[] = [
  {
    id: "019a4d89-7000-7da3-8120-000000000001",
    code: "NL-BOT-13",
    name: "Bột mì số 13 Meizan",
    item_type: "material",
    base_unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
    status: "active",
    item_units: [
      {
        id: "019a4d89-7000-7da3-8120-111111111111",
        unit_id: "019a4d89-6c49-7da3-8120-666666666666", // BOX / Bao
        factor_to_item_base: "25",
        status: "active",
        created_at: now,
        updated_at: now,
        version: 0,
      },
    ],
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-7000-7da3-8120-000000000002",
    code: "NL-BO-01",
    name: "Bơ lạt Anchor",
    item_type: "material",
    base_unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
    status: "active",
    item_units: [],
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-7000-7da3-8120-000000000003",
    code: "BB-HOP-20",
    name: "Hộp bánh sinh nhật 20cm",
    item_type: "packaging",
    base_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
    status: "active",
    item_units: [],
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-7000-7da3-8120-000000000004",
    code: "TP-BMHC-01",
    name: "Bánh mì hoa cúc",
    item_type: "finished_good",
    base_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
    status: "active",
    item_units: [],
    created_at: now,
    updated_at: now,
    version: 1,
  },
  {
    id: "019a4d89-7000-7da3-8120-000000000005",
    code: "TM-NUOC-01",
    name: "Nước tinh khiết đóng chai 500ml",
    item_type: "resale_good",
    base_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
    status: "active",
    item_units: [],
    created_at: now,
    updated_at: now,
    version: 1,
  },
];

export const mockProducts: Product[] = [
  {
    id: "019a4d89-8000-7da3-8120-000000000001",
    code: "SP-BMHC",
    name: "Bánh mì hoa cúc bơ Pháp",
    status: "active",
    variants: [
      {
        id: "019a4d89-8100-7da3-8120-000000000001",
        product_id: "019a4d89-8000-7da3-8120-000000000001",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000004", // TP-BMHC-01
        sku: "BMHC-STD",
        barcode: "8938501234001",
        name: "Ổ tiêu chuẩn 300g",
        sale_price: 55000,
        currency: "VND",
        tax_rate: 0.08,
        status: "active",
        created_at: now,
        updated_at: now,
        version: 0,
      },
      {
        id: "019a4d89-8100-7da3-8120-000000000002",
        product_id: "019a4d89-8000-7da3-8120-000000000001",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000004",
        sku: "BMHC-GIFT2",
        barcode: null,
        name: "Hộp quà 2 ổ",
        sale_price: 105000,
        currency: "VND",
        tax_rate: 0.08,
        status: "active",
        created_at: now,
        updated_at: now,
        version: 0,
      },
    ],
    created_at: now,
    updated_at: now,
    version: 0,
  },
  {
    id: "019a4d89-8000-7da3-8120-000000000002",
    code: "SP-NUOC",
    name: "Nước tinh khiết đóng chai",
    status: "active",
    variants: [
      {
        id: "019a4d89-8100-7da3-8120-000000000003",
        product_id: "019a4d89-8000-7da3-8120-000000000002",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000005", // TM-NUOC-01
        sku: "NUOC-500ML",
        barcode: "8934588012345",
        name: "Chai 500ml",
        sale_price: 10000,
        currency: "VND",
        tax_rate: 0.1,
        status: "active",
        created_at: now,
        updated_at: now,
        version: 0,
      },
    ],
    created_at: now,
    updated_at: now,
    version: 0,
  },
];

export const mockRecipes: Recipe[] = [
  {
    id: "019a4d89-9000-7da3-8120-000000000001",
    output_variant_id: "019a4d89-8100-7da3-8120-000000000001", // BMHC-STD
    output_inventory_item_id: "019a4d89-7000-7da3-8120-000000000004", // TP-BMHC-01
    name: "Công thức Bánh mì hoa cúc bơ Pháp",
    status: "active",
    version: 1,
    created_at: now,
    updated_at: now,
    recipe_versions: [
      {
        id: "019a4d89-9100-7da3-8120-000000000001",
        recipe_id: "019a4d89-9000-7da3-8120-000000000001",
        output_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
        version: 1,
        version_no: 1,
        status: "retired",
        expected_output_qty: "10",
        output_conversion_factor_snapshot: "1",
        normalized_output_base_qty: "10",
        effective_from: "2026-01-01T00:00:00.000Z",
        effective_to: "2026-06-01T00:00:00.000Z",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-06-01T00:00:00.000Z",
        published_at: "2026-01-01T00:00:00.000Z",
        recipe_components: [
          {
            id: "019a4d89-9200-7da3-8120-000000000001",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000001",
            material_item_id: "019a4d89-7000-7da3-8120-000000000001", // NL-BOT-13
            unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
            quantity: "3",
            waste_rate: "0",
            conversion_factor_snapshot: "1",
            normalized_base_qty: "3",
          },
          {
            id: "019a4d89-9200-7da3-8120-000000000002",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000001",
            material_item_id: "019a4d89-7000-7da3-8120-000000000002", // NL-BO-01
            unit_id: "019a4d89-6c49-7da3-8120-222222222222", // G
            quantity: "800",
            waste_rate: "0",
            conversion_factor_snapshot: "0.001",
            normalized_base_qty: "0.8",
          },
        ],
      },
      {
        id: "019a4d89-9100-7da3-8120-000000000002",
        recipe_id: "019a4d89-9000-7da3-8120-000000000001",
        output_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
        version: 1,
        version_no: 2,
        status: "published",
        expected_output_qty: "12",
        output_conversion_factor_snapshot: "1",
        normalized_output_base_qty: "12",
        effective_from: "2026-06-01T00:00:00.000Z",
        effective_to: null,
        created_at: "2026-05-28T00:00:00.000Z",
        updated_at: "2026-06-01T00:00:00.000Z",
        published_at: "2026-06-01T00:00:00.000Z",
        recipe_components: [
          {
            id: "019a4d89-9200-7da3-8120-000000000003",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000002",
            material_item_id: "019a4d89-7000-7da3-8120-000000000001", // NL-BOT-13
            unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
            quantity: "3.5",
            waste_rate: "0.02",
            conversion_factor_snapshot: "1",
            normalized_base_qty: "3.5",
          },
          {
            id: "019a4d89-9200-7da3-8120-000000000004",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000002",
            material_item_id: "019a4d89-7000-7da3-8120-000000000002", // NL-BO-01
            unit_id: "019a4d89-6c49-7da3-8120-222222222222", // G
            quantity: "950",
            waste_rate: "0.01",
            conversion_factor_snapshot: "0.001",
            normalized_base_qty: "0.95",
          },
          {
            id: "019a4d89-9200-7da3-8120-000000000005",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000002",
            material_item_id: "019a4d89-7000-7da3-8120-000000000003", // BB-HOP-20
            unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
            quantity: "12",
            waste_rate: "0",
            conversion_factor_snapshot: "1",
            normalized_base_qty: "12",
          },
        ],
      },
      {
        id: "019a4d89-9100-7da3-8120-000000000003",
        recipe_id: "019a4d89-9000-7da3-8120-000000000001",
        output_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
        version: 0,
        version_no: 3,
        status: "draft",
        expected_output_qty: "12",
        output_conversion_factor_snapshot: null,
        normalized_output_base_qty: null,
        effective_from: null,
        effective_to: null,
        created_at: now,
        updated_at: now,
        published_at: null,
        recipe_components: [
          {
            id: "019a4d89-9200-7da3-8120-000000000006",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000003",
            material_item_id: "019a4d89-7000-7da3-8120-000000000001", // NL-BOT-13
            unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
            quantity: "3.4",
            waste_rate: "0.02",
            conversion_factor_snapshot: null,
            normalized_base_qty: null,
          },
          {
            id: "019a4d89-9200-7da3-8120-000000000007",
            recipe_version_id: "019a4d89-9100-7da3-8120-000000000003",
            material_item_id: "019a4d89-7000-7da3-8120-000000000002", // NL-BO-01
            unit_id: "019a4d89-6c49-7da3-8120-222222222222", // G
            quantity: "900",
            waste_rate: "0.03",
            conversion_factor_snapshot: null,
            normalized_base_qty: null,
          },
        ],
      },
    ],
  },
];

export const MOCK_MATERIAL_WAREHOUSE_ID = "019a4d89-6c49-7da3-8120-aaaaaaaa0001";
export const MOCK_BRANCH_ID = "019a4d89-6c49-7da3-8120-bbbbbbbb0001";

export const mockMaterialReceipts: MaterialReceipt[] = [
  {
    tenant_id: sessionUser.workspace.id,
    id: "019a4d89-a000-7da3-8120-000000000001",
    branch_id: MOCK_BRANCH_ID,
    warehouse_id: MOCK_MATERIAL_WAREHOUSE_ID,
    document_no: "PN-20261226-0001",
    status: "draft",
    receipt_date: "2026-12-26T08:00:00.000Z",
    supplier_name: "Công ty TNHH Minh Phát",
    currency: "VND",
    version: 0,
    reference: "PO-2026-0142",
    total_amount: "3350000.0000",
    created_at: "2026-12-26T08:05:00.000Z",
    updated_at: "2026-12-26T08:05:00.000Z",
    lines: [
      {
        tenant_id: sessionUser.workspace.id,
        id: "019a4d89-a100-7da3-8120-000000000001",
        receipt_id: "019a4d89-a000-7da3-8120-000000000001",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000001", // NL-BOT-13
        entered_unit_id: "019a4d89-6c49-7da3-8120-666666666666", // BOX (factor 25)
        entered_unit_code_snapshot: "BOX",
        conversion_ratio_snapshot: "25",
        entered_quantity: "2",
        base_quantity: "50.000000",
        unit_price: "625000",
        amount: "1250000.0000",
        created_at: "2026-12-26T08:05:00.000Z",
        updated_at: "2026-12-26T08:05:00.000Z",
      },
      {
        tenant_id: sessionUser.workspace.id,
        id: "019a4d89-a100-7da3-8120-000000000002",
        receipt_id: "019a4d89-a000-7da3-8120-000000000001",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000002", // NL-BO-01
        entered_unit_id: "019a4d89-6c49-7da3-8120-111111111111", // KG
        entered_unit_code_snapshot: "KG",
        conversion_ratio_snapshot: "1",
        entered_quantity: "10",
        base_quantity: "10.000000",
        unit_price: "210000",
        amount: "2100000.0000",
        created_at: "2026-12-26T08:05:00.000Z",
        updated_at: "2026-12-26T08:05:00.000Z",
      },
    ],
  },
  {
    tenant_id: sessionUser.workspace.id,
    id: "019a4d89-a000-7da3-8120-000000000002",
    branch_id: MOCK_BRANCH_ID,
    warehouse_id: MOCK_MATERIAL_WAREHOUSE_ID,
    document_no: "PN-20261224-0009",
    status: "posted",
    receipt_date: "2026-12-24T03:30:00.000Z",
    supplier_name: "Bao bì An Khang",
    currency: "VND",
    version: 1,
    reference: "HD-AK-889",
    total_amount: "900000.0000",
    created_at: "2026-12-24T03:35:00.000Z",
    updated_at: "2026-12-24T04:00:00.000Z",
    lines: [
      {
        tenant_id: sessionUser.workspace.id,
        id: "019a4d89-a100-7da3-8120-000000000003",
        receipt_id: "019a4d89-a000-7da3-8120-000000000002",
        inventory_item_id: "019a4d89-7000-7da3-8120-000000000003", // BB-HOP-20
        entered_unit_id: "019a4d89-6c49-7da3-8120-555555555555", // PCS
        entered_unit_code_snapshot: "PCS",
        conversion_ratio_snapshot: "1",
        entered_quantity: "200",
        base_quantity: "200.000000",
        unit_price: "4500",
        amount: "900000.0000",
        created_at: "2026-12-24T03:35:00.000Z",
        updated_at: "2026-12-24T04:00:00.000Z",
      },
    ],
  },
];


