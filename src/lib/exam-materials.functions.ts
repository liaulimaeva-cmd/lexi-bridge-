import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import { DIRECT_MATERIAL_TOKENS } from "@/lib/exam-materials";
import { GeminiRequestError } from "@/lib/gemini-client.server";
import { ensureBatchAnalysis, loadExamSources, loadSavedAnalyses } from "@/lib/exam-materials.server";

/** A safety bound against abuse, far above a real course; capacity is decided by tokens, not by this number. */
const idList = z.array(z.string().uuid()).max(200).default([]);

/** Reads the selection, measures it in tokens, and says which parts still need analysing. No AI call. */
export const prepareExamMaterials = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data) => z.object({ lectureIds: idList, presentationIds: idList, courseId: z.string().uuid().optional() }).parse(data))
  .handler(async ({ data, context }) => {
    const sources = await loadExamSources(context.supabase, context.userId, {
      lectureIds: [...new Set(data.lectureIds)],
      presentationIds: [...new Set(data.presentationIds)],
      courseId: data.courseId,
    });
    const totalTokens = sources.reduce((total, source) => total + source.plan.tokens, 0);
    const mode: "direct" | "staged" = totalTokens > DIRECT_MATERIAL_TOKENS ? "staged" : "direct";
    const saved = mode === "staged" ? await loadSavedAnalyses(context.supabase, context.userId, sources) : new Map();
    return {
      mode,
      totalTokens,
      sources: sources.map((source) => ({
        key: source.key,
        kind: source.kind,
        id: source.id,
        title: source.title,
        tokens: source.plan.tokens,
        batchCount: source.plan.batches.length,
        pendingBatches:
          mode === "staged" && !source.plan.problem
            ? source.plan.batches.map((batch) => batch.index).filter((index) => !saved.get(source.key)?.has(index))
            : [],
        problem: source.plan.problem,
      })),
    };
  });

/** Analyses one part of one material with the student's Gemini key and saves it for reuse; a short limit is reported as "limited" so the run can pause. */
export const analyzeExamMaterialBatch = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ kind: z.enum(["lecture", "presentation"]), id: z.string().uuid(), batchIndex: z.number().int().min(0).max(500) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const [source] = await loadExamSources(
      context.supabase,
      context.userId,
      data.kind === "lecture" ? { lectureIds: [data.id], presentationIds: [] } : { lectureIds: [], presentationIds: [data.id] },
    );
    if (!source) throw new Error("This material could not be found.");
    try {
      const status: "reused" | "analysed" | "limited" = await ensureBatchAnalysis(context.supabase, context.userId, source, data.batchIndex);
      return { status, waitMs: null as number | null };
    } catch (error) {
      // A short limit or a busy service is not a failure of this part: the screen pauses and asks for it again.
      if (error instanceof GeminiRequestError && (error.kind === "rate_limited" || error.kind === "overloaded")) {
        return { status: "limited" as const, reason: error.kind, waitMs: error.kind === "rate_limited" ? error.retryAfterMs : null };
      }
      throw error;
    }
  });
