export const pmtilesHeaderBytes = 127;
export const pmtilesMime = 'application/vnd.pmtiles';

export function validPmtiles(bytes: Uint8Array, size: number) {
  if (bytes.byteLength !== pmtilesHeaderBytes || !Number.isSafeInteger(size))
    return false;
  const buffer = Buffer.from(bytes);
  if (buffer.toString('ascii', 0, 7) !== 'PMTiles' || buffer[7] !== 3)
    return false;
  const sections = [8, 24, 40, 56].map((offset) => {
    const start = buffer.readBigUInt64LE(offset),
      length = buffer.readBigUInt64LE(offset + 8);
    return { start, length, end: start + length };
  });
  const [root, metadata, , tiles] = sections;
  if (
    !root?.length ||
    !metadata?.length ||
    !tiles?.length ||
    root.end > 16_384n
  )
    return false;
  const present = sections
    .filter(({ length }) => length > 0n)
    .sort((a, b) => (a.start < b.start ? -1 : Number(a.start > b.start)));
  return (
    present.every(
      ({ start, end }, index) =>
        start >= BigInt(pmtilesHeaderBytes) &&
        end <= BigInt(size) &&
        (index === 0 || present[index - 1]!.end <= start),
    ) &&
    buffer[100]! <= buffer[101]! &&
    buffer[101]! <= 31 &&
    buffer[99] === 1
  );
}
