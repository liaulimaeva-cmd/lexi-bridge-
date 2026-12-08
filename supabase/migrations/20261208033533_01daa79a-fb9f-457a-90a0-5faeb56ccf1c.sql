CREATE TABLE public.dictionary_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lecture_id uuid REFERENCES public.lectures(id) ON DELETE SET NULL,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  term text NOT NULL,
  normalized_term text NOT NULL,
  original_language text NOT NULL DEFAULT 'English',
  translation text NOT NULL DEFAULT '',
  simple_explanation text NOT NULL DEFAULT '',
  academic_definition text NOT NULL DEFAULT '',
  example_usage text NOT NULL DEFAULT '',
  context text NOT NULL DEFAULT '',
  related_terms jsonb NOT NULL DEFAULT '[]'::jsonb,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_type text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dictionary_entries_term_not_blank CHECK (length(btrim(term)) > 0),
  CONSTRAINT dictionary_entries_normalized_not_blank CHECK (length(btrim(normalized_term)) > 0),
  CONSTRAINT dictionary_entries_unique_term UNIQUE (user_id, normalized_term, original_language)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dictionary_entries TO authenticated;
GRANT ALL ON public.dictionary_entries TO service_role;
ALTER TABLE public.dictionary_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own dictionary entries" ON public.dictionary_entries FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.decoded_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  instructions text NOT NULL,
  source_name text,
  decoded jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT decoded_assignments_title_not_blank CHECK (length(btrim(title)) > 0),
  CONSTRAINT decoded_assignments_instructions_not_blank CHECK (length(btrim(instructions)) > 0),
  CONSTRAINT decoded_assignments_object CHECK (jsonb_typeof(decoded) = 'object')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.decoded_assignments TO authenticated;
GRANT ALL ON public.decoded_assignments TO service_role;
ALTER TABLE public.decoded_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own decoded assignments" ON public.decoded_assignments FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.concept_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,
  source_key text NOT NULL,
  source_signature text NOT NULL,
  map_data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT concept_maps_object CHECK (jsonb_typeof(map_data) = 'object'),
  CONSTRAINT concept_maps_unique_source UNIQUE (user_id, source_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.concept_maps TO authenticated;
GRANT ALL ON public.concept_maps TO service_role;
ALTER TABLE public.concept_maps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own concept maps" ON public.concept_maps FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.slide_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  presentation_id uuid NOT NULL REFERENCES public.presentations(id) ON DELETE CASCADE,
  lecture_id uuid NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  slides jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT slide_connections_array CHECK (jsonb_typeof(slides) = 'array'),
  CONSTRAINT slide_connections_unique_pair UNIQUE (user_id, presentation_id, lecture_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slide_connections TO authenticated;
GRANT ALL ON public.slide_connections TO service_role;
ALTER TABLE public.slide_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own slide connections" ON public.slide_connections FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.understanding_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_signature text NOT NULL,
  analysis jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT understanding_analyses_object CHECK (jsonb_typeof(analysis) = 'object'),
  CONSTRAINT understanding_analyses_one_current UNIQUE (user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.understanding_analyses TO authenticated;
GRANT ALL ON public.understanding_analyses TO service_role;
ALTER TABLE public.understanding_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own understanding analysis" ON public.understanding_analyses FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX dictionary_entries_lecture_idx ON public.dictionary_entries(user_id, lecture_id);
CREATE INDEX dictionary_entries_course_idx ON public.dictionary_entries(user_id, course_id);
CREATE INDEX decoded_assignments_created_idx ON public.decoded_assignments(user_id, created_at DESC);
CREATE INDEX concept_maps_course_idx ON public.concept_maps(user_id, course_id);
CREATE INDEX slide_connections_lecture_idx ON public.slide_connections(user_id, lecture_id);

CREATE OR REPLACE FUNCTION public.lexi_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER dictionary_entries_updated_at BEFORE UPDATE ON public.dictionary_entries FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();
CREATE TRIGGER decoded_assignments_updated_at BEFORE UPDATE ON public.decoded_assignments FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();
CREATE TRIGGER concept_maps_updated_at BEFORE UPDATE ON public.concept_maps FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();
CREATE TRIGGER slide_connections_updated_at BEFORE UPDATE ON public.slide_connections FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();
CREATE TRIGGER understanding_analyses_updated_at BEFORE UPDATE ON public.understanding_analyses FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();