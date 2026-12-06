import { useSyncExternalStore, type ReactNode } from "react";
import { isNativeLanguage, nativeLanguageOptions, type NativeLanguage } from "@/lib/languages";
import { useProfile } from "@/hooks/use-student";

// Choice used before a student is signed in (for example on the Sign Up form).
// Once signed in, the language saved in the student's profile always wins.
let current: NativeLanguage = "Korean";
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function setNativeLanguage(language: NativeLanguage) {
  current = language;
  listeners.forEach((listener) => listener());
}
export function LanguagePreferences({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export function useLanguagePreference() {
  const local = useSyncExternalStore(
    subscribe,
    () => current,
    () => "Korean" as NativeLanguage,
  );
  const { profile } = useProfile();
  const saved = profile?.native_language;
  const nativeLanguage: NativeLanguage = saved && isNativeLanguage(saved) ? saved : local;
  return { nativeLanguage, setNativeLanguage };
}
export function NativeLanguageSelect({
  id,
  label = "Native language",
  value,
  onChange,
}: {
  id: string;
  label?: string;
  value?: NativeLanguage;
  onChange?: (language: NativeLanguage) => void;
}) {
  const { nativeLanguage } = useLanguagePreference();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value ?? nativeLanguage}
        onChange={(e) => {
          if (!isNativeLanguage(e.target.value)) return;
          if (onChange) onChange(e.target.value);
          else setNativeLanguage(e.target.value);
        }}
      >
        {nativeLanguageOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
