import { TOOL_REGISTRY, ToolDefinition } from '@paperflow/contracts';

const MB = 1024 * 1024;

export interface ToolUploadLimits {
  readonly toolId: string;
  readonly maxFiles: number;
  readonly maxFileSizeBytes: number;
  readonly maxTotalSizeBytes: number;
  readonly singleDocumentMode: boolean;
  readonly nounSingular: string;
  readonly nounPlural: string;
  readonly limitInfo: string;
}

export type UploadRejectionReason = 'count' | 'empty' | 'file-size' | 'total-size' | 'type';

export interface UploadRejectionEvent {
  readonly reason: UploadRejectionReason;
  readonly files: File[];
  readonly message: string;
}

export interface BatchValidationOptions {
  readonly limits: ToolUploadLimits;
  readonly acceptedTypes?: string;
  readonly existingCount?: number;
  readonly existingBytes?: number;
  /** True for workspace "Change file" controls that replace the loaded single document. */
  readonly replaceExisting?: boolean;
}

export interface BatchValidationResult {
  readonly valid: boolean;
  readonly accepted: File[];
  readonly rejected: File[];
  readonly reason?: UploadRejectionReason;
  readonly error: string | null;
}

const TOOL_LIMIT_OVERRIDES: Record<string, Partial<ToolUploadLimits>> = {
  'merge-pdf': {
    maxFiles: 30,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 300 * MB,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: 'Up to 30 files • Max 50 MB each'
  },
  'split-pdf': {
    maxFiles: 1,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 50 * MB,
    singleDocumentMode: true,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: '1 PDF • Max 50 MB'
  },
  'compress-pdf': {
    maxFiles: 20,
    maxFileSizeBytes: 100 * MB,
    maxTotalSizeBytes: 500 * MB,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: 'Up to 20 files • Max 100 MB each'
  },
  'pdf-to-word': {
    maxFiles: 5,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 150 * MB,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: 'Up to 5 files • Max 50 MB each'
  },
  'pdf-to-powerpoint': {
    maxFiles: 10,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 200 * MB,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: 'Up to 10 files • Max 50 MB each'
  },
  'pdf-to-excel': {
    maxFiles: 10,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 200 * MB,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: 'Up to 10 files • Max 50 MB each'
  },
  'word-to-pdf': {
    maxFiles: 10,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 200 * MB,
    nounSingular: 'Word file',
    nounPlural: 'Word files',
    limitInfo: 'Up to 10 files • Max 50 MB each'
  },
  'powerpoint-to-pdf': {
    maxFiles: 10,
    maxFileSizeBytes: 100 * MB,
    maxTotalSizeBytes: 300 * MB,
    nounSingular: 'presentation',
    nounPlural: 'presentations',
    limitInfo: 'Up to 10 presentations • Max 100 MB each'
  },
  'excel-to-pdf': {
    maxFiles: 10,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 200 * MB,
    nounSingular: 'spreadsheet',
    nounPlural: 'spreadsheets',
    limitInfo: 'Up to 10 spreadsheets • Max 50 MB each'
  },
  'edit-pdf': {
    maxFiles: 1,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 50 * MB,
    singleDocumentMode: true,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: '1 PDF • Max 50 MB'
  },
  'pdf-to-jpg': {
    // Workspace is single-document (with "Change file" replacement)
    maxFiles: 1,
    maxFileSizeBytes: 200 * MB,
    maxTotalSizeBytes: 200 * MB,
    singleDocumentMode: true,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: '1 PDF • Max 200 MB'
  },
  'jpg-to-pdf': {
    maxFiles: 300,
    maxFileSizeBytes: 50 * MB,
    maxTotalSizeBytes: 600 * MB,
    nounSingular: 'image',
    nounPlural: 'images',
    limitInfo: 'Up to 300 images • Max 50 MB each'
  },
  'sign-pdf': {
    maxFiles: 1,
    maxFileSizeBytes: 100 * MB,
    maxTotalSizeBytes: 100 * MB,
    singleDocumentMode: true,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: '1 PDF, max 100 MB • Up to 500 pages'
  },
  'watermark-pdf': {
    // UI workspace loads and previews a single PDF at a time ("Change file" replaces active PDF)
    maxFiles: 1,
    maxFileSizeBytes: 100 * MB,
    maxTotalSizeBytes: 100 * MB,
    singleDocumentMode: true,
    nounSingular: 'PDF file',
    nounPlural: 'PDF files',
    limitInfo: '1 PDF, max 100 MB • Up to 500 pages'
  }
};

export const EDIT_PDF_IMAGE_MAX_BYTES = 10 * MB;

