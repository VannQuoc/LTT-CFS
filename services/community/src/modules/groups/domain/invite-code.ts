export const inviteAlphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
const length = 12;
// Giữ ngưỡng là bội số của kích thước bảng chữ cái để mọi ký tự có cùng xác suất.
const cutoff = 255 - (255 % inviteAlphabet.length);

export function generateInviteCode(random: (size: number) => Uint8Array) {
  let code = '';
  while (code.length < length) {
    for (const byte of random(length - code.length)) {
      if (byte >= cutoff) continue;
      code += inviteAlphabet[byte % inviteAlphabet.length];
    }
  }
  return code;
}

export function isInviteCode(code: string) {
  return (
    code.length === length &&
    [...code].every((character) => inviteAlphabet.includes(character))
  );
}
