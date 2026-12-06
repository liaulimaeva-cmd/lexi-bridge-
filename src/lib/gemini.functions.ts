
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import {
  encryptApiKey,
  decryptApiKey,
} from "@/lib/api-key-crypto";

type AcademicTerm = {
  term: string;
  translation: string;
  definition: string;
  context: string;
};

export const validateGeminiKey = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { apiKey: string }) => {
    if (
      typeof data.apiKey !== "string" ||
      !data.apiKey.trim() ||
      data.apiKey.length > 512
    ) {
      throw new Error("Please provide a valid Gemini API key.");
    }

    return { apiKey: data.apiKey.trim() };
  })
  .handler(async ({ data, context }) => {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
      {
        method: "GET",
        headers: {
          "x-goog-api-key": data.apiKey,
        },
      },
    );

    if (!response.ok) {
      return {
        success: false,
        message: "Gemini API key is invalid or could not be verified.",
      };
    }

    const encryptedApiKey = encryptApiKey(data.apiKey);

    const { error } = await context.supabase
      .from("user_api_keys")
      .upsert(
        {
          user_id: context.userId,
          provider: "gemini",
          encrypted_api_key: encryptedApiKey,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,provider",
        },
      );

    if (error) {
      console.error("Failed to save Gemini API key:", error.message);

      return {
        success: false,
        message: "The key was verified, but could not be saved. Please try again.",
      };
    }

    return {
      success: true,
      message: "Gemini API key verified and saved successfully.",
    };
  });

export const getGeminiConnectionStatus = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("user_api_keys")
      .select("id")
      .eq("user_id", context.userId)
      .eq("provider", "gemini")
      .maybeSingle();

    if (error) {
      console.error("Failed to check Gemini connection:", error.message);
      throw new Error("Could not check Gemini connection status.");
    }

    return {
      connected: Boolean(data),
    };
  });

export const analyzeLectureTerms = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      transcript: string;
      lectureLanguage: string;
      nativeLanguage: string;
      existingTerms: string[];
      lectureTitle?: string;
      lectureTopic?: string;
    }) => {
      if (
        typeof data.transcript !== "string" ||
        !data.transcript.trim() ||
        data.transcript.length > 10000
      ) {
        throw new Error("Please provide a valid transcript.");
      }

      return {
        transcript: data.transcript.trim(),
        lectureLanguage: data.lectureLanguage,
        nativeLanguage: data.nativeLanguage,
        existingTerms: Array.isArray(data.existingTerms)
          ? data.existingTerms
              .filter((term) => typeof term === "string")
              .slice(0, 100)
          : [],
        lectureTitle:
          typeof data.lectureTitle === "string"
            ? data.lectureTitle.trim().slice(0, 200)
            : "",
        lectureTopic:
          typeof data.lectureTopic === "string"
            ? data.lectureTopic.trim().slice(0, 200)
            : "",
      };
    },
  )
  .handler(async ({ data, context }) => {
      const { data: studentProfile, error: profileError } =
    await context.supabase
      .from("profiles")
      .select("english_level, korean_level")
      .eq("id", context.userId)
      .maybeSingle();

  if (profileError) {
    throw new Error(
      "Could not load your language proficiency settings.",
    );
  }

  const englishLevel = studentProfile?.english_level ?? null;
  const koreanLevel = studentProfile?.korean_level ?? null;

  const lectureLanguage = data.lectureLanguage.toLowerCase();

  const proficiencyLabel = lectureLanguage.includes("english")
    ? `English CEFR level: ${englishLevel ?? "Not set"}`
    : lectureLanguage.includes("korean")
      ? `Korean TOPIK level: ${koreanLevel ?? "Not set"}`
      : "No matching proficiency scale is configured";
    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an expert university academic vocabulary assistant.

LECTURE INFORMATION
Lecture title: ${data.lectureTitle || "Not provided"}
Lecture subject or topic: ${data.lectureTopic || "Not provided"}
Lecture language: ${data.lectureLanguage}
Student's native language: ${data.nativeLanguage}
STUDENT'S LANGUAGE PROFICIENCY

${proficiencyLabel}

Use this level to estimate which vocabulary may be unfamiliar:

- Prioritize important academic or subject-specific terms that are likely above or near the student's proficiency level.
- Also include essential discipline-specific terms even if they may be below the level.
- Do not select common words the student is likely to know.
- Do not assume every advanced-looking term is unknown; academic relevance and lecture context remain essential.
- If the level is "Not set", use a reasonable general expectation for an international university student.
- Apply only the proficiency scale corresponding to the lecture language.

YOUR TASK
Analyze the transcript excerpt and identify up to 5 important academic or subject-specific terms that are actually mentioned in it.

Prioritize:
- Concepts and technical vocabulary specific to the lecture subject.
- Academic theories, models, frameworks, methods, and processes.
- Important discipline-specific expressions that a university student should understand.
- Terms that are central to the meaning of the lecture excerpt.

STRICT RULES
- Do not include everyday words or general conversational vocabulary.
- Do not select a word just because it sounds academic. It must be meaningful in the context of this subject.
- Use the lecture title and subject to understand the academic context.
- Only return terms that actually appear in the transcript excerpt.
- Keep the term in the same language and form used in the transcript, so it can be highlighted in the original text.
- Do not invent terms or information.
- Do not repeat terms from this list: ${data.existingTerms.length > 0 ? data.existingTerms.join(", ") : "None"}.
- If the excerpt does not contain any new important academic terms, return an empty terms array.
- It is better to return 1 or 2 relevant terms than 5 weak or irrelevant terms.

FOR EACH TERM, PROVIDE:
- term: the exact term or phrase as it appears in the transcript, in the original lecture language.
- translation: a natural translation into the student's native language.
- definition: a short, simple explanation in the lecture language, using easy words an international student can understand.
- context: explain what the term means or how it is used in this particular lecture, in the student's native language.

Return only valid JSON in this format:
{"terms":[{"term":"...","translation":"...","definition":"...","context":"..."}]}

TRANSCRIPT EXCERPT:
${data.transcript}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini API error:", errorText);

      throw new Error("Gemini could not analyze the lecture transcript.");
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: { terms?: AcademicTerm[] };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid response format.");
    }

    const terms = Array.isArray(parsed.terms)
      ? parsed.terms
          .filter(
            (term) =>
              term &&
              typeof term.term === "string" &&
              typeof term.translation === "string" &&
              typeof term.definition === "string" &&
              typeof term.context === "string" &&
              term.term.trim() &&
              term.translation.trim() &&
              term.definition.trim() &&
              term.context.trim() &&
              data.transcript
                .toLowerCase()
                .includes(term.term.trim().toLowerCase()),
          )
          .slice(0, 5)
          .map((term) => ({
            term: term.term.trim(),
            translation: term.translation.trim(),
            definition: term.definition.trim(),
            context: term.context.trim(),
          }))
      : [];

    return { terms };
  });

type NoteSection = {
  heading: string;
  content: string;
};

type GeneratedLectureNotes = {
  title: string;
  introduction: string;
  sections: NoteSection[];
  keyTakeaways: string[];
};