/** Resolves canonical upload limits from contracts + tool-specific overrides. */
export function getToolUploadLimits(
  toolOrId: string | ToolDefinition | null | undefined,
  dynamicOverrides?: Partial<ToolUploadLimits>
): ToolUploadLimits {
  const toolDef =
    typeof toolOrId === 'string'
      ? TOOL_REGISTRY.find((t) => t.id === toolOrId)
      : toolOrId || undefined;
  const toolId = (typeof toolOrId === 'string' ? toolOrId : toolDef?.id) || 'default';
  const preset = TOOL_LIMIT_OVERRIDES[toolId] || {};

  const maxFiles = preset.maxFiles ?? toolDef?.maxFiles ?? 10;
  const maxFileSizeBytes = preset.maxFileSizeBytes ?? toolDef?.maxFileSizeBytes ?? 50 * MB;
  const singleDocumentMode = preset.singleDocumentMode ?? maxFiles === 1;
  const maxTotalSizeBytes =
    preset.maxTotalSizeBytes ??
    (maxFiles === 1 ? maxFileSizeBytes : Math.min(Math.max(maxFileSizeBytes * 4, 150 * MB), 500 * MB));
  const nounSingular = preset.nounSingular ?? 'file';
  const nounPlural = preset.nounPlural ?? 'files';
  const limitInfo =
    preset.limitInfo ??
    (maxFiles === 1
      ? `1 ${nounSingular} • Max ${formatLimitSizeMb(maxFileSizeBytes)}`
      : `Up to ${maxFiles} ${nounPlural} • Max ${formatLimitSizeMb(maxFileSizeBytes)} each`);

  return {
    toolId,
    maxFiles,
    maxFileSizeBytes,
    maxTotalSizeBytes,
    singleDocumentMode,
    nounSingular,
    nounPlural,
    limitInfo,
    ...dynamicOverrides
  };
}

export function formatLimitSizeMb(bytes: number): string {
  const mb = bytes / MB;
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

export function formatUploadBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = bytes / MB;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
}

/** Matches a file against a comma-separated accept string (extensions or MIME globs). */
export function matchesAcceptedTypes(file: File, acceptedTypes: string): boolean {
  const tokens = acceptedTypes
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const fileName = (file.name || '').toLowerCase();
  const fileType = (file.type || '').toLowerCase();

  return tokens.some((token) => {
    if (token.startsWith('.')) {
      return fileName.endsWith(token);
    }
    if (token.endsWith('/*')) {
      return fileType.startsWith(token.slice(0, -1));
    }
    return fileType === token;
  });
}

/**
 * Validates file count, type, emptiness, per-file size, and total batch size.
 * Rejects over-count / over-total-size batches cleanly before workspace entry.
 */
export function validateUploadBatch(
  candidates: readonly File[],
  options: BatchValidationOptions
): BatchValidationResult {
  const files = Array.from(candidates || []);
  if (files.length === 0) {
    return { valid: true, accepted: [], rejected: [], error: null };
  }

  const { limits, acceptedTypes, replaceExisting = false } = options;
  const existingCount = replaceExisting ? 0 : Math.max(0, options.existingCount ?? 0);
  const existingBytes = replaceExisting ? 0 : Math.max(0, options.existingBytes ?? 0);

  if (limits.maxFiles > 0 && existingCount + files.length > limits.maxFiles) {
    const message =
      limits.maxFiles === 1
        ? `Only 1 ${limits.nounSingular} can be uploaded at a time.`
        : existingCount > 0
          ? `Maximum ${limits.maxFiles} ${limits.nounPlural} allowed. You currently have ${existingCount} and selected ${files.length}.`
          : `Maximum ${limits.maxFiles} ${limits.nounPlural} can be uploaded at once (selected ${files.length}).`;
    return {
      valid: false,
      accepted: [],
      rejected: files,
      reason: 'count',
      error: message
    };
  }

  const accepted: File[] = [];
  const rejectedType: File[] = [];
  const rejectedEmpty: File[] = [];
  const rejectedSize: File[] = [];

  for (const file of files) {
    if (acceptedTypes && !matchesAcceptedTypes(file, acceptedTypes)) {
      rejectedType.push(file);
      continue;
    }
    if (file.size === 0) {
      rejectedEmpty.push(file);
      continue;
    }
    if (limits.maxFileSizeBytes > 0 && file.size > limits.maxFileSizeBytes) {
      rejectedSize.push(file);
      continue;
    }
    accepted.push(file);
  }

  if (rejectedSize.length > 0) {
    const first = rejectedSize[0];
    const message =
      rejectedSize.length === 1
        ? `"${first.name}" (${formatUploadBytes(first.size)}) exceeds the maximum file size of ${formatLimitSizeMb(limits.maxFileSizeBytes)}.`
        : `${rejectedSize.length} ${limits.nounPlural} exceed the maximum file size of ${formatLimitSizeMb(limits.maxFileSizeBytes)} (e.g. "${first.name}").`;
    return {
      valid: false,
      accepted,
      rejected: [...rejectedSize, ...rejectedEmpty, ...rejectedType],
      reason: 'file-size',
      error: message
    };
  }

  if (rejectedEmpty.length > 0) {
    const first = rejectedEmpty[0];
    return {
      valid: false,
      accepted,
      rejected: [...rejectedEmpty, ...rejectedType],
      reason: 'empty',
      error: `File "${first.name}" is empty (0 bytes).`
    };
  }

  if (rejectedType.length > 0) {
    const first = rejectedType[0];
    const message =
      rejectedType.length === 1
        ? `"${first.name}" is not a supported file type for this tool.`
        : `${rejectedType.length} files were rejected because their file format is not supported.`;
    return {
      valid: false,
      accepted,
      rejected: rejectedType,
      reason: 'type',
      error: message
    };
  }

  const batchBytes = accepted.reduce((sum, f) => sum + f.size, 0);
  if (limits.maxTotalSizeBytes > 0 && existingBytes + batchBytes > limits.maxTotalSizeBytes) {
    return {
      valid: false,
      accepted: [],
      rejected: accepted,
      reason: 'total-size',
      error: `Total upload size (${formatUploadBytes(existingBytes + batchBytes)}) exceeds the maximum batch limit of ${formatLimitSizeMb(limits.maxTotalSizeBytes)}.`
    };
  }

  return {
    valid: true,
    accepted,
    rejected: [],
    error: null
  };
}
