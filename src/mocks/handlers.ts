import { delay, http, HttpResponse } from "msw";
import Decimal from "decimal.js";
import {
  MOCK_BRANCH_ID,
  mockInventoryItems,
  mockMaterialReceipts,
  mockProducts,
  mockRecipes,
  mockUnits,
  posProducts,
  resources,
  sessionUser,
} from "@/mocks/data";
import type {
  AddInventoryItemUnitRequest,
  AddProductVariantRequest,
  ConversionPreviewRequest,
  CreateInventoryItemRequest,
  CreateProductRequest,
  CreateUnitRequest,
  InventoryItem,
  PreviewItemConversionRequest,
  Product,
  ProductVariant,
  Unit,
  UpdateInventoryItemRequest,
  UpdateProductRequest,
  UpdateProductVariantRequest,
  UpdateUnitRequest,
} from "@/features/catalog/types";
import type {
  CloseEffectiveVersionRequest,
  CreateRecipeRequest,
  PublishRecipeVersionRequest,
  Recipe,
  RecipeComponent,
  RecipeVersion,
  RecipeVersionRequest,
  UpdateRecipeRequest,
  UpdateRecipeVersionRequest,
} from "@/features/recipes/types";
import type {
  CreateMaterialReceiptRequest,
  MaterialReceipt,
  MaterialReceiptLine,
  MaterialReceiptLineRequest,
  UpdateMaterialReceiptRequest,
} from "@/features/procurement/types";
import {
  findEffectiveVersion,
  findOverlappingPublishedVersions,
  resolveConversionFactorToItemBase,
} from "@/features/recipes/recipeUtils";

let currentUnits: Unit[] = [...mockUnits];
let currentInventoryItems: InventoryItem[] = mockInventoryItems.map((it) => ({
  ...it,
  item_units: [...it.item_units],
}));
let currentProducts: Product[] = mockProducts.map((p) => ({
  ...p,
  variants: [...p.variants],
}));
const cloneRecipes = (list: Recipe[]): Recipe[] =>
  list.map((r) => ({
    ...r,
    recipe_versions: (r.recipe_versions ?? []).map((v) => ({
      ...v,
      recipe_components: (v.recipe_components ?? []).map((c) => ({ ...c })),
    })),
  }));
let currentRecipes: Recipe[] = cloneRecipes(mockRecipes);
const cloneMaterialReceipts = (list: MaterialReceipt[]): MaterialReceipt[] =>
  list.map((r) => ({
    ...r,
    lines: (r.lines ?? []).map((l) => ({ ...l })),
  }));
let currentMaterialReceipts: MaterialReceipt[] = cloneMaterialReceipts(mockMaterialReceipts);

export function resetMockUnits() {
  currentUnits = [...mockUnits];
  currentInventoryItems = mockInventoryItems.map((it) => ({
    ...it,
    item_units: [...it.item_units],
  }));
  currentProducts = mockProducts.map((p) => ({
    ...p,
    variants: [...p.variants],
  }));
  currentRecipes = cloneRecipes(mockRecipes);
  currentMaterialReceipts = cloneMaterialReceipts(mockMaterialReceipts);
}

