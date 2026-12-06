import { supabase } from "@/integrations/supabase/client";

export async function uploadPresentationBytes(path: string, file: File, mimeType: string, onProgress: (percent: number) => void) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error("Please sign in again before uploading.");
  const url = import.meta.env['VITE_SUPABASE_URL'];
  const key = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error("Your storage connection is not configured.");
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${url}/storage/v1/object/lecture-presentations/${path.split("/").map(encodeURIComponent).join("/")}`);
    request.setRequestHeader("Authorization", `Bearer ${data.session?.access_token ?? ""}`);
    request.setRequestHeader("apikey", key);
    request.setRequestHeader("Content-Type", mimeType);
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    request.onerror = () => reject(new Error("Upload connection failed. Please try again."));
    request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`File upload failed (${request.status}). Check your storage permissions and try again.`));
    request.send(file);
  });
}