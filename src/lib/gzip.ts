// Unpacks the gzipped copies the records publish. GitHub serves a `.gz` file as it is, without a
// Content-Encoding the browser would undo by itself, so the page unpacks it.

/** Bytes as the page reads and keeps them, over an ArrayBuffer of their own. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** Whether this browser can unpack gzip; where it cannot, the plain files are read instead. */
export function canGunzip(): boolean {
  return typeof DecompressionStream === "function";
}

/** Every chunk of a stream, end to end. */
export async function readAll(stream: ReadableStream<Bytes>, onChunk?: (loaded: number) => void): Promise<Bytes> {
  const chunks: Bytes[] = [];
  let length = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.byteLength;
    onChunk?.(length);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** The bytes a gzipped file unpacks to, failing on anything that is not gzip. */
export function gunzip(bytes: Bytes): Promise<Bytes> {
  const packed = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return readAll(packed.pipeThrough(new DecompressionStream("gzip")));
}
