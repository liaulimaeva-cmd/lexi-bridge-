import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useHydrated, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { NativeLanguage } from "@/lib/languages";

export const authUserKey = ["auth-user"] as const;

const PROFILE_COLUMNS =
  "id, full_name, email, native_language, english_level, korean_level";

export function useAuthUser() {
  const hydrated = useHydrated();

  const query = useQuery({
    queryKey: authUserKey,
    queryFn: async (): Promise<User | null> => {
      const { data } = await supabase.auth.getSession();
      return data.session?.user ?? null;
    },
    staleTime: Infinity,
  });

  return hydrated
    ? { data: query.data, isPending: query.isPending }
    : { data: undefined, isPending: true };
}

export function useProfile() {
  const { data: user, isPending: userPending } = useAuthUser();
  const id = user?.id;

  const query = useQuery({
    queryKey: ["profile", id ?? "signed-out"],
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) return null;

      const { data, error } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  return {
    user: user ?? null,
    profile: query.data ?? null,
    isLoading: userPending || (Boolean(id) && query.isPending),
    error: query.error,
  };
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      id: string;
      fullName: string;
      nativeLanguage: NativeLanguage;
      englishLevel: string | null;
      koreanLevel: string | null;
    }) => {
      const { data, error } = await supabase
        .from("profiles")
        .update({
          full_name: input.fullName.trim(),
          native_language: input.nativeLanguage,
          english_level: input.englishLevel,
          korean_level: input.koreanLevel,
        })
        .eq("id", input.id)
        .select(PROFILE_COLUMNS)
        .single();

      if (error) throw error;
      return data;
    },

    onSuccess: (profile) => {
      queryClient.setQueryData(["profile", profile.id], profile);
    },
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    queryClient.setQueryData(authUserKey, null);
    await navigate({ to: "/login", replace: true });
  }, [queryClient, navigate]);
}