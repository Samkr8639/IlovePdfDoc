import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SignPdfComponent } from './sign-pdf.component';
import { SignSignatureDialogComponent } from './components/signature-dialog/signature-dialog.component';
import { SeoService } from '../../core/services/seo.service';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { LayoutService } from '../../core/services/layout.service';
import { SharedPdfjsService } from '../../core/services/shared-pdfjs.service';
import { PdfInspectionService } from '../../core/services/sign-pdf/pdf-inspection.service';
import { SignatureImageService } from '../../core/services/sign-pdf/signature-image.service';
import { SignatureStorageService } from '../../core/services/sign-pdf/signature-storage.service';
import { SignExportService } from '../../core/services/sign-pdf/sign-export.service';
import { SignRequestService } from '../../core/services/sign-pdf/sign-request.service';
import { UploadConsentService } from '../../core/services/upload-consent.service';
import { UnsupportedPkcs12CipherError } from '@paperflow/sign-core';
import {
  PdfInspectionSummary,
  SavedSignatureRecord,
  SignExportOutcome
} from '../../core/services/sign-pdf/sign-pdf.models';

describe('SignPdfComponent & Dialogs', () => {
  let fixture: ComponentFixture<SignPdfComponent>;
  let component: SignPdfComponent;

  let inspectionMock: any;
  let pdfjsMock: any;
  let storageMock: any;
  let imageMock: any;
  let exportMock: any;
  let signRequestMock: any;
  let consentMock: any;
  let layoutMock: any;
  let revokeSpy: ReturnType<typeof vi.spyOn>;

  const fakePage = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    rotate: 0
  };

  const fakePdfDoc = {
    numPages: 2,
    getPage: vi.fn().mockResolvedValue(fakePage)
  };

  const defaultSummary: PdfInspectionSummary = {
    pageCount: 2,
    hasExistingDigitalSignatures: false,
    hasAcroFormFields: false,
    acroFormFieldCount: 0,
    isEncrypted: false,
    pagesMeta: [
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 }
    ]
  };

  const sampleOutcome: SignExportOutcome = {
    blob: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: 'application/pdf' }),
    url: 'blob:signed-output-url',
    filename: 'contract-signed.pdf',
    sizeBytes: 12000,
    formattedSize: '11.7 KB',
    fieldsApplied: 1,
    pagesSigned: [1],
    warnings: [],
    originalPageCount: 2
  };

  function makePdfFile(name = 'contract.pdf', bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])): File {
    const f = new File([bytes], name, { type: 'application/pdf', lastModified: 1700000000000 });
    Object.defineProperty(f, 'arrayBuffer', {
      value: () => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    });
    return f;
  }

  beforeEach(async () => {
    if (typeof URL.createObjectURL !== 'function') {
      (URL as any).createObjectURL = vi.fn().mockReturnValue('blob:thumb');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:thumb');
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      (URL as any).revokeObjectURL = vi.fn();
    }
    revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    inspectionMock = {
      validatePdfMagicAndSize: vi.fn(),
      inspectPdf: vi.fn().mockResolvedValue(defaultSummary)
    };

    pdfjsMock = {
      loadDocument: vi.fn().mockResolvedValue(fakePdfDoc),
      destroyDocument: vi.fn().mockResolvedValue(undefined)
    };

    storageMock = {
      list: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      clearAll: vi.fn().mockResolvedValue(undefined),
      getRememberedSignerName: vi.fn().mockReturnValue(''),
      setRememberedSignerName: vi.fn(),
      forgetSignerName: vi.fn(),
      isUnavailable: vi.fn().mockReturnValue(false),
      getDefaultStamp: vi.fn().mockResolvedValue(null),
      listStamps: vi.fn().mockResolvedValue([]),
      saveStamp: vi.fn().mockResolvedValue(true),
      deleteStamp: vi.fn().mockResolvedValue(undefined)
    };

    imageMock = {
      renderTypedSignatureToPngDataUrl: vi.fn().mockReturnValue('data:image/png;base64,AAA='),
      trimCanvasToPngDataUrl: vi.fn().mockReturnValue('data:image/png;base64,BBB='),
      processUploadedSignatureFile: vi.fn().mockResolvedValue({ dataUrl: 'data:image/png;base64,CCC=' }),
      reprocessUploadedDataUrl: vi.fn().mockResolvedValue('data:image/png;base64,DDD='),
      renderStampPngDataUrl: vi.fn().mockReturnValue('data:image/png;base64,EEE=')
    };

    exportMock = {
      exportSignedDocument: vi.fn().mockResolvedValue(sampleOutcome),
      exportWithBrowserCertificate: vi.fn().mockResolvedValue({
        ...sampleOutcome,
        certificateSubject: 'Jane Doe',
        certificateIssuer: 'PDFTailor Root CA',
        signedMode: 'browser_webcrypto'
      }),
      createOutcomeFromBlob: vi.fn().mockImplementation((_blob: Blob, meta: any) => ({
        ...sampleOutcome,
        certificateSubject: meta.certificateSubject,
        certificateIssuer: meta.certificateIssuer,
        signedMode: meta.signedMode
      }))
    };

    signRequestMock = {
      getFeatures: vi.fn().mockResolvedValue({ signRequestsEnabled: true }),
      startSenderOtp: vi.fn().mockResolvedValue({ sent: true, expiresInSeconds: 600, _devOtpCode: '123456' }),
      verifySenderOtp: vi.fn().mockResolvedValue({ verified: true }),
      createRequest: vi.fn().mockResolvedValue({
        requestId: 'req-123',
        statusUrl: '/sign/requests/req-123',
        senderAccessToken: 'sender-tok',
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        originalSha256: 'abc123def456',
        signerStatusSummaries: [
          { id: 'signer-1', name: 'Signer 1', email: 's1@example.com', status: 'pending', orderIndex: 0 }
        ],
        devSigningLinks: { 'signer-1': '/sign/tok-1' }
      }),
      getRequestStatus: vi.fn().mockResolvedValue({
        requestId: 'req-123',
        title: 'contract',
        status: 'in_progress',
        order: 'parallel',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        originalSha256: 'abc123def456',
        auditChainValid: true,
        signers: [
          { id: 'signer-1', name: 'Signer 1', email: 's1@example.com', color: '#0F766E', orderIndex: 0, status: 'pending' }
        ],
        auditLog: []
      }),
      resendSigner: vi.fn().mockResolvedValue({ resent: true, email: 's1@example.com', devSigningUrl: '/sign/tok-2' }),
      cancelRequest: vi.fn().mockResolvedValue({ status: 'cancelled' }),
      downloadFinalPdf: vi.fn().mockResolvedValue(new Blob([new Uint8Array([0x25, 0x50])], { type: 'application/pdf' })),
      downloadCertificatePdf: vi.fn().mockResolvedValue(new Blob([new Uint8Array([0x25, 0x50])], { type: 'application/pdf' })),
      signWithCertificateOnServer: vi.fn().mockResolvedValue({
        blob: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: 'application/pdf' }),
        signerCn: 'Legacy Signer',
        issuerCn: 'Legacy CA'
      })
    };

    consentMock = {
      ask: vi.fn().mockResolvedValue(true)
    };

    layoutMock = {
      hideFooter: vi.fn(),
      showFooter: vi.fn(),
      isFooterVisible: vi.fn().mockReturnValue(true)
    };

    await TestBed.configureTestingModule({
      imports: [SignPdfComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ fallbackLang: 'en' }),
        { provide: SeoService, useValue: { setPageSeo: vi.fn() } },
        { provide: ToolRegistryService, useValue: { getToolById: vi.fn().mockReturnValue(undefined) } },
        { provide: LayoutService, useValue: layoutMock },
        { provide: SharedPdfjsService, useValue: pdfjsMock },
        { provide: PdfInspectionService, useValue: inspectionMock },
        { provide: SignatureImageService, useValue: imageMock },
        { provide: SignatureStorageService, useValue: storageMock },
        { provide: SignExportService, useValue: exportMock },
        { provide: SignRequestService, useValue: signRequestMock },
        { provide: UploadConsentService, useValue: consentMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SignPdfComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders upload hero and displays error banner when validation throws', async () => {
    const h1 = fixture.nativeElement.querySelector('h1.tool-h1');
    expect(h1?.textContent?.trim()).toBe('Sign PDF');

    inspectionMock.validatePdfMagicAndSize.mockImplementation(() => {
      throw new Error('Invalid file header.');
    });

    await component.onFilesSelected([makePdfFile('bad.txt')]);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.global-error-banner');
    expect(banner?.textContent).toContain('Invalid file header.');
  });

  it('keeps Sign button disabled until >= 1 signature field is placed and wires aria-describedby', async () => {
    await component.onFilesSelected([makePdfFile()]);
    fixture.detectChanges();

    expect(component.stage()).toBe('editor');
    const signBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.btn-sign-action');
    expect(signBtn).toBeTruthy();
    expect(signBtn.disabled).toBe(true);
    expect(signBtn.getAttribute('aria-describedby')).toBe('sign-btn-hint');

    const hint = fixture.nativeElement.querySelector('#sign-btn-hint');
    expect(hint?.textContent).toContain('Place your signature on the page first');

    // Place a non-signature field -> Sign still disabled
    component.signatureDataUrl.set('data:image/png;base64,AAA=');
    component.onPaletteTileEnter('date', new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(component.fields().length).toBe(1);
    expect(signBtn.disabled).toBe(true);

    // Place a signature field -> Sign becomes enabled and aria-describedby cleared
    component.onPaletteTileEnter('signature', new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(component.placedSignatureCount()).toBe(1);
    expect(signBtn.disabled).toBe(false);
    expect(signBtn.getAttribute('aria-describedby')).toBeNull();
  });

  it('enables Phase 2/3 radio cards and reveals certificate and recipient controls', async () => {
    await component.onFilesSelected([makePdfFile()]);
    fixture.detectChanges();

    const radios: NodeListOf<HTMLInputElement> = fixture.nativeElement.querySelectorAll('aside input[type="radio"]');
    const severalInput = Array.from(radios).find(r => r.value === 'several_people');
    const certInput = Array.from(radios).find(r => r.value === 'digital_certificate');
    expect(severalInput?.disabled).toBe(false);
    expect(certInput?.disabled).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Coming soon');

    component.setSignType('digital_certificate');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('PKCS#12 Certificate');

    component.setWhoSigns('several_people');
    fixture.detectChanges();
    expect(component.signType()).toBe('simple');
    expect(fixture.nativeElement.textContent).toContain('RECIPIENTS');
  });

  it('signs PBES2 .p12 certificate purely in browser and uses consented OpenSSL fallback on legacy 3DES', async () => {
    await component.onFilesSelected([makePdfFile()]);
    component.setSignType('digital_certificate');

    const p12File = new File([new Uint8Array([0x30, 0x82])], 'cert.p12', { type: 'application/x-pkcs12' });
    Object.defineProperty(p12File, 'arrayBuffer', {
      value: () => Promise.resolve(new Uint8Array([0x30, 0x82]).buffer)
    });
    component.certFile.set(p12File);
    component.certPassword.set('secret');
    fixture.detectChanges();

    await component.executeSign();
    fixture.detectChanges();

    expect(exportMock.exportWithBrowserCertificate).toHaveBeenCalled();
    expect(consentMock.ask).not.toHaveBeenCalled();
    expect(signRequestMock.signWithCertificateOnServer).not.toHaveBeenCalled();
    expect(component.stage()).toBe('completed');
    expect(component.resultIsClientSide()).toBe(true);
    expect(component.resultSubtitle()).toContain('Jane Doe');

    // Now test legacy 3DES fallback with explicit consent
    component.backToEditorFromResult();
    exportMock.exportWithBrowserCertificate.mockRejectedValueOnce(new UnsupportedPkcs12CipherError('3DES not in WebCrypto'));
    consentMock.ask.mockResolvedValueOnce(false);
    await component.executeSign();
    expect(component.stage()).toBe('editor');
    expect(signRequestMock.signWithCertificateOnServer).not.toHaveBeenCalled();

    exportMock.exportWithBrowserCertificate.mockRejectedValueOnce(new UnsupportedPkcs12CipherError('3DES not in WebCrypto'));
    consentMock.ask.mockResolvedValueOnce(true);
    await component.executeSign();
    expect(signRequestMock.signWithCertificateOnServer).toHaveBeenCalled();
    expect(component.stage()).toBe('completed');
    expect(component.resultIsClientSide()).toBe(false);
  });

  it('creates a multi-signer request after consent and displays live tracker controls', async () => {
    await component.onFilesSelected([makePdfFile()]);
    component.setWhoSigns('several_people');
    component.updateRecipient('signer-1', { name: 'Alice', email: 'alice@example.com' });
    component.addRecipient();
    const secondId = component.signers()[1].id;
    component.updateRecipient(secondId, { name: 'Bob', email: 'bob@example.com' });

    // Recipients don't need sender's pre-drawn signature before placing fields
    component.onPaletteTileEnter('signature', new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(component.placedSignatureCount()).toBe(1);
    expect(component.canSign()).toBe(true);

    // Click primary CTA -> opens Send Request modal
    await component.executeSign();
    expect(component.showSendRequestModal()).toBe(true);

    component.senderEmail.set('sender@example.com');
    await component.submitSendRequest();
    fixture.detectChanges();

    expect(consentMock.ask).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'sign_pdf_request' }));
    expect(signRequestMock.createRequest).toHaveBeenCalled();
    expect(component.stage()).toBe('sent');
    expect(fixture.nativeElement.textContent).toContain('SIGNATURE REQUEST TRACKER');
    expect(fixture.nativeElement.textContent).toContain('/sign/tok-1');

    await component.resendInvitation('signer-1');
    expect(signRequestMock.resendSigner).toHaveBeenCalledWith('req-123', 'sender-tok', 'signer-1', undefined);

    await component.cancelSentRequest();
    expect(signRequestMock.cancelRequest).toHaveBeenCalledWith('req-123', 'sender-tok');
  });

  it('keeps global error banner visible inside the editor state on duplicate upload', async () => {
    const file = makePdfFile('same.pdf');
    await component.onFilesSelected([file]);
    fixture.detectChanges();
    expect(component.stage()).toBe('editor');

    await component.onFilesSelected([file]);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.global-error-banner');
    expect(banner?.textContent).toContain('already loaded');
  });

  it('prompts before replacing PDFs that already contain digital signatures', async () => {
    inspectionMock.inspectPdf.mockResolvedValue({
      ...defaultSummary,
      hasExistingDigitalSignatures: true
    });

    await component.onFilesSelected([makePdfFile('signed.pdf')]);
    fixture.detectChanges();

    expect(component.showExistingSigConfirmModal()).toBe(true);
    expect(component.stage()).toBe('upload');

    await component.confirmExistingSignatureProceed();
    fixture.detectChanges();

    expect(component.showExistingSigConfirmModal()).toBe(false);
    expect(component.stage()).toBe('editor');
    expect(component.invalidatedExistingSigConfirmed()).toBe(true);
  });

  it('cancels in-flight signing cleanly, restores editor, and revokes late result URL', async () => {
    await component.onFilesSelected([makePdfFile()]);
    component.signatureDataUrl.set('data:image/png;base64,AAA=');
    component.onPaletteTileEnter('signature', new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    let resolveLate!: (v: SignExportOutcome) => void;
    exportMock.exportSignedDocument.mockReturnValue(
      new Promise<SignExportOutcome>(res => {
        resolveLate = res;
      })
    );

    const runPromise = component.executeSign();
    fixture.detectChanges();
    expect(component.stage()).toBe('processing');

    component.cancelSigning();
    fixture.detectChanges();
    expect(component.stage()).toBe('editor');
    expect(component.isProcessing()).toBe(false);

    resolveLate({ ...sampleOutcome, url: 'blob:late-cancelled-url' });
    await runPromise;
    expect(component.stage()).toBe('editor');
    expect(revokeSpy).toHaveBeenCalledWith('blob:late-cancelled-url');
  });

  it('revokes export URL on reset and checks canDeactivate guard', async () => {
    expect(component.canDeactivate()).toBe(true);

    await component.onFilesSelected([makePdfFile()]);
    component.signatureDataUrl.set('data:image/png;base64,AAA=');
    component.onPaletteTileEnter('signature', new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(component.canDeactivate()).toBe(false);
    expect(confirmSpy).toHaveBeenCalled();

    await component.executeSign();
    fixture.detectChanges();
    expect(component.stage()).toBe('completed');
    expect(component.canDeactivate()).toBe(true);

    component.resetAll();
    expect(revokeSpy).toHaveBeenCalledWith('blob:signed-output-url');
    expect(component.stage()).toBe('upload');
  });

  it('rejects multiple files and >100 MB PDFs before reading buffer', async () => {
    const f1 = makePdfFile('a.pdf');
    const f2 = makePdfFile('b.pdf');
    await component.onFilesSelected([f1, f2]);
    expect(component.errorMessage()).toContain('Only 1 PDF file');
    expect(component.stage()).toBe('upload');

    const arrayBufferSpy = vi.fn().mockResolvedValue(new ArrayBuffer(8));
    const huge = new File(['%PDF-1.7'], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(huge, 'size', { value: 110 * 1024 * 1024 });
    Object.defineProperty(huge, 'arrayBuffer', { value: arrayBufferSpy });
    await component.onFilesSelected([huge]);
    expect(arrayBufferSpy).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('100 MB');
  });

  describe('Enhanced Fields & Redesigned Sidebar', () => {
    const enterEvt = new KeyboardEvent('keydown', { key: 'Enter' });

    beforeEach(async () => {
      await component.onFilesSelected([makePdfFile()]);
      fixture.detectChanges();
    });

    it('places text field, focuses edit mode, and removes on committing empty text', () => {
      component.onPaletteTileEnter('text', enterEvt);
      fixture.detectChanges();

      const fields = component.fields();
      expect(fields.length).toBe(1);
      const textField = fields[0];
      expect(textField.type).toBe('text');
      expect(textField.textConfig).toBeDefined();
      expect(component.newlyPlacedFieldId()).toBe(textField.id);
      expect(component.selectedFieldId()).toBe(textField.id);

      // Updating with real text commits
      component.onFieldTextChanged({ id: textField.id, content: 'Custom text here' });
      expect(component.fields()[0].textConfig?.content).toBe('Custom text here');

      // Committing empty text removes the field
      component.onFieldTextChanged({ id: textField.id, content: '' });
      expect(component.fields().length).toBe(0);
      expect(component.selectedFieldId()).toBeNull();
    });

    it('places checkbox with composite label and allows adding stacked options', () => {
      component.onPaletteTileEnter('checkbox', enterEvt);
      fixture.detectChanges();

      const fields = component.fields();
      expect(fields.length).toBe(1);
      const chk = fields[0];
      expect(chk.type).toBe('checkbox');
      expect(chk.checkboxConfig?.labelPosition).toBe('right');
      expect(component.newlyPlacedFieldId()).toBe(chk.id);

      // Update label text
      component.onFieldLabelChanged({ id: chk.id, content: 'Accept terms' });
      expect(component.fields()[0].checkboxConfig?.label?.content).toBe('Accept terms');

      // Add another option stacked below
      component.onAddCheckboxOption(chk.id);
      fixture.detectChanges();

      const updated = component.fields();
      expect(updated.length).toBe(2);
      expect(updated[1].yPt).toBeLessThan(updated[0].yPt); // Stacked below in unrotated PDF points
      expect(component.newlyPlacedFieldId()).toBe(updated[1].id);
    });

    it('tracks field counts and renders badges in optional fields grid', () => {
      component.onPaletteTileEnter('text', enterEvt);
      component.onPaletteTileEnter('text', enterEvt);
      component.onPaletteTileEnter('checkbox', enterEvt);
      fixture.detectChanges();

      expect(component.getFieldPlacedCount('text')).toBe(2);
      expect(component.getFieldPlacedCount('checkbox')).toBe(1);
    });

    it('toggles Details & Options collapsible accordion', () => {
      expect(component.detailsExpanded()).toBe(true);
      component.detailsExpanded.set(false);
      expect(component.detailsExpanded()).toBe(false);
      component.detailsExpanded.set(true);
      expect(component.detailsExpanded()).toBe(true);
    });

    it('updates selected field properties live from Selected Field panel', () => {
      component.onPaletteTileEnter('text', enterEvt);
      fixture.detectChanges();

      const field = component.fields()[0];
      expect(component.selectedField()?.id).toBe(field.id);

      // Modify formatting
      component.updateSelectedFieldProp({
        textConfig: {
          ...field.textConfig!,
          fontSize: 20,
          bold: true,
          color: '#ef4444'
        }
      });
      fixture.detectChanges();

      const updated = component.selectedField();
      expect(updated?.textConfig?.fontSize).toBe(20);
      expect(updated?.textConfig?.bold).toBe(true);
      expect(updated?.textConfig?.color).toBe('#ef4444');
    });

    it('opens stamp dialog pre-filled with placed stamp source on edit', () => {
      component.stampDataUrl.set('data:image/png;base64,STAMP');
      component.stampSource.set({
        kind: 'text',
        lines: ['ACME CORP'],
        shape: 'circle',
        color: '#0f766e'
      });
      component.onPaletteTileEnter('stamp', enterEvt);
      fixture.detectChanges();

      const stampField = component.fields()[0];
      expect(stampField.type).toBe('stamp');

      component.openEditStamp(stampField);
      expect(component.showStampDialog()).toBe(true);
      expect(component.editingStampField()?.id).toBe(stampField.id);
      expect(component.editingStampField()?.stampSource).toEqual(stampField.stampSource);
    });

    it('allows updating placed signature field directly via openEditSignature and onSignatureApplied', () => {
      component.signatureDataUrl.set('data:image/png;base64,ORIGINAL_SIG');
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      const sigField = component.fields()[0];
      expect(sigField.type).toBe('signature');
      expect(sigField.imageDataUrl).toBe('data:image/png;base64,ORIGINAL_SIG');

      // User initiates edit on placed signature
      component.openEditSignature(sigField);
      expect(component.signatureDialogKind()).toBe('signature');
      expect(component.editingSignatureField()?.id).toBe(sigField.id);

      // User applies new signature from dialog
      component.onSignatureApplied({
        imageDataUrl: 'data:image/png;base64,UPDATED_SIG',
        color: '#0F766E',
        mode: 'type',
        text: 'Updated Signature'
      });
      fixture.detectChanges();

      expect(component.signatureDialogKind()).toBeNull();
      expect(component.editingSignatureField()).toBeNull();
      const updated = component.fields().find(f => f.id === sigField.id);
      expect(updated?.imageDataUrl).toBe('data:image/png;base64,UPDATED_SIG');
      expect(updated?.color).toBe('#0F766E');
      expect(updated?.text).toBe('Updated Signature');

      // Undo restores original signature
      component.history.undo();
      const restored = component.fields().find(f => f.id === sigField.id);
      expect(restored?.imageDataUrl).toBe('data:image/png;base64,ORIGINAL_SIG');
    });

    it('allows updating placed date field via updateSelectedDateFormat and setSelectedDateToToday', () => {
      component.onPaletteTileEnter('date', enterEvt);
      fixture.detectChanges();

      const dateField = component.fields()[0];
      expect(dateField.type).toBe('date');
      component.selectedFieldId.set(dateField.id);

      // Update date format of placed field
      component.updateSelectedDateFormat('yyyy-mm-dd');
      fixture.detectChanges();

      let current = component.fields().find(f => f.id === dateField.id);
      expect(current?.dateFormat).toBe('yyyy-mm-dd');
      expect(current?.text).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      // Set to today
      component.setSelectedDateToToday(current!);
      fixture.detectChanges();

      current = component.fields().find(f => f.id === dateField.id);
      expect(current?.text).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      // Undo restores previous date
      component.history.undo();
      component.history.undo();
      const undone = component.fields().find(f => f.id === dateField.id);
      expect(undone?.dateFormat).toBe(dateField.dateFormat);
    });

    it('toggles signing details line under a placed signature field', () => {
      component.signatureDataUrl.set('data:image/png;base64,SIG');
      component.fullName.set('Alice Wonder');
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      const sigField = component.fields()[0];
      const mockEvent = { target: { checked: true } } as unknown as Event;
      component.toggleFieldSigningDetails(sigField, mockEvent);
      fixture.detectChanges();

      const withDetails = component.fields().find(f => f.id === sigField.id);
      expect(withDetails?.showSigningDetailsLine).toBe(true);
      expect(withDetails?.signingDetailsText).toContain('Signed by Alice Wonder');

      // Toggle off
      const mockOff = { target: { checked: false } } as unknown as Event;
      component.toggleFieldSigningDetails(sigField, mockOff);
      fixture.detectChanges();

      const withoutDetails = component.fields().find(f => f.id === sigField.id);
      expect(withoutDetails?.showSigningDetailsLine).toBe(false);
      expect(withoutDetails?.signingDetailsText).toBeUndefined();
    });

    it('allows rotating placed signature field by 90 degrees with undo and redo support', () => {
      component.signatureDataUrl.set('data:image/png;base64,TEST_SIG');
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      const sigField = component.fields()[0];
      expect(sigField.rotation ?? 0).toBe(0);

      // Rotate 90 deg clockwise
      component.rotateField(sigField.id, 90);
      fixture.detectChanges();
      expect(component.fields()[0].rotation).toBe(90);

      // Rotate again -> 180
      component.rotateField(sigField.id, 90);
      fixture.detectChanges();
      expect(component.fields()[0].rotation).toBe(180);

      // Rotate again -> 270
      component.rotateField(sigField.id, 90);
      fixture.detectChanges();
      expect(component.fields()[0].rotation).toBe(270);

      // Rotate again -> 0
      component.rotateField(sigField.id, 90);
      fixture.detectChanges();
      expect(component.fields()[0].rotation).toBe(0);

      // Undo
      component.history.undo();
      expect(component.fields()[0].rotation).toBe(270);

      // Redo
      component.history.redo();
      expect(component.fields()[0].rotation).toBe(0);
    });

    it('handles rotate start and single-click or drag rotation', () => {
      component.signatureDataUrl.set('data:image/png;base64,TEST_SIG');
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      const sigField = component.fields()[0];

      // Single click on rotate handle (no move) -> rotates 90 deg
      const mockEvt = {
        clientX: 100,
        clientY: 50,
        preventDefault: () => {},
        stopPropagation: () => {},
        target: { closest: () => null }
      } as unknown as MouseEvent;

      component.onFieldRotateStart({ event: mockEvt, field: sigField });
      component.onDocumentPointerUp();
      fixture.detectChanges();

      expect(component.fields()[0].rotation).toBe(90);

      // Keydown 'r' rotates by 90 deg
      component.selectedFieldId.set(sigField.id);
      component.onDocumentKeyDown(new KeyboardEvent('keydown', { key: 'r' }));
      fixture.detectChanges();
      expect(component.fields()[0].rotation).toBe(180);
    });

    it('resets signatureDataUrl after placing first signature so user can add a new signature, while updating works for placed fields', () => {
      component.signatureDataUrl.set('data:image/png;base64,FIRST_SIG');
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      // Placed signature receives the image data
      expect(component.fields().length).toBe(1);
      expect(component.fields()[0].imageDataUrl).toBe('data:image/png;base64,FIRST_SIG');

      // signatureDataUrl is cleared so palette tile removes preview and allows adding new signature
      expect(component.signatureDataUrl()).toBeNull();

      // Palette tile click opens dialog to add a new signature
      component.onPaletteTileClick('signature');
      expect(component.signatureDialogKind()).toBe('signature');

      // Applying update to existing placed signature works directly via openEditSignature
      const firstField = component.fields()[0];
      component.openEditSignature(firstField);
      component.onSignatureApplied({
        imageDataUrl: 'data:image/png;base64,UPDATED_SIG',
        mode: 'draw',
        color: '#0F766E'
      });
      fixture.detectChanges();

      expect(component.fields()[0].imageDataUrl).toBe('data:image/png;base64,UPDATED_SIG');
      expect(component.fields()[0].color).toBe('#0F766E');
    });

    it('updates signing details caption with the new signature name when placing multiple distinct signatures', () => {
      component.addSigningDetails.set(true);

      // Create and apply first signature "Insguygy"
      component.signatureDialogKind.set('signature');
      component.onSignatureApplied({
        imageDataUrl: 'data:image/png;base64,SIG_1',
        mode: 'type',
        text: 'Insguygy',
        color: '#14213D'
      });
      fixture.detectChanges();

      // Place first signature
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      expect(component.fields().length).toBe(1);
      const field1 = component.fields()[0];
      expect(field1.text).toBe('Insguygy');
      expect(field1.signingDetailsText).toContain('Signed by Insguygy');

      // Create and apply second signature "guddey"
      component.signatureDialogKind.set('signature');
      component.onSignatureApplied({
        imageDataUrl: 'data:image/png;base64,SIG_2',
        mode: 'type',
        text: 'guddey',
        color: '#14213D'
      });
      fixture.detectChanges();

      // Place second signature
      component.onPaletteTileEnter('signature', enterEvt);
      fixture.detectChanges();

      expect(component.fields().length).toBe(2);
      const field2 = component.fields()[1];
      expect(field2.text).toBe('guddey');
      expect(field2.signingDetailsText).toContain('Signed by guddey');
      expect(field2.signingDetailsText).not.toContain('Insguygy');

      // Updating field 1 via openEditSignature updates its text and caption without altering field 2
      component.openEditSignature(field1);
      component.onSignatureApplied({
        imageDataUrl: 'data:image/png;base64,SIG_1_UPDATED',
        mode: 'type',
        text: 'Tony Stark',
        color: '#0F766E'
      });
      fixture.detectChanges();

      const updatedField1 = component.fields().find(f => f.id === field1.id);
      const unchangedField2 = component.fields().find(f => f.id === field2.id);

      expect(updatedField1?.text).toBe('Tony Stark');
      expect(updatedField1?.signingDetailsText).toContain('Signed by Tony Stark');
      expect(unchangedField2?.text).toBe('guddey');
      expect(unchangedField2?.signingDetailsText).toContain('Signed by guddey');
    });

    it('does not render SIGNER & DOCUMENT DETAILS accordion in sidebar', () => {
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).not.toContain('SIGNER & DOCUMENT DETAILS');
    });

    it('clears exportOutcome on backToEditorFromResult so unsaved-changes guard re-engages and resets workflow setup on resetAll', () => {
      component.signatureDataUrl.set('data:image/png;base64,SIG');
      component.onPaletteTileEnter('signature', enterEvt);
      component.whoSigns.set('several_people');
      component.signType.set('digital_certificate');
      component.exportOutcome.set({ ...sampleOutcome });
      component.stage.set('completed');

      expect(component.hasUnsavedChanges()).toBe(false);
      component.backToEditorFromResult();
      expect(component.stage()).toBe('editor');
      expect(component.exportOutcome()).toBeNull();
      expect(component.hasUnsavedChanges()).toBe(true);

      component.resetAll();
      expect(component.stage()).toBe('upload');
      expect(component.whoSigns()).toBe('only_me');
      expect(component.signType()).toBe('simple');
      expect(component.signers().length).toBe(1);
    });
  });
});

