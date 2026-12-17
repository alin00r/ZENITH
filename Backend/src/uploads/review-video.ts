import { BadRequestException } from '@nestjs/common';

export const REVIEW_VIDEO_MAX_BYTES = 30_000_000;
export const REVIEW_VIDEO_MAX_SECONDS = 120;
export const REVIEW_VIDEO_MAX_DIMENSION = 4096;
const MAX_BOXES = 10000;
const H264_CODECS = new Set(['avc1', 'avc3']);

interface Box { type: string; start: number; end: number }

const invalid = (): BadRequestException =>
  new BadRequestException(`Review video must be an MP4 H264 file up to ${REVIEW_VIDEO_MAX_BYTES / 1_000_000} MB, ${REVIEW_VIDEO_MAX_SECONDS / 60} minutes and ${REVIEW_VIDEO_MAX_DIMENSION} pixels per side`);

/** Parses one level of ISO BMFF boxes; any truncated or overlapping box rejects the file. */
function boxes(data: Buffer, start: number, end: number): Box[] {
  const found: Box[] = [];
  let offset = start;
  while (offset < end) {
    if (offset + 8 > end || found.length >= MAX_BOXES) throw invalid();
    let size = data.readUInt32BE(offset);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) throw invalid();
      const large = data.readBigUInt64BE(offset + 8);
      if (large > BigInt(Number.MAX_SAFE_INTEGER)) throw invalid();
      size = Number(large); header = 16;
    } else if (size === 0) size = end - offset;
    if (size < header || offset + size > end) throw invalid();
    found.push({ type: data.toString('latin1', offset + 4, offset + 8), start: offset + header, end: offset + size });
    offset += size;
  }
  return found;
}
const child = (data: Buffer, parent: Box, type: string): Box | undefined => boxes(data, parent.start, parent.end).find(b => b.type === type);
const children = (data: Buffer, parent: Box, type: string): Box[] => boxes(data, parent.start, parent.end).filter(b => b.type === type);

/** Reads timescale and duration from a version 0 or 1 full box laid out like mvhd/mdhd. */
function timing(data: Buffer, box: Box | undefined): number {
  if (!box || box.end - box.start < 1) return 0;
  const version = data[box.start];
  if (version === 0) {
    if (box.end - box.start < 20) throw invalid();
    const scale = data.readUInt32BE(box.start + 12), duration = data.readUInt32BE(box.start + 16);
    return scale && duration && duration !== 0xffffffff ? duration / scale : 0;
  }
  if (version === 1) {
    if (box.end - box.start < 32) throw invalid();
    const scale = data.readUInt32BE(box.start + 20), duration = data.readBigUInt64BE(box.start + 24);
    return scale && duration && duration !== 0xffffffffffffffffn ? Number(duration) / scale : 0;
  }
  throw invalid();
}

function fragmentDuration(data: Buffer, moov: Box, movieHeader: Box | undefined): number {
  const mvex = child(data, moov, 'mvex');
  const mehd = mvex && child(data, mvex, 'mehd');
  if (!mehd || !movieHeader || mehd.end - mehd.start < 8) return 0;
  const version = data[movieHeader.start];
  const scale = data.readUInt32BE(movieHeader.start + (version === 1 ? 20 : 12));
  const duration = data[mehd.start] === 1 && mehd.end - mehd.start >= 12 ? Number(data.readBigUInt64BE(mehd.start + 4)) : data.readUInt32BE(mehd.start + 4);
  return scale && duration ? duration / scale : 0;
}

/** Validates an MP4 container with an H264 video track and returns its coded dimensions. */
export function reviewVideoMetadata(data: Buffer): { width: number; height: number } {
  if (!Buffer.isBuffer(data) || data.length < 16 || data.length > REVIEW_VIDEO_MAX_BYTES) throw invalid();
  const top = boxes(data, 0, data.length);
  if (top[0]?.type !== 'ftyp' || !top.some(b => b.type === 'mdat')) throw invalid();
  const moovs = top.filter(b => b.type === 'moov');
  if (moovs.length !== 1) throw invalid();
  const moov = moovs[0];
  const movieHeader = child(data, moov, 'mvhd');
  for (const trak of children(data, moov, 'trak')) {
    const mdia = child(data, trak, 'mdia');
    const hdlr = mdia && child(data, mdia, 'hdlr');
    if (!mdia || !hdlr || hdlr.end - hdlr.start < 12 || data.toString('latin1', hdlr.start + 8, hdlr.start + 12) !== 'vide') continue;
    const minf = child(data, mdia, 'minf');
    const stbl = minf && child(data, minf, 'stbl');
    const stsd = stbl && child(data, stbl, 'stsd');
    if (!stsd || stsd.end - stsd.start < 8) throw invalid();
    const [entry] = boxes(data, stsd.start + 8, stsd.end);
    if (!entry || !H264_CODECS.has(entry.type) || entry.end - entry.start < 28) throw invalid();
    const width = data.readUInt16BE(entry.start + 24), height = data.readUInt16BE(entry.start + 26);
    if (!width || !height || width > REVIEW_VIDEO_MAX_DIMENSION || height > REVIEW_VIDEO_MAX_DIMENSION) throw invalid();
    const seconds = timing(data, child(data, mdia, 'mdhd')) || timing(data, movieHeader) || fragmentDuration(data, moov, movieHeader);
    if (!(seconds > 0) || seconds > REVIEW_VIDEO_MAX_SECONDS) throw invalid();
    return { width, height };
  }
  throw invalid();
}
