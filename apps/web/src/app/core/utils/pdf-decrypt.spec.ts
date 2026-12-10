import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { PdfPasswordRequiredError, decryptPdf, isPdfEncrypted, md5 } from './pdf-decrypt';
import { buildObjStmEncryptedPdf, encryptPdfForTests, FixtureScheme } from './pdf-encrypt-fixtures';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

async function samplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Quarterly report');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 300]);
  page.drawText('Confidential figures 4250', { x: 40, y: 200, size: 14, font });
  return doc.save({ useObjectStreams: false });
}

function pageText(doc: PDFDocument): string {
  const contents = doc.getPage(0).node.Contents() as any;
  const streams = 'asArray' in contents ? contents.asArray().map((r: any) => doc.context.lookup(r)) : [contents];
  return streams
    .map((s: PDFRawStream) => new TextDecoder('latin1').decode(s.dict.has(PDFName.of('Filter')) ? decodePDFRawStream(s).decode() : s.contents))
    .join('\n');
}

describe('pdf-decrypt', () => {
  it('md5 matches RFC 1321 test vectors', () => {
    const enc = new TextEncoder();
    expect(hex(md5(enc.encode('')))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(hex(md5(enc.encode('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(hex(md5(enc.encode('12345678901234567890123456789012345678901234567890123456789012345678901234567890')))).toBe(
      '57edf4a22be3c955ac49da2e2107b67a'
    );
  });

  it('returns unencrypted files unchanged', async () => {
    const plain = await samplePdf();
    expect(await isPdfEncrypted(plain)).toBe(false);
    expect(await decryptPdf(plain)).toBe(plain);
  });

  for (const scheme of ['rc4-128', 'aes-128', 'aes-256'] as FixtureScheme[]) {
    describe(scheme, () => {
      let encrypted: Uint8Array;
      beforeAll(async () => {
        encrypted = await encryptPdfForTests(await samplePdf(), scheme, 'open-sesame', 'owner-secret');
      });

      it('is detected as encrypted and hides the text', async () => {
        expect(await isPdfEncrypted(encrypted)).toBe(true);
        const raw = await PDFDocument.load(encrypted, { ignoreEncryption: true });
        // Encrypted content can't even be decompressed (or decompresses to noise).
        let text = '';
        try {
          text = pageText(raw);
        } catch {
          text = '';
        }
        expect(text).not.toContain('Confidential');
      });

      it('rejects a missing or wrong password', async () => {
        await expect(decryptPdf(encrypted)).rejects.toMatchObject({ name: 'PdfPasswordRequiredError', wrongPassword: false });
        await expect(decryptPdf(encrypted, 'nope')).rejects.toBeInstanceOf(PdfPasswordRequiredError);
      });

      it('decrypts with the user password', async () => {
        const out = await PDFDocument.load(await decryptPdf(encrypted, 'open-sesame'));
        expect(out.isEncrypted).toBe(false);
        expect(pageText(out)).toMatch(/BT/);
        expect(out.getTitle()).toBe('Quarterly report'); // strings decrypted too
      });

      it('decrypts with the owner password', async () => {
        const out = await PDFDocument.load(await decryptPdf(encrypted, 'owner-secret'));
        expect(out.getTitle()).toBe('Quarterly report');
      });
    });
  }

  it('opens owner-password-only files ("protected from editing") without asking', async () => {
    const encrypted = await encryptPdfForTests(await samplePdf(), 'aes-128', '', 'owner-only');
    const out = await PDFDocument.load(await decryptPdf(encrypted));
    expect(out.getTitle()).toBe('Quarterly report');
  });

  it('decrypts objects stored inside an encrypted object stream with an xref stream', async () => {
    const encrypted = await buildObjStmEncryptedPdf('pw');
    const out = await PDFDocument.load(await decryptPdf(encrypted, 'pw'));
    expect(out.getPageCount()).toBe(1);
    expect(pageText(out)).toContain('(Secret objstm)');
  });
});
