export type RecordState = { id: string; version: number; label: string };

export function nextRecord(
  id: string,
  label: string,
  previous?: RecordState,
): RecordState {
  const normalized = label.trim();
  if (!normalized || normalized.length > 120) {
    throw new RangeError('Nhãn cần từ 1 đến 120 ký tự.');
  }
  return { id, label: normalized, version: (previous?.version ?? 0) + 1 };
}
