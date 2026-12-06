export function normaliseHandle(value: string) {
  return value.trim().toLowerCase();
}

const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';

export function generateHandle(random: (size: number) => Uint8Array) {
  // Mỗi byte cho 5 bit đồng đều vì 256 chia hết cho 32.
  return 'u' + Array.from(random(10), (byte) => alphabet[byte & 31]).join('');
}
