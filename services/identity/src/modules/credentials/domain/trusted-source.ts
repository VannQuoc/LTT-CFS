const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/u;
const ipv6Characters = /^[0-9a-f:.]+$/iu;

export function canonicalSource(source: string) {
  if (
    ipv4.test(source) &&
    URL.parse(`http://${source}/`)?.hostname === source
  ) {
    return source;
  }
  const address = ipv6Characters.test(source)
    ? URL.parse(`http://[${source}]/`)?.hostname.slice(1, -1)
    : undefined;
  if (!address) throw new Error('Thiếu địa chỉ nguồn đáng tin cậy.');
  if (!address.startsWith('::ffff:')) return address;
  const [highWord, lowWord] = address.slice(7).split(':');
  if (highWord === undefined || lowWord === undefined) return address;
  const high = Number.parseInt(highWord, 16);
  const low = Number.parseInt(lowWord, 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}