describe('SignSignatureDialogComponent', () => {
  let fixture: ComponentFixture<SignSignatureDialogComponent>;
  let dialog: SignSignatureDialogComponent;
  let storageMock: any;
  let imageMock: any;

  const savedRec: SavedSignatureRecord = {
    id: 'saved-1',
    kind: 'signature',
    pngBlob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }),
    label: 'A. Kumar',
    created: 1700000000000
  };

  beforeEach(async () => {
    if (typeof URL.createObjectURL !== 'function') {
      (URL as any).createObjectURL = vi.fn().mockReturnValue('blob:saved-preview');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:saved-preview');
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      (URL as any).revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
    } as Response);

    storageMock = {
      list: vi.fn().mockResolvedValue([savedRec]),
      save: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      clearAll: vi.fn().mockResolvedValue(undefined),
      getRememberedSignerName: vi.fn().mockReturnValue(''),
      isUnavailable: vi.fn().mockReturnValue(false)
    };
    imageMock = {
      renderTypedSignatureToPngDataUrl: vi.fn().mockReturnValue('data:image/png;base64,iVBORw0KGgo='),
      trimCanvasToPngDataUrl: vi.fn().mockReturnValue('data:image/png;base64,DRAWN'),
      processUploadedSignatureFile: vi.fn().mockResolvedValue({ dataUrl: 'data:image/png;base64,UP' }),
      reprocessUploadedDataUrl: vi.fn().mockResolvedValue('data:image/png;base64,UP2')
    };

    await TestBed.configureTestingModule({
      imports: [SignSignatureDialogComponent],
      providers: [
        { provide: SignatureStorageService, useValue: storageMock },
        { provide: SignatureImageService, useValue: imageMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SignSignatureDialogComponent);
    dialog = fixture.componentInstance;
    fixture.componentRef.setInput('kind', 'signature');
    fixture.componentRef.setInput('initialName', 'Alex Mercer');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads saved signatures, switches tabs, types signature and persists if checked', async () => {
    expect(storageMock.list).toHaveBeenCalledWith('signature');
    expect(dialog.savedRecords().length).toBe(1);

    const applySpy = vi.fn();
    dialog.applied.subscribe(applySpy);

    dialog.activeTab.set('type');
    dialog.typedValue.set('Alex Mercer');
    dialog.saveOnDevice.set(true);
    fixture.detectChanges();

    await dialog.confirmApply();
    expect(imageMock.renderTypedSignatureToPngDataUrl).toHaveBeenCalled();
    expect(storageMock.save).toHaveBeenCalled();
    expect(applySpy).toHaveBeenCalledWith(expect.objectContaining({
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mode: 'type',
      text: 'Alex Mercer'
    }));
  });

  it('deletes individual saved signature and supports clearing all', async () => {
    await dialog.deleteSavedRecord({ ...savedRec, previewUrl: 'blob:saved-preview' });
    expect(storageMock.delete).toHaveBeenCalledWith('saved-1');
    expect(dialog.savedRecords().length).toBe(0);

    await dialog.clearAllSaved();
    expect(storageMock.clearAll).toHaveBeenCalled();
  });
});
