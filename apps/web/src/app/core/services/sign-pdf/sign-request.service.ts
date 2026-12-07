import { Injectable } from '@angular/core';
import {
  ApiFeaturesData,
  ApiResponse,
  CreateSignRequestInput,
  PdfPageBoxMetrics,
  SIGN_PDF_FEATURES,
  SignFieldElement,
  SignRequestOrder,
  SignRequestStatus
} from '@paperflow/contracts';
import { environment } from '../../../../environments/environment';

export interface SenderRequestCreateResult {
  requestId: string;
  statusUrl: string;
  senderAccessToken: string;
  expiresAt: string;
  originalSha256: string;
  signerStatusSummaries: Array<{
    id: string;
    name: string;
    email: string;
    status: string;
    orderIndex: number;
  }>;
  devSigningLinks?: Record<string, string>;
}

export interface SenderRequestStatusView {
  requestId: string;
  title: string;
  status: SignRequestStatus;
  order: SignRequestOrder;
  createdAt: string;
  expiresAt: string;
  completedAt?: string;
  originalSha256: string;
  finalSha256?: string;
  auditChainValid: boolean;
  signers: Array<{
    id: string;
    name: string;
    email: string;
    color: string;
    orderIndex: number;
    status: string;
    signedAt?: string;
    declinedReason?: string;
  }>;
  auditLog: Array<{
    id: string;
    at: string;
    actor: string;
    action: string;
  }>;
}

export interface SignerSessionPayload {
  requestId: string;
  title: string;
  message: string;
  senderName: string;
  expiresAt: string;
  order: SignRequestOrder;
  pageCount: number;
  pagesMeta: PdfPageBoxMetrics[];
  signer: {
    id: string;
    name: string;
    email: string;
    color: string;
    status: string;
  };
  isYourTurn: boolean;
  waitingOn?: string;
  requiresOtp?: boolean;
  otpVerified?: boolean;
  assignedFields: SignFieldElement[];
}

export interface CompletedFieldSubmission {
  fieldId: string;
  imageDataUrl?: string;
  text?: string;
  checked?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class SignRequestService {
  private readonly baseUrl = environment.apiBaseUrl || '/api/v1';
  private csrfToken: string | null = null;
  private csrfPromise: Promise<string> | null = null;
  private readonly senderOtpTokens = new Map<string, string>();
  private lastVerifiedSenderEmail: string | null = null;
  private readonly signerOtpTokens = new Map<string, string>();

  clearSenderOtpToken(email?: string): void {
    if (email) {
      const normalized = email.trim().toLowerCase();
      this.senderOtpTokens.delete(normalized);
      if (this.lastVerifiedSenderEmail === normalized) {
        this.lastVerifiedSenderEmail = null;
      }
    } else {
      this.senderOtpTokens.clear();
      this.lastVerifiedSenderEmail = null;
    }
  }

  clearSignerOtpToken(token?: string): void {
    if (token) {
      this.signerOtpTokens.delete(token);
    } else {
      this.signerOtpTokens.clear();
    }
  }

  private getSenderOtpTokenFor(email?: string): string | undefined {
    const normalized = email?.trim().toLowerCase();
    if (normalized && this.senderOtpTokens.has(normalized)) {
      return this.senderOtpTokens.get(normalized);
    }
    if (this.lastVerifiedSenderEmail) {
      return this.senderOtpTokens.get(this.lastVerifiedSenderEmail);
    }
    return undefined;
  }

  async getFeatures(signal?: AbortSignal): Promise<ApiFeaturesData> {
    if (!SIGN_PDF_FEATURES.requestSignatures) {
      return { signRequestsEnabled: false };
    }
    try {
      const res = await fetch(`${this.baseUrl}/features`, { signal });
      if (!res.ok) {
        return { signRequestsEnabled: false };
      }
      const json = (await res.json()) as ApiResponse<ApiFeaturesData>;
      return json?.data || { signRequestsEnabled: false };
    } catch {
      return { signRequestsEnabled: false };
    }
  }

  async ensureCsrfToken(signal?: AbortSignal, forceRefresh = false): Promise<string> {
    if (forceRefresh) {
      this.csrfToken = null;
    }
    if (this.csrfToken) return this.csrfToken;
    if (!this.csrfPromise) {
      this.csrfPromise = (async () => {
        const res = await fetch(`${this.baseUrl}/sign/csrf`, {
          credentials: 'include'
        });
        if (!res.ok) {
          throw new Error(await this.extractErrorMessage(res, 'Remote signing requests are currently disabled.'));
        }
        const json = (await res.json()) as ApiResponse<{ csrfToken: string }>;
        const token = json.data?.csrfToken || '';
        this.csrfToken = token || null;
        return token;
      })().finally(() => {
        this.csrfPromise = null;
      });
    }
    if (!signal) {
      return this.csrfPromise;
    }
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    return Promise.race([
      this.csrfPromise,
      new Promise<never>((_, reject) => {
        const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
        signal.addEventListener('abort', onAbort, { once: true });
      })
    ]);
  }

  private async fetchWithCsrf(
    url: string,
    buildInit: (csrf: string) => RequestInit,
    signal?: AbortSignal
  ): Promise<Response> {
    let csrf = await this.ensureCsrfToken(signal);
    let res = await fetch(url, { ...buildInit(csrf), signal });
    if (res.status === 403) {
      try {
        const cloned = res.clone();
        const errJson = await cloned.json();
        if (errJson?.error?.code === 'CSRF_INVALID') {
          csrf = await this.ensureCsrfToken(signal, true);
          res = await fetch(url, { ...buildInit(csrf), signal });
        }
      } catch {
        // Not a CSRF JSON response; return original 403
      }
    }
    return res;
  }

  async getSignerSession(token: string, signal?: AbortSignal): Promise<SignerSessionPayload> {
    const signerOtp = this.signerOtpTokens.get(token);
    const res = await fetch(`${this.baseUrl}/sign/t/${encodeURIComponent(token)}`, {
      credentials: 'include',
      headers: signerOtp ? { 'x-signer-otp-token': signerOtp } : undefined,
      signal
    });
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Unable to open signing link.'));
    }
    const json = (await res.json()) as ApiResponse<SignerSessionPayload>;
    return json.data;
  }

