// Bộ đọc frontmatter YAML tối giản, cố ý chặt: chỉ hỗ trợ đúng tập con mà skill dùng chung
// được phép dùng (chuỗi một dòng, chuỗi thường nhiều dòng thụt lề, chuỗi khối `>`/`|`, và một map `metadata` một cấp).
// Gặp cú pháp khác thì báo lỗi thay vì đoán, để skill không phụ thuộc vào trình đọc YAML riêng của từng agent.

const KEY_RE = /^([A-Za-z][A-Za-z0-9_-]*):(?:[ \t]+(.*))?$/;

/**
 * Tách frontmatter khỏi nội dung SKILL.md.
 * @param {string} text nội dung file (đã chuẩn hoá LF)
 * @returns {{ data: Record<string, unknown>, raw: string, body: string, errors: string[] }}
 */
export function parseFrontmatter(text) {
  const errors = [];
  if (!text.startsWith('---\n')) {
    return { data: {}, raw: '', body: text, errors: ['Dòng đầu tiên phải là `---` (frontmatter bắt đầu ngay đầu file).'] };
  }
  const end = text.indexOf('\n---\n', 3);
  const endAtEof = text.endsWith('\n---') ? text.length - 4 : -1;
  const close = end !== -1 ? end : endAtEof;
  if (close === -1) {
    return { data: {}, raw: '', body: text, errors: ['Không tìm thấy dòng `---` đóng frontmatter.'] };
  }
  const raw = text.slice(4, close + 1);
  const body = end !== -1 ? text.slice(end + 5) : '';
  const lines = raw.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const data = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      i += 1;
      continue;
    }
    const m = KEY_RE.exec(line);
    if (!m) {
      errors.push(`Dòng ${i + 2}: không hiểu cú pháp "${line}". Chỉ dùng "khoá: giá trị".`);
      i += 1;
      continue;
    }
    const key = m[1];
    const rest = (m[2] ?? '').trim();
    if (key in data) errors.push(`Khoá "${key}" bị khai báo hai lần.`);
    if (rest === '' && i + 1 < lines.length && /^[ ]{2,}\S/.test(lines[i + 1]) && !KEY_RE.test(lines[i + 1].trim())) {
      // chuỗi thường viết trên nhiều dòng thụt lề (YAML gộp thành một dòng, cách nhau dấu cách)
      const parts = [];
      i += 1;
      while (i < lines.length && /^[ ]{2,}\S/.test(lines[i])) {
        if (/^-(\s|$)/.test(lines[i].trim())) errors.push(`Dòng ${i + 2}: danh sách YAML ("- ...") không được hỗ trợ; viết thành một chuỗi.`);
        parts.push(lines[i].trim());
        i += 1;
      }
      data[key] = parseScalar(parts.join(' '), errors, i + 1);
      continue;
    }
    if (rest === '') {
      // map lồng một cấp (chỉ dùng cho metadata)
      const map = {};
      i += 1;
      while (i < lines.length && /^[ ]{2}\S/.test(lines[i])) {
        const sub = KEY_RE.exec(lines[i].slice(2));
        if (!sub) {
          errors.push(`Dòng ${i + 2}: mục lồng phải có dạng "  khoá: giá trị".`);
        } else {
          map[sub[1]] = parseScalar(sub[2] ?? '', errors, i + 2);
        }
        i += 1;
      }
      data[key] = map;
      continue;
    }
    if (/^[>|][+-]?$/.test(rest)) {
      const folded = rest.startsWith('>');
      const chomp = rest.slice(1);
      const block = [];
      i += 1;
      while (i < lines.length && (lines[i] === '' || /^[ ]{2,}/.test(lines[i]))) {
        block.push(lines[i].replace(/^[ ]{2}/, ''));
        i += 1;
      }
      while (block.length && block.at(-1) === '') block.pop();
      if (chomp === '+') errors.push(`Khoá "${key}": không dùng kiểu giữ dòng trống "${rest}"; dùng ">-" hoặc ">".`);
      const value = folded ? foldLines(block) : block.join('\n');
      // ">-"/"|-": bỏ xuống dòng cuối; ">"/"|": giữ đúng một xuống dòng cuối (YAML "clip").
      data[key] = chomp === '-' ? value : `${value}\n`;
      continue;
    }
    data[key] = parseScalar(rest, errors, i + 2);
    i += 1;
  }
  return { data, raw, body, errors };
}

function foldLines(block) {
  let out = '';
  for (let k = 0; k < block.length; k += 1) {
    const cur = block[k];
    if (k === 0) {
      out = cur;
    } else if (cur === '') {
      out += '\n';
    } else {
      out += out.endsWith('\n') || out === '' ? cur : ` ${cur}`;
    }
  }
  return out;
}

function parseScalar(value, errors, lineNo) {
  const v = value.trim();
  if (v.startsWith('"')) {
    if (!v.endsWith('"') || v.length < 2) {
      errors.push(`Dòng ${lineNo}: chuỗi trong ngoặc kép chưa đóng.`);
      return v;
    }
    try {
      return JSON.parse(v);
    } catch {
      errors.push(`Dòng ${lineNo}: chuỗi trong ngoặc kép không hợp lệ.`);
      return v;
    }
  }
  if (v.startsWith("'")) {
    if (!v.endsWith("'") || v.length < 2) {
      errors.push(`Dòng ${lineNo}: chuỗi trong ngoặc đơn chưa đóng.`);
      return v;
    }
    return v.slice(1, -1).replaceAll("''", "'");
  }
  if (/^[[{&*!%@`]/.test(v)) {
    errors.push(`Dòng ${lineNo}: giá trị bắt đầu bằng ký tự đặc biệt của YAML; hãy đặt trong ngoặc kép.`);
  }
  if (/:\s/.test(v) || /\s#/.test(v)) {
    errors.push(`Dòng ${lineNo}: giá trị có ": " hoặc " #"; hãy đặt trong ngoặc kép để mọi trình đọc YAML hiểu giống nhau.`);
  }
  return v;
}

/** Ghi lại frontmatter từ các cặp khoá/giá trị (chỉ chuỗi và map một cấp), dạng mọi trình YAML đọc giống nhau. */
export function stringifyFrontmatter(data) {
  const out = ['---'];
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && typeof value === 'object') {
      out.push(`${key}:`);
      for (const [k, v] of Object.entries(value)) out.push(`  ${k}: ${scalar(v)}`);
    } else {
      out.push(`${key}: ${scalar(value)}`);
    }
  }
  out.push('---');
  return `${out.join('\n')}\n`;
}

function scalar(v) {
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  if (/^[A-Za-z0-9][A-Za-z0-9 ._/()-]*$/.test(s) && !/:\s|\s#/.test(s)) return s;
  return JSON.stringify(s);
}