export const generateLectureNotes = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      transcript: string;
      lectureLanguage: string;
    }) => {
      if (
        typeof data.lectureId !== "string" ||
        !data.lectureId.trim()
      ) {
        throw new Error("Invalid lecture ID.");
      }

      if (
        typeof data.transcript !== "string" ||
        !data.transcript.trim() ||
        data.transcript.length > 30000
      ) {
        throw new Error("Please provide a valid lecture transcript.");
      }

      return {
        lectureId: data.lectureId.trim(),
        transcript: data.transcript.trim(),
        lectureLanguage: data.lectureLanguage,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: lecture, error: lectureError } =
      await context.supabase
        .from("lectures")
        .select("id")
        .eq("id", data.lectureId)
        .single();

    if (lectureError || !lecture) {
      throw new Error("Lecture not found or access denied.");
    }

    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                 
text: `You are an expert university professor and academic learning assistant.

Your task is to transform the lecture transcript into two high-quality versions of study notes: STANDARD and SIMPLE.

Lecture language: ${data.lectureLanguage}

GENERAL REQUIREMENTS:

- Preserve all important information, facts, arguments, terminology, and explanations from the lecture.
- Do not omit important details simply to make the notes shorter.
- Do not invent lecture content, statistics, research findings, examples, or conclusions.
- Keep academic terminology in its original lecture language.
- Explain complex ideas clearly and accurately.
- Organize the notes using a logical progression of ideas.
- Explain not only WHAT a concept means, but also HOW and WHY it works when the transcript provides enough information.
- Show relationships between concepts, including causes, consequences, comparisons, and dependencies.
- If the transcript is incomplete or unclear, acknowledge the limitation instead of guessing.
- Remove irrelevant repetitions and speech filler without removing meaningful information.

STANDARD NOTES:

Write detailed, university-level academic study notes.

The notes should:

1. Explain the main concepts in depth, including their definitions and significance.
2. Explain mechanisms and processes step by step when they appear in the lecture.
3. Describe relationships between concepts and explain how they connect.
4. Include important distinctions, comparisons, classifications, and conditions.
5. Preserve specific details, arguments, and supporting information from the lecture.
6. Explain the implications of the discussed ideas when the lecturer addresses them.
7. Include useful academic context only when it is necessary to understand the lecture. Clearly distinguish additional clarification from information explicitly stated in the transcript.
8. Identify potentially important exam concepts only when the lecture gives a reasonable basis for doing so. Never claim that something will definitely appear on an exam.

The result should feel like comprehensive notes prepared by a diligent university student, not a short abstract.

SIMPLE NOTES:

Explain exactly the same lecture material as STANDARD NOTES, but make it easier to understand.

The notes should:

1. Cover all the important concepts included in STANDARD NOTES.
2. Use clear, natural language and shorter sentences.
3. Explain difficult terminology in accessible words while preserving the original academic terms.
4. Break complicated mechanisms into understandable steps.
5. Use simple explanations to show why concepts matter and how they relate.
6. Preserve important details, conditions, comparisons, and examples.
7. Never oversimplify a concept in a way that changes its meaning.

Simple Notes must be a complete learning resource, not merely a shorter summary.

EXAMPLES:

- Include examples that were actually discussed in the lecture.
- Explain what each example demonstrates and how it connects to the relevant concept.
- If the transcript contains no specific example, clearly state that no specific example was provided.
- Do not create fictional examples and present them as lecture content.

KEY TAKEAWAYS:

For each version, provide 5 to 10 meaningful takeaways.
Each takeaway should explain a complete idea, relationship, mechanism, or important detail.
Avoid generic statements and unnecessary repetition.

OUTPUT FORMAT:

Return only valid JSON in this exact structure:

{
  "standard": {
    "title": "...",
    "introduction": "...",
    "sections": [
      {
        "heading": "Topic-specific section title",
        "content": "Detailed explanation in Markdown..."
      }
    ],
    "keyTakeaways": ["...", "..."]
  },
  "simple": {
    "title": "...",
    "introduction": "...",
    "sections": [
      {
        "heading": "Topic-specific section title",
        "content": "Clear and accessible explanation in Markdown..."
      }
    ],
    "keyTakeaways": ["...", "..."]
  }
}

DYNAMIC STRUCTURE REQUIREMENTS:

- Create as many sections as the lecture requires.
- Choose section headings based on the actual lecture content.
- Do not use a fixed template or force unrelated topics into predefined sections.
- Organize related concepts together and explain them in a logical order.
- Use Markdown headings, lists, and tables inside section content when useful.

FORMULA REQUIREMENTS:

- Identify and preserve every important formula mentioned in the lecture.
- Display mathematical formulas using LaTeX: use $...$ for inline formulas and $$...$$ for block formulas.
- Explain what each formula calculates and why it is important.
- Define EVERY symbol and variable used in each formula.
- Explain the conditions and assumptions under which the formula should be used.
- Explain how to substitute values into the formula.
- Include step-by-step calculations for examples actually present in the lecture.
- If the lecture does not contain a numerical example, you may add a clearly labeled illustrative example to help the student understand the formula. Never present it as an example given by the lecturer.
- Explain relevant differences between formulas, distributions, methods, or models when the lecture discusses them.

CONTENT REQUIREMENTS:

- Standard Notes must be comprehensive and detailed.
- Simple Notes must cover the same important material but explain it in easier language.
- Include 5–10 meaningful key takeaways for each version.
- Do not invent lecture content or omit important details.
- If information is unclear or missing, acknowledge this instead of guessing.
- Use the lecture language for both versions.
- Return valid JSON only, without Markdown code fences or text outside the JSON.
- Escape quotation marks and backslashes correctly in JSON strings.

Transcript:
${data.transcript}`,

                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini notes error:", errorText);
      throw new Error("Gemini could not generate lecture notes.");
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: {
      standard?: GeneratedLectureNotes;
      simple?: GeneratedLectureNotes;
    };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid notes format.");
    }

    const validateNotes = (
  notes: GeneratedLectureNotes | undefined,
): notes is GeneratedLectureNotes =>
  Boolean(
    notes &&
      typeof notes.title === "string" &&
      typeof notes.introduction === "string" &&
      Array.isArray(notes.sections) &&
      notes.sections.length > 0 &&
      notes.sections.every(
        (section) =>
          section &&
          typeof section.heading === "string" &&
          typeof section.content === "string",
      ) &&
      Array.isArray(notes.keyTakeaways) &&
      notes.keyTakeaways.every(
        (point) => typeof point === "string",
      ),
  );
    
    if (
      !validateNotes(parsed.standard) ||
      !validateNotes(parsed.simple)
    ) {
      throw new Error("Gemini returned incomplete lecture notes.");
    }

    const aiNotes = {
      standard: parsed.standard,
      simple: parsed.simple,
    };

    const { error: saveError } = await context.supabase
      .from("lectures")
      .update({ ai_notes: aiNotes })
      .eq("id", data.lectureId);

    if (saveError) {
      console.error("Failed to save AI notes:", saveError.message);
      throw new Error("Notes were generated but could not be saved.");
    }

    return aiNotes;
  });


export const generatePresentationNotes = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { presentationId: string }) => {
    if (
      typeof data.presentationId !== "string" ||
      !data.presentationId.trim()
    ) {
      throw new Error("Invalid presentation ID.");
    }

    return {
      presentationId: data.presentationId.trim(),
    };
  })
  .handler(async ({ data, context }) => {
    const { data: presentation, error: presentationError } =
      await context.supabase
        .from("presentations")
        .select("id, extracted_text")
        .eq("id", data.presentationId)
        .eq("user_id", context.userId)
        .single();

    if (presentationError || !presentation) {
      throw new Error("Presentation not found or access denied.");
    }

    const presentationText = presentation.extracted_text?.trim();

    if (!presentationText) {
      throw new Error(
        "No text could be extracted from this presentation.",
      );
    }

    if (presentationText.length > 120000) {
      throw new Error(
        "Presentation text is too long to generate notes.",
      );
    }

    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an expert university professor and academic learning assistant.

Your task is to transform the extracted text from a university presentation into two high-quality versions of study notes: STANDARD and SIMPLE.

SOURCE: UNIVERSITY PRESENTATION

GENERAL REQUIREMENTS:

- Preserve all important information, facts, arguments, terminology, definitions, and explanations from the presentation.
- Do not invent presentation content, statistics, research findings, examples, or conclusions.
- Keep academic terminology in its original language.
- Explain complex ideas clearly and accurately.
- Organize the notes using a logical progression of ideas.
- Explain WHAT a concept means and HOW and WHY it works when the source provides enough information.
- Show relationships between concepts, including causes, consequences, comparisons, and dependencies.
- If the extracted text is incomplete or unclear, acknowledge the limitation instead of guessing.
- Remove irrelevant repetitions without removing meaningful information.
- The source is extracted presentation text. Visual-only information from charts, diagrams, images, and tables may be missing. Never invent details that are not present in the extracted text.

STANDARD NOTES:

Write detailed, university-level academic study notes.

The notes should:

1. Explain the main concepts in depth, including their definitions and significance.
2. Explain mechanisms and processes step by step when they appear in the presentation.
3. Describe relationships between concepts and explain how they connect.
4. Include important distinctions, comparisons, classifications, and conditions.
5. Preserve specific details, arguments, and supporting information.
6. Explain implications when the presentation addresses them.
7. Include additional academic clarification only when necessary, and distinguish it from information explicitly stated in the presentation.
8. Identify potentially important exam concepts only when the source gives a reasonable basis for doing so. Never claim that something will definitely appear on an exam.

The result should feel like comprehensive notes prepared by a diligent university student, not a short abstract.

SIMPLE NOTES:

Explain exactly the same material as STANDARD NOTES, but make it easier to understand.

The notes should:

1. Cover all important concepts included in STANDARD NOTES.
2. Use clear, natural language and shorter sentences.
3. Explain difficult terminology in accessible words while preserving original academic terms.
4. Break complicated mechanisms into understandable steps.
5. Explain why concepts matter and how they relate.
6. Preserve important details, conditions, comparisons, and examples.
7. Never oversimplify a concept in a way that changes its meaning.

Simple Notes must be a complete learning resource, not merely a shorter summary.

EXAMPLES:

- Include examples actually provided in the presentation.
- Explain what each example demonstrates and how it connects to the relevant concept.
- If the presentation contains no specific example, clearly state that no specific example was provided.
- Do not create fictional examples and present them as source content.

KEY TAKEAWAYS:

For each version, provide 5 to 10 meaningful takeaways.
Each takeaway should explain a complete idea, relationship, mechanism, or important detail.
Avoid generic statements and unnecessary repetition.

OUTPUT FORMAT:

Return only valid JSON in this exact structure:

{
  "standard": {
    "title": "...",
    "introduction": "...",
    "sections": [
      {
        "heading": "Topic-specific section title",
        "content": "Detailed explanation in Markdown..."
      }
    ],
    "keyTakeaways": ["...", "..."]
  },
  "simple": {
    "title": "...",
    "introduction": "...",
    "sections": [
      {
        "heading": "Topic-specific section title",
        "content": "Clear and accessible explanation in Markdown..."
      }
    ],
    "keyTakeaways": ["...", "..."]
  }
}

DYNAMIC STRUCTURE REQUIREMENTS:

- Create as many sections as the presentation requires.
- Choose section headings based on the actual presentation content.
- Do not use a fixed template or force unrelated topics into predefined sections.
- Organize related concepts together and explain them in a logical order.
- Use Markdown headings, lists, and tables inside section content when useful.

FORMULA REQUIREMENTS:

- Identify and preserve every important formula mentioned in the presentation.
- Display mathematical formulas using LaTeX: use $...$ for inline formulas and $$...$$ for block formulas.
- Explain what each formula calculates and why it is important.
- Define EVERY symbol and variable used in each formula.
- Explain the conditions and assumptions under which the formula should be used.
- Explain how to substitute values into the formula.
- Include step-by-step calculations for examples actually present in the presentation.
- If the presentation does not contain a numerical example, you may add a clearly labeled illustrative example to help the student understand the formula. Never present it as an example given by the presentation.
- Explain relevant differences between formulas, distributions, methods, or models when the presentation discusses them.

CONTENT REQUIREMENTS:

- Standard Notes must be comprehensive and detailed.
- Simple Notes must cover the same important material but explain it in easier language.
- Include 5–10 meaningful key takeaways for each version.
- Do not invent presentation content or omit important details.
- If information is unclear or missing, acknowledge this instead of guessing.
- Use the presentation language for both versions.
- Return valid JSON only, without Markdown code fences or text outside the JSON.
- Escape quotation marks and backslashes correctly in JSON strings.
Presentation text:

${presentationText}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini presentation notes error:", errorText);
      throw new Error("Gemini could not generate presentation notes.");
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: {
      standard?: GeneratedLectureNotes;
      simple?: GeneratedLectureNotes;
    };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid notes format.");
    }

const validateNotes = (
  notes: GeneratedLectureNotes | undefined,
): notes is GeneratedLectureNotes =>
  Boolean(
    notes &&
      typeof notes.title === "string" &&
      typeof notes.introduction === "string" &&
      Array.isArray(notes.sections) &&
      notes.sections.length > 0 &&
      notes.sections.every(
        (section) =>
          section &&
          typeof section.heading === "string" &&
          typeof section.content === "string",
      ) &&
      Array.isArray(notes.keyTakeaways) &&
      notes.keyTakeaways.every(
        (point) => typeof point === "string",
      ),
  );
    if (
      !validateNotes(parsed.standard) ||
      !validateNotes(parsed.simple)
    ) {
      throw new Error("Gemini returned incomplete presentation notes.");
    }

    const aiNotes = {
      standard: parsed.standard,
      simple: parsed.simple,
    };

    const { error: saveError } = await context.supabase
      .from("presentations")
      .update({ ai_notes: aiNotes })
      .eq("id", data.presentationId)
      .eq("user_id", context.userId);

    if (saveError) {
      console.error(
        "Failed to save presentation AI notes:",
        saveError.message,
      );
      throw new Error("Notes were generated but could not be saved.");
    }

    return aiNotes;
  });


