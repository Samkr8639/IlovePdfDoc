import {
  PDFArray,
  PDFBool,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFObjectStreamParser,
  PDFParser,
  PDFRawStream,
  PDFRef,
  PDFString,
  PDFXRefStreamParser
} from 'pdf-lib';

/**
 * In-browser decryption of password-protected PDFs (Standard security handler).
 *
 * Supports every standard scheme: RC4 40-bit (R2), RC4 128-bit (R3), AES-128 (R4 / AESV2) and
 * AES-256 (R5, R6 / AESV3), with either the user or the owner password. Files that only have an
 * owner password ("protected from editing") open with an empty password.
 *
 * Nothing leaves the device: MD5/RC4 are implemented here, AES and SHA-2 use Web Crypto.
 */

export class PdfPasswordRequiredError extends Error {
  constructor(readonly wrongPassword: boolean) {
    super(wrongPassword ? 'Incorrect password.' : 'This PDF is password-protected.');
    this.name = 'PdfPasswordRequiredError';
  }
}

export class PdfUnsupportedEncryptionError extends Error {
  constructor(detail: string) {
    super(`This PDF uses an unsupported protection scheme (${detail}).`);
    this.name = 'PdfUnsupportedEncryptionError';
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

const PAD = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a
]);

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

export function md5(data: Uint8Array): Uint8Array {
  const len = data.length;
  const nBlocks = ((len + 8) >> 6) + 1;
  const words = new Int32Array(nBlocks * 16);
  for (let i = 0; i < len; i++) words[i >> 2] |= data[i] << ((i % 4) * 8);
  words[len >> 2] |= 0x80 << ((len % 4) * 8);
  words[nBlocks * 16 - 2] = (len * 8) | 0;
  words[nBlocks * 16 - 1] = Math.floor((len * 8) / 2 ** 32);

  let a0 = 0x67452301 | 0;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476 | 0;
  for (let blk = 0; blk < nBlocks; blk++) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + MD5_K[i] + words[blk * 16 + g]) | 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << MD5_S[i]) | (F >>> (32 - MD5_S[i])))) | 0;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }
  const out = new Uint8Array(16);
  [a0, b0, c0, d0].forEach((w, i) => {
    out[i * 4] = w & 0xff;
    out[i * 4 + 1] = (w >>> 8) & 0xff;
    out[i * 4 + 2] = (w >>> 16) & 0xff;
    out[i * 4 + 3] = (w >>> 24) & 0xff;
  });
  return out;
}

export function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function equalBytes(a: Uint8Array, b: Uint8Array, n = Math.min(a.length, b.length)): boolean {
  if (a.length < n || b.length < n) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new PdfUnsupportedEncryptionError('Web Crypto unavailable');
  return s;
};

async function aesKey(raw: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  return subtle().importKey('raw', raw as BufferSource, { name: 'AES-CBC' }, false, usage);
}

async function aesCbcEncryptNoPad(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await aesKey(key, ['encrypt']);
  const out = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: iv as BufferSource }, k, data as BufferSource));
  return out.subarray(0, data.length);
}

/** AES-CBC decrypt; tolerates missing/invalid PKCS#7 padding (returns raw blocks then). */
async function aesCbcDecrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array, expectPadding = true): Promise<Uint8Array> {
  const usable = data.subarray(0, data.length - (data.length % 16));
  if (usable.length === 0) return new Uint8Array(0);
  const k = await aesKey(key, ['encrypt', 'decrypt']);
  if (expectPadding) {
    try {
      return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: iv as BufferSource }, k, usable as BufferSource));
    } catch {
      /* fall through to no-padding path */
    }
  }
  // Append a block that decrypts to a full padding block so Web Crypto accepts the input.
  const last = usable.subarray(usable.length - 16);
  const padBlock = new Uint8Array(16).fill(16);
  const extra = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: last as BufferSource }, k, padBlock as BufferSource)).subarray(0, 16);
  return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: iv as BufferSource }, k, concat(usable, extra) as BufferSource));
}

async function sha(alg: 'SHA-256' | 'SHA-384' | 'SHA-512', data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().digest(alg, data as BufferSource));
}

