import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookmarkPlus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveDictionaryEntry } from "@/lib/academic.functions";
import type { DictionaryEntryInput } from "@/lib/academic-tools";

export function SaveTermButton({ entry, label = "Save to dictionary" }: { entry: DictionaryEntryInput; label?: string }) {
  const save = useServerFn(saveDictionaryEntry);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => save({ data: entry }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dictionary"] }),
  });

  if (mutation.isSuccess) {
    return (
      <span className="small inline-flex items-center gap-1" role="status">
        <Check size={14} /> {mutation.data.merged ? "Already in your dictionary — updated" : "Saved to your dictionary"}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        <BookmarkPlus size={14} /> {mutation.isPending ? "Saving..." : label}
      </Button>
      {mutation.isError && <span className="text-sm text-destructive" role="alert">Could not save. Try again.</span>}
    </span>
  );
}

export function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