function buildMockReceiptLines(
  receiptId: string,
  requests: MaterialReceiptLineRequest[],
  nowIso: string,
  instance: string,
): { receiptId: string; lines: MaterialReceiptLine[]; totalAmount: string } | { error: ReturnType<typeof problem> } {
  if (!requests || requests.length === 0) {
    return {
      error: problem(
        422,
        "Thiếu dòng nguyên liệu",
        "Phiếu nhập phải có ít nhất một dòng nguyên liệu.",
        "empty_material_receipt_lines",
        instance,
      ),
    };
  }

  const seenItems = new Set<string>();
  const builtLines: MaterialReceiptLine[] = [];
  let total = new Decimal(0);

  for (const req of requests) {
    if (seenItems.has(req.inventory_item_id)) {
      return {
        error: problem(
          422,
          "Trùng nguyên liệu",
          "Mỗi nguyên liệu chỉ được xuất hiện 1 lần trong cùng phiếu nhập.",
          "duplicate_material_receipt_item",
          instance,
        ),
      };
    }
    seenItems.add(req.inventory_item_id);

    const item = currentInventoryItems.find(
      (it) =>
        it.id === req.inventory_item_id &&
        it.status === "active" &&
        (it.item_type === "material" || it.item_type === "packaging"),
    );
    if (!item) {
      return {
        error: problem(
          422,
          "Mặt hàng không hợp lệ",
          "Mặt hàng phải đang hoạt động và thuộc loại nguyên liệu hoặc bao bì.",
          "invalid_material_item",
          instance,
        ),
      };
    }

    const factor = resolveConversionFactorToItemBase(item, req.entered_unit_id, currentUnits);
    const unit = currentUnits.find((u) => u.id === req.entered_unit_id);
    if (!factor || factor.lte(0) || !unit) {
      return {
        error: problem(
          422,
          "Đơn vị không tương thích",
          "Đơn vị nhập không tương thích với mặt hàng đã chọn.",
          "incompatible_receipt_unit",
          instance,
        ),
      };
    }

    const enteredQty = new Decimal(req.entered_quantity);
    const unitPrice = new Decimal(req.unit_price);
    if (enteredQty.lte(0)) {
      return {
        error: problem(
          422,
          "Số lượng không hợp lệ",
          "Số lượng nhập phải lớn hơn 0.",
          "invalid_entered_quantity",
          instance,
        ),
      };
    }
    if (unitPrice.lt(0)) {
      return {
        error: problem(
          422,
          "Đơn giá không hợp lệ",
          "Đơn giá phải lớn hơn hoặc bằng 0.",
          "invalid_unit_price",
          instance,
        ),
      };
    }

    const baseQty = enteredQty.times(factor).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
    const amount = enteredQty.times(unitPrice).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    total = total.plus(amount);

    builtLines.push({
      tenant_id: sessionUser.workspace.id,
      id: crypto.randomUUID(),
      receipt_id: receiptId,
      inventory_item_id: item.id,
      entered_unit_id: unit.id,
      entered_unit_code_snapshot: unit.code,
      conversion_ratio_snapshot: factor.toString(),
      entered_quantity: enteredQty.toString(),
      base_quantity: baseQty.toFixed(6),
      unit_price: unitPrice.toString(),
      amount: amount.toFixed(4),
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return {
    receiptId,
    lines: builtLines,
    totalAmount: total.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
  };
}

let authenticated = false;
const problem = (status: number, title: string, detail: string, code: string, instance: string) =>
  HttpResponse.json(
    {
      type: `https://makeflow.local/problems/${code.toLowerCase()}`,
      title,
      status,
      detail,
      code,
      instance,
      correlation_id: crypto.randomUUID(),
    },
    { status },
  );
const scenario = (request: Request) => request.headers.get("x-mock-scenario") ?? "success";

function scenarioProblem(request: Request) {
  const selected = scenario(request);
  if (selected === "error")
    return problem(
      500,
      "Không thể tải dữ liệu",
      "Mock đang mô phỏng lỗi máy chủ. Dữ liệu hiện tại vẫn được giữ nguyên.",
      "MOCK_INTERNAL_ERROR",
      new URL(request.url).pathname,
    );
  if (selected === "forbidden")
    return problem(
      403,
      "Không có quyền truy cập",
      "Vai trò hiện tại không được phép xem tài nguyên này.",
      "ACCESS_DENIED",
      new URL(request.url).pathname,
    );
  if (selected === "conflict")
    return problem(
      409,
      "Dữ liệu đã thay đổi",
      "Một người dùng khác vừa cập nhật bản ghi. Hãy tải lại trước khi tiếp tục.",
      "VERSION_CONFLICT",
      new URL(request.url).pathname,
    );
  return undefined;
}

const listResponse = async (request: Request, resource: string) => {
  await delay(180);
  const error = scenarioProblem(request);
  if (error) return error;
  const data = scenario(request) === "empty" ? [] : (resources[resource] ?? []);
  return HttpResponse.json(
    { data, total: data.length },
    { headers: { "X-Total-Count": String(data.length) } },
  );
};

const createResponse = async (request: Request, resource: string) => {
  await delay(220);
  const error = scenarioProblem(request);
  if (error) return error;
  if (!request.headers.get("Idempotency-Key"))
    return problem(
      400,
      "Thiếu idempotency key",
      "Command tạo mới phải có Idempotency-Key.",
      "IDEMPOTENCY_KEY_REQUIRED",
      new URL(request.url).pathname,
    );
  const body = (await request.json()) as { name?: string; description?: string };
  if (!body.name || body.name.trim().length < 2)
    return problem(
      422,
      "Dữ liệu không hợp lệ",
      "Tên cần ít nhất 2 ký tự.",
      "VALIDATION_ERROR",
      new URL(request.url).pathname,
    );
  const record = {
    id: crypto.randomUUID(),
    code: `NEW-${String(Date.now()).slice(-5)}`,
    name: body.name.trim(),
    description: body.description?.trim(),
    status: "draft" as const,
    updated_at: new Date().toISOString(),
  };
  resources[resource] = [record, ...(resources[resource] ?? [])];
  return HttpResponse.json(record, { status: 201 });
};

function buildDraftVersionFromRequest(
  recipeId: string,
  versionId: string,
  versionNo: number,
  body: RecipeVersionRequest,
  outputItem: InventoryItem,
  nowIso: string,
  instance: string,
): RecipeVersion | ReturnType<typeof problem> {
  let outQty: Decimal;
  try {
    outQty = new Decimal(body.expected_output_qty ?? 0);
  } catch {
    outQty = new Decimal(0);
  }
  if (outQty.lte(0)) {
    return problem(
      422,
      "Sản lượng đầu ra không hợp lệ",
      "Sản lượng dự kiến phải lớn hơn 0.",
      "invalid_expected_output_qty",
      instance,
    );
  }

  const outFactor = resolveConversionFactorToItemBase(
    outputItem,
    body.output_unit_id,
    currentUnits,
  );
  if (!outFactor || outFactor.lte(0)) {
    return problem(
      422,
      "Đơn vị đầu ra không tương thích",
      "Đơn vị đầu ra không quy đổi được về đơn vị gốc của thành phẩm.",
      "incompatible_recipe_unit",
      instance,
    );
  }

  const effectiveFrom = body.effective_from ?? null;
  const effectiveTo = body.effective_to ?? null;
  if (!effectiveFrom && effectiveTo) {
    return problem(
      422,
      "Khoảng hiệu lực không hợp lệ",
      "Cần có thời điểm bắt đầu hiệu lực khi đặt thời điểm kết thúc.",
      "invalid_recipe_version_effective",
      instance,
    );
  }
  if (
    effectiveFrom &&
    effectiveTo &&
    new Date(effectiveTo).getTime() <= new Date(effectiveFrom).getTime()
  ) {
    return problem(
      422,
      "Khoảng hiệu lực không hợp lệ",
      "Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu.",
      "invalid_recipe_version_effective",
      instance,
    );
  }

  if (!body.recipe_components || body.recipe_components.length === 0) {
    return problem(
      422,
      "Thiếu thành phần công thức",
      "Công thức phải có ít nhất một nguyên liệu hoặc bao bì.",
      "invalid_recipe_empty_recipe_components",
      instance,
    );
  }

  const seenMaterials = new Set<string>();
  const builtComponents: RecipeComponent[] = [];

  for (const comp of body.recipe_components) {
    if (!comp.material_item_id) {
      return problem(
        422,
        "Thiếu nguyên liệu",
        "Mỗi dòng thành phần phải chọn nguyên liệu hợp lệ.",
        "invalid_recipe_empty_recipe_components",
        instance,
      );
    }
    if (seenMaterials.has(comp.material_item_id)) {
      return problem(
        422,
        "Trùng nguyên liệu",
        "Mỗi nguyên liệu chỉ được xuất hiện một lần trong cùng phiên bản.",
        "duplicate_recipe_component_material",
        instance,
      );
    }
    seenMaterials.add(comp.material_item_id);

    const matItem = currentInventoryItems.find((it) => it.id === comp.material_item_id);
    if (
      !matItem ||
      matItem.status !== "active" ||
      (matItem.item_type !== "material" && matItem.item_type !== "packaging")
    ) {
      return problem(
        422,
        "Nguyên liệu không hợp lệ",
        "Thành phần công thức phải là Nguyên liệu hoặc Bao bì đang hoạt động.",
        "invalid_component_material_item",
        instance,
      );
    }

    const compFactor = resolveConversionFactorToItemBase(matItem, comp.unit_id, currentUnits);
    if (!compFactor || compFactor.lte(0)) {
      return problem(
        422,
        "Đơn vị không tương thích",
        `Đơn vị đã chọn không tương thích với mặt hàng '${matItem.name}'.`,
        "incompatible_recipe_unit",
        instance,
      );
    }

    let qty: Decimal;
    try {
      qty = new Decimal(comp.quantity ?? 0);
    } catch {
      qty = new Decimal(0);
    }
    if (qty.lte(0)) {
      return problem(
        422,
        "Định lượng không hợp lệ",
        "Định lượng thành phần phải lớn hơn 0.",
        "invalid_recipe_component_quantity",
        instance,
      );
    }

    let waste: Decimal;
    try {
      waste = new Decimal(comp.waste_rate ?? 0);
    } catch {
      waste = new Decimal(-1);
    }
    if (waste.lt(0) || waste.gte(1)) {
      return problem(
        422,
        "Tỷ lệ hao hụt không hợp lệ",
        "Tỷ lệ hao hụt phải lớn hơn hoặc bằng 0 và nhỏ hơn 1.",
        "invalid_recipe_component_waste_rate",
        instance,
      );
    }

    builtComponents.push({
      id: crypto.randomUUID(),
      recipe_version_id: versionId,
      material_item_id: comp.material_item_id,
      unit_id: comp.unit_id,
      quantity: qty.toString(),
      waste_rate: waste.toString(),
      conversion_factor_snapshot: null,
      normalized_base_qty: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return {
    id: versionId,
    recipe_id: recipeId,
    output_unit_id: body.output_unit_id,
    version: 0,
    version_no: versionNo,
    status: "draft",
    expected_output_qty: outQty.toString(),
    output_conversion_factor_snapshot: null,
    normalized_output_base_qty: null,
    effective_from: effectiveFrom,
    effective_to: effectiveTo,
    created_at: nowIso,
    updated_at: nowIso,
    published_at: null,
    recipe_components: builtComponents,
  };
}

export const handlers = [
  http.get("*/api/v1/auth/csrf", async () => {
    await delay(50);
    return HttpResponse.json(
      {
        headerName: "X-XSRF-TOKEN",
        parameterName: "_csrf",
        token: "mock-csrf-token",
      },
      {
        headers: {
          "Set-Cookie": "XSRF-TOKEN=mock-csrf-token; Path=/",
        },
      },
    );
  }),
  http.post("*/api/v1/auth/login", async ({ request }) => {
    await delay(250);
    const body = (await request.json()) as { email?: string; password?: string };
    if (!body.email || !body.password)
      return problem(
        422,
        "Dữ liệu không hợp lệ",
        "Email và mật khẩu là bắt buộc.",
        "VALIDATION_ERROR",
        "/api/v1/auth/login",
      );
    authenticated = true;
    return HttpResponse.json(sessionUser);
  }),
  http.get("*/api/v1/auth/me", async () => {
    await delay(80);
    return authenticated
      ? HttpResponse.json(sessionUser)
      : problem(
          401,
          "Chưa đăng nhập",
          "Phiên làm việc không tồn tại hoặc đã hết hạn.",
          "UNAUTHENTICATED",
          "/api/v1/auth/me",
        );
  }),
  http.get("*/api/v1/auth/session", async () => {
    await delay(80);
    return authenticated
      ? HttpResponse.json(sessionUser)
      : problem(
          401,
          "Chưa đăng nhập",
          "Phiên làm việc không tồn tại hoặc đã hết hạn.",
          "UNAUTHENTICATED",
          "/api/v1/auth/session",
        );
  }),
  http.post("*/api/v1/auth/logout", () => {
    authenticated = false;
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("*/api/v1/setup/workspace", async ({ request }) => {
    await delay(150);
    const body = (await request.json()) as {
      tenant_code?: string;
      tenant_name?: string;
      owner_email?: string;
      owner_password?: string;
    };
    const code = body.tenant_code?.trim().toUpperCase();
    const email = body.owner_email?.trim().toLowerCase();

    if (!code || !body.tenant_name?.trim() || !email || !body.owner_password || body.owner_password.length < 6) {
      return problem(
        400,
        "Dữ liệu không hợp lệ",
        "Vui lòng nhập đầy đủ thông tin thiết lập không gian làm việc.",
        "VALIDATION_ERROR",
        "/api/v1/setup/workspace",
      );
    }

    if (code === "EXISTING_TENANT") {
      return problem(
        409,
        "Mã không gian làm việc đã tồn tại",
        `Mã '${code}' đã được sử dụng.`,
        "TENANT_CODE_ALREADY_EXISTS",
        "/api/v1/setup/workspace",
      );
    }

    if (email === sessionUser.email.toLowerCase()) {
      return problem(
        409,
        "Email đã được sử dụng",
        `Email '${email}' đã tồn tại trong hệ thống.`,
        "OWNER_EMAIL_ALREADY_EXISTS",
        "/api/v1/setup/workspace",
      );
    }

    return HttpResponse.json(
      {
        tenant_id: crypto.randomUUID(),
        branch_id: crypto.randomUUID(),
        material_warehouse_id: crypto.randomUUID(),
        finished_goods_warehouse_id: crypto.randomUUID(),
        owner_id: crypto.randomUUID(),
      },
      { status: 201 },
    );
  }),
  http.get("*/api/v1/dashboard", async ({ request }) => {
    await delay(180);
    const error = scenarioProblem(request);
    if (error) return error;
    return HttpResponse.json({
      revenue: "12580000",
      inventory_value: "48650000",
      active_batches: 3,
      rejection_rate: "2.97",
      low_stock: 4,
      sales: [
        { label: "T2", value: 7.2 },
        { label: "T3", value: 9.8 },
        { label: "T4", value: 8.6 },
        { label: "T5", value: 12.1 },
        { label: "T6", value: 11.4 },
        { label: "T7", value: 16.8 },
        { label: "CN", value: 12.6 },
      ],
    });
  }),
  http.get("*/api/v1/pos/products", async ({ request }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;
    return HttpResponse.json({ data: scenario(request) === "empty" ? [] : posProducts });
  }),
  http.post("*/api/v1/pos/checkout", async ({ request }) => {
    await delay(450);
    if (scenario(request) === "conflict")
      return problem(
        409,
        "Không đủ tồn kho",
        "Sản phẩm vừa được bán ở quầy khác. Hãy làm mới giỏ hàng.",
        "INSUFFICIENT_STOCK",
        "/api/v1/pos/checkout",
      );
    const body = (await request.json()) as { lines?: unknown[] };
    if (!body.lines?.length)
      return problem(
        422,
        "Giỏ hàng trống",
        "Cần ít nhất một sản phẩm để thanh toán.",
        "EMPTY_CART",
        "/api/v1/pos/checkout",
      );
    return HttpResponse.json(
      {
        order_id: crypto.randomUUID(),
        order_code: `SO-${String(Date.now()).slice(-5)}`,
        total: "54000",
        change: "0",
      },
      { status: 201 },
    );
  }),
  http.post("*/api/v1/production/batches/:id/complete", async ({ request, params }) => {
    await delay(450);
    const error = scenarioProblem(request);
    if (error) return error;
    if (!request.headers.get("Idempotency-Key"))
      return problem(
        400,
        "Thiếu idempotency key",
        "Hoàn thành sản xuất phải có Idempotency-Key.",
        "IDEMPOTENCY_KEY_REQUIRED",
        new URL(request.url).pathname,
      );
    const batch = resources["production/batches"].find((record) => record.id === params.id);
    if (batch) batch.status = "completed";
    return HttpResponse.json({ status: "completed", usable_quantity: "96", rejected_quantity: "4" });
  }),
  // Unit of Measure & Conversion Preview endpoints (WP 008)
  http.get("*/api/v1/units", async ({ request }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const url = new URL(request.url);
    const dimension = url.searchParams.get("dimension");
    const status = url.searchParams.get("status");

    let list = [...currentUnits];
    if (dimension) list = list.filter((u) => u.dimension === dimension);
    if (status) list = list.filter((u) => u.status === status);

    return HttpResponse.json(list);
  }),

  http.get("*/api/v1/units/:id", async ({ params }) => {
    await delay(80);
    const unit = currentUnits.find((u) => u.id === params.id);
    if (!unit) {
      return problem(
        404,
        "Không tìm thấy",
        "Đơn vị tính không tồn tại.",
        "UNIT_NOT_FOUND",
        `/api/v1/units/${params.id}`,
      );
    }
    return HttpResponse.json(unit);
  }),

  http.post("*/api/v1/units", async ({ request }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const body = (await request.json()) as CreateUnitRequest;
    if (!body.code || !body.name || !body.symbol) {
      return problem(
        422,
        "Dữ liệu không hợp lệ",
        "Mã, tên và ký hiệu là bắt buộc.",
        "VALIDATION_ERROR",
        "/api/v1/units",
      );
    }

    const normalizedCode = body.code.trim().toUpperCase();
    if (currentUnits.some((u) => u.code.toUpperCase() === normalizedCode)) {
      return problem(
        409,
        "Mã đã tồn tại",
        `Mã đơn vị tính '${normalizedCode}' đã được sử dụng.`,
        "DUPLICATE_UNIT_CODE",
        "/api/v1/units",
      );
    }

    const newUnit: Unit = {
      id: crypto.randomUUID(),
      code: normalizedCode,
      name: body.name.trim(),
      symbol: body.symbol.trim(),
      dimension: body.dimension,
      ratio_to_base: body.is_base ? "1" : String(body.ratio_to_base),
      scale: body.scale ?? 2,
      is_base: Boolean(body.is_base),
      status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: 0,
    };

    currentUnits = [newUnit, ...currentUnits];
    return HttpResponse.json(newUnit, { status: 201 });
  }),

  http.put("*/api/v1/units/:id", async ({ request, params }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const unit = currentUnits.find((u) => u.id === params.id);
    if (!unit) {
      return problem(
        404,
        "Không tìm thấy",
        "Đơn vị tính không tồn tại.",
        "UNIT_NOT_FOUND",
        `/api/v1/units/${params.id}`,
      );
    }

    const body = (await request.json()) as UpdateUnitRequest;
    if (unit.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Đơn vị tính vừa được người khác cập nhật. Hãy tải lại.",
        "VERSION_CONFLICT",
        `/api/v1/units/${params.id}`,
      );
    }

    unit.name = body.name.trim();
    unit.symbol = body.symbol.trim();
    unit.ratio_to_base = body.is_base ? "1" : String(body.ratio_to_base);
    unit.scale = body.scale;
    unit.is_base = Boolean(body.is_base);
    unit.version += 1;
    unit.updated_at = new Date().toISOString();

    return HttpResponse.json(unit);
  }),

  http.post("*/api/v1/units/:id/activate", async ({ params }) => {
    await delay(80);
    const unit = currentUnits.find((u) => u.id === params.id);
    if (!unit) {
      return problem(
        404,
        "Không tìm thấy",
        "Đơn vị tính không tồn tại.",
        "UNIT_NOT_FOUND",
        `/api/v1/units/${params.id}/activate`,
      );
    }
    unit.status = "active";
    unit.version += 1;
    unit.updated_at = new Date().toISOString();
    return HttpResponse.json(unit);
  }),

  http.post("*/api/v1/units/:id/deactivate", async ({ params }) => {
    await delay(80);
    const unit = currentUnits.find((u) => u.id === params.id);
    if (!unit) {
      return problem(
        404,
        "Không tìm thấy",
        "Đơn vị tính không tồn tại.",
        "UNIT_NOT_FOUND",
        `/api/v1/units/${params.id}/deactivate`,
      );
    }
    unit.status = "inactive";
    unit.version += 1;
    unit.updated_at = new Date().toISOString();
    return HttpResponse.json(unit);
  }),

  http.post("*/api/v1/unit-conversions/preview", async ({ request }) => {
    await delay(100);
    const body = (await request.json()) as ConversionPreviewRequest;
    const source = currentUnits.find((u) => u.id === body.source_unit_id);
    const target = currentUnits.find((u) => u.id === body.target_unit_id);

    if (!source || !target) {
      return problem(
        404,
        "Không tìm thấy",
        "Một trong hai đơn vị tính không tồn tại.",
        "UNIT_NOT_FOUND",
        "/api/v1/unit-conversions/preview",
      );
    }

    if (source.dimension !== target.dimension) {
      return problem(
        422,
        "Không thể quy đổi chéo",
        `Không thể quy đổi giữa hai nhóm đại lượng khác nhau (${source.dimension} sang ${target.dimension}).`,
        "CROSS_DIMENSION_CONVERSION",
        "/api/v1/unit-conversions/preview",
      );
    }

    const qty = new Decimal(body.quantity);
    const baseAmount = qty.times(new Decimal(source.ratio_to_base));
    const convertedAmount = baseAmount.dividedBy(new Decimal(target.ratio_to_base));

    return HttpResponse.json({
      source_unit_id: source.id,
      source_unit_code: source.code,
      target_unit_id: target.id,
      target_unit_code: target.code,
      entered_quantity: body.quantity,
      converted_quantity: convertedAmount.toFixed(target.scale),
    });
  }),

  // ----------------------------------------------------
  // Inventory Items Handlers (WP 009)
  // ----------------------------------------------------
  http.get("*/api/v1/inventory-items", async ({ request }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const url = new URL(request.url);
    const type = url.searchParams.get("type");
    const status = url.searchParams.get("status");
    const search = url.searchParams.get("search");

    let list = [...currentInventoryItems];
    if (type) list = list.filter((it) => it.item_type === type);
    if (status) list = list.filter((it) => it.status === status);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (it) => it.code.toLowerCase().includes(q) || it.name.toLowerCase().includes(q),
      );
    }

    return HttpResponse.json(list);
  }),

  http.get("*/api/v1/inventory-items/:id", async ({ params }) => {
    await delay(80);
    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}`,
      );
    }
    return HttpResponse.json(item);
  }),

  http.post("*/api/v1/inventory-items", async ({ request }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const body = (await request.json()) as CreateInventoryItemRequest;
    if (!body.code || !body.name || !body.item_type || !body.base_unit_id) {
      return problem(
        422,
        "Dữ liệu không hợp lệ",
        "Mã, tên, phân loại và đơn vị gốc là bắt buộc.",
        "VALIDATION_ERROR",
        "/api/v1/inventory-items",
      );
    }

    const normalizedCode = body.code.trim().toUpperCase();
    if (currentInventoryItems.some((it) => it.code.toUpperCase() === normalizedCode)) {
      return problem(
        409,
        "Mã đã tồn tại",
        `Mã mặt hàng '${normalizedCode}' đã được sử dụng.`,
        "DUPLICATE_ITEM_CODE",
        "/api/v1/inventory-items",
      );
    }

    const newItem: InventoryItem = {
      id: crypto.randomUUID(),
      code: normalizedCode,
      name: body.name.trim(),
      item_type: body.item_type,
      base_unit_id: body.base_unit_id,
      status: "active",
      item_units: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: 0,
    };

    currentInventoryItems = [newItem, ...currentInventoryItems];
    return HttpResponse.json(newItem, { status: 201 });
  }),

  http.put("*/api/v1/inventory-items/:id", async ({ request, params }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}`,
      );
    }

    const body = (await request.json()) as UpdateInventoryItemRequest;
    if (item.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Mặt hàng vừa được người khác cập nhật. Hãy tải lại.",
        "STALE_ITEM_VERSION",
        `/api/v1/inventory-items/${params.id}`,
      );
    }

    item.name = body.name.trim();
    item.item_type = body.item_type;
    item.base_unit_id = body.base_unit_id;
    item.version += 1;
    item.updated_at = new Date().toISOString();

    return HttpResponse.json(item);
  }),

  http.post("*/api/v1/inventory-items/:id/activate", async ({ params }) => {
    await delay(80);
    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/activate`,
      );
    }
    item.status = "active";
    item.version += 1;
    item.updated_at = new Date().toISOString();
    return HttpResponse.json(item);
  }),

  http.post("*/api/v1/inventory-items/:id/deactivate", async ({ params }) => {
    await delay(80);
    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/deactivate`,
      );
    }
    item.status = "inactive";
    item.version += 1;
    item.updated_at = new Date().toISOString();
    return HttpResponse.json(item);
  }),

  http.post("*/api/v1/inventory-items/:id/units", async ({ request, params }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/units`,
      );
    }

    const body = (await request.json()) as AddInventoryItemUnitRequest;
    if (item.base_unit_id === body.unit_id) {
      return problem(
        422,
        "Quy cách không hợp lệ",
        "Đơn vị gốc không thể được sử dụng làm đơn vị đóng gói.",
        "BASE_UNIT_CANNOT_BE_PACKAGING_UNIT",
        `/api/v1/inventory-items/${params.id}/units`,
      );
    }

    if (item.item_units.some((u) => u.unit_id === body.unit_id)) {
      return problem(
        409,
        "Quy cách đã tồn tại",
        "Quy cách đóng gói này đã được khai báo cho mặt hàng.",
        "DUPLICATE_ITEM_UNIT",
        `/api/v1/inventory-items/${params.id}/units`,
      );
    }

    item.item_units.push({
      id: crypto.randomUUID(),
      unit_id: body.unit_id,
      factor_to_item_base: String(body.factor_to_item_base),
      status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: 0,
    });
    item.updated_at = new Date().toISOString();

    return HttpResponse.json(item, { status: 201 });
  }),

  http.delete("*/api/v1/inventory-items/:id/units/:unitId", async ({ params }) => {
    await delay(80);
    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/units/${params.unitId}`,
      );
    }

    item.item_units = item.item_units.filter((u) => u.unit_id !== params.unitId);
    item.updated_at = new Date().toISOString();
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("*/api/v1/inventory-items/:id/preview-conversion", async ({ request, params }) => {
    await delay(100);
    const item = currentInventoryItems.find((it) => it.id === params.id);
    if (!item) {
      return problem(
        404,
        "Không tìm thấy",
        "Mặt hàng không tồn tại.",
        "INVENTORY_ITEM_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/preview-conversion`,
      );
    }

    const body = (await request.json()) as PreviewItemConversionRequest;
    const pkgUnit = item.item_units.find((u) => u.unit_id === body.package_unit_id);
    if (!pkgUnit) {
      return problem(
        404,
        "Không tìm thấy quy cách",
        "Quy cách đóng gói không thuộc mặt hàng này.",
        "PACKAGING_UNIT_NOT_FOUND",
        `/api/v1/inventory-items/${params.id}/preview-conversion`,
      );
    }

    const factor = new Decimal(pkgUnit.factor_to_item_base);
    const qty = new Decimal(body.entered_quantity);
    const converted = qty.times(factor);

    return HttpResponse.json({
      item_id: item.id,
      package_unit_id: body.package_unit_id,
      entered_quantity: body.entered_quantity,
      base_unit_id: item.base_unit_id,
      converted_base_quantity: converted.toString(),
    });
  }),

  // ----------------------------------------------------
  // Products & Sellable Variants Handlers (WP 010)
  // ----------------------------------------------------
  http.get("*/api/v1/products", async ({ request }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const search = url.searchParams.get("search");

    let list = [...currentProducts];
    if (status) list = list.filter((p) => p.status === status);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (p) => p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q),
      );
    }

    return HttpResponse.json(list);
  }),

  http.get("*/api/v1/products/:id", async ({ params }) => {
    await delay(80);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}`,
      );
    }
    return HttpResponse.json(product);
  }),

  http.post("*/api/v1/products", async ({ request }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const body = (await request.json()) as CreateProductRequest;
    if (!body.code || !body.name || !body.variants || body.variants.length === 0) {
      return problem(
        400,
        "Dữ liệu không hợp lệ",
        "Mã sản phẩm, tên sản phẩm và ít nhất một biến thể là bắt buộc.",
        "VALIDATION_ERROR",
        "/api/v1/products",
      );
    }

    const normalizedCode = body.code.trim().toUpperCase();
    if (currentProducts.some((p) => p.code.toUpperCase() === normalizedCode)) {
      return problem(
        409,
        "Mã sản phẩm đã tồn tại",
        `Mã sản phẩm '${normalizedCode}' đã được sử dụng.`,
        "DUPLICATE_PRODUCT_CODE",
        "/api/v1/products",
      );
    }

    const productId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const createdVariants: ProductVariant[] = [];

    for (const vReq of body.variants) {
      const linkedItem = currentInventoryItems.find((it) => it.id === vReq.inventory_item_id);
      if (
        !linkedItem ||
        linkedItem.status !== "active" ||
        (linkedItem.item_type !== "finished_good" && linkedItem.item_type !== "resale_good")
      ) {
        return problem(
          422,
          "Liên kết kho không hợp lệ",
          "Mặt hàng kho liên kết phải đang hoạt động và thuộc loại Thành phẩm hoặc Hàng thương mại.",
          "INVALID_LINKED_INVENTORY_ITEM",
          "/api/v1/products",
        );
      }

      const normSku = vReq.sku.trim().toUpperCase();
      const skuExists =
        currentProducts.some((p) => p.variants.some((v) => v.sku.toUpperCase() === normSku)) ||
        createdVariants.some((v) => v.sku.toUpperCase() === normSku);
      if (skuExists) {
        return problem(
          409,
          "SKU đã tồn tại",
          `Mã SKU '${normSku}' đã được sử dụng trong hệ thống.`,
          "DUPLICATE_PRODUCT_SKU",
          "/api/v1/products",
        );
      }

      const cleanBarcode = vReq.barcode?.trim() ? vReq.barcode.trim() : null;
      if (cleanBarcode) {
        const normBc = cleanBarcode.toUpperCase();
        const bcExists =
          currentProducts.some((p) =>
            p.variants.some((v) => v.barcode?.toUpperCase() === normBc),
          ) || createdVariants.some((v) => v.barcode?.toUpperCase() === normBc);
        if (bcExists) {
          return problem(
            409,
            "Barcode đã tồn tại",
            `Barcode '${cleanBarcode}' đã được gán cho biến thể khác.`,
            "DUPLICATE_PRODUCT_BARCODE",
            "/api/v1/products",
          );
        }
      }

      createdVariants.push({
        id: crypto.randomUUID(),
        product_id: productId,
        inventory_item_id: vReq.inventory_item_id,
        sku: normSku,
        barcode: cleanBarcode,
        name: vReq.name.trim(),
        sale_price: vReq.sale_price,
        currency: vReq.currency.trim().toUpperCase(),
        tax_rate: vReq.tax_rate,
        status: "active",
        created_at: nowIso,
        updated_at: nowIso,
        version: 0,
      });
    }

    const newProduct: Product = {
      id: productId,
      code: normalizedCode,
      name: body.name.trim(),
      status: "active",
      variants: createdVariants,
      created_at: nowIso,
      updated_at: nowIso,
      version: 0,
    };

    currentProducts = [newProduct, ...currentProducts];
    return HttpResponse.json(newProduct, { status: 201 });
  }),

  http.put("*/api/v1/products/:id", async ({ request, params }) => {
    await delay(100);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}`,
      );
    }

    const body = (await request.json()) as UpdateProductRequest;
    if (product.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Sản phẩm vừa được cập nhật bởi yêu cầu khác.",
        "STALE_PRODUCT_VERSION",
        `/api/v1/products/${params.id}`,
      );
    }

    const normCode = body.code.trim().toUpperCase();
    if (currentProducts.some((p) => p.id !== product.id && p.code.toUpperCase() === normCode)) {
      return problem(
        409,
        "Mã đã tồn tại",
        `Mã sản phẩm '${normCode}' đã được sử dụng.`,
        "DUPLICATE_PRODUCT_CODE",
        `/api/v1/products/${params.id}`,
      );
    }

    product.code = normCode;
    product.name = body.name.trim();
    product.version += 1;
    product.updated_at = new Date().toISOString();
    return HttpResponse.json(product);
  }),

  http.post("*/api/v1/products/:id/activate", async ({ params }) => {
    await delay(80);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}/activate`,
      );
    }
    product.status = "active";
    product.version += 1;
    product.updated_at = new Date().toISOString();
    return HttpResponse.json(product);
  }),

  http.post("*/api/v1/products/:id/deactivate", async ({ params }) => {
    await delay(80);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}/deactivate`,
      );
    }
    product.status = "inactive";
    product.version += 1;
    product.updated_at = new Date().toISOString();
    return HttpResponse.json(product);
  }),

  http.post("*/api/v1/products/:id/variants", async ({ request, params }) => {
    await delay(100);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}/variants`,
      );
    }

    const body = (await request.json()) as AddProductVariantRequest;
    const linkedItem = currentInventoryItems.find((it) => it.id === body.inventory_item_id);
    if (
      !linkedItem ||
      linkedItem.status !== "active" ||
      (linkedItem.item_type !== "finished_good" && linkedItem.item_type !== "resale_good")
    ) {
      return problem(
        422,
        "Liên kết kho không hợp lệ",
        "Mặt hàng kho liên kết phải đang hoạt động và thuộc loại Thành phẩm hoặc Hàng thương mại.",
        "INVALID_LINKED_INVENTORY_ITEM",
        `/api/v1/products/${params.id}/variants`,
      );
    }

    const normSku = body.sku.trim().toUpperCase();
    if (currentProducts.some((p) => p.variants.some((v) => v.sku.toUpperCase() === normSku))) {
      return problem(
        409,
        "SKU đã tồn tại",
        `Mã SKU '${normSku}' đã được sử dụng.`,
        "DUPLICATE_PRODUCT_SKU",
        `/api/v1/products/${params.id}/variants`,
      );
    }

    const cleanBarcode = body.barcode?.trim() ? body.barcode.trim() : null;
    if (
      cleanBarcode &&
      currentProducts.some((p) =>
        p.variants.some((v) => v.barcode?.toUpperCase() === cleanBarcode.toUpperCase()),
      )
    ) {
      return problem(
        409,
        "Barcode đã tồn tại",
        `Barcode '${cleanBarcode}' đã được sử dụng.`,
        "DUPLICATE_PRODUCT_BARCODE",
        `/api/v1/products/${params.id}/variants`,
      );
    }

    const newVariant: ProductVariant = {
      id: crypto.randomUUID(),
      product_id: product.id,
      inventory_item_id: body.inventory_item_id,
      sku: normSku,
      barcode: cleanBarcode,
      name: body.name.trim(),
      sale_price: body.sale_price,
      currency: body.currency.trim().toUpperCase(),
      tax_rate: body.tax_rate,
      status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: 0,
    };

    product.variants.push(newVariant);
    return HttpResponse.json(newVariant, { status: 201 });
  }),

  http.put("*/api/v1/products/:id/variants/:variantId", async ({ request, params }) => {
    await delay(100);
    const product = currentProducts.find((p) => p.id === params.id);
    if (!product) {
      return problem(
        404,
        "Không tìm thấy",
        "Sản phẩm không tồn tại.",
        "PRODUCT_NOT_FOUND",
        `/api/v1/products/${params.id}/variants/${params.variantId}`,
      );
    }

    const variant = product.variants.find((v) => v.id === params.variantId);
    if (!variant) {
      return problem(
        404,
        "Không tìm thấy",
        "Biến thể không tồn tại.",
        "PRODUCT_VARIANT_NOT_FOUND",
        `/api/v1/products/${params.id}/variants/${params.variantId}`,
      );
    }

    const body = (await request.json()) as UpdateProductVariantRequest;
    if (variant.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Biến thể vừa được cập nhật bởi yêu cầu khác.",
        "STALE_VARIANT_VERSION",
        `/api/v1/products/${params.id}/variants/${params.variantId}`,
      );
    }

    const normSku = body.sku.trim().toUpperCase();
    if (
      currentProducts.some((p) =>
        p.variants.some((v) => v.id !== variant.id && v.sku.toUpperCase() === normSku),
      )
    ) {
      return problem(
        409,
        "SKU đã tồn tại",
        `Mã SKU '${normSku}' đã được sử dụng.`,
        "DUPLICATE_PRODUCT_SKU",
        `/api/v1/products/${params.id}/variants/${params.variantId}`,
      );
    }

    variant.inventory_item_id = body.inventory_item_id;
    variant.sku = normSku;
    variant.barcode = body.barcode?.trim() ? body.barcode.trim() : null;
    variant.name = body.name.trim();
    variant.sale_price = body.sale_price;
    variant.currency = body.currency.trim().toUpperCase();
    variant.tax_rate = body.tax_rate;
    variant.version += 1;
    variant.updated_at = new Date().toISOString();

    return HttpResponse.json(variant);
  }),

  http.post("*/api/v1/products/:id/variants/:variantId/activate", async ({ params }) => {
    await delay(80);
    const product = currentProducts.find((p) => p.id === params.id);
    const variant = product?.variants.find((v) => v.id === params.variantId);
    if (!variant) {
      return problem(
        404,
        "Không tìm thấy",
        "Biến thể không tồn tại.",
        "PRODUCT_VARIANT_NOT_FOUND",
        `/api/v1/products/${params.id}/variants/${params.variantId}/activate`,
      );
    }
    variant.status = "active";
    variant.version += 1;
    variant.updated_at = new Date().toISOString();
    return HttpResponse.json(variant);
  }),

  http.post("*/api/v1/products/:id/variants/:variantId/deactivate", async ({ params }) => {
    await delay(80);
    const product = currentProducts.find((p) => p.id === params.id);
    const variant = product?.variants.find((v) => v.id === params.variantId);
    if (!variant) {
      return problem(
        404,
        "Không tìm thấy",
        "Biến thể không tồn tại.",
        "PRODUCT_VARIANT_NOT_FOUND",
        `/api/v1/products/${params.id}/variants/${params.variantId}/deactivate`,
      );
    }
    variant.status = "inactive";
    variant.version += 1;
    variant.updated_at = new Date().toISOString();
    return HttpResponse.json(variant);
  }),

  // Recipes & Immutable Versions endpoints (WP 011)
  http.get("*/api/v1/recipes", async ({ request }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;
    if (scenario(request) === "empty") return HttpResponse.json([]);

    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const search = url.searchParams.get("search")?.trim().toLowerCase();

    let list = [...currentRecipes];
    if (status) list = list.filter((r) => r.status === status);
    if (search) {
      list = list.filter((r) => r.name.toLowerCase().includes(search));
    }

    return HttpResponse.json(list);
  }),

  http.get("*/api/v1/recipes/:id", async ({ request, params }) => {
    await delay(80);
    const error = scenarioProblem(request);
    if (error) return error;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}`,
      );
    }
    return HttpResponse.json(recipe);
  }),

  http.post("*/api/v1/recipes", async ({ request }) => {
    await delay(140);
    const error = scenarioProblem(request);
    if (error) return error;

    const body = (await request.json()) as CreateRecipeRequest;
    const instance = "/api/v1/recipes";
    if (!body.name || !body.name.trim()) {
      return problem(
        422,
        "Tên công thức không hợp lệ",
        "Tên công thức là bắt buộc.",
        "invalid_name_recipe",
        instance,
      );
    }

    const outputItem = currentInventoryItems.find(
      (it) => it.id === body.output_inventory_item_id,
    );
    if (!outputItem || outputItem.status !== "active" || outputItem.item_type !== "finished_good") {
      return problem(
        422,
        "Thành phẩm đầu ra không hợp lệ",
        "Công thức chỉ tạo được cho mặt hàng Thành phẩm đang hoạt động.",
        "invalid_output_inventory_item",
        instance,
      );
    }

    if (currentRecipes.some((r) => r.output_inventory_item_id === outputItem.id)) {
      return problem(
        409,
        "Đã tồn tại công thức",
        "Thành phẩm kho này đã có công thức sản xuất.",
        "duplicate_recipe_output_item",
        instance,
      );
    }

    if (body.output_variant_id) {
      const variantExists = currentProducts.some((p) =>
        p.variants.some(
          (v) =>
            v.id === body.output_variant_id &&
            v.status === "active" &&
            v.inventory_item_id === outputItem.id,
        ),
      );
      if (!variantExists) {
        return problem(
          422,
          "Biến thể liên kết không hợp lệ",
          "Biến thể bán hàng phải đang hoạt động và liên kết cùng thành phẩm kho.",
          "invalid_output_variant",
          instance,
        );
      }
      if (currentRecipes.some((r) => r.output_variant_id === body.output_variant_id)) {
        return problem(
          409,
          "Đã tồn tại công thức",
          "Biến thể này đã có công thức sản xuất.",
          "duplicate_recipe_output_variant",
          instance,
        );
      }
    }

    const nowIso = new Date().toISOString();
    const recipeId = crypto.randomUUID();
    const versionId = crypto.randomUUID();

    const versionValidation = buildDraftVersionFromRequest(
      recipeId,
      versionId,
      1,
      body.initial_version,
      outputItem,
      nowIso,
      instance,
    );
    if (versionValidation instanceof HttpResponse) return versionValidation;

    const created: Recipe = {
      id: recipeId,
      output_variant_id: body.output_variant_id ?? null,
      output_inventory_item_id: outputItem.id,
      name: body.name.trim(),
      status: "active",
      version: 0,
      recipe_versions: [versionValidation],
      created_at: nowIso,
      updated_at: nowIso,
    };

    currentRecipes = [created, ...currentRecipes];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.put("*/api/v1/recipes/:id", async ({ request, params }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}`,
      );
    }

    const body = (await request.json()) as UpdateRecipeRequest;
    if (recipe.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Công thức vừa được cập nhật bởi yêu cầu khác.",
        "stale_recipe_version",
        `/api/v1/recipes/${params.id}`,
      );
    }
    if (!body.name || !body.name.trim()) {
      return problem(
        422,
        "Tên công thức không hợp lệ",
        "Tên công thức là bắt buộc.",
        "invalid_name_recipe",
        `/api/v1/recipes/${params.id}`,
      );
    }

    recipe.name = body.name.trim();
    recipe.version += 1;
    recipe.updated_at = new Date().toISOString();
    return HttpResponse.json(recipe);
  }),

  http.post("*/api/v1/recipes/:id/activate", async ({ params }) => {
    await delay(80);
    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}/activate`,
      );
    }
    recipe.status = "active";
    recipe.version += 1;
    recipe.updated_at = new Date().toISOString();
    return HttpResponse.json(recipe);
  }),

  http.post("*/api/v1/recipes/:id/deactivate", async ({ params }) => {
    await delay(80);
    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}/deactivate`,
      );
    }
    recipe.status = "inactive";
    recipe.version += 1;
    recipe.updated_at = new Date().toISOString();
    return HttpResponse.json(recipe);
  }),

  http.get("*/api/v1/recipes/:id/versions", async ({ params }) => {
    await delay(80);
    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}/versions`,
      );
    }
    return HttpResponse.json(recipe.recipe_versions);
  }),

  http.get("*/api/v1/recipes/:id/versions/effective", async ({ request, params }) => {
    await delay(80);
    const error = scenarioProblem(request);
    if (error) return error;

    const instance = `/api/v1/recipes/${params.id}/versions/effective`;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(404, "Không tìm thấy", "Công thức không tồn tại.", "recipe_not_found", instance);
    }

    const url = new URL(request.url);
    const asOfParam = url.searchParams.get("as_of");
    const targetDate = asOfParam ? new Date(asOfParam) : new Date();
    const effective = findEffectiveVersion(recipe.recipe_versions, targetDate);
    if (!effective) {
      return problem(
        404,
        "Không có phiên bản hiệu lực",
        "Không tìm thấy phiên bản công thức nào đang hiệu lực tại thời điểm yêu cầu.",
        "effective_recipe_version_not_found",
        instance,
      );
    }
    return HttpResponse.json(effective);
  }),

  http.post("*/api/v1/recipes/:id/versions", async ({ request, params }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const recipe = currentRecipes.find((r) => r.id === params.id);
    if (!recipe) {
      return problem(
        404,
        "Không tìm thấy",
        "Công thức không tồn tại.",
        "recipe_not_found",
        `/api/v1/recipes/${params.id}/versions`,
      );
    }

    const outputItem = currentInventoryItems.find(
      (it) => it.id === recipe.output_inventory_item_id,
    );
    if (!outputItem) {
      return problem(
        422,
        "Thành phẩm không tồn tại",
        "Không tìm thấy mặt hàng đầu ra của công thức.",
        "invalid_output_inventory_item",
        `/api/v1/recipes/${params.id}/versions`,
      );
    }

    const body = (await request.json()) as RecipeVersionRequest;
    const nextVersionNo =
      recipe.recipe_versions.reduce((max, v) => Math.max(max, v.version_no), 0) + 1;
    const nowIso = new Date().toISOString();

    const built = buildDraftVersionFromRequest(
      recipe.id,
      crypto.randomUUID(),
      nextVersionNo,
      body,
      outputItem,
      nowIso,
      `/api/v1/recipes/${params.id}/versions`,
    );
    if (built instanceof HttpResponse) return built;

    recipe.recipe_versions.push(built);
    recipe.updated_at = nowIso;
    return HttpResponse.json(built, { status: 201 });
  }),

  http.put("*/api/v1/recipes/:id/versions/:versionId", async ({ request, params }) => {
    await delay(120);
    const error = scenarioProblem(request);
    if (error) return error;

    const instance = `/api/v1/recipes/${params.id}/versions/${params.versionId}`;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    const verIndex = recipe?.recipe_versions.findIndex((v) => v.id === params.versionId) ?? -1;
    if (!recipe || verIndex < 0) {
      return problem(
        404,
        "Không tìm thấy",
        "Phiên bản công thức không tồn tại.",
        "RECIPE_VERSION_NOT_FOUND",
        instance,
      );
    }

    const existing = recipe.recipe_versions[verIndex];
    if (existing.status !== "draft") {
      return problem(
        422,
        "Phiên bản bất biến",
        "Chỉ phiên bản ở trạng thái Bản nháp (draft) mới được phép chỉnh sửa.",
        "invalid_recipe_version_status_draft",
        instance,
      );
    }

    const body = (await request.json()) as UpdateRecipeVersionRequest;
    if (existing.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Bản nháp vừa được cập nhật bởi yêu cầu khác.",
        "stale_recipe_version_lock",
        instance,
      );
    }

    const outputItem = currentInventoryItems.find(
      (it) => it.id === recipe.output_inventory_item_id,
    );
    if (!outputItem) {
      return problem(
        422,
        "Thành phẩm không tồn tại",
        "Không tìm thấy mặt hàng đầu ra.",
        "invalid_output_inventory_item",
        instance,
      );
    }

    const nowIso = new Date().toISOString();
    const built = buildDraftVersionFromRequest(
      recipe.id,
      existing.id,
      existing.version_no,
      body,
      outputItem,
      nowIso,
      instance,
    );
    if (built instanceof HttpResponse) return built;

    built.version = existing.version + 1;
    built.created_at = existing.created_at;
    recipe.recipe_versions[verIndex] = built;
    recipe.updated_at = nowIso;
    return HttpResponse.json(built);
  }),

  http.post("*/api/v1/recipes/:id/versions/:versionId/clone", async ({ request, params }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const instance = `/api/v1/recipes/${params.id}/versions/${params.versionId}/clone`;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    const source = recipe?.recipe_versions.find((v) => v.id === params.versionId);
    if (!recipe || !source) {
      return problem(
        404,
        "Không tìm thấy",
        "Phiên bản công thức không tồn tại.",
        "RECIPE_VERSION_NOT_FOUND",
        instance,
      );
    }

    const nextVersionNo =
      recipe.recipe_versions.reduce((max, v) => Math.max(max, v.version_no), 0) + 1;
    const nowIso = new Date().toISOString();
    const newVersionId = crypto.randomUUID();

    const cloned: RecipeVersion = {
      id: newVersionId,
      recipe_id: recipe.id,
      output_unit_id: source.output_unit_id,
      version: 0,
      version_no: nextVersionNo,
      status: "draft",
      expected_output_qty: source.expected_output_qty,
      output_conversion_factor_snapshot: null,
      normalized_output_base_qty: null,
      effective_from: null,
      effective_to: null,
      created_at: nowIso,
      updated_at: nowIso,
      published_at: null,
      recipe_components: source.recipe_components.map((c) => ({
        id: crypto.randomUUID(),
        recipe_version_id: newVersionId,
        material_item_id: c.material_item_id,
        unit_id: c.unit_id,
        quantity: c.quantity,
        waste_rate: c.waste_rate,
        conversion_factor_snapshot: null,
        normalized_base_qty: null,
        created_at: nowIso,
        updated_at: nowIso,
      })),
    };

    recipe.recipe_versions.push(cloned);
    recipe.updated_at = nowIso;
    return HttpResponse.json(cloned, { status: 201 });
  }),

  http.post("*/api/v1/recipes/:id/versions/:versionId/publish", async ({ request, params }) => {
    await delay(140);
    const error = scenarioProblem(request);
    if (error) return error;

    const instance = `/api/v1/recipes/${params.id}/versions/${params.versionId}/publish`;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    const target = recipe?.recipe_versions.find((v) => v.id === params.versionId);
    if (!recipe || !target) {
      return problem(
        404,
        "Không tìm thấy",
        "Phiên bản công thức không tồn tại.",
        "recipe_version_not_found",
        instance,
      );
    }

    if (target.status !== "draft") {
      return problem(
        422,
        "Không thể phát hành",
        "Chỉ phiên bản ở trạng thái Bản nháp (draft) mới có thể phát hành.",
        "invalid_recipe_version_status_draft",
        instance,
      );
    }

    const body = (await request.json()) as PublishRecipeVersionRequest;
    if (target.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Phiên bản vừa được thay đổi bởi yêu cầu khác.",
        "stale_recipe_version_lock",
        instance,
      );
    }

    if (!body.effective_from) {
      return problem(
        422,
        "Thiếu thời điểm hiệu lực",
        "Thời điểm bắt đầu hiệu lực (effective_from) là bắt buộc khi phát hành.",
        "invalid_recipe_version_effective_publish",
        instance,
      );
    }

    if (
      body.effective_to &&
      new Date(body.effective_to).getTime() <= new Date(body.effective_from).getTime()
    ) {
      return problem(
        422,
        "Khoảng hiệu lực không hợp lệ",
        "Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu.",
        "invalid_recipe_version_effective",
        instance,
      );
    }

    const overlaps = findOverlappingPublishedVersions(
      recipe.recipe_versions,
      body.effective_from,
      body.effective_to ?? null,
      target.id,
    );
    if (overlaps.length > 0) {
      return problem(
        409,
        "Chồng lấn thời gian hiệu lực",
        `Khoảng hiệu lực bị chồng lấn với phiên bản v${overlaps[0].version_no} đang phát hành.`,
        "recipe_version_overlap",
        instance,
      );
    }

    const outputItem = currentInventoryItems.find(
      (it) => it.id === recipe.output_inventory_item_id,
    );
    const outFactor = resolveConversionFactorToItemBase(
      outputItem,
      target.output_unit_id,
      currentUnits,
    );
    if (!outFactor || outFactor.lte(0)) {
      return problem(
        422,
        "Đơn vị đầu ra không tương thích",
        "Không thể quy đổi đơn vị đầu ra về đơn vị gốc thành phẩm.",
        "incompatible_recipe_unit",
        instance,
      );
    }

    const nowIso = new Date().toISOString();
    const snapComponents: RecipeComponent[] = [];
    for (const comp of target.recipe_components) {
      const matItem = currentInventoryItems.find((it) => it.id === comp.material_item_id);
      const factor = resolveConversionFactorToItemBase(matItem, comp.unit_id, currentUnits);
      if (!factor || factor.lte(0)) {
        return problem(
          422,
          "Đơn vị nguyên liệu không tương thích",
          "Không thể chụp hệ số quy đổi cho thành phần công thức.",
          "incompatible_recipe_unit",
          instance,
        );
      }
      snapComponents.push({
        ...comp,
        conversion_factor_snapshot: factor.toDecimalPlaces(6).toString(),
        normalized_base_qty: new Decimal(comp.quantity)
          .times(factor)
          .toDecimalPlaces(6)
          .toString(),
        updated_at: nowIso,
      });
    }

    target.status = "published";
    target.effective_from = body.effective_from;
    target.effective_to = body.effective_to ?? null;
    target.published_at = nowIso;
    target.updated_at = nowIso;
    target.version += 1;
    target.output_conversion_factor_snapshot = outFactor.toDecimalPlaces(6).toString();
    target.normalized_output_base_qty = new Decimal(target.expected_output_qty)
      .times(outFactor)
      .toDecimalPlaces(6)
      .toString();
    target.recipe_components = snapComponents;
    recipe.updated_at = nowIso;

    return HttpResponse.json(target);
  }),

  http.post("*/api/v1/recipes/:id/versions/:versionId/retire", async ({ request, params }) => {
    await delay(100);
    const error = scenarioProblem(request);
    if (error) return error;

    const instance = `/api/v1/recipes/${params.id}/versions/${params.versionId}/retire`;
    const recipe = currentRecipes.find((r) => r.id === params.id);
    const target = recipe?.recipe_versions.find((v) => v.id === params.versionId);
    if (!recipe || !target) {
      return problem(
        404,
        "Không tìm thấy",
        "Phiên bản công thức không tồn tại.",
        "recipe_version_not_found",
        instance,
      );
    }

    if (target.status !== "published") {
      return problem(
        422,
        "Trạng thái không hợp lệ",
        "Chỉ phiên bản đang phát hành (published) mới có thể ngừng hiệu lực.",
        "invalid_recipe_version_status_published",
        instance,
      );
    }

    const nowIso = new Date().toISOString();
    target.status = "retired";
    target.version += 1;
    target.updated_at = nowIso;
    recipe.updated_at = nowIso;
    return HttpResponse.json(target);
  }),

  http.post(
    "*/api/v1/recipes/:id/versions/:versionId/close-effective",
    async ({ request, params }) => {
      await delay(100);
      const error = scenarioProblem(request);
      if (error) return error;

      const instance = `/api/v1/recipes/${params.id}/versions/${params.versionId}/close-effective`;
      const recipe = currentRecipes.find((r) => r.id === params.id);
      const target = recipe?.recipe_versions.find((v) => v.id === params.versionId);
      if (!recipe || !target) {
        return problem(
          404,
          "Không tìm thấy",
          "Phiên bản công thức không tồn tại.",
          "recipe_version_not_found",
          instance,
        );
      }

      if (target.status !== "published") {
        return problem(
          422,
          "Trạng thái không hợp lệ",
          "Chỉ phiên bản đang phát hành mới được đóng hiệu lực.",
          "invalid_recipe_version_status_published",
          instance,
        );
      }

      const body = (await request.json()) as CloseEffectiveVersionRequest;
      if (target.version !== body.version) {
        return problem(
          409,
          "Xung đột phiên bản",
          "Phiên bản vừa được cập nhật bởi yêu cầu khác.",
          "stale_recipe_version_lock",
          instance,
        );
      }

      if (
        !body.effective_to ||
        (target.effective_from &&
          new Date(body.effective_to).getTime() <= new Date(target.effective_from).getTime())
      ) {
        return problem(
          422,
          "Thời điểm kết thúc không hợp lệ",
          "Thời điểm kết thúc hiệu lực phải sau thời điểm bắt đầu.",
          "invalid_recipe_version_effective",
          instance,
        );
      }

      if (
        target.effective_to &&
        new Date(body.effective_to).getTime() > new Date(target.effective_to).getTime()
      ) {
        return problem(
          422,
          "Thời điểm kết thúc không hợp lệ",
          "Không được kéo dài quá thời điểm kết thúc hiện tại.",
          "invalid_recipe_version_effective",
          instance,
        );
      }

      const nowIso = new Date().toISOString();
      target.effective_to = body.effective_to;
      target.version += 1;
      target.updated_at = nowIso;
      recipe.updated_at = nowIso;
      return HttpResponse.json(target);
    },
  ),

  // ====================================================
  // Organization — Warehouses
  // ====================================================
  http.get("*/api/v1/warehouses", async ({ request }) => {
    await delay(80);
    const err = scenarioProblem(request);
    if (err) return err;
    const url = new URL(request.url);
    const typeParam = url.searchParams.get("type");
    const statusParam = url.searchParams.get("status");
    const allWarehouses = [
      {
        id: "019a4d89-6c49-7da3-8120-aaaaaaaa0001",
        branch_id: MOCK_BRANCH_ID,
        code: "WH-MAT",
        name: "Kho nguyên liệu chính",
        type: "material",
        status: "active",
      },
      {
        id: "019a4d89-6c49-7da3-8120-aaaaaaaa0002",
        branch_id: MOCK_BRANCH_ID,
        code: "WH-FG",
        name: "Kho thành phẩm chính",
        type: "finished_goods",
        status: "active",
      },
    ];
    const filtered = allWarehouses.filter((w) => {
      if (typeParam && w.type !== typeParam) return false;
      if (statusParam && w.status !== statusParam) return false;
      return true;
    });
    return HttpResponse.json(filtered);
  }),

  // ====================================================
  // Procurement — Material Receipts (WP 012)
  // ====================================================
  http.get("*/api/v1/material-receipts", async ({ request }) => {
    await delay(120);
    const err = scenarioProblem(request);
    if (err) return err;
    if (scenario(request) === "empty") return HttpResponse.json([]);

    const url = new URL(request.url);
    const statusParam = url.searchParams.get("status");
    const warehouseIdParam = url.searchParams.get("warehouseId");
    const searchParam = url.searchParams.get("search")?.trim().toLowerCase();
    const sortBy = (url.searchParams.get("sortBy") ?? "created_at").toLowerCase();
    const sortDir = (url.searchParams.get("sortDir") ?? "desc").toLowerCase();

    let list = cloneMaterialReceipts(currentMaterialReceipts);

    if (statusParam) {
      list = list.filter((r) => r.status === statusParam);
    }
    if (warehouseIdParam) {
      list = list.filter((r) => r.warehouse_id === warehouseIdParam);
    }
    if (searchParam) {
      list = list.filter(
        (r) =>
          r.document_no.toLowerCase().includes(searchParam) ||
          r.supplier_name.toLowerCase().includes(searchParam),
      );
    }

    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "document_no") {
        cmp = a.document_no.localeCompare(b.document_no);
      } else if (sortBy === "receipt_date") {
        cmp = new Date(a.receipt_date).getTime() - new Date(b.receipt_date).getTime();
      } else {
        cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (cmp === 0) cmp = a.id.localeCompare(b.id);
      return cmp * dir;
    });

    return HttpResponse.json(list);
  }),

  http.get("*/api/v1/material-receipts/:id", async ({ request, params }) => {
    await delay(100);
    const err = scenarioProblem(request);
    if (err) return err;
    const found = currentMaterialReceipts.find((r) => r.id === params.id);
    if (!found) {
      return problem(
        404,
        "Không tìm thấy phiếu nhập",
        "Phiếu nhập nguyên liệu không tồn tại.",
        "material_receipt_not_found",
        new URL(request.url).pathname,
      );
    }
    return HttpResponse.json(cloneMaterialReceipts([found])[0]);
  }),

  http.post("*/api/v1/material-receipts", async ({ request }) => {
    await delay(150);
    const err = scenarioProblem(request);
    if (err) return err;

    const instance = new URL(request.url).pathname;
    const body = (await request.json()) as CreateMaterialReceiptRequest;

    const docNo = body.document_no?.trim() ?? "";
    if (!docNo || docNo.length > 50) {
      return problem(
        422,
        "Số chứng từ không hợp lệ",
        "Số chứng từ không được để trống và tối đa 50 ký tự.",
        "invalid_document_no",
        instance,
      );
    }
    if (
      currentMaterialReceipts.some(
        (r) => r.document_no.toLowerCase() === docNo.toLowerCase(),
      )
    ) {
      return problem(
        409,
        "Trùng số chứng từ",
        "Số chứng từ này đã tồn tại trong hệ thống.",
        "duplicate_document_no",
        instance,
      );
    }

    const built = buildMockReceiptLines(
      crypto.randomUUID(),
      body.lines ?? [],
      new Date().toISOString(),
      instance,
    );
    if ("error" in built) return built.error;

    const nowIso = new Date().toISOString();
    const created: MaterialReceipt = {
      tenant_id: sessionUser.workspace.id,
      id: built.receiptId,
      branch_id: MOCK_BRANCH_ID,
      warehouse_id: body.warehouse_id,
      document_no: docNo,
      status: "draft",
      receipt_date: body.receipt_date,
      supplier_name: body.supplier_name.trim(),
      currency: body.currency.trim().toUpperCase(),
      version: 0,
      reference: body.reference?.trim() ? body.reference.trim() : null,
      total_amount: built.totalAmount,
      created_at: nowIso,
      updated_at: nowIso,
      lines: built.lines,
    };

    currentMaterialReceipts = [created, ...currentMaterialReceipts];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.put("*/api/v1/material-receipts/:id", async ({ request, params }) => {
    await delay(150);
    const err = scenarioProblem(request);
    if (err) return err;

    const instance = new URL(request.url).pathname;
    const index = currentMaterialReceipts.findIndex((r) => r.id === params.id);
    if (index === -1) {
      return problem(
        404,
        "Không tìm thấy phiếu nhập",
        "Phiếu nhập nguyên liệu không tồn tại.",
        "material_receipt_not_found",
        instance,
      );
    }

    const existing = currentMaterialReceipts[index];
    if (existing.status !== "draft") {
      return problem(
        422,
        "Không thể sửa phiếu đã ghi sổ",
        "Chỉ phiếu nhập ở trạng thái bản nháp (draft) mới được phép chỉnh sửa.",
        "material_receipt_not_draft",
        instance,
      );
    }

    const body = (await request.json()) as UpdateMaterialReceiptRequest;
    if (existing.version !== body.version) {
      return problem(
        409,
        "Xung đột phiên bản",
        "Phiếu nhập vừa được cập nhật bởi yêu cầu khác.",
        "stale_material_receipt_version",
        instance,
      );
    }

    const docNo = body.document_no?.trim() ?? "";
    if (
      currentMaterialReceipts.some(
        (r) =>
          r.id !== existing.id &&
          r.document_no.toLowerCase() === docNo.toLowerCase(),
      )
    ) {
      return problem(
        409,
        "Trùng số chứng từ",
        "Số chứng từ này đã tồn tại trong hệ thống.",
        "duplicate_document_no",
        instance,
      );
    }

    const nowIso = new Date().toISOString();
    const built = buildMockReceiptLines(existing.id, body.lines ?? [], nowIso, instance);
    if ("error" in built) return built.error;

    const updated: MaterialReceipt = {
      ...existing,
      warehouse_id: body.warehouse_id,
      document_no: docNo,
      receipt_date: body.receipt_date,
      supplier_name: body.supplier_name.trim(),
      currency: body.currency.trim().toUpperCase(),
      reference: body.reference?.trim() ? body.reference.trim() : null,
      total_amount: built.totalAmount,
      version: existing.version + 1,
      updated_at: nowIso,
      lines: built.lines,
    };

    currentMaterialReceipts[index] = updated;
    return HttpResponse.json(updated);
  }),

  http.delete("*/api/v1/material-receipts/:id", async ({ request, params }) => {
    await delay(120);
    const err = scenarioProblem(request);
    if (err) return err;

    const instance = new URL(request.url).pathname;
    const index = currentMaterialReceipts.findIndex((r) => r.id === params.id);
    if (index === -1) {
      return problem(
        404,
        "Không tìm thấy phiếu nhập",
        "Phiếu nhập nguyên liệu không tồn tại.",
        "material_receipt_not_found",
        instance,
      );
    }

    if (currentMaterialReceipts[index].status !== "draft") {
      return problem(
        422,
        "Không thể xóa phiếu đã ghi sổ",
        "Chỉ phiếu nhập ở trạng thái bản nháp (draft) mới được phép xóa.",
        "material_receipt_not_draft",
        instance,
      );
    }

    currentMaterialReceipts.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("*/api/v1/jobs", ({ request }) => listResponse(request, "jobs")),
  http.get("*/api/v1/imports", ({ request }) => listResponse(request, "imports")),
  http.post("*/api/v1/:group/:resource", ({ request, params }) =>
    createResponse(request, `${params.group}/${params.resource}`),
  ),
  http.post("*/api/v1/:resource", ({ request, params }) => createResponse(request, String(params.resource))),
  http.get("*/api/v1/:group/:resource", ({ request, params }) =>
    listResponse(request, `${params.group}/${params.resource}`),
  ),
];
