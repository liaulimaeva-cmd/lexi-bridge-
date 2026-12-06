import { vocabulary } from "./sample-data";
export const nativeLanguageOptions = [
  { value: "English", label: "English" },
  { value: "Korean", label: "Korean (한국어)" },
  { value: "Mongolian", label: "Mongolian (Монгол хэл)" },
  { value: "Russian", label: "Russian (Русский)" },
  { value: "Chinese", label: "Chinese (中文)" },
  { value: "Vietnamese", label: "Vietnamese (Tiếng Việt)" },
  { value: "Japanese", label: "Japanese (日本語)" },
] as const;
export type NativeLanguage = (typeof nativeLanguageOptions)[number]["value"];
export const lectureLanguages = ["English", "Korean"] as const;
export function isNativeLanguage(value: string): value is NativeLanguage {
  return nativeLanguageOptions.some((option) => option.value === value);
}
export const mongolianTerminology: Record<
  string,
  { translation: string; definition: string; explanation: string }
> = {
  "Opportunity cost": {
    translation: "Алдагдсан боломжийн өртөг",
    definition: "Сонголт хийхдээ татгалзсан дараагийн хамгийн сайн хувилбарын үнэ цэнэ.",
    explanation:
      "Их сургуульд суралцахаар сонговол тэр хугацаанд ажиллаж олж болох байсан орлого нь алдагдсан боломжийн өртөгт багтана.",
  },
  Elasticity: {
    translation: "Мэдрэмж",
    definition:
      "Нэг хувьсагч өөрчлөгдөхөд нөгөө хувьсагч хэр зэрэг өөрчлөгдөхийг илэрхийлсэн хэмжүүр.",
    explanation: "Үнийн мэдрэмж нь үнэ өсөхөд эрэлт хэр зэрэг өөрчлөгдөхийг хэмжинэ.",
  },
  "Cognitive bias": {
    translation: "Танин мэдэхүйн өрөөсгөл хандлага",
    definition: "Мэдээллийг үнэлэхдээ оновчтой дүгнэлтээс системтэйгээр хазайх хандлага.",
    explanation:
      "Өөрийн итгэл үнэмшлийг дэмжсэн мэдээллийг илүүд үзэх нь танин мэдэхүйн өрөөсгөл хандлагын нэг жишээ юм.",
  },
  "Working memory": {
    translation: "Ажлын ой санамж",
    definition: "Мэдээллийг шууд ашиглахын тулд түр хадгалж, боловсруулах ой санамжийн тогтолцоо.",
    explanation: "Тэмдэглэл хөтлөх нь ажлын ой санамжийн ачааллыг багасгадаг.",
  },
  "Organizational culture": {
    translation: "Байгууллагын соёл",
    definition: "Байгууллагын гишүүдийн хуваалцдаг үнэт зүйлс, зан үйлийн хэв маяг.",
    explanation: "Хамтын ажиллагааг дэмждэг байгууллагын соёл нь багаар ажиллахад тустай.",
  },
  Scarcity: {
    translation: "Хомсдол",
    definition: "Хязгаарлагдмал нөөц ба хязгааргүй хэрэгцээний хоорондох зөрүү.",
    explanation: "Нөөц хомс учраас хүмүүс түүнийгээ хэрхэн ашиглахаа сонгох шаардлагатай болдог.",
  },
};
export function studySupport(word: (typeof vocabulary)[number], language: NativeLanguage) {
  const mongolian = language === "Mongolian" ? mongolianTerminology[word.term] : undefined;
  return {
    translation: mongolian?.translation ?? (language === "English" ? word.term : word.translation),
    definition: mongolian?.definition ?? word.definition,
    explanation: mongolian?.explanation ?? word.example,
    translationLanguage: mongolian ? "Mongolian" : language === "English" ? "English" : "Korean",
    definitionLanguage: mongolian ? "Mongolian" : "English",
  };
}
