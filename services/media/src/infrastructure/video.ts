import { createHash } from 'node:crypto';
import type { SettingValue, storyVideoOptions } from '@ltt/contracts';
import type { z } from 'zod';
import { RejectedImage } from './images.js';

export type VideoLimits = SettingValue<'media.worker.videoValidation'> &
  Omit<z.infer<typeof storyVideoOptions>, 'enabled'>;
type Box = { type: string; data: Buffer };
const boxHeader = 8;
const wideHeader = 16;
const bitsPerByte = 8;
const kilo = 1000;
const kibi = 1024;

function requireMp4(value: unknown): asserts value {
  if (!value) throw new RejectedImage('Video MP4 không hợp lệ.');
}

function boxExtent(header: Buffer, remaining: number) {
  const narrow = header.readUInt32BE();
  const length =
    narrow === 1 ? Number(header.readBigUInt64BE(boxHeader)) : narrow;
  const prefix = narrow === 1 ? wideHeader : boxHeader;
  requireMp4(
    Number.isSafeInteger(length) && length >= prefix && length <= remaining,
  );
  return { length, prefix, type: header.toString('latin1', 4, boxHeader) };
}

function walk(limits: VideoLimits) {
  let count = 0;
  function visit(depth: number) {
    requireMp4(++count <= limits.maxBoxes && depth <= limits.maxDepth);
  }
  function children(data: Buffer, depth: number, allowed: readonly string[]) {
    const result: Box[] = [];
    for (let start = 0; start < data.length;) {
      visit(depth);
      const box = boxExtent(data.subarray(start), data.length - start);
      requireMp4(allowed.includes(box.type));
      result.push({
        type: box.type,
        data: data.subarray(start + box.prefix, start + box.length),
      });
      start += box.length;
    }
    return result;
  }
  return { visit, children };
}

function one(boxes: Box[], type: string) {
  const matches = boxes.filter((box) => box.type === type);
  requireMp4(matches.length === 1);
  return matches[0]!.data;
}

function clock(data: Buffer) {
  requireMp4(data[0] === 0 || data[0] === 1);
  const wide = data[0] === 1;
  const scale = data.readUInt32BE(wide ? 20 : 12);
  const ticks = wide ? Number(data.readBigUInt64BE(24)) : data.readUInt32BE(16);
  requireMp4(scale > 0 && Number.isSafeInteger(ticks) && ticks > 0);
  return { scale, seconds: ticks / scale };
}

// ES_Descriptor chứa DecoderConfigDescriptor MPEG-4 Audio và AudioSpecificConfig AAC-LC.
function validateAac(data: Buffer) {
  function descriptor(start: number, end: number, tag: number) {
    requireMp4(start < end && data[start++] === tag);
    let length = 0;
    for (let index = 0; index < 4; index++) {
      requireMp4(start < end);
      const byte = data[start++]!;
      length = length * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) {
        requireMp4(start + length <= end);
        return { start, end: start + length };
      }
    }
    throw new RejectedImage('Mô tả AAC bị hỏng.');
  }
  const es = descriptor(4, data.length, 3);
  requireMp4(
    es.end === data.length && es.start + 3 < es.end && data[es.start + 2] === 0,
  );
  const codec = descriptor(es.start + 3, es.end, 4);
  requireMp4(codec.start + 13 < codec.end && data[codec.start] === 0x40);
  const audio = descriptor(codec.start + 13, codec.end, 5);
  requireMp4(
    audio.end === codec.end &&
      audio.end - audio.start >= 2 &&
      data[audio.start]! >> 3 === 2,
  );
  const sl = descriptor(codec.end, es.end, 6);
  requireMp4(
    sl.end === es.end && sl.end - sl.start === 1 && data[sl.start] === 2,
  );
}

