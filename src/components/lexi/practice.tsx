
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Layers,
  Check,
  X,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { getMyLectures } from "@/lib/lectures.functions";
import { getDictionary } from "@/lib/academic.functions";
import {
  filterVocabularyItems,
  lectureLanguageName,
  normalizeDictionaryTerm,
} from "@/lib/academic-tools";
import {
  getPracticeProgress,
  savePracticeAnswer,
} from "@/lib/practice.functions";

type AcademicTerm = {
  known?: boolean;
  term: string;
  translation: string;
  definition: string;
  context: string;
  lectureId: string;
  lectureTitle: string;
  language: string;
  id: string;
};

type PracticeProgress = {
  lecture_id: string;
  term: string;
  attempts: number;
  correct_answers: number;
  needs_review: boolean;
};

const modes = [
  "Flashcards",
  "Multiple Choice",
  "Fill in the Blanks",
  "Matching",
  "True or False",
  "Translation Practice",
  "Write the Meaning",
  "Review Mistakes",
];

export function Practice() {
  const [allWords, setWords] = useState<AcademicTerm[]>([]);
  const [lectureFilter, setLectureFilter] = useState("all");
  const [languageFilter, setLanguageFilter] = useState<"English" | "Korean">("English");
  // Only vocabulary from the chosen lecture and language is practised.
  const words = filterVocabularyItems(allWords, lectureFilter, languageFilter);
  const lectureOptions = [...new Map(allWords.map((item) => [item.lectureId, item.lectureTitle])).entries()];
  const [progress, setProgress] = useState<PracticeProgress[]>([]);
  const [saveError, setSaveError] = useState("");
  const [mode, setMode] = useState("Flashcards");
  const [index, setIndex] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [flipped, setFlipped] = useState(false);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [selected, setSelected] = useState("");
  const [matches, setMatches] = useState<string[]>([]);


  
  useEffect(() => {
    const loadVocabulary = async () => {
      try {
        setIsLoading(true);
        setLoadError("");

        const [lectures, savedProgress, dictionary] = await Promise.all([
          getMyLectures(),
          getPracticeProgress(),
          // The dictionary is an extra source; practice still works if it cannot load.
          getDictionary().catch(() => []),
        ]);

        const savedTerms: AcademicTerm[] = lectures.flatMap(
          (lecture) => {
            const terms = lecture.academic_terms as unknown as {
              known?: boolean;
              term: string;
              translation: string;
              definition: string;
              context: string;
            }[];

            if (!Array.isArray(terms)) {
              return [];
            }

            return terms
              .filter(
  (item) =>
    item &&
    item.known !== true &&
    typeof item.term === "string" &&
    typeof item.translation === "string" &&
    typeof item.definition === "string" &&
    typeof item.context === "string",
)
              .map((item, termIndex) => ({
                ...item,
                lectureId: lecture.id,
                lectureTitle: lecture.title,
                language: lectureLanguageName(lecture.lecture_language),
                id: `${lecture.id}-${termIndex}-${item.term}`,
              }));
          },
        );

        // Dictionary terms the student added or saved, linked to a lecture
        // and not already in that lecture's own term list.
        const known = new Set(
          savedTerms.map((item) => `${item.lectureId}|${normalizeDictionaryTerm(item.term)}`),
        );
        const lectureTitles = new Map(lectures.map((lecture) => [lecture.id, lecture.title]));
        for (const entry of dictionary) {
          const lectureTitle = entry.lectureId ? lectureTitles.get(entry.lectureId) : undefined;
          const definition = entry.simpleExplanation || entry.academicDefinition;
          if (!entry.lectureId || !lectureTitle || !entry.translation || !definition) continue;
          if ([...known].some((key) => key.endsWith(`|${normalizeDictionaryTerm(entry.term)}`))) continue;
          savedTerms.push({
            term: entry.term,
            translation: entry.translation,
            definition,
            context: entry.context || entry.exampleUsage || definition,
            lectureId: entry.lectureId,
            lectureTitle,
            language: entry.originalLanguage,
            id: `dictionary-${entry.id}`,
          });
        }

        if (
          !savedTerms.some((item) => item.language === "English") &&
          savedTerms.some((item) => item.language === "Korean")
        ) {
          setLanguageFilter("Korean");
        }

        setWords(savedTerms);
        setProgress(savedProgress as PracticeProgress[]);
      } catch (error) {
        console.error("Load practice data error:", error);
        setLoadError(
          "Could not load your practice data. Please try again.",
        );
      } finally {
        setIsLoading(false);
      }
    };

    loadVocabulary();
  }, []);
const totalAnswered = progress.reduce(
  (total, item) => total + item.attempts,
  0,
);

const correctAnswers = progress.reduce(
  (total, item) => total + item.correct_answers,
  0,
);

const mistakes = words.filter((word) =>
  progress.some(
    (item) =>
      item.lecture_id === word.lectureId &&
      item.term === word.term &&
      item.needs_review,
  ),
);
  const word =
    mode === "Review Mistakes"
      ? mistakes[0]
      : words.length > 0
        ? words[index % words.length]
        : undefined;

  function resetQuestion() {
    setAnswer("");
    setFeedback("");
    setFlipped(false);
    setSelected("");
    setMatches([]);
  }

  function changeMode(newMode: string) {
    setMode(newMode);
    setIndex(0);
    resetQuestion();
  }

  function next(delta: number) {
    const length =
      mode === "Review Mistakes" ? mistakes.length : words.length;

    if (length === 0) return;

    setIndex((current) => (current + delta + length) % length);
    resetQuestion();
  }

  
  function recordAnswer(item: AcademicTerm, isCorrect: boolean) {
    setSaveError("");

    setProgress((current) => {
      const existing = current.find(
        (entry) =>
          entry.lecture_id === item.lectureId &&
          entry.term === item.term,
      );

      if (existing) {
        return current.map((entry) =>
          entry.lecture_id === item.lectureId &&
          entry.term === item.term
            ? {
                ...entry,
                attempts: entry.attempts + 1,
                correct_answers:
                  entry.correct_answers + (isCorrect ? 1 : 0),
                needs_review: !isCorrect,
              }
            : entry,
        );
      }

      return [
        ...current,
        {
          lecture_id: item.lectureId,
          term: item.term,
          attempts: 1,
          correct_answers: isCorrect ? 1 : 0,
          needs_review: !isCorrect,
        },
      ];
    });

    void savePracticeAnswer({
      data: {
        lectureId: item.lectureId,
        term: item.term,
        isCorrect,
      },
    }).catch((error) => {
      console.error("Save practice answer error:", error);
      setSaveError(
        "Your answer could not be saved. Please check your connection.",
      );
    });
  }


  function checkAnswer(value: string, expected: string) {
    if (!word) return;

    const isCorrect =
      value.trim().toLowerCase() === expected.trim().toLowerCase();

    recordAnswer(word, isCorrect);

    setFeedback(
      isCorrect
        ? "Correct! Nicely done."
        : `Not quite. The correct answer is: ${expected}`,
    );
  }

  function normalizeText(value: string) {
    return value
      .trim()
      .toLowerCase()
      .replace(/[.,!?;:'"()]/g, "")
      .replace(/\s+/g, " ");
  }

  function checkMeaning() {
    if (!word) return;

    const userAnswer = normalizeText(answer);
    const expected = normalizeText(word.translation);

    const isCorrect =
      userAnswer === expected ||
      (userAnswer.length > 3 &&
        expected.length > 3 &&
        (userAnswer.includes(expected) || expected.includes(userAnswer)));

    recordAnswer(word, isCorrect);

    setFeedback(
      isCorrect
        ? "Correct! You remembered the meaning."
        : `Not quite. The translation is: ${word.translation}`,
    );
  }

  const matchingPairs = words.slice(0, 4);

  const trueOrFalseIsTrue =
    words.length <= 1 || index % 2 === 0;

  const alternativeWord =
    words.length > 1
      ? words[(index + 1) % words.length]
      : word;

  const trueOrFalseDefinition = trueOrFalseIsTrue
    ? word?.definition
    : alternativeWord?.definition;

  const multipleChoiceOptions = word
    ? [
        word,
        ...words
          .filter((item) => item.id !== word.id)
          .slice(0, 3),
      ]
    : [];

  function handleMatching(translationItem: AcademicTerm) {
    if (!selected) {
      setFeedback("Choose an English term first.");
      return;
    }

    const selectedWord = matchingPairs.find(
      (item) => item.id === selected,
    );

    if (!selectedWord) return;

    if (selectedWord.id === translationItem.id) {
      const newMatches = [...matches, selectedWord.id];
      setMatches(newMatches);
      setSelected("");

      recordAnswer(selectedWord, true);

      setFeedback(
        newMatches.length === matchingPairs.length
          ? "All matched! Nicely done."
          : "Correct match!",
      );
    } else {
      recordAnswer(selectedWord, false);
      setFeedback("Not quite. Try again with another translation.");
      setSelected("");
    }
  }

  const progressPercentage =
    totalAnswered > 0
      ? Math.round((correctAnswers / totalAnswered) * 100)
      : 0;

  return (
    <Shell title="Practice">
      <div className="page-heading">
        <div>
          <h1>Practice makes progress.</h1>
          <p className="sub">
            Practice academic vocabulary collected from your lectures.
          </p>
        </div>

        <span className="badge">
          <Layers size={13} className="mr-1" />
          {allWords.length} saved terms
        </span>
      </div>

      {isLoading ? (
        <div className="panel text-center">
          Loading your vocabulary...
        </div>
      ) : loadError ? (
        <div className="panel text-center">
          <p>{loadError}</p>
        </div>
      ) : allWords.length === 0 ? (
        <div className="panel text-center">
          <Layers size={30} className="mx-auto mb-3" />
          <h3 className="font-semibold">
            Your practice vocabulary is empty
          </h3>
          <p className="sub text-sm mt-2">
            Save a lecture with Academic Terms to start practicing.
          </p>
        </div>
      ) : (
        <>
          <div className="panel mb-6">
            <div className="form-grid">
              <div className="field mb-0">
                <label htmlFor="practice-lecture">Lecture</label>
                <select
                  id="practice-lecture"
                  value={lectureFilter}
                  onChange={(event) => {
                    setLectureFilter(event.target.value);
                    setIndex(0);
                    resetQuestion();
                  }}
                >
                  <option value="all">All lectures</option>
                  {lectureOptions.map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field mb-0">
                <label htmlFor="practice-language">Vocabulary language</label>
                <select
                  id="practice-language"
                  value={languageFilter}
                  onChange={(event) => {
                    setLanguageFilter(
                      event.target.value === "Korean" ? "Korean" : "English",
                    );
                    setIndex(0);
                    resetQuestion();
                  }}
                >
                  <option value="English">English</option>
                  <option value="Korean">Korean</option>
                </select>
              </div>
            </div>
            <p className="small mt-3" role="status">
              {words.length} term{words.length === 1 ? "" : "s"} match this
              lecture and language.
            </p>
          </div>

          {words.length === 0 && (
            <div className="panel text-center mb-6">
              <h3 className="font-semibold">No terms match these filters</h3>
              <p className="sub text-sm mt-2">
                Choose another lecture or vocabulary language.
              </p>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 mb-6">
            <div className="panel text-center">
              <p className="small">Answered</p>
              <h2 className="text-2xl font-semibold">
                {totalAnswered}
              </h2>
            </div>

            <div className="panel text-center">
              <p className="small">Correct</p>
              <h2 className="text-2xl font-semibold text-primary">
                {correctAnswers}
              </h2>
            </div>

            <div className="panel text-center">
              <p className="small">To review</p>
              <h2 className="text-2xl font-semibold">
                {mistakes.length}
              </h2>
            </div>
          </div>

          <div className="panel mb-6">
            <div className="flex justify-between items-center mb-2">
              <span className="small">Your accuracy</span>
              <span className="font-semibold">
                {progressPercentage}%
              </span>
            </div>

            {saveError && (
  <p className="text-sm text-destructive mb-4" role="alert">
    {saveError}
  </p>
)}

            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all"
                style={{ width: `${progressPercentage}%` }}
              />
            </div>
          </div>

          <div className="tabs">
            {modes.map((item) => (
              <Button
                key={item}
                variant={item === mode ? "default" : "outline"}
                onClick={() => changeMode(item)}
              >
                {item}
              </Button>
            ))}
          </div>

          {mode === "Review Mistakes" && mistakes.length === 0 ? (
            <div className="panel text-center">
              <Check size={32} className="mx-auto mb-3" />
              <h3 className="font-semibold">
                No mistakes to review!
              </h3>
              <p className="sub text-sm mt-2">
                Great job. Incorrect answers will appear here.
              </p>
              <Button
                className="mt-5"
                onClick={() => changeMode("Flashcards")}
              >
                Continue practicing
              </Button>
            </div>
          ) : word ? (
            <>
              <section className="panel practice-card">
                <p className="eyebrow text-primary">
                  {mode}
                  {mode === "Review Mistakes"
                    ? ` · ${mistakes.length} WORDS TO REVIEW`
                    : ` · ${index + 1} OF ${words.length}`}
                </p>

                {mode === "Flashcards" ? (
                  <>
                    <h2>
                      {flipped ? word.translation : word.term}
                    </h2>

                    <p className="text-muted-foreground leading-relaxed min-h-12">
                      {flipped
                        ? word.definition
                        : "Think about the meaning, then reveal the answer."}
                    </p>

                    <Button
                      variant="outline"
                      className="mt-8"
                      onClick={() => setFlipped((current) => !current)}
                    >
                      <RotateCcw />
                      {flipped ? "Show term" : "Reveal meaning"}
                    </Button>

                    {flipped && (
                      <div className="flex gap-3 mt-5">
                        <Button
                          variant="outline"
                          onClick={() => {
                            recordAnswer(word, false);
                            setFeedback("Added to Review Mistakes.");
                          }}
                        >
                          <X />
                          Need to review
                        </Button>

                        <Button
                          onClick={() => {
                            recordAnswer(word, true);
                            setFeedback("Marked as known. Well done!");
                          }}
                        >
                          <Check />
                          I know this
                        </Button>
                      </div>
                    )}
                  </>
                ) : mode === "Multiple Choice" ? (
                  <>
                    <h2 className="text-2xl">
                      Which term fits this definition?
                    </h2>

                    <p className="text-muted-foreground leading-relaxed">
                      {word.definition}
                    </p>

                    <div className="answers">
                      {multipleChoiceOptions.map((option) => (
                        <Button
                          key={option.id}
                          variant={
                            answer === option.id ? "secondary" : "outline"
                          }
                          disabled={Boolean(feedback)}
                          onClick={() => {
                            setAnswer(option.id);
                            checkAnswer(option.term, word.term);
                          }}
                        >
                          {option.term}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : mode === "Fill in the Blanks" ? (
                  <>
                    <h2 className="text-2xl">
                      Complete the sentence
                    </h2>

                    <p className="text-muted-foreground leading-relaxed">
                      {word.context.toLowerCase().includes(
                        word.term.toLowerCase(),
                      )
                        ? word.context.replace(
                            new RegExp(
                              word.term.replace(
                                /[.*+?^${}()|[\]\\]/g,
                                "\\$&",
                              ),
                              "i",
                            ),
                            "__________",
                          )
                        : word.definition}
                    </p>

                    <form
                      className="mt-7"
                      onSubmit={(event) => {
                        event.preventDefault();
                        checkAnswer(answer, word.term);
                      }}
                    >
                      <div className="field">
                        <input
                          aria-label="Missing term"
                          placeholder="Enter the academic term"
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          required
                        />
                      </div>

                      <Button type="submit" disabled={Boolean(feedback)}>
                        <Check />
                        Check answer
                      </Button>
                    </form>
                  </>
                ) : mode === "Translation Practice" ? (
                  <>
                    <h2>{word.term}</h2>

                    <p className="text-muted-foreground">
                      Translate this term into your native language.
                    </p>

                    <form
                      className="mt-7"
                      onSubmit={(event) => {
                        event.preventDefault();
                        checkAnswer(answer, word.translation);
                      }}
                    >
                      <div className="field">
                        <input
                          aria-label="Translation"
                          placeholder="Your translation"
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          required
                        />
                      </div>

                      <Button type="submit" disabled={Boolean(feedback)}>
                        <Check />
                        Check translation
                      </Button>
                    </form>
                  </>
                ) : mode === "Write the Meaning" ? (
                  <>
                    <div className="flex items-center gap-2 mb-4">
                      <Pencil size={18} />
                      <span className="small">Write the meaning</span>
                    </div>

                    <h2>{word.term}</h2>

                    <p className="text-muted-foreground">
                      Write the translation in your native language.
                    </p>

                    <form
                      className="mt-7"
                      onSubmit={(event) => {
                        event.preventDefault();
                        checkMeaning();
                      }}
                    >
                      <div className="field">
                        <input
                          aria-label="Write the meaning"
                          placeholder="Write what this term means..."
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          required
                        />
                      </div>

                      <Button type="submit" disabled={Boolean(feedback)}>
                        <Check />
                        Check meaning
                      </Button>
                    </form>
                  </>
                ) : mode === "True or False" ? (
                  <>
                    <h2 className="text-2xl">True or false?</h2>

                    <p className="text-muted-foreground leading-relaxed">
                      “{word.term}” means: {trueOrFalseDefinition}
                    </p>

                    <div className="answers">
                      {["True", "False"].map((option) => (
                        <Button
                          key={option}
                          variant={
                            answer === option ? "secondary" : "outline"
                          }
                          disabled={Boolean(feedback)}
                          onClick={() => {
                            const isCorrect =
                              (option === "True") === trueOrFalseIsTrue;

                            setAnswer(option);
                            recordAnswer(word, isCorrect);

                            setFeedback(
                              isCorrect
                                ? "Correct! Nicely done."
                                : `Not quite. This statement is ${
                                    trueOrFalseIsTrue ? "true" : "false"
                                  }.`,
                            );
                          }}
                        >
                          {option}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : mode === "Matching" ? (
                  <>
                    <h2 className="text-2xl">
                      Match each word to its translation
                    </h2>

                    <p className="sub mt-2">
                      Select a term on the left, then its translation on the right.
                    </p>

                    <div className="two-columns mt-7">
                      <div className="grid gap-3">
                        {matchingPairs.map((item) => (
                          <Button
                            key={item.id}
                            variant={
                              selected === item.id ? "default" : "outline"
                            }
                            disabled={matches.includes(item.id)}
                            onClick={() => {
                              setSelected(item.id);
                              setFeedback("");
                            }}
                          >
                            {item.term}
                            {matches.includes(item.id) && <Check />}
                          </Button>
                        ))}
                      </div>

                      <div className="grid gap-3">
                        {[...matchingPairs].reverse().map((item) => (
                          <Button
                            key={item.id}
                            variant="outline"
                            disabled={matches.includes(item.id)}
                            onClick={() => handleMatching(item)}
                          >
                            {item.translation}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <p className="small mt-4">
                      Matched: {matches.length} / {matchingPairs.length}
                    </p>
                  </>
                ) : mode === "Review Mistakes" ? (
                  <>
                    <div className="flex items-center gap-2 mb-4">
                      <RefreshCw size={18} />
                      <span className="small">
                        Words you answered incorrectly
                      </span>
                    </div>

                    <h2>{word.term}</h2>

                    <p className="text-muted-foreground">
                      What does this academic term mean?
                    </p>

                    <form
                      className="mt-7"
                      onSubmit={(event) => {
                        event.preventDefault();
                        checkMeaning();
                      }}
                    >
                      <div className="field">
                        <input
                          aria-label="Review translation"
                          placeholder="Write the translation..."
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          required
                        />
                      </div>

                      <Button type="submit" disabled={Boolean(feedback)}>
                        <Check />
                        Check answer
                      </Button>
                    </form>
                  </>
                ) : null}

                {feedback && (
                  <p className="feedback mt-5" role="status">
                    {feedback}
                  </p>
                )}

                {mode === "Review Mistakes" && feedback && (
                  <p className="small mt-3">
                    {mistakes.length} words remaining to review.
                  </p>
                )}

                <p className="small mt-5">
                  From lecture: {word.lectureTitle}
                </p>
              </section>

              <div className="flex items-center justify-between max-w-170 mx-auto">
                <Button
                  variant="outline"
                  onClick={() => next(-1)}
                  disabled={mode === "Review Mistakes"}
                >
                  <ArrowLeft />
                  Previous
                </Button>

                <Button
                  variant="ghost"
                  onClick={() => {
                    resetQuestion();
                  }}
                >
                  <RotateCcw />
                  Start again
                </Button>

                <Button
                  onClick={() => {
                    if (mode === "Review Mistakes") {
                      resetQuestion();
                    } else {
                      next(1);
                    }
                  }}
                >
                  {mode === "Review Mistakes" ? "Next mistake" : "Next word"}
                  <ArrowRight />
                </Button>
              </div>
            </>
          ) : null}

          <p className="small text-center mt-6">
            Practice set · Your saved academic vocabulary
          </p>
        </>
      )}
    </Shell>
  );
}

