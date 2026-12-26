import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Modal } from "@/shared/ui/Modal";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/Field";
import { toProblemDetail } from "@/shared/lib/errors";
import { useCloseRecipeVersionEffectiveMutation } from "../api";
import { formatDateTimeVi, toDateTimeLocalValue, toIsoOrNull } from "../recipeUtils";
import type { Recipe, RecipeVersion } from "../types";

interface CloseEffectiveModalProps {
  open: boolean;
  onClose: () => void;
  recipe: Recipe;
  version: RecipeVersion;
}

export function CloseEffectiveModal({
  open,
  onClose,
  recipe,
  version,
}: CloseEffectiveModalProps) {
  const [closeEffective, closeState] = useCloseRecipeVersionEffectiveMutation();

  const schema = z
    .object({
      effective_to: z.string().trim().min(1, "Vui lòng chọn thời điểm kết thúc hiệu lực"),
    })
    .superRefine((data, ctx) => {
      const toMs = new Date(data.effective_to).getTime();
      if (Number.isNaN(toMs)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Thời điểm không hợp lệ",
          path: ["effective_to"],
        });
        return;
      }
      if (version.effective_from) {
        const fromMs = new Date(version.effective_from).getTime();
        if (toMs <= fromMs) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Thời điểm kết thúc phải sau thời điểm bắt đầu hiệu lực",
            path: ["effective_to"],
          });
          return;
        }
      }
      if (version.effective_to) {
        const currentToMs = new Date(version.effective_to).getTime();
        if (toMs > currentToMs) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Chỉ được đóng sớm hơn hoặc bằng thời điểm kết thúc hiện tại",
            path: ["effective_to"],
          });
        }
      }
    });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ effective_to: string }>({
    resolver: zodResolver(schema),
    defaultValues: {
      effective_to: version.effective_to
        ? toDateTimeLocalValue(version.effective_to)
        : toDateTimeLocalValue(new Date().toISOString()),
    },
  });

  const problem = closeState.error ? toProblemDetail(closeState.error) : undefined;

  const onSubmit = async (data: { effective_to: string }) => {
    const toIso = toIsoOrNull(data.effective_to);
    if (!toIso) return;
    try {
      await closeEffective({
        recipeId: recipe.id,
        versionId: version.id,
        body: {
          effective_to: toIso,
          version: version.version,
        },
      }).unwrap();
      onClose();
    } catch {
      // Problem banner displays API error
    }
  };

  return (
    <Modal
      open={open}
      title={`Đóng hiệu lực v${version.version_no} — ${recipe.name}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {problem && (
          <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
            <p className="font-semibold">{problem.title}</p>
            <p className="mt-0.5">{problem.detail}</p>
          </div>
        )}

        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
          <p>
            Hiệu lực bắt đầu:{" "}
            <strong className="text-slate-900">{formatDateTimeVi(version.effective_from)}</strong>
          </p>
          <p>
            Hiệu lực kết thúc hiện tại:{" "}
            <strong className="text-slate-900">
              {version.effective_to ? formatDateTimeVi(version.effective_to) : "Không giới hạn"}
            </strong>
          </p>
        </div>

        <Input
          label="Thời điểm kết thúc mới (effective_to) *"
          type="datetime-local"
          {...register("effective_to")}
          error={errors.effective_to?.message}
        />

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={closeState.isLoading}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={closeState.isLoading}>
            {closeState.isLoading ? "Đang cập nhật…" : "Đóng hiệu lực"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
