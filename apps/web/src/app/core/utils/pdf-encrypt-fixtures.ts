/**
 * TEST-ONLY: builds password-protected PDFs so the decryptor can be tested without external
 * tools. Validated independently against pdf.js (see pdf-decrypt.spec.ts / manual checks).
 * Not used by the application.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFObject, PDFRawStream, PDFRef, PDFString } from 'pdf-lib';
import { __testing } from './pdf-decrypt';

const { hashR6, computeKeyR4, computeU, padPassword, latin1Password, aesCbcEncryptNoPad, md5, rc4 } = __testing;

export type FixtureScheme = 'rc4-128' | 'aes-128' | 'aes-256';

function hex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
function concat(...p: Uint8Array[]): Uint8Array {
  const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) {
    o.set(x, i);
    i += x.length;
  }
  return o;
}
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function aesEncrypt(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const iv = rnd(16);
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'AES-CBC' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: iv as BufferSource }, k, data as BufferSource));
  return concat(iv, ct);
}

interface Keys {
  encryptDict: Record<string, unknown>;
  fileKey: Uint8Array;
  id0: Uint8Array;
  r: number;
  aes: boolean;
}

async function makeKeys(scheme: FixtureScheme, userPw: string, ownerPw: string): Promise<Keys> {
  const id0 = rnd(16);
  const p = -3904; // print + copy allowed; typical value
  if (scheme === 'aes-256') {
    const fileKey = rnd(32);
    const e = { r: 6 } as any;
    const u8 = new TextEncoder();
    const upw = u8.encode(userPw), opw = u8.encode(ownerPw);
    const uvs = rnd(8), uks = rnd(8);
    const U = concat(await hashR6(e, upw, uvs, new Uint8Array(0)), uvs, uks);
    const UE = await aesCbcEncryptNoPad(await hashR6(e, upw, uks, new Uint8Array(0)), new Uint8Array(16), fileKey);
    const ovs = rnd(8), oks = rnd(8);
    const O = concat(await hashR6(e, opw, ovs, U), ovs, oks);
    const OE = await aesCbcEncryptNoPad(await hashR6(e, opw, oks, U), new Uint8Array(16), fileKey);
    return {
      fileKey, id0, r: 6, aes: true,
      encryptDict: {
        Filter: 'Standard', V: 5, R: 6, Length: 256, P: p,
        O: PDFHexString.of(hex(O)), U: PDFHexString.of(hex(U)), OE: PDFHexString.of(hex(OE)), UE: PDFHexString.of(hex(UE)),
        Perms: PDFHexString.of(hex(rnd(16))),
        CF: { StdCF: { CFM: 'AESV3', AuthEvent: 'DocOpen', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF'
      }
    };
  }
  const aes = scheme === 'aes-128';
  const r = aes ? 4 : 3;
  // Algorithm 3: O from owner + user passwords.
  let oh = md5(padPassword(latin1Password(ownerPw)));
  for (let i = 0; i < 50; i++) oh = md5(oh.subarray(0, 16));
  const okey = oh.subarray(0, 16);
  let O = rc4(okey, padPassword(latin1Password(userPw)));
  for (let i = 1; i <= 19; i++) O = rc4(okey.map((b) => b ^ i), O);
  const params = { r, lengthBytes: 16, o: O, p, id0, encryptMetadata: true } as any;
  const fileKey = computeKeyR4(params, latin1Password(userPw));
  const U = concat(computeU(params, fileKey), rnd(16));
  return {
    fileKey, id0, r, aes,
    encryptDict: {
      Filter: 'Standard', V: aes ? 4 : 2, R: r, Length: 128, P: p,
      O: PDFHexString.of(hex(O)), U: PDFHexString.of(hex(U)),
      ...(aes ? { CF: { StdCF: { CFM: 'AESV2', AuthEvent: 'DocOpen', Length: 16 } }, StmF: 'StdCF', StrF: 'StdCF' } : {})
    }
  };
}

function objectKey(k: Keys, objNum: number, gen: number): Uint8Array {
  if (k.r >= 5) return k.fileKey;
  const extra = Uint8Array.from([objNum & 0xff, (objNum >> 8) & 0xff, (objNum >> 16) & 0xff, gen & 0xff, (gen >> 8) & 0xff]);
  const salt = k.aes ? Uint8Array.from([0x73, 0x41, 0x6c, 0x54]) : new Uint8Array(0);
  return md5(concat(k.fileKey, extra, salt)).subarray(0, Math.min(k.fileKey.length + 5, 16));
}

async function encryptBytes(k: Keys, objNum: number, gen: number, data: Uint8Array): Promise<Uint8Array> {
  const key = objectKey(k, objNum, gen);
  return k.aes ? aesEncrypt(key, data) : rc4(key, data);
}

async function encryptStrings(k: Keys, ref: PDFRef, obj: PDFObject): Promise<PDFObject> {
  if (obj instanceof PDFString || obj instanceof PDFHexString) {
    return PDFHexString.of(hex(await encryptBytes(k, ref.objectNumber, ref.generationNumber, obj.asBytes())));
  }
  if (obj instanceof PDFDict) {
    for (const [key, v] of obj.entries()) if (!(v instanceof PDFRef)) obj.set(key, await encryptStrings(k, ref, v));
  } else if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) {
      const v = obj.get(i);
      if (!(v instanceof PDFRef)) obj.set(i, await encryptStrings(k, ref, v));
    }
  }
  return obj;
}

/** Encrypts a pdf-lib document (saved without object streams). */
export async function encryptPdfForTests(
  plain: Uint8Array,
  scheme: FixtureScheme,
  userPw: string,
  ownerPw = 'owner-secret'
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(plain);
  const k = await makeKeys(scheme, userPw, ownerPw);
  const ctx = doc.context;
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      await encryptStrings(k, ref, obj.dict);
      ctx.assign(ref, PDFRawStream.of(obj.dict, await encryptBytes(k, ref.objectNumber, ref.generationNumber, obj.contents)));
    } else if (obj instanceof PDFDict || obj instanceof PDFArray || obj instanceof PDFString || obj instanceof PDFHexString) {
      ctx.assign(ref, await encryptStrings(k, ref, obj));
    }
  }
  const encRef = ctx.register(ctx.obj(k.encryptDict as any));
  ctx.trailerInfo.Encrypt = encRef;
  ctx.trailerInfo.ID = ctx.obj([PDFHexString.of(hex(k.id0)), PDFHexString.of(hex(k.id0))]);
  return doc.save({ useObjectStreams: false });
}

