import { baseApi } from "@/app/api/baseApi";
import type {
  CreateMaterialReceiptRequest,
  MaterialReceipt,
  MaterialReceiptFilterQuery,
  UpdateMaterialReceiptRequest,
  WarehouseFilterQuery,
  WarehouseOptionDto,
} from "./types";

const procurementApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getWarehouses: builder.query<WarehouseOptionDto[], WarehouseFilterQuery | void>({
      query: (params) => {
        const queryParams: Record<string, string> = {};
        if (params?.type) queryParams.type = params.type;
        if (params?.status) queryParams.status = params.status;
        return {
          url: "/warehouses",
          params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
        };
      },
    }),

    getMaterialReceipts: builder.query<MaterialReceipt[], MaterialReceiptFilterQuery | void>({
      query: (params) => {
        const queryParams: Record<string, string> = {};
        if (params?.status) queryParams.status = params.status;
        if (params?.warehouseId) queryParams.warehouseId = params.warehouseId;
        if (params?.search?.trim()) queryParams.search = params.search.trim();
        if (params?.sortBy) queryParams.sortBy = params.sortBy;
        if (params?.sortDir) queryParams.sortDir = params.sortDir;
        return {
          url: "/material-receipts",
          params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
        };
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map(({ id }) => ({ type: "MaterialReceipt" as const, id })),
              { type: "MaterialReceipt", id: "LIST" },
            ]
          : [{ type: "MaterialReceipt", id: "LIST" }],
    }),

    getMaterialReceiptById: builder.query<MaterialReceipt, string>({
      query: (id) => ({ url: `/material-receipts/${id}` }),
      providesTags: (_result, _error, id) => [{ type: "MaterialReceipt", id }],
    }),

    createMaterialReceipt: builder.mutation<MaterialReceipt, CreateMaterialReceiptRequest>({
      query: (body) => ({
        url: "/material-receipts",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "MaterialReceipt", id: "LIST" }],
    }),

    updateMaterialReceipt: builder.mutation<
      MaterialReceipt,
      { id: string; body: UpdateMaterialReceiptRequest }
    >({
      query: ({ id, body }) => ({
        url: `/material-receipts/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "MaterialReceipt", id: "LIST" },
        { type: "MaterialReceipt", id },
      ],
    }),

    deleteMaterialReceipt: builder.mutation<void, string>({
      query: (id) => ({
        url: `/material-receipts/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "MaterialReceipt", id: "LIST" },
        { type: "MaterialReceipt", id },
      ],
    }),
  }),
});

export const {
  useGetWarehousesQuery,
  useGetMaterialReceiptsQuery,
  useGetMaterialReceiptByIdQuery,
  useCreateMaterialReceiptMutation,
  useUpdateMaterialReceiptMutation,
  useDeleteMaterialReceiptMutation,
} = procurementApi;
