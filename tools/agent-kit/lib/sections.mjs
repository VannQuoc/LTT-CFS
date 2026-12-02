// Tách file markdown thành phần mở đầu + các mục "## ..." (khoá = dòng tiêu đề hoặc phần định danh của nó),
// và gộp ba chiều theo mục. Dùng cho docs/ai/WORKLOG.md và docs/ai/ACTIVE_TASK.md.

/**
 * @param {string} text
 * @param {(heading: string) => string} keyOf lấy khoá từ dòng tiêu đề (không gồm "## ")
 */
export function splitSections(text, keyOf = (h) => h) {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  const preamble = [];
  const sections = [];
  let cur = null;
  let inFence = false;
  for (const line of lines) {
    if (/^(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && line.startsWith('## ')) {
      cur = { heading: line.slice(3).trim(), key: keyOf(line.slice(3).trim()), lines: [line] };
      sections.push(cur);
    } else if (cur) {
      cur.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  const norm = (arr) => {
    const a = [...arr];
    while (a.length && a.at(-1).trim() === '') a.pop();
    return a.join('\n');
  };
  return {
    preamble: norm(preamble),
    sections: sections.map((s) => ({ heading: s.heading, key: s.key, text: norm(s.lines) })),
  };
}

export function joinSections({ preamble, sections }) {
  const parts = [preamble, ...sections.map((s) => s.text)].filter((p) => p !== '');
  return `${parts.join('\n\n')}\n`;
}

export function hasConflictMarkers(text) {
  return /^(<{7}|={7}|>{7})( |$)/m.test(text);
}

/**
 * Gộp ba chiều theo mục. Trả về { merged, conflicts }.
 * @param {{base:string, ours:string, theirs:string}} v
 * @param {object} opt
 * @param {(h:string)=>string} opt.keyOf
 * @param {(a:{text:string}, b:{text:string}) => {text:string}|null} opt.resolveBoth khi cả hai bên cùng sửa một mục khác nhau
 * @param {(sections: {key:string,text:string,heading:string}[]) => {key:string,text:string,heading:string}[]} opt.order sắp xếp kết quả
 */
export function mergeSections({ base, ours, theirs }, { keyOf, resolveBoth, order }) {
  const B = splitSections(base, keyOf);
  const O = splitSections(ours, keyOf);
  const T = splitSections(theirs, keyOf);
  const conflicts = [];
  const pick3 = (b, o, t, label) => {
    if (o === t) return o;
    if (o === b) return t;
    if (t === b) return o;
    return { conflict: label };
  };
  let preamble = pick3(B.preamble, O.preamble, T.preamble, 'phần mở đầu');
  if (typeof preamble !== 'string') {
    conflicts.push('Hai bên cùng sửa phần mở đầu khác nhau.');
    preamble = O.preamble;
  }
  const map = (s) => new Map(s.sections.map((x) => [x.key, x]));
  const bm = map(B);
  const om = map(O);
  const tm = map(T);
  for (const [label, side, m] of [['ours', O, om], ['theirs', T, tm], ['base', B, bm]]) {
    if (m.size !== side.sections.length) conflicts.push(`Có hai mục trùng khoá ở phía ${label}.`);
  }
  const keys = new Set([...om.keys(), ...tm.keys(), ...bm.keys()]);
  const out = [];
  for (const key of keys) {
    const b = bm.get(key)?.text ?? null;
    const o = om.get(key)?.text ?? null;
    const t = tm.get(key)?.text ?? null;
    const r = pick3(b, o, t, key);
    if (r === null) continue; // bị xoá
    if (typeof r === 'string') {
      out.push(o === r ? om.get(key) : tm.get(key));
      continue;
    }
    // cả hai bên cùng đổi (hoặc một bên xoá, một bên sửa)
    if (o === null || t === null) {
      out.push(o === null ? tm.get(key) : om.get(key)); // giữ bản còn sửa, không mất thông tin
      continue;
    }
    const chosen = resolveBoth(om.get(key), tm.get(key));
    if (!chosen) {
      conflicts.push(`Hai bên cùng sửa mục "${key}" khác nhau.`);
      out.push(om.get(key));
    } else {
      out.push(chosen);
    }
  }
  return { merged: joinSections({ preamble, sections: order(out) }), conflicts };
}