// ---------------------------------------------------------------------------
// Key derivation
// ---------------------------------------------------------------------------

interface EncryptParams {
  v: number;
  r: number;
  lengthBytes: number;
  o: Uint8Array;
  u: Uint8Array;
  oe?: Uint8Array;
  ue?: Uint8Array;
  p: number;
  id0: Uint8Array;
  encryptMetadata: boolean;
  stmMethod: Method;
  strMethod: Method;
}

type Method = 'none' | 'rc4' | 'aesv2' | 'aesv3';

function latin1Password(pw: string): Uint8Array {
  const out = new Uint8Array(Math.min(32, pw.length));
  for (let i = 0; i < out.length; i++) out[i] = pw.charCodeAt(i) & 0xff;
  return out;
}

function padPassword(pw: Uint8Array): Uint8Array {
  return concat(pw.subarray(0, 32), PAD.subarray(0, 32 - Math.min(32, pw.length)));
}

function int32le(n: number): Uint8Array {
  return Uint8Array.from([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

/** Algorithm 2: file key from a (user) password, R2–R4. */
function computeKeyR4(e: EncryptParams, userPw: Uint8Array): Uint8Array {
  const parts = [padPassword(userPw), e.o.subarray(0, 32), int32le(e.p), e.id0];
  if (e.r >= 4 && !e.encryptMetadata) parts.push(Uint8Array.from([0xff, 0xff, 0xff, 0xff]));
  let hash = md5(concat(...parts));
  const n = e.r === 2 ? 5 : e.lengthBytes;
  if (e.r >= 3) for (let i = 0; i < 50; i++) hash = md5(hash.subarray(0, n));
  return hash.subarray(0, n);
}

/** Algorithms 4/5: expected U value for a key. */
function computeU(e: EncryptParams, key: Uint8Array): Uint8Array {
  if (e.r === 2) return rc4(key, PAD);
  let x = rc4(key, md5(concat(PAD, e.id0)));
  for (let i = 1; i <= 19; i++) x = rc4(key.map((b) => b ^ i), x);
  return x;
}

/** Algorithm 7: recover the user password from the owner password, R2–R4. */
function userPasswordFromOwner(e: EncryptParams, ownerPw: Uint8Array): Uint8Array {
  let hash = md5(padPassword(ownerPw));
  const n = e.r === 2 ? 5 : e.lengthBytes;
  if (e.r >= 3) for (let i = 0; i < 50; i++) hash = md5(hash.subarray(0, n));
  const key = hash.subarray(0, n);
  let x = e.o.subarray(0, 32);
  if (e.r === 2) return rc4(key, x);
  for (let i = 19; i >= 0; i--) x = rc4(key.map((b) => b ^ i), x);
  return x;
}

/** Algorithm 2.B (R6) / plain SHA-256 (R5). */
async function hashR6(e: EncryptParams, pw: Uint8Array, salt: Uint8Array, udata: Uint8Array): Promise<Uint8Array> {
  let k = await sha('SHA-256', concat(pw, salt, udata));
  if (e.r === 5) return k;
  for (let i = 0; ; ) {
    const block = concat(pw, k, udata);
    const k1 = new Uint8Array(block.length * 64);
    for (let r = 0; r < 64; r++) k1.set(block, r * block.length);
    const enc = await aesCbcEncryptNoPad(k.subarray(0, 16), k.subarray(16, 32), k1);
    let sum = 0;
    for (let j = 0; j < 16; j++) sum += enc[j];
    const alg = (['SHA-256', 'SHA-384', 'SHA-512'] as const)[sum % 3];
    k = await sha(alg, enc);
    i++;
    if (i >= 64 && enc[enc.length - 1] <= i - 32) break;
  }
  return k.subarray(0, 32);
}

async function computeKeyR6(e: EncryptParams, password: string): Promise<Uint8Array | null> {
  const pw = new TextEncoder().encode(password).subarray(0, 127);
  const u = e.u, o = e.o;
  if (u.length < 48 || o.length < 48 || !e.ue || !e.oe) throw new PdfUnsupportedEncryptionError('malformed AES-256 entries');
  const zeroIv = new Uint8Array(16);
  // User password?
  if (equalBytes(await hashR6(e, pw, u.subarray(32, 40), new Uint8Array(0)), u.subarray(0, 32), 32)) {
    const ik = await hashR6(e, pw, u.subarray(40, 48), new Uint8Array(0));
    return (await aesCbcDecrypt(ik, zeroIv, e.ue.subarray(0, 32), false)).subarray(0, 32);
  }
  // Owner password?
  const u48 = u.subarray(0, 48);
  if (equalBytes(await hashR6(e, pw, o.subarray(32, 40), u48), o.subarray(0, 32), 32)) {
    const ik = await hashR6(e, pw, o.subarray(40, 48), u48);
    return (await aesCbcDecrypt(ik, zeroIv, e.oe.subarray(0, 32), false)).subarray(0, 32);
  }
  return null;
}

async function fileKey(e: EncryptParams, password: string): Promise<Uint8Array | null> {
  if (e.r >= 5) return computeKeyR6(e, password);
  const pw = latin1Password(password);
  const tryUser = (userPw: Uint8Array) => {
    const key = computeKeyR4(e, userPw);
    const expected = computeU(e, key);
    return equalBytes(expected, e.u, e.r === 2 ? 32 : 16) ? key : null;
  };
  return tryUser(pw) ?? tryUser(userPasswordFromOwner(e, pw));
}

// ---------------------------------------------------------------------------
// Object decryption
// ---------------------------------------------------------------------------

function bytesOf(obj: PDFObject | undefined): Uint8Array | undefined {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return obj.asBytes();
  return undefined;
}

function readParams(context: PDFContext, encDict: PDFDict): EncryptParams {
  const filter = encDict.lookup(PDFName.of('Filter'));
  if (!(filter instanceof PDFName) || filter.decodeText() !== 'Standard') {
    throw new PdfUnsupportedEncryptionError(`handler ${filter?.toString() ?? 'unknown'}`);
  }
  const num = (k: string, d: number) => {
    const v = encDict.lookup(PDFName.of(k));
    return v instanceof PDFNumber ? v.asNumber() : d;
  };
  const v = num('V', 0);
  const r = num('R', 2);
  if (![1, 2, 4, 5].includes(v)) throw new PdfUnsupportedEncryptionError(`V=${v}`);
  const id = context.trailerInfo.ID;
  const idArr = id instanceof PDFArray ? id : id ? context.lookup(id) : undefined;
  const id0 = (idArr instanceof PDFArray ? bytesOf(idArr.lookup(0)) : undefined) ?? new Uint8Array(0);
  const em = encDict.lookup(PDFName.of('EncryptMetadata'));

  const methodFor = (filterKey: 'StmF' | 'StrF'): Method => {
    if (v < 4) return 'rc4';
    if (v === 5) {
      const name = encDict.lookup(PDFName.of(filterKey));
      return name instanceof PDFName && name.decodeText() === 'Identity' ? 'none' : 'aesv3';
    }
    const name = encDict.lookup(PDFName.of(filterKey));
    const cfName = name instanceof PDFName ? name.decodeText() : 'Identity';
    if (cfName === 'Identity') return 'none';
    const cf = encDict.lookup(PDFName.of('CF'));
    const sub = cf instanceof PDFDict ? cf.lookup(PDFName.of(cfName)) : undefined;
    const cfm = sub instanceof PDFDict ? sub.lookup(PDFName.of('CFM')) : undefined;
    const cfmName = cfm instanceof PDFName ? cfm.decodeText() : 'None';
    if (cfmName === 'V2') return 'rc4';
    if (cfmName === 'AESV2') return 'aesv2';
    if (cfmName === 'AESV3') return 'aesv3';
    if (cfmName === 'None') return 'none';
    throw new PdfUnsupportedEncryptionError(`crypt filter ${cfmName}`);
  };

  return {
    v,
    r,
    lengthBytes: v === 1 ? 5 : Math.max(5, Math.min(16, num('Length', 40) / 8)),
    o: bytesOf(encDict.lookup(PDFName.of('O'))) ?? new Uint8Array(0),
    u: bytesOf(encDict.lookup(PDFName.of('U'))) ?? new Uint8Array(0),
    oe: bytesOf(encDict.lookup(PDFName.of('OE'))),
    ue: bytesOf(encDict.lookup(PDFName.of('UE'))),
    p: num('P', 0),
    id0,
    encryptMetadata: !(em instanceof PDFBool) || em.asBoolean(),
    stmMethod: methodFor('StmF'),
    strMethod: methodFor('StrF')
  };
}

class ObjectDecryptor {
  constructor(private readonly e: EncryptParams, private readonly key: Uint8Array) {}

  private objectKey(ref: PDFRef, aes: boolean): Uint8Array {
    if (this.e.r >= 5) return this.key;
    const n = this.key.length;
    const extra = Uint8Array.from([
      ref.objectNumber & 0xff, (ref.objectNumber >> 8) & 0xff, (ref.objectNumber >> 16) & 0xff,
      ref.generationNumber & 0xff, (ref.generationNumber >> 8) & 0xff
    ]);
    const salt = aes ? Uint8Array.from([0x73, 0x41, 0x6c, 0x54]) : new Uint8Array(0);
    return md5(concat(this.key, extra, salt)).subarray(0, Math.min(n + 5, 16));
  }

  async decrypt(ref: PDFRef, data: Uint8Array, method: Method): Promise<Uint8Array> {
    if (method === 'none' || data.length === 0) return data;
    if (method === 'rc4') return rc4(this.objectKey(ref, false), data);
    if (data.length < 16) return new Uint8Array(0);
    const key = this.objectKey(ref, true);
    return aesCbcDecrypt(key, data.subarray(0, 16), data.subarray(16));
  }

  async stream(ref: PDFRef, s: PDFRawStream): Promise<PDFRawStream> {
    return PDFRawStream.of(s.dict, await this.decrypt(ref, s.contents, this.e.stmMethod));
  }

  /** Decrypts strings in place inside dicts/arrays (direct objects only). */
  async strings(ref: PDFRef, obj: PDFObject, skipSigContents = false): Promise<PDFObject> {
    if (obj instanceof PDFString || obj instanceof PDFHexString) {
      return PDFHexString.of(toHex(await this.decrypt(ref, obj.asBytes(), this.e.strMethod)));
    }
    if (obj instanceof PDFDict) {
      const type = obj.lookup(PDFName.of('Type'));
      const isSig = type instanceof PDFName && (type.decodeText() === 'Sig' || type.decodeText() === 'DocTimeStamp');
      for (const [k, v] of obj.entries()) {
        if ((isSig || skipSigContents) && k.decodeText() === 'Contents') continue;
        if (v instanceof PDFRef) continue;
        const nv = await this.strings(ref, v);
        if (nv !== v) obj.set(k, nv);
      }
      return obj;
    }
    if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i++) {
        const v = obj.get(i);
        if (v instanceof PDFRef) continue;
        const nv = await this.strings(ref, v);
        if (nv !== v) obj.set(i, nv);
      }
      return obj;
    }
    return obj;
  }
}

function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

// ---------------------------------------------------------------------------
// Parsing with object-stream decryption
// ---------------------------------------------------------------------------

const ENDOBJ = [0x65, 0x6e, 0x64, 0x6f, 0x62, 0x6a];

type ParserWithHook = {
  __decryptObjStm?: (ref: PDFRef, s: PDFRawStream) => Promise<PDFRawStream>;
  __objStmRefs?: Set<string>;
};

let parserPatched = false;
function patchParser(): void {
  if (parserPatched) return;
  parserPatched = true;
  const proto = (PDFParser as any).prototype;
  const original = proto.parseIndirectObject;
  proto.parseIndirectObject = async function (this: any & ParserWithHook) {
    if (!this.__decryptObjStm) return original.call(this);
    const ref = this.parseIndirectObjectHeader();
    this.skipWhitespaceAndComments();
    const object = this.parseObject();
    this.skipWhitespaceAndComments();
    this.matchKeyword(ENDOBJ);
    const type = object instanceof PDFRawStream ? object.dict.lookup(PDFName.of('Type')) : undefined;
    if (object instanceof PDFRawStream && type === PDFName.of('ObjStm')) {
      const before = new Set(this.context.enumerateIndirectObjects().map(([r]: [PDFRef]) => r.toString()));
      const decrypted = await this.__decryptObjStm(ref, object);
      await PDFObjectStreamParser.forStream(decrypted, this.shouldWaitForTick).parseIntoContext();
      for (const [r] of this.context.enumerateIndirectObjects() as Array<[PDFRef]>) {
        if (!before.has(r.toString())) this.__objStmRefs.add(r.toString());
      }
    } else if (object instanceof PDFRawStream && type === PDFName.of('XRef')) {
      PDFXRefStreamParser.forStream(object).parseIntoContext();
    } else {
      this.context.assign(ref, object);
    }
    return ref;
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Quick check: does the file have an /Encrypt entry? */
export async function isPdfEncrypted(bytes: Uint8Array | ArrayBuffer): Promise<boolean> {
  const doc = await PDFDocument.load(toU8(bytes).slice(), { ignoreEncryption: true, updateMetadata: false });
  return doc.isEncrypted;
}

function toU8(bytes: Uint8Array | ArrayBuffer): Uint8Array {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

/**
 * Returns an unencrypted copy of the PDF. Unencrypted input is returned unchanged.
 * Throws PdfPasswordRequiredError when the password is missing/wrong.
 */
export async function decryptPdf(input: Uint8Array | ArrayBuffer, password = ''): Promise<Uint8Array> {
  const bytes = toU8(input);

  // Pass 1: read the (never encrypted) security dictionary and file ID.
  const probe = await quietly(() => PDFDocument.load(bytes.slice(), { ignoreEncryption: true, updateMetadata: false }));
  if (!probe.isEncrypted) return bytes;
  const encRef = probe.context.trailerInfo.Encrypt;
  const encDict = encRef instanceof PDFDict ? encRef : probe.context.lookup(encRef as PDFRef);
  if (!(encDict instanceof PDFDict)) throw new PdfUnsupportedEncryptionError('missing /Encrypt dictionary');
  const params = readParams(probe.context, encDict);

  const key = await fileKey(params, password);
  if (!key) throw new PdfPasswordRequiredError(password.length > 0);
  const dec = new ObjectDecryptor(params, key);

  // Pass 2: parse again, decrypting object streams before pdf-lib unpacks them.
  patchParser();
  const parser = PDFParser.forBytesWithOptions(bytes.slice(), 500, false, false) as unknown as PDFParser & ParserWithHook;
  parser.__objStmRefs = new Set();
  parser.__decryptObjStm = (ref, s) => dec.stream(ref, s);
  const context = await quietly(() => parser.parseDocument());
  const fromObjStm = parser.__objStmRefs;

  const encKey = encRef instanceof PDFRef ? encRef.toString() : '';
  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    const key = ref.toString();
    if (key === encKey || fromObjStm.has(key)) continue; // already plain text
    if (obj instanceof PDFRawStream) {
      const type = obj.dict.lookup(PDFName.of('Type'));
      if (type === PDFName.of('XRef')) continue;
      await dec.strings(ref, obj.dict); // strings inside the stream dictionary (rare)
      if (type === PDFName.of('Metadata') && !params.encryptMetadata) continue;
      context.assign(ref, await dec.stream(ref, obj));
    } else {
      const res = await dec.strings(ref, obj);
      if (res !== obj) context.assign(ref, res);
    }
  }

  context.trailerInfo.Encrypt = undefined;
  if (encRef instanceof PDFRef) context.delete(encRef);
  const doc = new (PDFDocument as any)(context, true, false) as PDFDocument;
  return doc.save({ useObjectStreams: false });
}

/** Runs pdf-lib parsing with its invalid-object console noise silenced. */
async function quietly<T>(fn: () => Promise<T>): Promise<T> {
  const warn = console.warn;
  console.warn = () => undefined;
  try {
    return await fn();
  } finally {
    console.warn = warn;
  }
}

/** Internals exposed for unit tests (building encrypted fixtures). */
export const __testing = { hashR6, computeKeyR4, computeU, padPassword, latin1Password, aesCbcEncryptNoPad, md5, rc4 };
