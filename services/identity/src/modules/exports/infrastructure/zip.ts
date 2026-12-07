import { Zip, ZipPassThrough } from 'fflate';

export async function* zipParts(
  entries: readonly string[],
  open: (entry: string) => AsyncIterable<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  const output: Uint8Array[] = [];
  let size = 0;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    size += chunk.length;
    // ZIP cổ điển dùng offset 32 bit.
    if (size >= 0xffffffff)
      throw new Error('Bản xuất vượt giới hạn định dạng ZIP.');
    output.push(chunk);
  });
  for (const name of entries) {
    const entry = new ZipPassThrough(`${name}.json`);
    zip.add(entry);
    for await (const chunk of open(name)) {
      entry.push(chunk);
      yield* output.splice(0);
    }
    entry.push(new Uint8Array(), true);
    yield* output.splice(0);
  }
  zip.end();
  yield* output;
}
