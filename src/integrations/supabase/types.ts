export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      calendar_events: {
        Row: {
          course_id: string | null
          created_at: string
          date_text: string | null
          description: string | null
          end_at: string | null
          event_type: string
          id: string
          is_all_day: boolean
          lecture_id: string | null
          recurrence_days: number[]
          recurrence_type: string
          recurrence_until: string | null
          source: string
          start_at: string | null
          status: string
          timezone: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          date_text?: string | null
          description?: string | null
          end_at?: string | null
          event_type?: string
          id?: string
          is_all_day?: boolean
          lecture_id?: string | null
          recurrence_days?: number[]
          recurrence_type?: string
          recurrence_until?: string | null
          source?: string
          start_at?: string | null
          status?: string
          timezone?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          date_text?: string | null
          description?: string | null
          end_at?: string | null
          event_type?: string
          id?: string
          is_all_day?: boolean
          lecture_id?: string | null
          recurrence_days?: number[]
          recurrence_type?: string
          recurrence_until?: string | null
          source?: string
          start_at?: string | null
          status?: string
          timezone?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      concept_maps: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          map_data: NonNullable<Json>
          source_key: string
          source_signature: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          map_data: NonNullable<Json>
          source_key: string
          source_signature: string
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          map_data?: NonNullable<Json>
          source_key?: string
          source_signature?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "concept_maps_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      decoded_assignments: {
        Row: {
          created_at: string
          decoded: NonNullable<Json>
          id: string
          instructions: string
          source_name: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decoded: NonNullable<Json>
          id?: string
          instructions: string
          source_name?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decoded?: NonNullable<Json>
          id?: string
          instructions?: string
          source_name?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      dictionary_entries: {
        Row: {
          academic_definition: string
          context: string
          course_id: string | null
          created_at: string
          example_usage: string
          id: string
          lecture_id: string | null
          normalized_term: string
          original_language: string
          related_terms: NonNullable<Json>
          simple_explanation: string
          source_type: string
          sources: NonNullable<Json>
          term: string
          translation: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_definition?: string
          context?: string
          course_id?: string | null
          created_at?: string
          example_usage?: string
          id?: string
          lecture_id?: string | null
          normalized_term: string
          original_language?: string
          related_terms?: NonNullable<Json>
          simple_explanation?: string
          source_type?: string
          sources?: NonNullable<Json>
          term: string
          translation?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          academic_definition?: string
          context?: string
          course_id?: string | null
          created_at?: string
          example_usage?: string
          id?: string
          lecture_id?: string | null
          normalized_term?: string
          original_language?: string
          related_terms?: NonNullable<Json>
          simple_explanation?: string
          source_type?: string
          sources?: NonNullable<Json>
          term?: string
          translation?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dictionary_entries_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dictionary_entries_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_material_analyses: {
        Row: {
          analysis: NonNullable<Json>
          batch_count: number
          batch_index: number
          created_at: string
          id: string
          source_id: string
          source_kind: string
          source_signature: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis: NonNullable<Json>
          batch_count: number
          batch_index: number
          created_at?: string
          id?: string
          source_id: string
          source_kind: string
          source_signature: string
          updated_at?: string
          user_id: string
        }
        Update: {
          analysis?: NonNullable<Json>
          batch_count?: number
          batch_index?: number
          created_at?: string
          id?: string
          source_id?: string
          source_kind?: string
          source_signature?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_sessions: {
        Row: {
          answers: NonNullable<Json>
          correct_answers: number
          course_id: string | null
          created_at: string
          current_correct_answers: number | null
          difficulty: string
          id: string
          lecture_ids: string[]
          presentation_ids: string[]
          questions: NonNullable<Json>
          topic: string | null
          total_questions: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          correct_answers?: number
          course_id?: string | null
          created_at?: string
          current_correct_answers?: number | null
          difficulty?: string
          id?: string
          lecture_ids?: string[]
          presentation_ids?: string[]
          questions?: NonNullable<Json>
          topic?: string | null
          total_questions?: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          correct_answers?: number
          course_id?: string | null
          created_at?: string
          current_correct_answers?: number | null
          difficulty?: string
          id?: string
          lecture_ids?: string[]
          presentation_ids?: string[]
          questions?: NonNullable<Json>
          topic?: string | null
          total_questions?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      gemini_api_keys: {
        Row: {
          created_at: string
          detected_project: string
          enabled: boolean
          encrypted_api_key: string
          id: string
          is_primary: boolean
          key_hint: string
          label: string
          last_error: string
          last_error_at: string | null
          last_success_at: string | null
          position: number
          project_label: string
          status: string
          unavailable_until: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detected_project?: string
          enabled?: boolean
          encrypted_api_key: string
          id?: string
          is_primary?: boolean
          key_hint?: string
          label: string
          last_error?: string
          last_error_at?: string | null
          last_success_at?: string | null
          position?: number
          project_label?: string
          status?: string
          unavailable_until?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          detected_project?: string
          enabled?: boolean
          encrypted_api_key?: string
          id?: string
          is_primary?: boolean
          key_hint?: string
          label?: string
          last_error?: string
          last_error_at?: string | null
          last_success_at?: string | null
          position?: number
          project_label?: string
          status?: string
          unavailable_until?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      gemini_key_settings: {
        Row: {
          auto_failover: boolean
          created_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_failover?: boolean
          created_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_failover?: boolean
          created_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      lecture_practice_sessions: {
        Row: {
          answers: NonNullable<Json>
          correct_answers: number
          course_id: string | null
          created_at: string
          id: string
          lecture_id: string | null
          practice_type: string
          presentation_id: string | null
          questions: NonNullable<Json>
          total_questions: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          correct_answers?: number
          course_id?: string | null
          created_at?: string
          id?: string
          lecture_id?: string | null
          practice_type?: string
          presentation_id?: string | null
          questions?: NonNullable<Json>
          total_questions?: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          correct_answers?: number
          course_id?: string | null
          created_at?: string
          id?: string
          lecture_id?: string | null
          practice_type?: string
          presentation_id?: string | null
          questions?: NonNullable<Json>
          total_questions?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecture_practice_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecture_practice_sessions_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecture_practice_sessions_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "presentations"
            referencedColumns: ["id"]
          },
        ]
      }
      lectures: {
        Row: {
          academic_terms: NonNullable<Json>
          ai_notes: Json | null
          course_id: string | null
          created_at: string
          duration: number
          id: string
          lecture_language: string
          presentation_name: string | null
          presentation_path: string | null
          presentation_text: string | null
          title: string
          transcript: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_terms?: NonNullable<Json>
          ai_notes?: Json | null
          course_id?: string | null
          created_at?: string
          duration?: number
          id?: string
          lecture_language: string
          presentation_name?: string | null
          presentation_path?: string | null
          presentation_text?: string | null
          title: string
          transcript?: string
          user_id?: string
        }
        Update: {
          academic_terms?: NonNullable<Json>
          ai_notes?: Json | null
          course_id?: string | null
          created_at?: string
          duration?: number
          id?: string
          lecture_language?: string
          presentation_name?: string | null
          presentation_path?: string | null
          presentation_text?: string | null
          title?: string
          transcript?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lectures_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lectures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          content: string
          created_at: string
          id: string
          lecture_id: string
          note_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          lecture_id: string
          note_type: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          lecture_id?: string
          note_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_lecture_owner_fkey"
            columns: ["lecture_id", "user_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_progress: {
        Row: {
          attempts: number
          correct_answers: number
          id: string
          lecture_id: string
          needs_review: boolean
          term: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          correct_answers?: number
          id?: string
          lecture_id: string
          needs_review?: boolean
          term: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          correct_answers?: number
          id?: string
          lecture_id?: string
          needs_review?: boolean
          term?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_progress_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_results: {
        Row: {
          created_at: string
          exercise_type: string
          id: string
          lecture_id: string
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_type: string
          id?: string
          lecture_id: string
          score: number
          user_id?: string
        }
        Update: {
          created_at?: string
          exercise_type?: string
          id?: string
          lecture_id?: string
          score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_results_lecture_owner_fkey"
            columns: ["lecture_id", "user_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "practice_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      presentations: {
        Row: {
          ai_notes: Json | null
          course_id: string | null
          created_at: string
          extracted_text: string
          file_name: string
          file_size: number | null
          id: string
          lecture_id: string | null
          mime_type: string | null
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_notes?: Json | null
          course_id?: string | null
          created_at?: string
          extracted_text?: string
          file_name: string
          file_size?: number | null
          id?: string
          lecture_id?: string | null
          mime_type?: string | null
          storage_path: string
          user_id: string
        }
        Update: {
          ai_notes?: Json | null
          course_id?: string | null
          created_at?: string
          extracted_text?: string
          file_name?: string
          file_size?: number | null
          id?: string
          lecture_id?: string | null
          mime_type?: string | null
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "presentations_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presentations_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          english_level: string | null
          full_name: string | null
          id: string
          korean_level: string | null
          native_language: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          english_level?: string | null
          full_name?: string | null
          id: string
          korean_level?: string | null
          native_language?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          english_level?: string | null
          full_name?: string | null
          id?: string
          korean_level?: string | null
          native_language?: string | null
        }
        Relationships: []
      }
      slide_connections: {
        Row: {
          created_at: string
          id: string
          lecture_id: string
          presentation_id: string
          slides: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lecture_id: string
          presentation_id: string
          slides?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lecture_id?: string
          presentation_id?: string
          slides?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "slide_connections_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slide_connections_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "presentations"
            referencedColumns: ["id"]
          },
        ]
      }
      understanding_analyses: {
        Row: {
          analysis: NonNullable<Json>
          created_at: string
          id: string
          source_signature: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis: NonNullable<Json>
          created_at?: string
          id?: string
          source_signature: string
          updated_at?: string
          user_id: string
        }
        Update: {
          analysis?: NonNullable<Json>
          created_at?: string
          id?: string
          source_signature?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          created_at: string
          encrypted_api_key: string
          id: string
          provider: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          encrypted_api_key: string
          id?: string
          provider: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          encrypted_api_key?: string
          id?: string
          provider?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      vocabulary: {
        Row: {
          created_at: string
          definition: string | null
          example_sentence: string | null
          id: string
          lecture_id: string
          term: string
          translation: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          definition?: string | null
          example_sentence?: string | null
          id?: string
          lecture_id: string
          term: string
          translation?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          definition?: string | null
          example_sentence?: string | null
          id?: string
          lecture_id?: string
          term?: string
          translation?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocabulary_lecture_owner_fkey"
            columns: ["lecture_id", "user_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "vocabulary_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
