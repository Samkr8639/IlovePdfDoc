import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl, SafeUrl } from '@angular/platform-browser';
import { MergeResult } from '../../../core/services/browser-pdf.service';
import { FileDownloadService } from '../../../core/services/file-download.service';
import { DownloadSuccessComponent } from '../download-success/download-success.component';

export interface NextToolRecommendation {
  route: string;
  name: string;
  description: string;
  icon: 'compress' | 'split' | 'word' | 'powerpoint' | 'excel' | 'merge' | 'edit' | 'sign' | 'jpg';
}

const NEXT_TOOL_POOL: NextToolRecommendation[] = [
  {
    route: '/compress-pdf',
    name: 'Compress PDF',
    description: 'Reduce file size without quality loss',
    icon: 'compress'
  },
  {
    route: '/split-pdf',
    name: 'Split PDF',
    description: 'Extract pages or split into documents',
    icon: 'split'
  },
  {
    route: '/edit-pdf',
    name: 'Edit PDF',
    description: 'Add text, highlights, and shapes',
    icon: 'edit'
  },
  {
    route: '/sign-pdf',
    name: 'Sign PDF',
    description: 'Electronically sign your PDF document',
    icon: 'sign'
  },
  {
    route: '/pdf-to-word',
    name: 'PDF to Word',
    description: 'Convert to editable DOCX format',
    icon: 'word'
  },
  {
    route: '/merge-pdf',
    name: 'Merge PDF',
    description: 'Combine multiple PDFs into one',
    icon: 'merge'
  }
];

@Component({
  selector: 'app-result-view',
  imports: [DownloadSuccessComponent, RouterLink],
  templateUrl: './result-view.component.html',
  styleUrl: './result-view.component.css'
})
export class ResultViewComponent {
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router, { optional: true });
  private fileDownload = inject(FileDownloadService);

  result = input.required<MergeResult>();
  previewPdfUrl = input<string | null>(null);
  title = input<string>('PDFs Merged Successfully!');
  subtitle = input<string>('Your files have been combined into a high-quality PDF document directly in your browser memory.');
  downloadLabel = input<string>('Download Merged PDF');
  savingsText = input<string | null>(null);
  savingsReason = input<string | null>(null);
  restartLabel = input<string>('Process Another File');
  isClientSide = input<boolean>(true);
  privacyTitle = input<string | null>(null);
  privacyMessage = input<string | null>(null);
  nextActionHint = input<string>('Choose another operation to perform on your PDF');
  reset = output<void>();
  /** The main file was saved; not emitted when the Save As dialog is cancelled. */
  downloaded = output<void>();

  effectivePrivacyTitle = computed<string>(() => {
    if (this.privacyTitle()) return this.privacyTitle()!;
    return this.isClientSide() ? 'Zero Server Storage' : 'Zero Server Retention';
  });

  effectivePrivacyMessage = computed<string>(() => {
    if (this.privacyMessage()) return this.privacyMessage()!;
    return this.isClientSide()
      ? "Your documents were processed directly inside your browser's private memory. No files are uploaded to our servers, keeping your data confidential."
      : "Your document was converted securely over an encrypted connection, converted on our server and deleted automatically after 10 minutes.";
  });

  securityBadgeText = computed<string>(() => {
    return this.isClientSide() ? '100% In-Browser' : 'Encrypted & Ephemeral';
  });

  formattedOriginalSize = computed<string | null>(() => {
    return (this.result() as any)?.formattedOriginalSize || null;
  });

  formattedCompressedSize = computed<string>(() => {
    return (this.result() as any)?.formattedCompressedSize || this.result()?.formattedSize || '';
  });

  reductionPercentage = computed<number>(() => {
    return (this.result() as any)?.reductionPercent ?? 0;
  });

  hasOriginalSize = computed<boolean>(() => {
    return !!(this.result() as any)?.formattedOriginalSize;
  });

  showLowSavingsReason = computed<boolean>(() => {
    const res = this.result() as any;
    if (res?.reductionPercent !== undefined) {
      return res.reductionPercent < 5;
    }
    return false;
  });

  effectiveSavingsReason = computed<string>(() => {
    if (this.savingsReason()) return this.savingsReason()!;
    const res = this.result() as any;
    if (res?.savingsReason) return res.savingsReason;
    return 'This PDF is mostly text and already well optimised.';
  });

  showPreview = signal<boolean>(false);

  constructor() {
    effect(() => {
      this.result();
      this.showPreview.set(false);
    });
  }

  recommendedTools = computed<NextToolRecommendation[]>(() => {
    const activeUrl = (this.router?.url || '').split(/[?#]/)[0].replace(/\/+$/, '');
    return NEXT_TOOL_POOL.filter(t => t.route !== activeUrl).slice(0, 4);
  });

  isDocx = computed<boolean>(() => {
    return this.result()?.filename?.toLowerCase().endsWith('.docx') || false;
  });

  private isSafeClientUrl(raw?: string | null): boolean {
    if (!raw) return false;
    return /^(?:blob:|data:image\/(?:png|jpeg|jpg|webp|gif);base64,|data:application\/pdf;base64,)/i.test(raw);
  }

  safeUrl = computed<SafeUrl>(() => {
    const raw = this.result()?.url;
    return this.sanitizer.bypassSecurityTrustUrl(this.isSafeClientUrl(raw) ? raw! : 'about:blank');
  });

  previewUrl = computed<SafeResourceUrl>(() => {
    const rawUrl = this.previewPdfUrl() || this.result()?.previewUrl || this.result()?.url;
    return this.sanitizer.bypassSecurityTrustResourceUrl(this.isSafeClientUrl(rawUrl) ? rawUrl! : 'about:blank');
  });

  isZipArchive = computed<boolean>(() => {
    return this.result()?.filename?.toLowerCase().endsWith('.zip') || false;
  });

  compressedItems = computed<any[]>(() => {
    const raw = (this.result() as any)?.items || [];
    return raw.map((item: any) => ({
      ...item,
      safeUrl: this.sanitizer.bypassSecurityTrustUrl(this.isSafeClientUrl(item.url) ? item.url : 'about:blank')
    }));
  });

  togglePreview(): void {
    this.showPreview.update(show => !show);
  }

  async downloadFile(event?: Event): Promise<void> {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const res = this.result();
    if (!res) return;

    try {
      const outcome = await this.fileDownload.saveFile(res.blob || res.url, res.filename);
      if (outcome !== 'cancelled') this.downloaded.emit();
    } catch {
      // Keep UI quiet — browser may block downloads without a user gesture
    }
  }

  async downloadItem(event: Event, item: { blob?: Blob; url?: string; filename: string }): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    try {
      await this.fileDownload.saveFile(item.blob || item.url || '', item.filename);
    } catch {
      // Ignore cancelled / blocked downloads
    }
  }
}
