import { clamp } from "./math";

/** Read a JSON response while reporting byte download progress when Content-Length is available. */
export async function readJsonWithProgress<T>(response: Response, onProgress: (fraction: number) => void): Promise<T> {
  const total = Number(response.headers.get("content-length") ?? 0);
  if (!total || !response.body) {
    const parsed = await response.json() as T;
    onProgress(1);
    return parsed;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastReported = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const fraction = clamp(loaded / total, 0, 1);
      if (fraction - lastReported >= 0.05 || fraction >= 1) {
        lastReported = fraction;
        onProgress(fraction);
      }
    }
  }
  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress(1);
  return JSON.parse(new TextDecoder().decode(combined)) as T;
}
