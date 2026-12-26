export type RecipeStatus = "active" | "inactive";
export type RecipeVersionStatus = "draft" | "published" | "retired";

export interface RecipeComponent {
  id: string;
  recipe_version_id: string;
  material_item_id: string;
  unit_id: string;
  quantity: string | number;
  waste_rate: string | number;
  conversion_factor_snapshot: string | number | null;
  normalized_base_qty: string | number | null;
  created_at?: string;
  updated_at?: string;
}

export interface RecipeVersion {
  id: string;
  recipe_id: string;
  output_unit_id: string;
  version: number;
  version_no: number;
  status: RecipeVersionStatus;
  expected_output_qty: string | number;
  output_conversion_factor_snapshot: string | number | null;
  normalized_output_base_qty: string | number | null;
  effective_from: string | null;
  effective_to: string | null;
  created_at?: string;
  updated_at?: string;
  published_at: string | null;
  recipe_components: RecipeComponent[];
}

export interface Recipe {
  id: string;
  output_variant_id: string | null;
  output_inventory_item_id: string;
  name: string;
  status: RecipeStatus;
  version: number;
  recipe_versions: RecipeVersion[];
  created_at?: string;
  updated_at?: string;
}

export interface RecipeComponentRequest {
  material_item_id: string;
  unit_id: string;
  quantity: string;
  waste_rate: string;
}

export interface RecipeVersionRequest {
  output_unit_id: string;
  expected_output_qty: string;
  effective_from?: string | null;
  effective_to?: string | null;
  recipe_components: RecipeComponentRequest[];
}

export interface CreateRecipeRequest {
  output_variant_id?: string | null;
  output_inventory_item_id: string;
  name: string;
  initial_version: RecipeVersionRequest;
}

export interface UpdateRecipeRequest {
  version: number;
  name: string;
}

export interface UpdateRecipeVersionRequest {
  output_unit_id: string;
  expected_output_qty: string;
  effective_from?: string | null;
  effective_to?: string | null;
  version: number;
  recipe_components: RecipeComponentRequest[];
}

export interface PublishRecipeVersionRequest {
  effective_from: string;
  effective_to?: string | null;
  version: number;
}

export interface CloseEffectiveVersionRequest {
  effective_to: string;
  version: number;
}

export interface RecipeFilterQuery {
  status?: RecipeStatus;
  search?: string;
}
