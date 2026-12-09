CREATE TABLE public.exam_material_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  source_signature text NOT NULL,
  batch_index integer NOT NULL,
  batch_count integer NOT NULL,
  analysis jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exam_material_analyses_kind CHECK (source_kind IN ('lecture', 'presentation')),
  CONSTRAINT exam_material_analyses_batch CHECK (batch_index >= 0 AND batch_count > 0 AND batch_index < batch_count),
  CONSTRAINT exam_material_analyses_object CHECK (jsonb_typeof(analysis) = 'object'),
  CONSTRAINT exam_material_analyses_one_per_batch UNIQUE (user_id, source_kind, source_id, batch_index)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_material_analyses TO authenticated;
GRANT ALL ON public.exam_material_analyses TO service_role;
ALTER TABLE public.exam_material_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage their own exam material analyses" ON public.exam_material_analyses FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER exam_material_analyses_updated_at BEFORE UPDATE ON public.exam_material_analyses FOR EACH ROW EXECUTE FUNCTION public.lexi_set_updated_at();