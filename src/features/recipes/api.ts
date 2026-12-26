import { baseApi } from "@/app/api/baseApi";
import type { ResourceQuery, ResourceResponse } from "@/shared/api/resource";
import type {
  CloseEffectiveVersionRequest,
  CreateRecipeRequest,
  PublishRecipeVersionRequest,
  Recipe,
  RecipeFilterQuery,
  RecipeVersion,
  RecipeVersionRequest,
  UpdateRecipeRequest,
  UpdateRecipeVersionRequest,
} from "./types";

const recipesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Giữ lại cho màn /estimates (production/estimates)
    getRecipeRecords: builder.query<ResourceResponse, ResourceQuery>({
      query: ({ resource }) => ({ url: `/${resource}` }),
      providesTags: (_r, _e, arg) => [{ type: "Resource", id: arg.resource }],
    }),

    // ----------------------------------------------------
    // Recipes & Immutable Versions Endpoints (WP 011)
    // ----------------------------------------------------
    getRecipes: builder.query<Recipe[], RecipeFilterQuery | void>({
      query: (params) => {
        const queryParams: Record<string, string> = {};
        if (params?.status) queryParams.status = params.status;
        if (params?.search) queryParams.search = params.search;
        return {
          url: "/recipes",
          params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
        };
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map(({ id }) => ({ type: "Recipe" as const, id })),
              { type: "Recipe", id: "LIST" },
            ]
          : [{ type: "Recipe", id: "LIST" }],
    }),

    getRecipeById: builder.query<Recipe, string>({
      query: (id) => ({ url: `/recipes/${id}` }),
      providesTags: (_result, _error, id) => [{ type: "Recipe", id }],
    }),

    createRecipe: builder.mutation<Recipe, CreateRecipeRequest>({
      query: (body) => ({
        url: "/recipes",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Recipe", id: "LIST" }],
    }),

    updateRecipe: builder.mutation<Recipe, { id: string; body: UpdateRecipeRequest }>({
      query: ({ id, body }) => ({
        url: `/recipes/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id },
      ],
    }),

    activateRecipe: builder.mutation<Recipe, string>({
      query: (id) => ({
        url: `/recipes/${id}/activate`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id },
      ],
    }),

    deactivateRecipe: builder.mutation<Recipe, string>({
      query: (id) => ({
        url: `/recipes/${id}/deactivate`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id },
      ],
    }),

    getRecipeVersions: builder.query<RecipeVersion[], string>({
      query: (recipeId) => ({ url: `/recipes/${recipeId}/versions` }),
      providesTags: (_result, _error, recipeId) => [{ type: "Recipe", id: recipeId }],
    }),

    getEffectiveRecipeVersion: builder.query<
      RecipeVersion,
      { recipeId: string; asOf?: string }
    >({
      query: ({ recipeId, asOf }) => ({
        url: `/recipes/${recipeId}/versions/effective`,
        params: asOf ? { as_of: asOf } : undefined,
      }),
      providesTags: (_result, _error, { recipeId }) => [{ type: "Recipe", id: recipeId }],
    }),

    createRecipeVersion: builder.mutation<
      RecipeVersion,
      { recipeId: string; body: RecipeVersionRequest }
    >({
      query: ({ recipeId, body }) => ({
        url: `/recipes/${recipeId}/versions`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),

    updateRecipeVersion: builder.mutation<
      RecipeVersion,
      { recipeId: string; versionId: string; body: UpdateRecipeVersionRequest }
    >({
      query: ({ recipeId, versionId, body }) => ({
        url: `/recipes/${recipeId}/versions/${versionId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),

    cloneRecipeVersion: builder.mutation<
      RecipeVersion,
      { recipeId: string; versionId: string }
    >({
      query: ({ recipeId, versionId }) => ({
        url: `/recipes/${recipeId}/versions/${versionId}/clone`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),

    publishRecipeVersion: builder.mutation<
      RecipeVersion,
      { recipeId: string; versionId: string; body: PublishRecipeVersionRequest }
    >({
      query: ({ recipeId, versionId, body }) => ({
        url: `/recipes/${recipeId}/versions/${versionId}/publish`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),

    retireRecipeVersion: builder.mutation<
      RecipeVersion,
      { recipeId: string; versionId: string }
    >({
      query: ({ recipeId, versionId }) => ({
        url: `/recipes/${recipeId}/versions/${versionId}/retire`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),

    closeRecipeVersionEffective: builder.mutation<
      RecipeVersion,
      { recipeId: string; versionId: string; body: CloseEffectiveVersionRequest }
    >({
      query: ({ recipeId, versionId, body }) => ({
        url: `/recipes/${recipeId}/versions/${versionId}/close-effective`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { recipeId }) => [
        { type: "Recipe", id: "LIST" },
        { type: "Recipe", id: recipeId },
      ],
    }),
  }),
});

export const {
  useGetRecipeRecordsQuery,
  useGetRecipesQuery,
  useGetRecipeByIdQuery,
  useCreateRecipeMutation,
  useUpdateRecipeMutation,
  useActivateRecipeMutation,
  useDeactivateRecipeMutation,
  useGetRecipeVersionsQuery,
  useGetEffectiveRecipeVersionQuery,
  useLazyGetEffectiveRecipeVersionQuery,
  useCreateRecipeVersionMutation,
  useUpdateRecipeVersionMutation,
  useCloneRecipeVersionMutation,
  usePublishRecipeVersionMutation,
  useRetireRecipeVersionMutation,
  useCloseRecipeVersionEffectiveMutation,
} = recipesApi;
