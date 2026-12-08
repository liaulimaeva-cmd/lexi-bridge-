CREATE INDEX dictionary_entries_course_fk_idx ON public.dictionary_entries(course_id);
CREATE INDEX dictionary_entries_lecture_fk_idx ON public.dictionary_entries(lecture_id);
CREATE INDEX concept_maps_course_fk_idx ON public.concept_maps(course_id);
CREATE INDEX slide_connections_lecture_fk_idx ON public.slide_connections(lecture_id);
CREATE INDEX slide_connections_presentation_fk_idx ON public.slide_connections(presentation_id);