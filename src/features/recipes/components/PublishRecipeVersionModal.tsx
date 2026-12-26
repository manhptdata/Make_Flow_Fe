import { useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertTriangle, Lock } from "lucide-react";
import { Modal } from "@/shared/ui/Modal";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/Field";
import { toProblemDetail } from "@/shared/lib/errors";
import { usePublishRecipeVersionMutation } from "../api";
import {
  findOverlappingPublishedVersions,
  formatDateTimeVi,
  toDateTimeLocalValue,
  toIsoOrNull,
} from "../recipeUtils";
import type { Recipe, RecipeVersion } from "../types";

const publishSchema = z
  .object({
    effective_from: z.string().trim().min(1, "Thời điểm bắt đầu hiệu lực là bắt buộc khi phát hành"),
    effective_to: z.string().optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    const fromMs = new Date(data.effective_from).getTime();
    if (Number.isNaN(fromMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Thời điểm bắt đầu không hợp lệ",
        path: ["effective_from"],
      });
      return;
    }
    if (data.effective_to?.trim()) {
      const toMs = new Date(data.effective_to).getTime();
      if (Number.isNaN(toMs) || toMs <= fromMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Thời điểm kết thúc phải sau thời điểm bắt đầu",
          path: ["effective_to"],
        });
      }
    }
  });

type PublishFormData = z.infer<typeof publishSchema>;

interface PublishRecipeVersionModalProps {
  open: boolean;
  onClose: () => void;
  recipe: Recipe;
  version: RecipeVersion;
}

export function PublishRecipeVersionModal({
  open,
  onClose,
  recipe,
  version,
}: PublishRecipeVersionModalProps) {
  const [publishVersion, publishState] = usePublishRecipeVersionMutation();

  const defaultFrom = version.effective_from
    ? toDateTimeLocalValue(version.effective_from)
    : toDateTimeLocalValue(new Date().toISOString());

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PublishFormData>({
    resolver: zodResolver(publishSchema),
    defaultValues: {
      effective_from: defaultFrom,
      effective_to: toDateTimeLocalValue(version.effective_to),
    },
  });

  const watchedFrom = useWatch({ control, name: "effective_from" });
  const watchedTo = useWatch({ control, name: "effective_to" });

  const publishedVersions = useMemo(
    () =>
      (recipe.recipe_versions ?? []).filter(
        (v) => v.status === "published" && v.id !== version.id,
      ),
    [recipe.recipe_versions, version.id],
  );

  const overlappingVersions = useMemo(() => {
    const fromIso = toIsoOrNull(watchedFrom);
    if (!fromIso) return [];
    const toIso = toIsoOrNull(watchedTo);
    return findOverlappingPublishedVersions(
      recipe.recipe_versions ?? [],
      fromIso,
      toIso,
      version.id,
    );
  }, [recipe.recipe_versions, version.id, watchedFrom, watchedTo]);

  const problem = publishState.error ? toProblemDetail(publishState.error) : undefined;

  const onSubmit = async (data: PublishFormData) => {
    const fromIso = toIsoOrNull(data.effective_from);
    if (!fromIso) return;
    try {
      await publishVersion({
        recipeId: recipe.id,
        versionId: version.id,
        body: {
          effective_from: fromIso,
          effective_to: toIsoOrNull(data.effective_to),
          version: version.version,
        },
      }).unwrap();
      onClose();
    } catch {
      // Problem banner displays API error (e.g. 409 overlap)
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      title={`Phát hành phiên bản v${version.version_no} — ${recipe.name}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="flex gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
          <Lock className="mt-0.5 h-4 w-4 flex-none text-sky-700" />
          <div>
            <p className="font-semibold">Phiên bản sau khi phát hành sẽ trở thành bất biến</p>
            <p className="mt-1 text-sky-800">
              Hệ thống sẽ khóa chỉnh sửa và chụp lại toàn bộ hệ số quy đổi đơn vị (snapshot) tại
              thời điểm phát hành để bảo toàn lịch sử tính giá vốn và sản xuất.
            </p>
          </div>
        </div>

        {problem && (
          <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">
            <p className="font-semibold">{problem.title}</p>
            <p className="mt-0.5">{problem.detail}</p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Hiệu lực từ *"
            type="datetime-local"
            {...register("effective_from")}
            error={errors.effective_from?.message}
          />
          <Input
            label="Hiệu lực đến (nửa khoảng, để trống nếu vô thời hạn)"
            type="datetime-local"
            {...register("effective_to")}
            error={errors.effective_to?.message}
          />
        </div>

        {overlappingVersions.length > 0 && (
          <div className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amber-700" />
            <div>
              <p className="font-semibold">
                Cảnh báo chồng lấn khoảng hiệu lực với phiên bản đang phát hành:
              </p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {overlappingVersions.map((ov) => (
                  <li key={ov.id}>
                    <strong>v{ov.version_no}</strong>: [{formatDateTimeVi(ov.effective_from)} →{" "}
                    {ov.effective_to ? formatDateTimeVi(ov.effective_to) : "Không giới hạn"})
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-amber-800">
                Hãy điều chỉnh thời gian hoặc đóng hiệu lực phiên bản cũ trước khi phát hành.
              </p>
            </div>
          </div>
        )}

        {publishedVersions.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">Các phiên bản đã phát hành hiện có:</p>
            <ul className="mt-1.5 space-y-1">
              {publishedVersions.map((pv) => (
                <li key={pv.id} className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800">v{pv.version_no}</span>
                  <span>
                    [{formatDateTimeVi(pv.effective_from)} →{" "}
                    {pv.effective_to ? formatDateTimeVi(pv.effective_to) : "Không giới hạn"})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={publishState.isLoading}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={publishState.isLoading}>
            {publishState.isLoading ? "Đang phát hành…" : "Xác nhận phát hành"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
