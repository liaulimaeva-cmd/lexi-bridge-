
import { useEffect, useState } from "react";
import {
  Search,
  Languages,
  Trash2,
  CheckSquare,
  Square,
} from "lucide-react";
import { Shell } from "./shell";
import { AskLexiButton } from "./ask-lexi";
import {
  getMyLectures,
  deleteVocabularyTerms,
} from "@/lib/lectures.functions";

type AcademicTerm = {
  term: string;
  translation: string;
  definition: string;
  context: string;
};

type VocabularyItem = AcademicTerm & {
  lectureId: string;
  lectureTitle: string;
  termIndex: number;
};

async function fetchVocabulary(): Promise<VocabularyItem[]> {
  const lectures = await getMyLectures();

  return lectures.flatMap((lecture) => {
    const terms = lecture.academic_terms as unknown as AcademicTerm[];

    if (!Array.isArray(terms)) {
      return [];
    }

    return terms.flatMap((item, termIndex) => {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.term !== "string" ||
        typeof item.translation !== "string" ||
        typeof item.definition !== "string" ||
        typeof item.context !== "string"
      ) {
        return [];
      }

      return [
        {
          ...item,
          lectureId: lecture.id,
          lectureTitle: lecture.title,
          termIndex,
        },
      ];
    });
  });
}

export function Vocabulary() {
  const [search, setSearch] = useState("");
  const [words, setWords] = useState<VocabularyItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    new Set(),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  useEffect(() => {
    const loadVocabulary = async () => {
      try {
        setIsLoading(true);
        setLoadError("");

        const savedTerms = await fetchVocabulary();
        setWords(savedTerms);
      } catch (error) {
        console.error("Load vocabulary error:", error);
        setLoadError("Could not load your vocabulary. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    void loadVocabulary();
  }, []);

  const filteredWords = words.filter((word) =>
    `${word.term} ${word.translation} ${word.definition} ${word.lectureTitle}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const getWordKey = (word: VocabularyItem) =>
    `${word.lectureId}-${word.termIndex}`;

  const allFilteredSelected =
    filteredWords.length > 0 &&
    filteredWords.every((word) => selectedKeys.has(getWordKey(word)));

  const toggleWord = (word: VocabularyItem) => {
    const key = getWordKey(word);

    setSelectedKeys((previous) => {
      const next = new Set(previous);

      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }

      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedKeys((previous) => {
      const next = new Set(previous);

      if (allFilteredSelected) {
        filteredWords.forEach((word) => {
          next.delete(getWordKey(word));
        });
      } else {
        filteredWords.forEach((word) => {
          next.add(getWordKey(word));
        });
      }

      return next;
    });
  };

  const handleDeleteSelected = async () => {
    const selectedWords = words.filter((word) =>
      selectedKeys.has(getWordKey(word)),
    );

    if (selectedWords.length === 0 || isDeleting) {
      return;
    }

    const confirmed = window.confirm(
      `Delete ${selectedWords.length} selected term(s)? This action cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setIsDeleting(true);
      setActionMessage("");

      const result = await deleteVocabularyTerms({
        data: {
          terms: selectedWords.map((word) => ({
            lectureId: word.lectureId,
            term: word.term,
            translation: word.translation,
            definition: word.definition,
            context: word.context,
          })),
        },
      });

      const updatedWords = await fetchVocabulary();

      setWords(updatedWords);
      setSelectedKeys(new Set());
      setActionMessage(
        `${result.deletedCount} term(s) deleted successfully.`,
      );
    } catch (error) {
      console.error("Delete vocabulary error:", error);
      setActionMessage(
        error instanceof Error
          ? error.message
          : "Could not delete selected terms. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Shell title="My Vocabulary">
      <div className="page-heading">
        <div>
          <h1>My Vocabulary</h1>
          <p className="sub">
            Academic terms collected from your saved lectures.
          </p>
        </div>

        <span className="badge">{words.length} saved terms</span>
      </div>

      <div className="toolbar">
        <div className="search-wrap">
          <Search />
          <input
            className="search-input"
            aria-label="Search vocabulary"
            placeholder="Search terms, translations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <span className="small ml-auto">
          {filteredWords.length} terms
        </span>
      </div>

      {!isLoading && !loadError && filteredWords.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <button
            type="button"
            className="flex items-center gap-2 text-sm"
            onClick={toggleSelectAll}
            disabled={isDeleting}
          >
            {allFilteredSelected ? (
              <CheckSquare size={18} />
            ) : (
              <Square size={18} />
            )}
            {allFilteredSelected ? "Deselect all" : "Select all"}
          </button>

          <button
            type="button"
            className="flex items-center gap-2 text-sm"
            onClick={handleDeleteSelected}
            disabled={selectedKeys.size === 0 || isDeleting}
          >
            <Trash2 size={16} />
            {isDeleting
              ? "Deleting..."
              : `Delete selected (${selectedKeys.size})`}
          </button>
        </div>
      )}

      {actionMessage && (
        <p className="panel text-sm mb-4" role="status">
          {actionMessage}
        </p>
      )}

      {isLoading ? (
        <p className="panel text-center text-muted-foreground">
          Loading your vocabulary...
        </p>
      ) : loadError ? (
        <p className="panel text-center text-muted-foreground">
          {loadError}
        </p>
      ) : filteredWords.length === 0 ? (
        <div className="panel text-center">
          <Languages size={28} className="mx-auto mb-3" />
          <h3 className="font-semibold">
            {words.length === 0
              ? "Your vocabulary is empty"
              : "No terms found"}
          </h3>
          <p className="sub text-sm mt-2">
            {words.length === 0
              ? "Save a lecture with Academic Terms to start building your vocabulary."
              : "Try searching for another word or translation."}
          </p>
        </div>
      ) : (
        <div className="vocabulary-grid">
          {filteredWords.map((word) => {
            const key = getWordKey(word);
            const isSelected = selectedKeys.has(key);

            return (
              <article
                className={`panel vocabulary-card ${
                  isSelected ? "ring-2 ring-primary" : ""
                }`}
                key={key}
              >
                <div className="flex justify-between items-start gap-3">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleWord(word)}
                      disabled={isDeleting}
                      aria-label={`Select ${word.term}`}
                      className="mt-1"
                    />

                    <div>
                      <h3>{word.term}</h3>
                      <span className="text-primary">
                        {word.translation}
                      </span>
                    </div>
                  </label>

                  <span className="icon-box lilac">
                    <Languages size={20} />
                  </span>
                </div>

                <p className="mt-4">{word.definition}</p>

                <AskLexiButton className="mt-3" quote={word.term} context={{ kind: "vocabulary", lecture: word.lectureTitle, topic: word.term, details: [
                  { label: "Term", text: word.term },
                  ...(word.translation ? [{ label: "Translation", text: word.translation }] : []),
                  ...(word.definition ? [{ label: "Definition", text: word.definition }] : []),
                  ...(word.context ? [{ label: "How it was used in the lecture", text: word.context }] : []),
                ] }} />

                <p className="example">
                  In this lecture: {word.context}
                </p>

                <p className="small mt-4">
                  From: {word.lectureTitle}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </Shell>
  );
}