  async startSignerOtp(
    token: string,
    signal?: AbortSignal
  ): Promise<{ sent: boolean; expiresInSeconds: number }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/t/${encodeURIComponent(token)}/otp/start`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'x-csrf-token': csrf } : undefined
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Failed to send verification code.'));
    }
    const json = (await res.json()) as ApiResponse<{ sent: boolean; expiresInSeconds: number }>;
    return json.data;
  }

  async verifySignerOtp(
    token: string,
    code: string,
    signal?: AbortSignal
  ): Promise<{ verified: boolean; signerOtpToken?: string }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/t/${encodeURIComponent(token)}/otp/verify`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        },
        body: JSON.stringify({ code })
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Invalid verification code.'));
    }
    const json = (await res.json()) as ApiResponse<{ verified: boolean; signerOtpToken?: string }>;
    if (json.data?.signerOtpToken) {
      this.signerOtpTokens.set(token, json.data.signerOtpToken);
    }
    return json.data;
  }

  async fetchSignerPdfBytes(token: string, signal?: AbortSignal): Promise<Uint8Array> {
    const signerOtp = this.signerOtpTokens.get(token);
    const res = await fetch(`${this.baseUrl}/sign/t/${encodeURIComponent(token)}/document`, {
      credentials: 'include',
      headers: signerOtp ? { 'x-signer-otp-token': signerOtp } : undefined,
      signal
    });
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Unable to load document PDF.'));
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  async completeSigner(
    token: string,
    payload: { consentGiven: boolean; completedFields: CompletedFieldSubmission[] },
    signal?: AbortSignal
  ): Promise<{ status: 'partial' | 'completed'; completedAt?: string; finalSha256?: string }> {
    const signerOtp = this.signerOtpTokens.get(token);
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/t/${encodeURIComponent(token)}/complete`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
          ...(signerOtp ? { 'x-signer-otp-token': signerOtp } : {})
        },
        body: JSON.stringify(payload)
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not submit signature.'));
    }
    const json = (await res.json()) as ApiResponse<{ status: 'partial' | 'completed'; completedAt?: string; finalSha256?: string }>;
    return json.data;
  }

  async declineSigner(token: string, reason: string, signal?: AbortSignal): Promise<{ status: 'declined' }> {
    const signerOtp = this.signerOtpTokens.get(token);
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/t/${encodeURIComponent(token)}/decline`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
          ...(signerOtp ? { 'x-signer-otp-token': signerOtp } : {})
        },
        body: JSON.stringify({ reason })
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not decline document.'));
    }
    const json = (await res.json()) as ApiResponse<{ status: 'declined' }>;
    return json.data;
  }

  async startSenderOtp(
    email: string,
    signal?: AbortSignal
  ): Promise<{ sent: boolean; expiresInSeconds: number; _devOtpCode?: string }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/sender/verify-start`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        },
        body: JSON.stringify({ email })
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Failed to send verification code.'));
    }
    const json = (await res.json()) as ApiResponse<{ sent: boolean; expiresInSeconds: number; _devOtpCode?: string }>;
    return json.data;
  }

  async verifySenderOtp(
    email: string,
    code: string,
    signal?: AbortSignal
  ): Promise<{ verified: boolean; verificationToken?: string }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/sender/verify-confirm`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        },
        body: JSON.stringify({ email, code })
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Invalid verification code.'));
    }
    const json = (await res.json()) as ApiResponse<{ verified: boolean; verificationToken?: string }>;
    if (json.data?.verificationToken) {
      const normalized = email.trim().toLowerCase();
      this.senderOtpTokens.set(normalized, json.data.verificationToken);
      this.lastVerifiedSenderEmail = normalized;
    }
    return json.data;
  }

  async createRequest(
    pdfBytes: Uint8Array,
    filename: string,
    payload: CreateSignRequestInput,
    signal?: AbortSignal
  ): Promise<SenderRequestCreateResult> {
    const senderEmail = payload.senderEmail?.trim().toLowerCase();
    const senderOtp = this.getSenderOtpTokenFor(senderEmail);
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/requests`,
      (csrf) => {
        const form = new FormData();
        form.append('file', new Blob([pdfBytes.slice(0).buffer], { type: 'application/pdf' }), filename);
        form.append('payload', JSON.stringify(payload));
        const headers: Record<string, string> = {};
        if (csrf) headers['x-csrf-token'] = csrf;
        if (senderOtp) headers['x-sender-otp-token'] = senderOtp;
        return {
          method: 'POST',
          credentials: 'include',
          headers: Object.keys(headers).length ? headers : undefined,
          body: form
        };
      },
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not create signature request.'));
    }
    if (senderOtp) {
      this.clearSenderOtpToken(senderEmail || this.lastVerifiedSenderEmail || undefined);
    }
    const json = (await res.json()) as ApiResponse<SenderRequestCreateResult>;
    return json.data;
  }

  async getRequestStatus(
    requestId: string,
    senderToken: string,
    signal?: AbortSignal
  ): Promise<SenderRequestStatusView> {
    const res = await fetch(`${this.baseUrl}/sign/requests/${encodeURIComponent(requestId)}`, {
      credentials: 'include',
      headers: { 'x-sender-token': senderToken },
      signal
    });
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not load request status.'));
    }
    const json = (await res.json()) as ApiResponse<SenderRequestStatusView>;
    return json.data;
  }

  async resendSigner(
    requestId: string,
    senderToken: string,
    signerId: string,
    newEmail?: string,
    signal?: AbortSignal
  ): Promise<{ resent: boolean; email: string; devSigningUrl?: string }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/requests/${encodeURIComponent(requestId)}/resend`,
      (csrf) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-sender-token': senderToken,
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        },
        body: JSON.stringify({ signerId, ...(newEmail ? { newEmail } : {}) })
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not resend invitation.'));
    }
    const json = (await res.json()) as ApiResponse<{ resent: boolean; email: string; devSigningUrl?: string }>;
    return json.data;
  }

  async cancelRequest(
    requestId: string,
    senderToken: string,
    signal?: AbortSignal
  ): Promise<{ status: 'cancelled' }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/requests/${encodeURIComponent(requestId)}`,
      (csrf) => ({
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'x-sender-token': senderToken,
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        }
      }),
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Could not cancel signature request.'));
    }
    const json = (await res.json()) as ApiResponse<{ status: 'cancelled' }>;
    return json.data;
  }

  async downloadFinalPdf(
    requestId: string,
    senderToken: string,
    signal?: AbortSignal
  ): Promise<Blob> {
    const res = await fetch(`${this.baseUrl}/sign/requests/${encodeURIComponent(requestId)}/final`, {
      credentials: 'include',
      headers: { 'x-sender-token': senderToken },
      signal
    });
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Final signed PDF is not available yet.'));
    }
    return res.blob();
  }

  async downloadCertificatePdf(
    requestId: string,
    senderToken: string,
    signal?: AbortSignal
  ): Promise<Blob> {
    const res = await fetch(`${this.baseUrl}/sign/requests/${encodeURIComponent(requestId)}/certificate`, {
      credentials: 'include',
      headers: { 'x-sender-token': senderToken },
      signal
    });
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Certificate of completion is not available yet.'));
    }
    return res.blob();
  }

  async signWithCertificateOnServer(
    pdfBytes: Uint8Array,
    filename: string,
    certFile: File,
    password: string,
    reason?: string,
    location?: string,
    signal?: AbortSignal
  ): Promise<{ blob: Blob; signerCn: string; issuerCn: string }> {
    const res = await this.fetchWithCsrf(
      `${this.baseUrl}/sign/certificate-sign`,
      (csrf) => {
        const form = new FormData();
        form.append('pdf', new Blob([pdfBytes.slice(0).buffer], { type: 'application/pdf' }), filename);
        form.append('certificate', certFile, certFile.name);
        form.append('password', password);
        if (reason?.trim()) form.append('reason', reason.trim());
        if (location?.trim()) form.append('location', location.trim());
        return {
          method: 'POST',
          credentials: 'include',
          headers: csrf ? { 'x-csrf-token': csrf } : undefined,
          body: form
        };
      },
      signal
    );
    if (!res.ok) {
      throw new Error(await this.extractErrorMessage(res, 'Certificate signing failed. Check your certificate and password.'));
    }
    const safeDecode = (val: string | null, fallback: string): string => {
      if (!val) return fallback;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    };
    const blob = await res.blob();
    return {
      blob,
      signerCn: safeDecode(res.headers.get('X-Signer-CN'), 'Certificate Signer'),
      issuerCn: safeDecode(res.headers.get('X-Signer-Issuer'), 'Unknown Issuer')
    };
  }

  private async extractErrorMessage(res: Response, fallback: string): Promise<string> {
    try {
      const json = await res.json();
      return json?.error?.message || fallback;
    } catch {
      return fallback;
    }
  }
}