/**
 * Hand-built RC4-128 PDF whose catalog, page tree and page live in an encrypted object stream,
 * with a cross-reference stream — the layout modern producers use.
 */
export async function buildObjStmEncryptedPdf(userPw: string, text = 'Secret objstm'): Promise<Uint8Array> {
  const k = await makeKeys('rc4-128', userPw, 'owner-secret');
  const enc = new TextEncoder();
  const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>'
  ];
  let body = '';
  const offsets: number[] = [];
  for (const o of objs) {
    offsets.push(body.length);
    body += o + '\n';
  }
  const header = objs.map((_, i) => `${i + 1} ${offsets[i]}`).join(' ') + '\n';
  const objStmPlain = latin(header + body);
  const contentPlain = latin(`BT /F1 18 Tf 20 100 Td (${text}) Tj ET`);

  const content = await encryptBytes(k, 4, 0, contentPlain);
  const objStm = await encryptBytes(k, 5, 0, objStmPlain);
  const encDict = await PDFDocument.create().then((d) => d.context.obj(k.encryptDict as any).toString());

  const parts: Uint8Array[] = [];
  let pos = 0;
  const push = (b: Uint8Array) => {
    parts.push(b);
    pos += b.length;
  };
  const off: Record<number, number> = {};
  push(latin('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n'));
  off[4] = pos;
  push(latin(`4 0 obj\n<< /Length ${content.length} >>\nstream\n`)); push(content); push(latin('\nendstream\nendobj\n'));
  off[5] = pos;
  push(latin(`5 0 obj\n<< /Type /ObjStm /N 3 /First ${header.length} /Length ${objStm.length} >>\nstream\n`)); push(objStm); push(latin('\nendstream\nendobj\n'));
  off[6] = pos;
  push(latin(`6 0 obj\n${encDict}\nendobj\n`));
  off[7] = pos;
  const row = (t: number, a: number, b: number) => [t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255];
  const xref = Uint8Array.from([
    ...row(0, 0, 65535), ...row(2, 5, 0), ...row(2, 5, 1), ...row(2, 5, 2),
    ...row(1, off[4], 0), ...row(1, off[5], 0), ...row(1, off[6], 0), ...row(1, off[7], 0)
  ]);
  const id = hex(k.id0);
  push(latin(`7 0 obj\n<< /Type /XRef /Size 8 /W [1 4 2] /Root 1 0 R /Encrypt 6 0 R /ID [<${id}> <${id}>] /Length ${xref.length} >>\nstream\n`));
  push(xref);
  push(latin(`\nendstream\nendobj\nstartxref\n${off[7]}\n%%EOF\n`));
  void enc;
  return concat(...parts);
}
