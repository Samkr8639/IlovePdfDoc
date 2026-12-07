import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ContactService } from '../../core/services/contact.service';
import { SeoService } from '../../core/services/seo.service';
import { ContactSubmissionResult } from '@paperflow/contracts';

interface ContactFormData {
  name: string;
  email: string;
  subject: string;
  userType: 'individual' | 'company';
  productInterests: Record<string, boolean>;
  message: string;
}

@Component({
  selector: 'app-contact-us',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './contact-us.component.html',
  styleUrl: './contact-us.component.css'
})
export class ContactUsComponent implements OnInit, OnDestroy {
  private readonly contactService = inject(ContactService);
  private readonly seo = inject(SeoService);
  private submitSub: Subscription | null = null;

  readonly currentStep = signal<number>(1);
  readonly isSubmitting = signal<boolean>(false);
  readonly apiError = signal<string | null>(null);
  readonly submissionResult = signal<ContactSubmissionResult | null>(null);

  readonly nameTouched = signal<boolean>(false);
  readonly emailTouched = signal<boolean>(false);

  readonly productInterestOptions: string[] = ['Web', 'Desktop', 'Mobile', 'Signature', 'REST API'];

  formData: ContactFormData = {
    name: '',
    email: '',
    subject: 'Sales',
    userType: 'individual',
    productInterests: {
      Web: true,
      Desktop: false,
      Mobile: false,
      Signature: false,
      'REST API': false
    },
    message: ''
  };

  ngOnInit(): void {
    this.seo.setSeoData({
      title: 'Contact Us - Get in Touch with PDFTailor Support & Sales',
      description: 'Contact PDFTailor to report a problem, get support, inquire about volume licensing, or ask about our 100% in-browser document privacy.',
      keywords: ['contact pdftailor', 'support', 'pdf tools help', 'enterprise licensing'],
      canonical: 'https://pdftailor.in/contact-us',
      faqs: [
        {
          question: 'How fast will I receive a reply?',
          answer: 'Our typical response time is under 4 business hours for technical issues and under 24 hours for general inquiries.'
        },
        {
          question: 'Are my uploaded documents sent with this form?',
          answer: 'No. This form only submits your message and inquiry details. We never access or upload your local documents.'
        }
      ]
    });
  }

  ngOnDestroy(): void {
    this.submitSub?.unsubscribe();
    this.submitSub = null;
  }

  getStepTitle(): string {
    switch (this.currentStep()) {
      case 1: return 'Your Details';
      case 2: return 'Profile & Product';
      case 3: return 'Your Message';
      case 4: return 'Review & Send';
      default: return '';
    }
  }

  isNameValid(): boolean {
    return this.formData.name.trim().length >= 2;
  }

  isEmailValid(): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(this.formData.email.trim());
  }

  getNameErrorMessage(): string {
    if (!this.formData.name || this.formData.name.trim().length === 0) {
      return 'Please enter your name.';
    }
    if (this.formData.name.trim().length < 2) {
      return 'Name must be at least 2 characters.';
    }
    return '';
  }

  getEmailErrorMessage(): string {
    if (!this.formData.email || this.formData.email.trim().length === 0) {
      return 'Please enter your email address.';
    }
    if (!this.isEmailValid()) {
      return 'Please enter a valid email address (e.g. name@example.com).';
    }
    return '';
  }

  isStep1Valid(): boolean {
    return (
      this.isNameValid() &&
      this.isEmailValid() &&
      this.formData.subject.trim().length > 0
    );
  }

  goToStep(step: number): void {
    if (this.isSubmitting() || this.submissionResult() !== null) {
      return;
    }
    const clamped = Math.max(1, Math.min(4, Math.trunc(step)));
    this.apiError.set(null);
    if (clamped >= 2) {
      this.nameTouched.set(true);
      this.emailTouched.set(true);
      if (!this.isStep1Valid()) {
        return;
      }
    }
    if (clamped === 4 && this.formData.message.trim().length < 10) {
      this.apiError.set('Please enter a message of at least 10 characters.');
      return;
    }
    this.currentStep.set(clamped);
  }

  getSelectedInterestsString(): string {
    return Object.entries(this.formData.productInterests)
      .filter(([_, checked]) => checked)
      .map(([name]) => name)
      .join(', ');
  }

  submitInquiry(): void {
    if (this.isSubmitting() || this.submissionResult() !== null) {
      return;
    }
    if (!this.isStep1Valid()) {
      this.nameTouched.set(true);
      this.emailTouched.set(true);
      this.currentStep.set(1);
      return;
    }
    if (this.formData.message.trim().length < 10) {
      this.apiError.set('Please enter a message of at least 10 characters.');
      this.currentStep.set(3);
      return;
    }

    const interests = Object.entries(this.formData.productInterests)
      .filter(([_, checked]) => checked)
      .map(([name]) => name);

    const payload = {
      name: this.formData.name.trim(),
      email: this.formData.email.trim(),
      subject: this.formData.subject,
      userType: this.formData.userType,
      productInterests: interests,
      message: this.formData.message.trim()
    };

    this.isSubmitting.set(true);
    this.apiError.set(null);

    this.submitSub?.unsubscribe();
    this.submitSub = this.contactService.submitInquiry(payload).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.submitSub = null;
        if (res && res.success) {
          this.submissionResult.set(res.data);
        } else {
          this.apiError.set('Unexpected response from server. Please try again.');
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.submitSub = null;
        const errMsg = err?.error?.error?.message || 'Could not submit your message. Please check your connection and try again.';
        this.apiError.set(errMsg);
      }
    });
  }

  resetForm(): void {
    this.submitSub?.unsubscribe();
    this.submitSub = null;
    this.isSubmitting.set(false);
    this.submissionResult.set(null);
    this.currentStep.set(1);
    this.apiError.set(null);
    this.nameTouched.set(false);
    this.emailTouched.set(false);
    this.formData = {
      name: '',
      email: '',
      subject: 'Sales',
      userType: 'individual',
      productInterests: {
        Web: true,
        Desktop: false,
        Mobile: false,
        Signature: false,
        'REST API': false
      },
      message: ''
    };
  }
}
