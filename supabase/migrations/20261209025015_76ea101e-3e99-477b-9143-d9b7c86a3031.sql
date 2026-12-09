CREATE TABLE public.gemini_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL,
  encrypted_api_key text NOT NULL,
  key_hint text NOT NULL DEFAULT '',
  project_label text NOT NULL DEFAULT '',
  detected_project text NOT NULL DEFAULT '',
  is_primary boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'ok',
  unavailable_until timestamptz,
  last_success_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  last_error_at timestamptz,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gemini_api_keys_label CHECK (char_length(label) BETWEEN 1 AND 60),
  CONSTRAINT gemini_api_keys_project_label CHECK (char_length(project_label) <= 80),
  CONSTRAINT gemini_api_keys_hint CHECK (char_length(key_hint) <= 4),
  CONSTRAINT gemini_api_keys_status CHECK (status IN ('ok', 'quota_exhausted', 'rate_limited', 'invalid', 'permission'))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gemini_api_keys TO authenticated;
GRANT ALL ON public.gemini_api_keys TO service_role;
ALTER TABLE public.gemini_api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own Gemini keys" ON public.gemini_api_keys FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE UNIQUE INDEX gemini_api_keys_one_primary ON public.gemini_api_keys(user_id) WHERE is_primary;
CREATE INDEX gemini_api_keys_user_idx ON public.gemini_api_keys(user_id, position);
CREATE TRIGGER gemini_api_keys_updated_at BEFORE UPDATE ON public.gemini_api_keys FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();

CREATE TABLE public.gemini_key_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_failover boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gemini_key_settings TO authenticated;
GRANT ALL ON public.gemini_key_settings TO service_role;
ALTER TABLE public.gemini_key_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own Gemini key settings" ON public.gemini_key_settings FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER gemini_key_settings_updated_at BEFORE UPDATE ON public.gemini_key_settings FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();

INSERT INTO public.gemini_api_keys (user_id, label, encrypted_api_key, is_primary, created_at)
SELECT user_id, 'Primary', encrypted_api_key, true, created_at
FROM public.user_api_keys
WHERE provider = 'gemini';

GRANT DELETE ON public.user_api_keys TO authenticated;
CREATE POLICY "Users can delete their own API keys" ON public.user_api_keys FOR DELETE TO authenticated USING (auth.uid() = user_id);