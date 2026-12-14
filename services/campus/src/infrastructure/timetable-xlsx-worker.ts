import { parentPort, workerData } from 'node:worker_threads';
import { crc32, inflateRawSync } from 'node:zlib';
import { readSheet } from 'read-excel-file/node';

const zip = {
  end: 0x06054b50,
  endBytes: 22,
  central: 0x02014b50,
  centralBytes: 46,
  local: 0x04034b50,
  localBytes: 30,
  descriptor: 0x08074b50,
  descriptorBytes: 12,
  deflate: 8,
  allowedFlags: 0x80e,
} as const;

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Tệp Excel không hợp lệ.');
}

// Kiểm tra cả thư mục ZIP và dữ liệu thực trước khi giao tệp cho thư viện.
function inspectWorkbook(
  file: Buffer,
  maxExpanded: number,
  maxEntries: number,
  maxRows: number,
) {
  const u16 = (position: number) => file.readUInt16LE(position);
  const u32 = (position: number) => file.readUInt32LE(position);
  const end = file.length - zip.endBytes;
  check(end >= 0 && u32(end) === zip.end && u16(end + 20) === 0);
  const entries = u16(end + 10),
    directory = u32(end + 16);
  check(u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 8) === entries);
  check(
    entries > 0 && entries <= maxEntries && directory + u32(end + 12) === end,
  );

  const names = new Set<string>();
  const parts: { start: number; end: number }[] = [];
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  let offset = directory,
    total = 0,
    sheets = 0;
  for (let entry = 0; entry < entries; entry++) {
    check(offset + zip.centralBytes <= end && u32(offset) === zip.central);
    const flags = u16(offset + 8),
      method = u16(offset + 10);
    const crc = u32(offset + 16),
      size = u32(offset + 20),
      expanded = u32(offset + 24);
    const length = u16(offset + 28),
      extra = u16(offset + 30);
    const start = u32(offset + 42),
      nameStart = offset + zip.centralBytes;
    const next = nameStart + length + extra + u16(offset + 32);
    check(
      !(flags & ~zip.allowedFlags) && (method === 0 || method === zip.deflate),
    );
    check(
      u16(offset + 34) === 0 &&
        next <= end &&
        start + zip.localBytes <= directory,
    );
    const nameBytes = file.subarray(nameStart, nameStart + length);
    const name = utf8.decode(nameBytes);
    check(
      /^(?:\[Content_Types\]\.xml|_rels\/\.rels|(?:[\w.-]+\/)*[\w.-]+\.(?:xml|rels))$/u.test(
        name,
      ),
    );
    check(!name.split('/').some((part) => part === '.' || part === '..'));
    check(
      !/externalLinks|vbaProject|connections\.xml|queryTables|embeddings/iu.test(
        name,
      ),
    );
    check(!names.has(name.toLowerCase()));
    names.add(name.toLowerCase());
    check(
      u32(start) === zip.local &&
        u16(start + 6) === flags &&
        u16(start + 8) === method,
    );
    check(u16(start + 26) === length);
    const localName = start + zip.localBytes,
      localExtra = u16(start + 28);
    const data = localName + length + localExtra;
    check(
      data + size <= directory &&
        nameBytes.equals(file.subarray(localName, localName + length)),
    );
    // Chỉ nhận extra field timestamp, không nhận tên thay thế hoặc ZIP64.
    for (const [from, until] of [
      [nameStart + length, nameStart + length + extra],
      [localName + length, data],
    ] as const)
      for (let field = from; field < until;) {
        check(field + 4 <= until && [0x000a, 0x5455].includes(u16(field)));
        field += 4 + u16(field + 2);
        check(field <= until);
      }

    let partEnd = data + size;
    if (flags & 8) {
      if (partEnd + 4 <= directory && u32(partEnd) === zip.descriptor)
        partEnd += 4;
      check(partEnd + zip.descriptorBytes <= directory);
      check(
        u32(partEnd) === crc &&
          u32(partEnd + 4) === size &&
          u32(partEnd + 8) === expanded,
      );
      partEnd += zip.descriptorBytes;
    } else {
      check(
        u32(start + 14) === crc &&
          u32(start + 18) === size &&
          u32(start + 22) === expanded,
      );
    }
    parts.push({ start, end: partEnd });
    total += expanded;
    check(expanded > 0 && total <= maxExpanded);
    const compressed = file.subarray(data, data + size);
    const content =
      method === 0
        ? compressed
        : inflateRawSync(compressed, { maxOutputLength: expanded });
    check(content.length === expanded && crc32(content) === crc);
    const xml = utf8.decode(content);
    check(
      !/\u0000|<!\s*(?:doctype|entity)\b|<(?:[\w.-]+:)?(?:f|formula\w*|\w+Formula|definedName|externalReference|hyperlink)\b/iu.test(
        xml,
      ),
    );
    if (name.endsWith('.rels')) {
      check(!/&|\bTargetMode\s*=\s*['"]\s*(?!Internal['"])/iu.test(xml));
      check(!/\bTarget\s*=\s*['"]\s*(?:[\w+.-]+:|\/\/|\\)/iu.test(xml));
    }
    if (/^xl\/worksheets\/[^/]+\.xml$/iu.test(name)) {
      sheets++;
      for (const [, tag, attrs] of xml.matchAll(
        /<(?:[\w.-]+:)?(c|row)(?=[\s/>])([^>]*)>/gu,
      )) {
        const reference = /(?:^|\s)r\s*=\s*(['"])([A-F]?)([1-9]\d*)\1/u.exec(
          attrs ?? '',
        );
        check(
          reference &&
            Boolean(reference[2]) === (tag === 'c') &&
            Number(reference[3]) <= maxRows + 1,
        );
      }
    }
    offset = next;
  }
  check(sheets === 1 && offset === end && names.has('xl/workbook.xml'));
  let expected = 0;
  for (const part of parts.sort((a, b) => a.start - b.start)) {
    check(part.start === expected);
    expected = part.end;
  }
  check(expected === directory);
}

const { xlsx, maxExpanded, maxEntries, maxRows, maxColumns, maxCellLength } =
  workerData as {
    xlsx: Uint8Array;
    maxExpanded: number;
    maxEntries: number;
    maxRows: number;
    maxColumns: number;
    maxCellLength: number;
  };
try {
  const file = Buffer.from(xlsx);
  inspectWorkbook(file, maxExpanded, maxEntries, maxRows);
  const rows = await readSheet(file);
  check(
    rows.length <= maxRows + 1 &&
      rows.every(
        (row) =>
          row.length <= maxColumns &&
          row.every(
            (cell) => typeof cell !== 'string' || cell.length <= maxCellLength,
          ),
      ),
  );
  parentPort?.postMessage(rows);
} catch {
  parentPort?.postMessage(null);
}