export const analyzeSelectedAcademicTerm = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      selectedText: string;
      transcript: string;
      lectureLanguage: string;
      nativeLanguage: string;
    }) => {
      if (!data.lectureId.trim()) {
        throw new Error("Invalid lecture ID.");
      }

      if (
        typeof data.selectedText !== "string" ||
        !data.selectedText.trim() ||
        data.selectedText.length > 300
      ) {
        throw new Error("Please select a valid word or phrase.");
      }

      if (
        typeof data.transcript !== "string" ||
        !data.transcript.trim() ||
        data.transcript.length > 30000
      ) {
        throw new Error("Invalid lecture transcript.");
      }

      return {
        lectureId: data.lectureId.trim(),
        selectedText: data.selectedText.trim(),
        transcript: data.transcript.trim(),
        lectureLanguage: data.lectureLanguage,
        nativeLanguage: data.nativeLanguage,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: lecture, error: lectureError } =
      await context.supabase
        .from("lectures")
        .select("id")
        .eq("id", data.lectureId)
        .single();

    if (lectureError || !lecture) {
      throw new Error("Lecture not found or access denied.");
    }

    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an academic vocabulary assistant.

The student selected this word or phrase from a university lecture:
"${data.selectedText}"

Lecture language: ${data.lectureLanguage}
Student's native language: ${data.nativeLanguage}

Use the lecture transcript to understand the meaning of the selected text.

Your task:
1. Identify the academic or subject-specific term.
2. Preserve the original term in the lecture language.
3. Translate it into the student's native language.
4. Explain its meaning in simple, clear language in the lecture language. Avoid complicated academic wording.

If the selection contains several words, analyze the complete phrase if it represents a meaningful concept.

Do not invent information.
Do not use an unrelated dictionary meaning.
If the selected text is not an academic or meaningful subject-specific term, still explain its actual meaning in context.

Return only valid JSON in this format:
{
  "term": "...",
  "translation": "...",
  "definition": "...",
  "context": "..."
}

Lecture transcript:
${data.transcript}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini selected term error:", errorText);
      throw new Error("Gemini could not analyze the selected text.");
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: {
      term?: string;
      translation?: string;
      definition?: string;
      context?: string;
    };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid response format.");
    }

    if (
      typeof parsed.term !== "string" ||
      typeof parsed.translation !== "string" ||
      typeof parsed.definition !== "string" ||
      typeof parsed.context !== "string" ||
      !parsed.term.trim() ||
      !parsed.translation.trim() ||
      !parsed.definition.trim() ||
      !parsed.context.trim()
    ) {
      throw new Error("Gemini returned incomplete term information.");
    }

    return {
      term: parsed.term.trim(),
      translation: parsed.translation.trim(),
      definition: parsed.definition.trim(),
      context: parsed.context.trim(),
    };
  });

export type LecturePracticeType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "explain_concept"
  | "application";

export type LecturePracticeQuestion = {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
};


