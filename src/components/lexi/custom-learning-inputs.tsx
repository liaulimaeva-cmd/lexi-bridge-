import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExampleImage } from "@/lib/learning-tools";

export function CustomLearningInputs({ images, onImagesChange, includeVisuals, onVisualsChange, disabled = false }: {
  images: ExampleImage[]; onImagesChange: (images: ExampleImage[]) => void;
  includeVisuals: boolean; onVisualsChange: (enabled: boolean) => void; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  async function addImages(files: File[]) {
    setError(""); setReading(true);
    try {
      if (files.length + images.length > 3) throw new Error("Choose up to three example images.");
      const added: ExampleImage[] = [];
      for (const file of files) {
        if (file.type !== "image/jpeg" && file.type !== "image/png" && file.type !== "image/webp") throw new Error(`${file.name}: choose a JPG, PNG or WebP image.`);
        if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error(`${file.name}: image must be between 1 byte and 5 MB.`);
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === "string" ? resolve(reader.result.split(",")[1] ?? "") : reject(new Error("Could not read image."));
          reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
          reader.readAsDataURL(file);
        });
        if (!images.some((image) => image.data === data) && !added.some((image) => image.data === data)) added.push({ name: file.name, mimeType: file.type, data });
      }
      onImagesChange([...images, ...added]);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load examples."); }
    finally { setReading(false); }
  }
  return <div className="custom-learning-inputs space-y-4 mb-5">
    <div className="flex items-center justify-between gap-3"><label className="font-semibold text-sm">Example questions</label><Button variant="outline" size="sm" disabled={disabled || reading || images.length >= 3} onClick={() => input.current?.click()}><ImagePlus size={16} />{reading ? "Reading…" : "Add images"}</Button></div>
    <input ref={input} type="file" className="hidden" aria-label="Upload example questions" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void addImages(files); }} />
    {images.length > 0 && <div className="example-image-grid">{images.map((image, i) => <div key={i} className="example-image-item"><img src={`data:${image.mimeType};base64,${image.data}`} alt={`Example: ${image.name}`} /><div className="flex items-center gap-2"><span className="small break-all flex-1">{image.name}</span><Button variant="ghost" size="icon" disabled={disabled} aria-label={`Remove ${image.name}`} onClick={() => onImagesChange(images.filter((_, index) => index !== i))}><Trash2 size={16} /></Button></div></div>)}</div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={includeVisuals} disabled={disabled} onChange={(e) => onVisualsChange(e.target.checked)} />Include visual questions</label>
  </div>;
}