function avcDimensions(codec: Buffer) {
  requireMp4(codec.length >= 7 && codec[0] === 1 && (codec[5]! & 31) === 1);
  const length = codec.readUInt16BE(6);
  requireMp4(
    length >= 5 && codec.length > 8 + length && (codec[8]! & 31) === 7,
  );
  const pps = 8 + length + 1;
  requireMp4(codec[pps - 1] === 1 && pps + 2 < codec.length);
  const ppsLength = codec.readUInt16BE(pps);
  requireMp4(
    ppsLength > 0 &&
      pps + 2 + ppsLength <= codec.length &&
      (codec[pps + 2]! & 31) === 8,
  );
  const sps = Buffer.alloc(length);
  let size = 0;
  for (let index = 9, zeros = 0; index < 8 + length; index++) {
    const byte = codec[index]!;
    if (zeros === 2 && byte === 3) {
      zeros = 0;
      continue;
    }
    sps[size++] = byte;
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  let position = 0;
  const read = (count: number) => {
    requireMp4(position + count <= size * 8);
    let value = 0;
    for (let index = 0; index < count; index++, position++)
      value = value * 2 + ((sps[position >> 3]! >> (7 - (position & 7))) & 1);
    return value;
  };
  const golomb = () => {
    let zeros = 0;
    while (read(1) === 0) requireMp4(++zeros <= 31);
    return 2 ** zeros + read(zeros) - 1;
  };
  const profile = read(8);
  read(16);
  golomb(); // seq_parameter_set_id
  if ([100, 110, 122, 244].includes(profile)) {
    requireMp4(golomb() === 1 && golomb() === 0 && golomb() === 0);
    read(1);
    requireMp4(read(1) === 0);
  } else requireMp4([66, 77, 88].includes(profile));
  golomb(); // log2_max_frame_num_minus4
  const order = golomb();
  requireMp4(order === 0 || order === 2);
  if (order === 0) golomb();
  golomb(); // max_num_ref_frames
  read(1);
  const width = (golomb() + 1) * 16,
    height = (golomb() + 1) * 16;
  requireMp4(read(1) === 1); // progressive
  read(1);
  const crop = read(1)
    ? { x: (golomb() + golomb()) * 2, y: (golomb() + golomb()) * 2 }
    : { x: 0, y: 0 };
  return { width: width - crop.x, height: height - crop.y };
}

function samples(table: Box[], scale: number, maxSeconds: number) {
  const timing = one(table, 'stts');
  requireMp4(timing.length === 8 + timing.readUInt32BE(4) * 8);
  let frames = 0,
    ticks = 0;
  for (let offset = 8; offset < timing.length; offset += 8) {
    const count = timing.readUInt32BE(offset),
      delta = timing.readUInt32BE(offset + 4);
    requireMp4(count > 0 && delta > 0);
    frames += count;
    ticks += count * delta;
    requireMp4(Number.isSafeInteger(ticks) && ticks / scale <= maxSeconds);
  }
  const sizes = one(table, 'stsz');
  const fixed = sizes.readUInt32BE(4);
  requireMp4(
    frames > 0 &&
      sizes.readUInt32BE(8) === frames &&
      sizes.length === (fixed ? 12 : 12 + frames * 4),
  );
  let bytes = fixed * frames;
  if (!fixed) {
    for (let offset = 12; offset < sizes.length; offset += 4)
      bytes += sizes.readUInt32BE(offset);
  }
  requireMp4(bytes > 0 && Number.isSafeInteger(bytes));
  return { frames, seconds: ticks / scale, bytes };
}

function movie(
  data: Buffer,
  limits: VideoLimits,
  scanner: ReturnType<typeof walk>,
) {
  const { children } = scanner;
  requireMp4(
    !/(?:com\.apple\.quicktime|\bgps[a-z_][\w.]*\b|iso6709|exif|xmp|©xyz)/iu.test(
      data.toString('latin1'),
    ),
  );
  const boxes = children(data, 2, ['mvhd', 'trak']);
  const { seconds, scale } = clock(one(boxes, 'mvhd'));
  requireMp4(seconds <= limits.maxSeconds);
  let picture: { width: number; height: number } | undefined;
  let audio = false;
  let sampledSeconds = 0,
    sampleBytes = 0;
  for (const track of boxes.filter((box) => box.type === 'trak')) {
    const trak = children(track.data, 3, ['tkhd', 'mdia', 'edts']);
    const tkhd = one(trak, 'tkhd');
    requireMp4(tkhd.length === (tkhd[0] === 1 ? 96 : 84));
    requireMp4(tkhd[0] === 0 || tkhd[0] === 1);
    const trackTicks =
      tkhd[0] === 1 ? Number(tkhd.readBigUInt64BE(28)) : tkhd.readUInt32BE(20);
    requireMp4(
      Number.isSafeInteger(trackTicks) &&
        trackTicks > 0 &&
        trackTicks / scale <= limits.maxSeconds,
    );
    for (const edit of trak.filter((box) => box.type === 'edts')) {
      const elst = one(children(edit.data, 4, ['elst']), 'elst');
      requireMp4(elst[0] === 0 || elst[0] === 1);
      requireMp4(
        elst.length === 8 + elst.readUInt32BE(4) * (elst[0] === 1 ? 20 : 12),
      );
    }
    const mdia = children(one(trak, 'mdia'), 4, ['mdhd', 'hdlr', 'minf']);
    const clockInfo = clock(one(mdia, 'mdhd'));
    requireMp4(clockInfo.seconds <= limits.maxSeconds);
    const hdlr = one(mdia, 'hdlr');
    const handler = hdlr.toString('ascii', 8, 12);
    requireMp4(handler === 'vide' || handler === 'soun');
    requireMp4(
      hdlr.length >= 24 &&
        ['', 'VideoHandler', 'SoundHandler'].includes(
          hdlr.toString('utf8', 24).replace(/\0$/u, ''),
        ),
    );
    const minf = children(one(mdia, 'minf'), 5, [
      'vmhd',
      'smhd',
      'dinf',
      'stbl',
    ]);
    requireMp4(
      one(minf, handler === 'vide' ? 'vmhd' : 'smhd').length ===
        (handler === 'vide' ? 12 : 8),
    );
    const dref = one(children(one(minf, 'dinf'), 6, ['dref']), 'dref');
    requireMp4(dref.readUInt32BE(4) === 1);
    const source = one(children(dref.subarray(8), 7, ['url ']), 'url ');
    requireMp4(source.length === 4 && source.readUInt32BE() === 1);
    const table = children(one(minf, 'stbl'), 6, [
      'stsd',
      'stts',
      'stss',
      'ctts',
      'stsc',
      'stsz',
      'stco',
      'co64',
      'sbgp',
      'sgpd',
    ]);
    const descriptions = one(table, 'stsd');
    const timing = samples(table, clockInfo.scale, limits.maxSeconds);
    sampledSeconds = Math.max(sampledSeconds, timing.seconds);
    sampleBytes += timing.bytes;
    requireMp4(descriptions.readUInt32BE(4) === 1);
    const entries = children(descriptions.subarray(8), 7, [
      handler === 'vide' ? 'avc1' : 'mp4a',
    ]);
    requireMp4(entries.length === 1 && entries[0]!.data.readUInt16BE(6) === 1);
    const sample = entries[0]!.data;
    if (handler === 'soun') {
      requireMp4(!audio && sample.readUInt16BE(8) === 0);
      audio = true;
      validateAac(
        one(children(sample.subarray(28), 8, ['esds', 'btrt']), 'esds'),
      );
      continue;
    }
    requireMp4(!picture && sample.length >= 78);
    const width = sample.readUInt16BE(24),
      height = sample.readUInt16BE(26);
    requireMp4(
      width > 0 && height > 0 && Math.max(width, height) <= limits.maxLongEdge,
    );
    requireMp4(
      tkhd.readUInt32BE(tkhd.length - 8) / 65536 === width &&
        tkhd.readUInt32BE(tkhd.length - 4) / 65536 === height,
    );
    const labelLength = sample[42]!;
    requireMp4(
      labelLength <= 31 &&
        ['', 'AVC Coding', 'H.264'].includes(
          sample.toString('ascii', 43, 43 + labelLength),
        ),
    );
    const codec = one(
      children(sample.subarray(78), 8, [
        'avcC',
        'btrt',
        'pasp',
        'colr',
        'clap',
      ]),
      'avcC',
    );
    const coded = avcDimensions(codec);
    requireMp4(coded.width === width && coded.height === height);
    requireMp4(timing.frames / timing.seconds <= limits.maxFps);
    picture = { width, height };
  }
  requireMp4(picture);
  return {
    ...picture,
    seconds: Math.min(seconds, sampledSeconds),
    sampleBytes,
  };
}

export async function validateMp4(
  source: AsyncIterable<Uint8Array>,
  size: number,
  limits: VideoLimits,
  signal?: AbortSignal,
) {
  requireMp4(Number.isSafeInteger(size) && size > 0 && size <= limits.maxBytes);
  const scanner = walk(limits);
  const hash = createHash('sha256');
  const iterator = source[Symbol.asyncIterator]();
  let pending: Uint8Array = Buffer.alloc(0),
    received = 0;
  async function take(length: number, mode: 'read' | 'skip' | 'zero') {
    const result = mode === 'read' ? Buffer.alloc(length) : Buffer.alloc(0);
    for (let offset = 0; offset < length;) {
      signal?.throwIfAborted();
      if (!pending.length) {
        const next = await iterator.next();
        requireMp4(!next.done);
        pending = next.value;
        received += pending.length;
        requireMp4(received <= size);
        hash.update(pending);
      }
      const chunk = pending.subarray(0, length - offset);
      if (mode === 'read') result.set(chunk, offset);
      if (mode === 'zero') requireMp4(!chunk.some(Boolean));
      offset += chunk.length;
      pending = pending.subarray(chunk.length);
    }
    return result;
  }
  let hasBrand = false,
    mediaBytes = 0,
    info: ReturnType<typeof movie> | undefined;
  try {
    for (let offset = 0; offset < size;) {
      scanner.visit(1);
      requireMp4(size - offset >= boxHeader);
      let header = await take(boxHeader, 'read');
      if (header.readUInt32BE() === 1) {
        requireMp4(size - offset >= wideHeader);
        header = Buffer.concat([header, await take(boxHeader, 'read')]);
      }
      const { type, length, prefix } = boxExtent(header, size - offset);
      requireMp4(hasBrand || type === 'ftyp');
      const bytes = length - prefix;
      switch (type) {
        case 'ftyp': {
          requireMp4(
            !hasBrand &&
              bytes >= 8 &&
              bytes % 4 === 0 &&
              bytes <= limits.maxMetadataKiB * kibi,
          );
          const brands = await take(bytes, 'read');
          for (let position = 0; position < brands.length; position += 4)
            if (position !== 4)
              requireMp4(
                limits.brands.some(
                  (brand) =>
                    brand === brands.toString('latin1', position, position + 4),
                ),
              );
          hasBrand = true;
          break;
        }
        case 'moov':
          requireMp4(!info && bytes <= limits.maxMetadataKiB * kibi);
          info = movie(await take(bytes, 'read'), limits, scanner);
          break;
        case 'mdat':
          requireMp4(!mediaBytes && bytes > 0);
          mediaBytes = bytes;
          await take(bytes, 'skip');
          break;
        case 'free':
        case 'skip':
        case 'wide':
          await take(bytes, 'zero');
          break;
        default:
          throw new RejectedImage('Video chứa hộp không được hỗ trợ.');
      }
      offset += length;
    }
    requireMp4(
      info &&
        info.sampleBytes === mediaBytes &&
        !pending.length &&
        (await iterator.next()).done,
    );
    requireMp4(
      (size * bitsPerByte) / info.seconds <= limits.maxBitrateKbps * kilo,
    );
    return { width: info.width, height: info.height, hash: hash.digest('hex') };
  } catch (error) {
    if (error instanceof RangeError) throw new RejectedImage('Hộp MP4 bị cắt.');
    throw error;
  } finally {
    await iterator.return?.();
  }
}