export const generateLecturePractice = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
  (data: {
  lectureIds?: string[];
  presentationIds?: string[];
  courseId?: string;
  practiceType: LecturePracticeType;
  questionCount?: number;
  difficulty?: "easy" | "medium" | "hard";
  practiceLanguage?: string;
}) => {
    const allowedTypes: LecturePracticeType[] = [
      "multiple_choice",
      "true_false",
      "short_answer",
      "explain_concept",
      "application",
    ];

    const practiceType = data.practiceType;

    if (!allowedTypes.includes(practiceType)) {
      throw new Error("Invalid practice type.");
    }

    const lectureIds = Array.isArray(data.lectureIds)
      ? [
          ...new Set(
            data.lectureIds
              .filter((id) => typeof id === "string" && id.trim())
              .map((id) => id.trim()),
          ),
        ].slice(0, 10)
      : [];

    const presentationIds = Array.isArray(data.presentationIds)
      ? [
          ...new Set(
            data.presentationIds
              .filter((id) => typeof id === "string" && id.trim())
              .map((id) => id.trim()),
          ),
        ].slice(0, 10)
      : [];

    const courseId =
      typeof data.courseId === "string" && data.courseId.trim()
        ? data.courseId.trim()
        : undefined;

    if (
      lectureIds.length === 0 &&
      presentationIds.length === 0 &&
      !courseId
    ) {
      throw new Error("Please select a lecture, presentation, or course.");
    }

    if (
      presentationIds.length > 0 &&
      (lectureIds.length > 0 || courseId)
    ) {
      throw new Error("Please select either lectures or presentations.");
    }

    const questionCount = Math.min(
      10,
      Math.max(3, Math.floor(data.questionCount ?? 5)),
    );

    const difficulty = ["easy", "medium", "hard"].includes(
      data.difficulty ?? "medium",
    )
      ? data.difficulty ?? "medium"
      : "medium";

const allowedPracticeLanguages = [
  "English",
  "Korean",
  "Russian",
  "Chinese",
  "Japanese",
  "Mongolian",
  "Vietnamese",
] as const;

const practiceLanguage =
  data.practiceLanguage === "source" ||
  allowedPracticeLanguages.includes(
    data.practiceLanguage as (typeof allowedPracticeLanguages)[number],
  )
    ? data.practiceLanguage
    : "source";


    return {
      lectureIds,
      presentationIds,
      courseId,
      practiceType,
      questionCount,
      difficulty,
      practiceLanguage,
    };
  },
)
  
  .handler(async ({ data, context }) => {
  // 1. Load selected lectures, if lectures or a course were selected.
  let lectures: Array<{
    id: string;
    title: string;
    transcript: string | null;
    lecture_language: string;
    course_id: string | null;
    presentation_name: string | null;
    presentation_text: string | null;
  }> = [];

  if (data.courseId) {
    const { data: records, error } = await context.supabase
      .from("lectures")
      .select(
        "id, title, transcript, lecture_language, course_id, presentation_name, presentation_text",
      )
      .eq("user_id", context.userId)
      .eq("course_id", data.courseId);

    if (error || !records || records.length === 0) {
      throw new Error("No accessible lectures were found for this course.");
    }

    lectures = records;
  } else if (data.lectureIds.length > 0) {
    const { data: records, error } = await context.supabase
      .from("lectures")
      .select(
        "id, title, transcript, lecture_language, course_id, presentation_name, presentation_text",
      )
      .eq("user_id", context.userId)
      .in("id", data.lectureIds);

    if (
      error ||
      !records ||
      records.length !== data.lectureIds.length
    ) {
      throw new Error("One or more selected lectures could not be found.");
    }

    lectures = records;
  }

  // 2. Load selected presentations independently.
  let selectedPresentations: Array<{
    id: string;
    lecture_id: string | null;
    file_name: string;
    extracted_text: string;
    course_id: string | null;
  }> = [];

  if (data.presentationIds.length > 0) {
    const { data: records, error } = await context.supabase
      .from("presentations")
      .select("id, lecture_id, file_name, extracted_text, course_id")
      .eq("user_id", context.userId)
      .in("id", data.presentationIds);

    if (
      error ||
      !records ||
      records.length !== data.presentationIds.length
    ) {
      throw new Error(
        "One or more selected presentations could not be found.",
      );
    }

    selectedPresentations = records;
  }

  // 3. Build the material for Gemini.
  const materials: string[] = [];

  for (const lecture of lectures) {
    const transcript = lecture.transcript?.trim() || "";
    const presentationText = lecture.presentation_text?.trim() || "";

    materials.push(`LECTURE: ${lecture.title}
LANGUAGE: ${lecture.lecture_language}

TRANSCRIPT:
${transcript || "No transcript available."}

ATTACHED PRESENTATION:
${presentationText || "No attached presentation."}`);
  }

  for (const presentation of selectedPresentations) {
    if (!presentation.extracted_text?.trim()) {
      throw new Error(
        `The presentation "${presentation.file_name}" contains no extracted text.`,
      );
    }

    materials.push(`PRESENTATION: ${presentation.file_name}

EXTRACTED SLIDE CONTENT:
${presentation.extracted_text.trim()}`);
  }

  if (materials.length === 0) {
    throw new Error("No usable study material was selected.");
  }

  // 4. Check the total amount of source material.
  const totalMaterialLength = materials.reduce(
    (total, material) => total + material.length,
    0,
  );

  if (totalMaterialLength > 80000) {
    throw new Error(
      "The selected materials are too long. Please select fewer materials.",
    );
  }

  const lectureMaterial = materials.join("\n\n---\n\n");

  // 5. Determine the language of the source material.
  const lectureLanguage = inferExamLanguage(
    lectures.map((lecture) => lecture.lecture_language),
    selectedPresentations.map(
      (presentation) => presentation.extracted_text,
    ),
  );

const questionLanguage =
  data.practiceLanguage === "source"
    ? "the same language as the source material"
    : data.practiceLanguage;
    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const practiceInstructions: Record<LecturePracticeType, string> = {
      multiple_choice:
        "Create multiple-choice questions. Each question must have exactly four options and one correct answer. The correctAnswer must exactly match one of the options.",
      true_false:
        'Create true or false statements. Use "True" or "False" as the correctAnswer. The options array must contain exactly ["True", "False"].',
      short_answer:
        "Create questions that require a short answer in the student's own words. Provide a concise model answer as correctAnswer. The options array must be empty.",
      explain_concept:
        "Ask the student to explain important concepts, theories, processes, or relationships from the lectures in their own words. Provide the essential points expected in a good answer as correctAnswer. The options array must be empty.",
      application:
        "Create realistic university-level scenarios where the student must apply concepts from the lectures to solve a problem or make a decision. Provide a model answer as correctAnswer. The options array must be empty.",
    };

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an expert university tutor creating meaningful learning exercises.

SOURCE MATERIAL:
${lectureMaterial}

TASK:
Create exactly ${data.questionCount} questions based ONLY on the provided lecture material.

Exercise type: ${data.practiceType}
Difficulty: ${data.difficulty}
Question language: ${questionLanguage}

QUESTION REQUIREMENTS:
${practiceInstructions[data.practiceType]}

GENERAL RULES:
- Test understanding, reasoning, and application of lecture concepts.
- Do not simply ask students to memorize isolated words.
- Questions must be based on the provided lectures.
- Do not invent facts, theories, examples, statistics, or definitions.
- Avoid duplicate questions.
- Use clear language appropriate for a university student.
- Explanations must clarify why the answer is correct using the source material.
- Keep questions and answers in the lecture language.
- If the requested question language is "the same language as the source material", first identify the primary language of the actual source material.
- In source-language mode, write all questions, answer options, correct answers, and explanations in that identified primary language.
- Do not use the student's native language or any language inferred from their profile.
- If a specific question language is selected, write all questions, answer options, correct answers, and explanations in that language.
- Do not mix languages unless a technical term must remain in its original form.
- Prefer fewer reliable questions over invented content.

Return only valid JSON:
{
  "questions": [
    {
      "question": "...",
      "options": ["...", "...", "...", "..."],
      "correctAnswer": "...",
      "explanation": "..."
    }
  ]
}

For question types without answer options, return an empty options array.`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini practice generation error:", errorText);
      throw new Error("Gemini could not generate practice questions.");
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: {
      questions?: LecturePracticeQuestion[];
    };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid practice format.");
    }

    if (!Array.isArray(parsed.questions)) {
      throw new Error("Gemini did not return a valid question list.");
    }

    const questions = parsed.questions
      .filter(
        (question) =>
          question &&
          typeof question.question === "string" &&
          question.question.trim() &&
          Array.isArray(question.options) &&
          question.options.every(
            (option) => typeof option === "string",
          ) &&
          typeof question.correctAnswer === "string" &&
          question.correctAnswer.trim() &&
          typeof question.explanation === "string" &&
          question.explanation.trim(),
      )
      .slice(0, data.questionCount)
      .map((question) => ({
        question: question.question.trim(),
        options: question.options.map((option) => option.trim()),
        correctAnswer: question.correctAnswer.trim(),
        explanation: question.explanation.trim(),
      }));

    if (questions.length === 0) {
      throw new Error(
        "Gemini could not create reliable questions from this material.",
      );
    }

    if (
      data.practiceType === "multiple_choice" &&
      questions.some(
        (question) =>
          question.options.length !== 4 ||
          !question.options.includes(question.correctAnswer),
      )
    ) {
      throw new Error(
        "Gemini returned invalid multiple-choice questions. Please try again.",
      );
    }

    return {
  questions,
  lectureIds: lectures.map((lecture) => lecture.id),
  presentationIds: selectedPresentations.map(
    (presentation) => presentation.id,
  ),
  courseId:
    data.courseId ??
    lectures[0]?.course_id ??
    selectedPresentations[0]?.course_id ??
    null,
  practiceType: data.practiceType,
  lectureLanguage,
};
  });


type ExtractedCalendarEvent = {
  title: string;
  description: string;
  eventType: string;
  dateText: string;
  date: string | null;
  time: string | null;
  endTime: string | null;
  isAllDay: boolean;
};

const allowedCalendarEventTypes = [
  "exam",
  "quiz",
  "assignment",
  "presentation",
  "class",
  "other",
] as const;

export const extractCalendarEventsFromLecture = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { lectureId: string }) => {
    if (
      typeof data.lectureId !== "string" ||
      !data.lectureId.trim()
    ) {
      throw new Error("Invalid lecture ID.");
    }

    return {
      lectureId: data.lectureId.trim(),
    };
  })
  .handler(async ({ data, context }) => {
    // 1. Load the lecture and verify that it belongs to the current user.
    const { data: lecture, error: lectureError } =
      await context.supabase
        .from("lectures")
        .select(
          "id, title, transcript, lecture_language, course_id, created_at",
        )
        .eq("id", data.lectureId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (lectureError || !lecture) {
      throw new Error("Lecture not found or access denied.");
    }

    if (!lecture.transcript?.trim()) {
      throw new Error("This lecture does not contain a transcript yet.");
    }

    // 2. Get the student's Gemini API key.
    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    // 3. Use the lecture creation date as the reference date.
    const lectureDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(lecture.created_at));

    // 4. Ask Gemini to extract academic events.
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an academic calendar assistant for university students.

LECTURE INFORMATION
Title: ${lecture.title}
Lecture language: ${lecture.lecture_language}
Lecture date: ${lectureDate}
Timezone: Asia/Seoul

YOUR TASK
Analyze the lecture transcript and identify academic events and important dates that the student may need to add to their calendar.

Look for:
- Exams and midterms
- Quizzes and tests
- Assignment and homework deadlines
- Project deadlines
- Presentations
- Scheduled classes and academic meetings
- Other important academic events

DATE RULES — VERY IMPORTANT
- Use the lecture date (${lectureDate}) as the reference date for relative expressions.
- Resolve expressions such as "next Wednesday", "tomorrow", "next week", and "in two weeks" relative to the lecture date.
- Use the year implied by the lecture date unless the transcript clearly specifies another year.
- If the transcript contains only a month and day and the year cannot be determined reliably, return date as null.
- If a date is ambiguous, return date as null and preserve the original wording in dateText.
- Never invent a date.
- If only a date is known but no time is mentioned, set time to null and isAllDay to true.
- If a time is explicitly mentioned, use 24-hour HH:mm format.
- If no date can be determined, date must be null.
- Do not use the current date as a substitute for the lecture date.

EVENT RULES
- Only include events explicitly mentioned or clearly indicated in the transcript.
- Do not create generic events just because they are common in university courses.
- Do not treat examples or hypothetical scenarios as real deadlines.
- Do not create duplicate events.
- Keep the event title concise and understandable.
- Write the description in the lecture language.
- Use one of these event types:
  exam, quiz, assignment, presentation, class, other.
- If an event does not clearly fit a category, use other.
- If there are no relevant events, return an empty events array.

Return only valid JSON in this exact format:
{
  "events": [
    {
      "title": "Business Statistics Midterm",
      "description": "Midterm examination covering probability and distributions.",
      "eventType": "exam",
      "dateText": "Next Wednesday",
      "date": "YYYY-MM-DD",
      "time": null,
      "endTime": null,
      "isAllDay": true
    }
  ]
}

TRANSCRIPT:
${lecture.transcript.slice(0, 30000)}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini calendar extraction error:", errorText);

      throw new Error(
        "Gemini could not analyze the lecture for calendar events.",
      );
    }

    const result = await response.json();

    const generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");

    if (!generatedText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: {
      events?: ExtractedCalendarEvent[];
    };

    try {
      parsed = JSON.parse(generatedText);
    } catch {
      throw new Error("Gemini returned an invalid calendar response.");
    }

    if (!Array.isArray(parsed.events)) {
      throw new Error("Gemini did not return a valid event list.");
    }

    // 5. Validate the generated suggestions.
    const validEvents = parsed.events
      .filter((event) => {
        if (
          !event ||
          typeof event.title !== "string" ||
          !event.title.trim() ||
          typeof event.description !== "string" ||
          typeof event.eventType !== "string" ||
          typeof event.dateText !== "string"
        ) {
          return false;
        }

        if (
          !allowedCalendarEventTypes.includes(
            event.eventType as (typeof allowedCalendarEventTypes)[number],
          )
        ) {
          return false;
        }

        if (
          event.date !== null &&
          (typeof event.date !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(event.date))
        ) {
          return false;
        }

        if (
          event.time !== null &&
          (typeof event.time !== "string" ||
            !/^\d{2}:\d{2}$/.test(event.time))
        ) {
          return false;
        }

        if (
          event.endTime !== null &&
          (typeof event.endTime !== "string" ||
            !/^\d{2}:\d{2}$/.test(event.endTime))
        ) {
          return false;
        }

        return true;
      })
      .slice(0, 20);

    // 6. Check for existing AI suggestions from this lecture.
    const { data: existingEvents, error: existingError } =
      await context.supabase
        .from("calendar_events")
        .select("title, date_text")
        .eq("user_id", context.userId)
        .eq("lecture_id", lecture.id)
        .eq("source", "ai");

    if (existingError) {
      console.error(
        "Failed to check existing calendar suggestions:",
        existingError.message,
      );

      throw new Error("Could not check existing calendar suggestions.");
    }

    const existingKeys = new Set(
      (existingEvents ?? []).map(
        (event) =>
          `${event.title.trim().toLowerCase()}|${(event.date_text ?? "").trim().toLowerCase()}`,
      ),
    );

    // 7. Convert valid suggestions into pending calendar events.
    const rowsToInsert = validEvents
      .filter((event) => {
        const key = `${event.title.trim().toLowerCase()}|${event.dateText.trim().toLowerCase()}`;

        return !existingKeys.has(key);
      })
      .map((event) => {
        let startAt: string | null = null;
        let endAt: string | null = null;

        if (event.date) {
          const time = event.time ?? "00:00";

          const parsedStart = new Date(
            `${event.date}T${time}:00+09:00`,
          );

          if (!Number.isNaN(parsedStart.getTime())) {
            startAt = parsedStart.toISOString();
          }

          if (event.endTime) {
            const parsedEnd = new Date(
              `${event.date}T${event.endTime}:00+09:00`,
            );

            if (
              !Number.isNaN(parsedEnd.getTime()) &&
              (!startAt ||
                parsedEnd.getTime() >=
                  new Date(startAt).getTime())
            ) {
              endAt = parsedEnd.toISOString();
            }
          }
        }

        return {
          user_id: context.userId,
          title: event.title.trim().slice(0, 120),
          description: event.description.trim() || null,
          event_type: event.eventType as
            (typeof allowedCalendarEventTypes)[number],
          start_at: startAt,
          end_at: endAt,
          is_all_day: event.isAllDay || !event.time,
          timezone: "Asia/Seoul",
          course_id: lecture.course_id,
          lecture_id: lecture.id,
          source: "ai" as const,
          status: "pending" as const,
          date_text: event.dateText.trim().slice(0, 200) || null,
          recurrence_type: "none" as const,
          recurrence_days: [],
          recurrence_until: null,
        };
      });

    if (rowsToInsert.length === 0) {
      return {
        success: true,
        found: validEvents.length,
        added: 0,
        events: [],
        message:
          validEvents.length === 0
            ? "No academic dates or events were found in this lecture."
            : "These events have already been suggested for this lecture.",
      };
    }

    // 8. Save suggestions as pending. They are not confirmed calendar events yet.
    const { data: insertedEvents, error: insertError } =
      await context.supabase
        .from("calendar_events")
        .insert(rowsToInsert)
        .select("*");

    if (insertError) {
      console.error(
        "Failed to save AI calendar suggestions:",
        insertError.message,
      );

      throw new Error("Gemini found events but could not save them.");
    }

    return {
      success: true,
      found: validEvents.length,
      added: insertedEvents?.length ?? 0,
      events: insertedEvents ?? [],
      message:
        insertedEvents && insertedEvents.length > 0
          ? `${insertedEvents.length} new calendar suggestion(s) added.`
          : "No new suggestions were added.",
    };
  });


export type MockExamQuestionType =
  | "multiple_choice"
  | "fill_blank"
  | "complete_sentence"
  | "correct_mistake"
  | "matching"
  | "translation"
  | "short_answer";

export type MockExamQuestion = {
  type: MockExamQuestionType;
  question: string;
  options: string[];
  correctAnswer: string;
  acceptedAnswers?: string[];
  pairs?: Array<{
    left: string;
    right: string;
  }>;
  matchingOptions?: string[];
  explanation: string;
};

const allowedExamLanguages = [
  "English",
  "Korean",
  "Russian",
  "Chinese",
  "Japanese",
  "Mongolian",
  "Vietnamese",
] as const;

const allowedExamQuestionTypes: MockExamQuestionType[] = [
  "multiple_choice",
  "fill_blank",
  "complete_sentence",
  "correct_mistake",
  "matching",
  "translation",
  "short_answer",
];

function inferExamLanguage(
  lectureLanguages: string[],
  presentationTexts: string[],
): string {
  const normalizedLanguages = lectureLanguages
    .map((language) => language.trim())
    .filter(Boolean);

  if (normalizedLanguages.length > 0) {
    const counts = new Map<string, number>();

    for (const language of normalizedLanguages) {
      const normalized = allowedExamLanguages.find(
        (allowed) =>
          allowed.toLowerCase() === language.toLowerCase(),
      );

      if (normalized) {
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
      }
    }
if (counts.size > 0) {
  const mostCommonLanguage = [...counts.entries()].sort(
    (a, b) => b[1] - a[1],
  )[0];

  if (mostCommonLanguage) {
    return mostCommonLanguage[0];
  }
}
    
  }

  const text = presentationTexts.join("\n").slice(0, 15000);

  if (/[ぁ-ゖァ-ヺー]/.test(text)) {
    return "Japanese";
  }

  if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(text)) {
    return "Korean";
  }

  if (/[ӨөҮү]/.test(text)) {
    return "Mongolian";
  }

  if (/[А-Яа-яЁё]/.test(text)) {
    return "Russian";
  }

  if (/[ăâđêôơưà-ỹ]/i.test(text)) {
    return "Vietnamese";
  }

  if (/[\u4e00-\u9fff]/.test(text)) {
    return "Chinese";
  }

  return "English";
}

export const generateMockExam = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureIds?: string[];
      presentationIds?: string[];
      topic?: string;
      courseId?: string;
      questionCount?: number;
      difficulty?: "easy" | "medium" | "hard";
      examLanguage?: string;
      questionTypes?: MockExamQuestionType[];
      additionalInstructions?: string;
    }) => {
      const cleanIds = (ids?: string[]) =>
        Array.isArray(ids)
          ? [
              ...new Set(
                ids
                  .filter(
                    (id) =>
                      typeof id === "string" && id.trim(),
                  )
                  .map((id) => id.trim()),
              ),
            ].slice(0, 10)
          : [];

      const lectureIds = cleanIds(data.lectureIds);
      const presentationIds = cleanIds(data.presentationIds);

      const topic =
        typeof data.topic === "string"
          ? data.topic.trim().slice(0, 500)
          : "";

      const courseId =
        typeof data.courseId === "string" && data.courseId.trim()
          ? data.courseId.trim()
          : undefined;

      if (
        lectureIds.length === 0 &&
        presentationIds.length === 0 &&
        !courseId &&
        !topic
      ) {
        throw new Error(
          "Please select a source or enter an exam topic.",
        );
      }

      const questionCount = data.questionCount ?? 10;

      if (![5, 10, 15, 20].includes(questionCount)) {
        throw new Error("Choose 5, 10, 15 or 20 questions.");
      }

      const difficulty = data.difficulty ?? "medium";

      if (!["easy", "medium", "hard"].includes(difficulty)) {
        throw new Error("Invalid exam difficulty.");
      }

      const examLanguage =
        typeof data.examLanguage === "string" &&
        (data.examLanguage === "auto" ||
          allowedExamLanguages.includes(
            data.examLanguage as (typeof allowedExamLanguages)[number],
          ))
          ? data.examLanguage
          : "auto";

      const questionTypes = Array.isArray(data.questionTypes)
        ? [
            ...new Set(
              data.questionTypes.filter((type) =>
                allowedExamQuestionTypes.includes(type),
              ),
            ),
          ]
        : ["multiple_choice" as MockExamQuestionType];

      if (questionTypes.length === 0) {
        throw new Error("Please select at least one question type.");
      }

      const additionalInstructions =
        typeof data.additionalInstructions === "string"
          ? data.additionalInstructions.trim().slice(0, 2000)
          : "";

      return {
        lectureIds,
        presentationIds,
        topic: topic || undefined,
        courseId,
        questionCount,
        difficulty,
        examLanguage,
        questionTypes,
        additionalInstructions,
      };
    },
  )
  .handler(async ({ data, context }) => {
    // 1. Load selected lecture transcripts.
    let selectedLectures: Array<{
      id: string;
      title: string;
      transcript: string | null;
      lecture_language: string;
      course_id: string | null;
    }> = [];

    if (data.lectureIds.length > 0) {
      const { data: records, error } = await context.supabase
        .from("lectures")
        .select("id, title, transcript, lecture_language, course_id")
        .eq("user_id", context.userId)
        .in("id", data.lectureIds);

      if (
        error ||
        !records ||
        records.length !== data.lectureIds.length
      ) {
        throw new Error(
          "One or more selected lectures could not be found.",
        );
      }

      selectedLectures.push(...records);
    }

    // 2. Load selected presentations independently.
    let selectedPresentations: Array<{
      id: string;
      lecture_id: string | null;
      file_name: string;
      extracted_text: string;
    }> = [];

    if (data.presentationIds.length > 0) {
      const { data: records, error } = await context.supabase
        .from("presentations")
        .select("id, lecture_id, file_name, extracted_text")
        .eq("user_id", context.userId)
        .in("id", data.presentationIds);

      if (
        error ||
        !records ||
        records.length !== data.presentationIds.length
      ) {
        throw new Error(
          "One or more selected presentations could not be found.",
        );
      }

      selectedPresentations = records;
    }

    // 3. Load all lectures from a selected course if applicable.
    if (data.courseId) {
      const { data: course, error: courseError } =
        await context.supabase
          .from("courses")
          .select("id")
          .eq("id", data.courseId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (courseError || !course) {
        throw new Error("Selected course was not found.");
      }

      const { data: courseLectures, error: courseLecturesError } =
        await context.supabase
          .from("lectures")
          .select("id, title, transcript, lecture_language, course_id")
          .eq("user_id", context.userId)
          .eq("course_id", data.courseId);

      if (courseLecturesError) {
        throw new Error(
          "Could not load the selected course materials.",
        );
      }

      const existingIds = new Set(
        selectedLectures.map((lecture) => lecture.id),
      );

      for (const lecture of courseLectures ?? []) {
        if (!existingIds.has(lecture.id)) {
          selectedLectures.push(lecture);
        }
      }
    }

    // 4. Build source materials.
    const materials: string[] = [];
    const usedLectureIds = new Set<string>();

    for (const lecture of selectedLectures) {
      if (
        data.lectureIds.includes(lecture.id) ||
        (data.courseId && lecture.course_id === data.courseId)
      ) {
        if (!lecture.transcript?.trim()) {
          throw new Error(
            `The lecture "${lecture.title}" does not contain a transcript.`,
          );
        }

        materials.push(
          `LECTURE TRANSCRIPT: ${lecture.title}
LANGUAGE: ${lecture.lecture_language}

${lecture.transcript.trim()}`,
        );

        usedLectureIds.add(lecture.id);
      }
    }

    for (const presentation of selectedPresentations) {
      if (!presentation.extracted_text?.trim()) {
        throw new Error(
          `The presentation "${presentation.file_name}" contains no extracted text.`,
        );
      }

      const relatedLecture = presentation.lecture_id
        ? selectedLectures.find(
            (lecture) => lecture.id === presentation.lecture_id,
          )
        : undefined;

      materials.push(
        `PRESENTATION: ${presentation.file_name}
${relatedLecture ? `RELATED LECTURE: ${relatedLecture.title}` : "Standalone presentation"}

EXTRACTED SLIDE CONTENT:
${presentation.extracted_text.trim()}`,
      );
    }

    if (data.topic) {
      materials.push(
        `USER-PROVIDED EXAM TOPIC:
${data.topic}`,
      );
    }

    if (materials.length === 0) {
      throw new Error("No usable exam material was selected.");
    }

    const totalMaterialLength = materials.reduce(
      (total, material) => total + material.length,
      0,
    );

    if (totalMaterialLength > 80000) {
      throw new Error(
        "The selected materials are too long. Please select fewer sources.",
      );
    }

    const lectureMaterial = materials.join("\n\n---\n\n");

    const examLanguage =
  data.examLanguage === "auto"
    ? "the same language as the source material"
    : data.examLanguage;

    // 5. Get the student's Gemini API key.
        // 5. Get the student's Gemini API key.
    const { data: keyRecord, error: keyError } =
      await context.supabase
        .from("user_api_keys")
        .select("encrypted_api_key")
        .eq("user_id", context.userId)
        .eq("provider", "gemini")
        .maybeSingle();

    if (keyError || !keyRecord?.encrypted_api_key) {
      throw new Error(
        "Gemini API key not found. Please connect Gemini in Settings.",
      );
    }

    const apiKey = decryptApiKey(keyRecord.encrypted_api_key);

    const geminiUrl =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";

    
async function askGemini(prompt: string, temperature = 0.2) {
  const retryableStatuses = new Set([429, 500, 502, 503, 504]);
  const retryDelays = [2000, 4000, 8000];

  let response: Response | undefined;

  for (let attempt = 0; attempt <= 3; attempt++) {
    try {
      response = await fetch(geminiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature,
          },
        }),
      });
    } catch (error) {
      console.error(
        `Gemini network error (attempt ${attempt + 1}/4):`,
        error,
      );

      if (attempt < 3) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt]),
        );
        continue;
      }

      throw new Error(
        "Gemini is temporarily unavailable. Your study materials are safe. Please try again in a moment.",
      );
    }

    if (response.ok) {
      break;
    }

    const errorText = await response.text();

    console.error(
      `Gemini exam generation error (attempt ${attempt + 1}/4):`,
      errorText,
    );

    if (retryableStatuses.has(response.status) && attempt < 3) {
      await new Promise((resolve) =>
        setTimeout(resolve, retryDelays[attempt]),
      );
      continue;
    }

    if (retryableStatuses.has(response.status)) {
      throw new Error(
        "AI is temporarily busy. Your study materials are safe. Please try again in a moment.",
      );
    }

    throw new Error(
      "Gemini could not process your study materials. Please check your API connection and try again.",
    );
  }

  if (!response || !response.ok) {
    throw new Error(
      "AI is temporarily busy. Your study materials are safe. Please try again in a moment.",
    );
  }

  const result = await response.json();

  const generatedText = result.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text ?? "")
    .join("");

  if (!generatedText) {
    throw new Error("Gemini returned an empty response.");
  }

  try {
    return JSON.parse(generatedText);
  } catch {
    throw new Error("Gemini returned an invalid JSON response.");
  }
}

    

    // 6. First, deeply analyse the materials and identify examinable content.
    const analysis = await askGemini(
      `You are an expert Korean language teacher and university examination analyst.

Your task is to analyse the supplied study materials and extract ONLY the knowledge that a student should actually learn and remember for a language examination.

STUDY MATERIALS:
${lectureMaterial}

EXAM LANGUAGE:
${examLanguage}

EXAM LANGUAGE:
${examLanguage}

LANGUAGE DETECTION RULES:
- If the exam language is "the same language as the source material", first identify the primary language actually used in the supplied study materials.
- Determine the language from the real text of the lecture or presentation, not from database metadata, file names, student profile, or assumptions.
- If the materials contain multiple languages, identify the language used for the main educational content.
- Write vocabulary meanings, grammar explanations, notes, learning priorities, and all other natural-language text in the identified primary language.
- Preserve vocabulary items, grammar patterns, and source evidence in their original language.
- If a specific exam language is provided instead, use that language for explanations and analysis while preserving original vocabulary and grammar patterns.

IMPORTANT: Do not create exam questions yet. First build a structured study-content analysis.

WHAT TO EXTRACT:

1. VOCABULARY
Identify important words and expressions that students are expected to know:
- Vocabulary items and academic expressions.
- Accurate meanings and translations when supported by the material.
- Nuances, connotations, and differences between similar words.
- Common collocations and natural usage.
- Important distinctions between formal and informal expressions.
- Words whose meaning changes depending on context.

2. GRAMMAR
Identify grammar knowledge that students should understand and apply:
- Grammar patterns and constructions.
- Verb and adjective endings.
- Particles and their functions.
- Conjugation and formation rules.
- Meaning and communicative function.
- Conditions and restrictions on usage.
- Differences between similar grammar patterns.
- Formality, politeness, tense, and nuance where relevant.
- Common mistakes that students should be able to recognise.

3. LEARNING PRIORITIES
Identify the most important vocabulary and grammar points that deserve examination.

VERY IMPORTANT: DISTINGUISH LEARNING CONTENT FROM EXPLANATORY CONTENT.

Do NOT treat the following as examinable knowledge by themselves:
- Example sentences included only to illustrate a grammar rule.
- Names, people, places, stories, or situations used only in examples.
- Incidental words appearing inside example sentences.
- Explanatory paragraphs that merely describe an example.
- Slide introductions, summaries, decorative text, or administrative information.
- Numerical tables, statistics, schedules, dates, and timetables.

EXAMPLE-SENTENCE RULE:
If a slide explains a grammar pattern and then gives three example sentences, the examinable target is the grammar pattern, not the exact wording or vocabulary of those three example sentences.

You MAY use an example sentence to understand how a grammar pattern works. However:
- Extract the grammar pattern itself as the learning target.
- Do not ask students to recall the exact example sentence.
- Do not test incidental vocabulary from the example unless it is independently taught or highlighted as important vocabulary.
- When generating questions later, create a NEW sentence to test the same grammar point.

SOURCE ACCURACY:
- Every extracted item must be supported by the actual materials.
- Include a short sourceEvidence quotation or faithful excerpt that proves the item is present.
- Never invent a grammar rule, definition, translation, or vocabulary item.
- If the material is unclear, omit the item rather than guessing.
- Do not mistake a word appearing in an example for a vocabulary learning objective.
- Prioritise explicitly taught, highlighted, repeated, defined, contrasted, or practised content.

Return valid JSON only, using this structure:

{
"detectedLanguage": "English",
  "vocabulary": [
    {
      "item": "Vocabulary or expression",
      "meaning": "Meaning supported by the material",
      "notes": "Nuance, collocation, or usage if relevant",
      "sourceEvidence": "Short evidence from the source"
    }
  ],
  "grammar": [
    {
      "pattern": "Grammar pattern",
      "meaning": "Meaning or function",
      "formation": "How the pattern is formed",
      "usage": "When and how it is used",
      "contrast": "Important distinction from similar forms, or empty string",
      "sourceEvidence": "Short evidence from the source"
    }
  ],
  "learningPriorities": [
    "A specific vocabulary or grammar learning objective"
  ]
}

Use empty arrays if a category has no reliable content.
Do not include questions or additional commentary.`,
      0.1,
    );

   if (
  !analysis ||
  typeof analysis !== "object" ||
  !Array.isArray(analysis.vocabulary) ||
  !Array.isArray(analysis.grammar) ||
  !Array.isArray(analysis.learningPriorities) ||
  !allowedExamLanguages.includes(
    analysis.detectedLanguage as (typeof allowedExamLanguages)[number],
  )
) {
  throw new Error(
    "Gemini could not reliably identify the source language or analyse the learning content.",
  );
}
const detectedSourceLanguage = analysis.detectedLanguage;

const actualExamLanguage =
  data.examLanguage === "auto"
    ? detectedSourceLanguage
    : data.examLanguage;
    const vocabularyTargets = analysis.vocabulary
      .filter(
        (item: any) =>
          item &&
          typeof item.item === "string" &&
          item.item.trim() &&
          typeof item.meaning === "string" &&
          item.meaning.trim() &&
          typeof item.sourceEvidence === "string" &&
          item.sourceEvidence.trim(),
      )
      .slice(0, 100);

    const grammarTargets = analysis.grammar
      .filter(
        (item: any) =>
          item &&
          typeof item.pattern === "string" &&
          item.pattern.trim() &&
          typeof item.meaning === "string" &&
          item.meaning.trim() &&
          typeof item.sourceEvidence === "string" &&
          item.sourceEvidence.trim(),
      )
      .slice(0, 100);

    const learningPriorities = analysis.learningPriorities
      .filter(
        (item: unknown) =>
          typeof item === "string" && item.trim(),
      )
      .slice(0, 60);

    if (
      vocabularyTargets.length === 0 &&
      grammarTargets.length === 0 &&
      !data.topic
    ) {
      throw new Error(
        "The selected materials do not contain enough clearly identifiable vocabulary or grammar to create a reliable language exam.",
      );
    }

    const studyBlueprint = {
      vocabulary: vocabularyTargets,
      grammar: grammarTargets,
      learningPriorities,
    };

    // 7. Prepare question-type instructions.
    const questionTypeInstructions: Record<
      MockExamQuestionType,
      string
    > = {
      multiple_choice: `MULTIPLE CHOICE:
- Provide exactly four options.
- There must be exactly one clearly best correct option.
- correctAnswer must exactly match one option.
- options must contain four strings.
- Test understanding of vocabulary, grammar, meaning, or correct usage.`,

      fill_blank: `FILL IN THE BLANKS:
- Write a NEW sentence testing an important vocabulary item or grammar point from the analysis.
- Replace the target word, expression, or grammar form with _____.
- Do not copy an illustrative example sentence from the slides.
- Provide acceptedAnswers for all genuinely equivalent forms.
- options must be an empty array.`,

      complete_sentence: `COMPLETE THE SENTENCE:
- Give an unfinished, natural sentence that tests a target vocabulary item or grammar structure.
- The sentence must use a NEW context, not reproduce an example from the presentation.
- Make sure the intended answer is clear from the context.
- Provide acceptedAnswers for other linguistically valid completions.
- options must be an empty array.`,

      correct_mistake: `CORRECT THE MISTAKE:
- Create a NEW sentence containing one clear vocabulary or grammar mistake.
- The mistake must relate directly to an item in the study analysis.
- Ask the student to rewrite the sentence correctly.
- Do not use errors or sentences copied from illustrative examples.
- Provide acceptedAnswers for genuinely equivalent corrections.
- options must be an empty array.`,

      matching: `MATCHING:
- Provide 3 to 5 pairs connecting vocabulary with meanings, expressions with functions, or grammar patterns with their usage.
- Use only targets identified in the study analysis.
- Each pair must contain "left" and "right".
- Provide matchingOptions containing all right-side answers in shuffled order.
- correctAnswer must be a JSON string mapping each left-side item to its correct right-side answer.
- options must be an empty array.`,

      translation: `TRANSLATION PRACTICE:
- Test important vocabulary, expressions, or grammar patterns from the analysis.
- Use short, natural sentences in NEW contexts.
- Do not ask the student to reproduce an illustrative sentence from the slides.
- Clearly identify the language into which the student must translate.
- Provide a natural model translation and acceptedAnswers for equivalent translations.
- options must be an empty array.`,

      short_answer: `SHORT ANSWER:
- Ask a focused question about the meaning, formation, function, usage, or distinction of a vocabulary item or grammar pattern.
- Do not ask the student to describe an example sentence or repeat an explanatory paragraph.
- Require a concise answer demonstrating actual understanding.
- Provide acceptedAnswers for other valid explanations.
- options must be an empty array.`,
    };

    const selectedTypeInstructions = data.questionTypes
      .map(
        (type) =>
          `QUESTION TYPE: ${type}\n${questionTypeInstructions[type]}`,
      )
      .join("\n\n");

    // 8. Generate questions using the analysed learning targets.
    const generated = await askGemini(
      `You are an expert Korean language examination designer.

Your task is to create a high-quality language exam based on the study-content analysis and original source materials.

ORIGINAL STUDY MATERIALS:
${lectureMaterial}

DEEP STUDY-CONTENT ANALYSIS:
${JSON.stringify(studyBlueprint, null, 2)}

EXAM SETTINGS:
- Number of questions: ${data.questionCount}
- Difficulty: ${data.difficulty}
- Exam language: ${actualExamLanguage}
- Selected question types: ${data.questionTypes.join(", ")}

MAIN OBJECTIVE:
Test whether the student has actually learned the vocabulary and grammar — not whether they remember the wording of presentation slides.

CONTENT PRIORITIES:
1. Important vocabulary and expressions identified in the analysis.
2. Accurate meanings, translations, nuances, and contextual usage.
3. Grammar structures and their meanings.
4. Formation of grammar patterns, endings, particles, and conjugations.
5. Differences between similar vocabulary or grammar patterns.
6. Applying learned vocabulary and grammar in NEW contexts.
7. Recognising and correcting common language mistakes.

STRICT QUESTION QUALITY RULES:

A. TEST THE LEARNING OBJECTIVE, NOT THE EXAMPLE.
- Never ask what a particular illustrative example sentence said.
- Never ask students to recall the names, objects, people, places, or incidental vocabulary used in example sentences.
- Never make an example sentence itself the subject of a question.
- If a slide uses an example to explain a grammar pattern, test the grammar pattern.
- You may create a completely new sentence to test the same pattern.
- Example: if the material teaches -(으)ㄹ 수 있다, test its meaning, formation, or appropriate use in a new context. Do not ask students to remember the words used in the slide's example.

B. FOCUS ON REAL LANGUAGE KNOWLEDGE.
- Ask about word meanings, appropriate expressions, grammar functions, endings, particles, conjugations, and usage restrictions.
- Test the ability to distinguish similar forms.
- Ask students to apply grammar in realistic new situations.
- Avoid vague questions such as "What does the presentation explain?"
- Avoid questions about general slide descriptions or explanatory text.

C. STRICTLY FOLLOW THE ANALYSIS.
- Use the extracted vocabulary and grammar as the main source of examinable targets.
- Every question must be traceable to one or more analysed targets.
- The original material is the final source of truth.
- Do not invent additional vocabulary, meanings, grammar rules, or facts.
- If the analysis and source material do not support a question, do not ask it.
- A user-provided topic can guide emphasis but cannot justify inventing source-specific knowledge.

D. QUESTION VARIETY.
- Do not repeat the same target unnecessarily.
- Distribute questions across vocabulary and grammar when both are available.
- Do not generate several questions that test the same rule in almost identical ways.
- Prefer meaningful application over simple memorisation.
- Use the requested difficulty.

E. ACCEPTABLE ANSWERS — VERY IMPORTANT.
For every open-ended question, provide acceptedAnswers containing other answers that should also receive full credit.
Consider:
- Different but equivalent grammatical constructions.
- Valid conjugated forms.
- Polite and formal variants when appropriate.
- Natural alternative translations.
- Different wording that communicates the same meaning.
- Valid Korean spacing or spelling variants only when genuinely accepted.
- Alternative concise explanations of the same grammar rule.

Do not include answers that are merely similar but change the meaning.
Do not include grammatically incorrect forms.
Do not include an answer that would be unnatural or unsuitable in the question's context.
For multiple-choice questions, correctAnswer must match exactly one option.
For matching questions, provide the complete correct mapping.

QUESTION TYPES:
${selectedTypeInstructions}

QUESTION DISTRIBUTION:
- Use only the selected question types.
- Distribute them as evenly as practical.
- Generate exactly the requested number only if the source supports that many reliable questions.
- If there is insufficient examinable content, return fewer questions rather than creating weak or repetitive ones.

DIFFICULTY:
- Easy: recognise vocabulary, meanings, and basic grammar.
- Medium: apply vocabulary and grammar in context and distinguish appropriate forms.
- Hard: distinguish subtle nuances, correct complex errors, and apply grammar in unfamiliar but relevant contexts.


CUSTOM EXAM REQUIREMENTS — MUST BE FOLLOWED:

${data.additionalInstructions || "No additional requirements."}

These are mandatory student requirements, not optional suggestions.

STRICT REQUIREMENT RULES:

- Follow every specific and achievable requirement as closely as possible.
- Apply requirements to all relevant questions, not just one or two.
- If the student specifies the number of answer options, follow that number whenever compatible with the selected question types and required output structure.
- If the student requests multiple-choice questions, use the multiple_choice format only when it is among the selected question types.
- If the student requires clear instructions, explicitly state what the student must do in every question.
- If the student specifies a minimum number of questions on a topic, satisfy it whenever the study materials contain enough reliable content.
- If the student excludes a question type or topic, respect that exclusion whenever compatible with the selected settings.
- Check every generated question against the student's requirements before returning the final result.

CONFLICT AND ACCURACY RULES:

- Never invent information or answers that are not supported by the study materials.
- Never violate the required JSON structure or question-type schema.
- Do not silently ignore a requirement because it is inconvenient.
- If requirements conflict with selected question types, source materials, or other mandatory settings, preserve accuracy and the required structure while satisfying as many compatible requirements as possible.
- Additional requirements must never override the rule against testing incidental example details.


LANGUAGE:
- Write ALL questions, instructions, answer options, correct answers, accepted answers, and explanations in ${actualExamLanguage}.
- Use exactly this language throughout the exam.
- Keep tested vocabulary and grammar patterns in their original language when necessary.
- Clearly specify the target language for translation tasks.
- Keep all answers natural and grammatically correct.

DETECTED LANGUAGE:
- Identify the primary language of the actual educational content.
- Return its language name in detectedLanguage.
- Use exactly one of these values: English, Korean, Russian, Chinese, Japanese, Mongolian, Vietnamese.
- Do not use database metadata or file names to determine the language.
- If the exam language is explicitly selected, still identify the source language independently.

OUTPUT:
Return valid JSON only. No Markdown or commentary.

Every question must contain:
- type
- question
- options
- correctAnswer
- acceptedAnswers
- explanation

For matching questions, also include:
- pairs
- matchingOptions

For non-multiple-choice questions, options must be [].

Use these exact question type values:
multiple_choice, fill_blank, complete_sentence, correct_mistake, matching, translation, short_answer.

Return this structure:
{
  "questions": [
    {
      "type": "multiple_choice",
      "question": "Question text",
      "options": ["A", "B", "C", "D"],
      "correctAnswer": "A",
      "acceptedAnswers": [],
      "explanation": "Explanation of the tested vocabulary or grammar."
    },
    {
      "type": "short_answer",
      "question": "Question text",
      "options": [],
      "correctAnswer": "Model answer",
      "acceptedAnswers": ["Another equally valid answer"],
      "explanation": "Explanation."
    },
    {
      "type": "matching",
      "question": "Match the grammar patterns with their functions.",
      "options": [],
      "pairs": [
        {"left": "Pattern A", "right": "Function A"},
        {"left": "Pattern B", "right": "Function B"}
      ],
      "matchingOptions": ["Function B", "Function A"],
      "correctAnswer": "{\\"Pattern A\\":\\"Function A\\",\\"Pattern B\\":\\"Function B\\"}",
      "acceptedAnswers": [],
      "explanation": "Explanation."
    }
  ]
}`,
      0.25,
    );

    if (!generated || !Array.isArray(generated.questions)) {
      throw new Error("Gemini did not return a valid exam question list.");
    }

    // 9. Validate and normalise generated questions.
    const questions = generated.questions
      .filter((question: MockExamQuestion) => {
        if (
          !question ||
          !allowedExamQuestionTypes.includes(question.type) ||
          !data.questionTypes.includes(question.type) ||
          typeof question.question !== "string" ||
          !question.question.trim() ||
          !Array.isArray(question.options) ||
          !question.options.every(
            (option: unknown) => typeof option === "string",
          ) ||
          typeof question.correctAnswer !== "string" ||
          !question.correctAnswer.trim() ||
          typeof question.explanation !== "string" ||
          !question.explanation.trim()
        ) {
          return false;
        }

        if (question.type === "multiple_choice") {
          const options = question.options.map((option) =>
            option.trim(),
          );

          return (
            options.length === 4 &&
            options.every(Boolean) &&
            options.includes(question.correctAnswer.trim())
          );
        }

        if (question.type === "matching") {
          return (
            Array.isArray(question.pairs) &&
            question.pairs.length >= 2 &&
            question.pairs.length <= 5 &&
            question.pairs.every(
              (pair) =>
                pair &&
                typeof pair.left === "string" &&
                pair.left.trim() &&
                typeof pair.right === "string" &&
                pair.right.trim(),
            ) &&
            Array.isArray(question.matchingOptions) &&
            question.matchingOptions.length === question.pairs.length &&
            question.matchingOptions.every(
              (option) =>
                typeof option === "string" && option.trim(),
            )
          );
        }

        return question.options.length === 0;
      })
      .slice(0, data.questionCount)
      .map((question: MockExamQuestion) => ({
        type: question.type,
        question: question.question.trim(),
        options: question.options.map((option) => option.trim()),
        correctAnswer: question.correctAnswer.trim(),
        acceptedAnswers: Array.isArray(question.acceptedAnswers)
          ? question.acceptedAnswers
              .filter(
                (answer) =>
                  typeof answer === "string" && answer.trim(),
              )
              .map((answer) => answer.trim())
              .filter(
                (answer) =>
                  answer.toLowerCase() !==
                  question.correctAnswer.trim().toLowerCase(),
              )
              .slice(0, 15)
          : [],
        pairs:
          question.type === "matching" &&
          Array.isArray(question.pairs)
            ? question.pairs.map((pair) => ({
                left: pair.left.trim(),
                right: pair.right.trim(),
              }))
            : undefined,
        matchingOptions:
          question.type === "matching" &&
          Array.isArray(question.matchingOptions)
            ? question.matchingOptions
                .filter(
                  (option) =>
                    typeof option === "string" && option.trim(),
                )
                .map((option) => option.trim())
            : undefined,
        explanation: question.explanation.trim(),
      }));

    if (questions.length === 0) {
      throw new Error(
        "Gemini could not create reliable exam questions from this material. Try selecting more study materials.",
      );
    }

    return {
      questions,
      lectureIds: [...usedLectureIds],
      presentationIds: data.presentationIds,
      topic: data.topic || null,
      courseId: data.courseId ?? null,
      lectureLanguage: detectedSourceLanguage,
examLanguage: actualExamLanguage,
      difficulty: data.difficulty,
      questionTypes: data.questionTypes,
    };
  });