import { Routes } from '@angular/router';
import { toolTransitionResolver } from './core/resolvers/tool-transition.resolver';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PDFTailor - Online PDF Converter & Document Tools'
  },
  {
    path: 'merge-pdf',
    loadComponent: () => import('./pages/merge-pdf/merge-pdf.component').then(m => m.MergePdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Merge PDF Online Free - Combine PDF Files Privately | PDFTailor'
  },
  {
    path: 'split-pdf',
    loadComponent: () => import('./pages/tool-placeholder/tool-placeholder.component').then(m => m.ToolPlaceholderComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Split PDF Online - Separate PDF Pages | PDFTailor'
  },
  {
    path: 'compress-pdf',
    loadComponent: () => import('./pages/tool-placeholder/tool-placeholder.component').then(m => m.ToolPlaceholderComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Compress PDF Online | PDFTailor'
  },
  {
    path: 'pdf-to-word',
    loadComponent: () => import('./pages/pdf-to-word/pdf-to-word.component').then(m => m.PdfToWordComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PDF to Word Converter Online | PDFTailor'
  },
  {
    path: 'pdf-to-powerpoint',
    loadComponent: () => import('./pages/pdf-to-powerpoint/pdf-to-powerpoint.component').then(m => m.PdfToPowerPointComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PDF to PowerPoint Converter Online | PDFTailor'
  },
  {
    path: 'pdf-to-excel',
    loadComponent: () => import('./pages/pdf-to-excel/pdf-to-excel.component').then(m => m.PdfToExcelComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PDF to Excel Converter Online - Extract Tables to XLSX | PDFTailor'
  },
  {
    path: 'word-to-pdf',
    loadComponent: () => import('./pages/word-to-pdf/word-to-pdf.component').then(m => m.WordToPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Word to PDF Converter Online - Convert DOCX & DOC to PDF | PDFTailor'
  },
  // COMING SOON / UNRELEASED TOOLS -> Redirect to home so users cannot navigate to them
    {
    path: 'powerpoint-to-pdf',
    loadComponent: () => import('./pages/powerpoint-to-pdf/powerpoint-to-pdf.component').then(m => m.PowerPointToPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PowerPoint to PDF Converter Online - Convert PPTX & PPT to PDF | PDFTailor'
  },
  {
    path: 'excel-to-pdf',
    loadComponent: () => import('./pages/excel-to-pdf/excel-to-pdf.component').then(m => m.ExcelToPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Excel to PDF Converter Online - Convert XLSX, XLS, CSV to PDF | PDFTailor'
  },
  {
    path: 'edit-pdf',
    loadComponent: () => import('./pages/edit-pdf/edit-pdf.component').then(m => m.EditPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    canDeactivate: [(comp: any) => comp?.canDeactivate ? comp.canDeactivate() : true],
    title: 'Edit PDF Online Free - Add Text, Shapes & OCR | PDFTailor'
  },
  {
    path: 'pdf-to-jpg',
    loadComponent: () => import('./pages/pdf-to-jpg/pdf-to-jpg.component').then(m => m.PdfToJpgComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'PDF to JPG Converter Online - Extract Images & Convert Pages | PDFTailor'
  },
  {
    path: 'jpg-to-pdf',
    loadComponent: () => import('./pages/jpg-to-pdf/jpg-to-pdf.component').then(m => m.JpgToPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'JPG to PDF Converter Online Free - Convert Images to PDF | PDFTailor'
  },
  {
    path: 'images-to-pdf',
    redirectTo: 'jpg-to-pdf'
  },
  {
    path: 'sign-pdf',
    loadComponent: () => import('./pages/sign-pdf/sign-pdf.component').then(m => m.SignPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    canDeactivate: [(comp: any) => comp?.canDeactivate ? comp.canDeactivate() : true],
    title: 'Sign PDF Online Free - Electronically Sign PDF Documents | PDFTailor'
  },
  {
    path: 'sign/:token',
    loadComponent: () => import('./pages/sign-request/sign-request.component').then(m => m.SignRequestComponent),
    title: 'Review & Sign Document | PDFTailor'
  },
  {
    path: 'watermark-pdf',
    loadComponent: () => import('./pages/watermark-pdf/watermark-pdf.component').then(m => m.WatermarkPdfComponent),
    resolve: { pageTransition: toolTransitionResolver },
    title: 'Watermark PDF Online Free - Stamp Text & Images on PDF | PDFTailor'
  },
  {
    path: 'rotate-pdf',
    redirectTo: ''
  },
  {
    path: 'html-to-pdf',
    redirectTo: ''
  },
  {
    path: 'unlock-pdf',
    redirectTo: ''
  },
  {
    path: 'protect-pdf',
    redirectTo: ''
  },
  {
    path: 'about-us',
    loadComponent: () => import('./pages/about-us/about-us.component').then(m => m.AboutUsComponent),
    title: 'About Us - The Story & Mission Behind PDFTailor | Free & Secure PDF Tools'
  },
  {
    path: 'about',
    redirectTo: 'about-us'
  },
  {
    path: 'contact-us',
    loadComponent: () => import('./pages/contact-us/contact-us.component').then(m => m.ContactUsComponent),
    title: 'Contact - Get in Touch with PDFTailor Support & Sales'
  },
  {
    path: 'contact',
    redirectTo: 'contact-us'
  },
  {
    path: 'privacy-policy',
    loadComponent: () => import('./pages/privacy-policy/privacy-policy.component').then(m => m.PrivacyPolicyComponent),
    title: 'Privacy Policy — PDFTailor Document Processing & Data Protection'
  },
  {
    path: 'privacy',
    redirectTo: 'privacy-policy'
  },
  {
    path: 'terms-and-conditions',
    loadComponent: () => import('./pages/terms-and-conditions/terms-and-conditions.component').then(m => m.TermsAndConditionsComponent),
    title: 'Terms & Conditions — PDFTailor Document Processing & Service Terms'
  },
  {
    path: 'terms',
    redirectTo: 'terms-and-conditions'
  },
  {
    path: 'tos',
    redirectTo: 'terms-and-conditions'
  },
  {
    path: 'gdpr-compliance',
    loadComponent: () => import('./pages/gdpr-compliance/gdpr-compliance.component').then(m => m.GdprComplianceComponent),
    title: 'GDPR Compliance & Data Protection — PDFTailor'
  },
  {
    path: 'gdpr',
    redirectTo: 'gdpr-compliance'
  },
  {
    path: 'security-whitepaper',
    loadComponent: () => import('./pages/security-whitepaper/security-whitepaper.component').then(m => m.SecurityWhitepaperComponent),
    title: 'Security Architecture & Document Processing Whitepaper — PDFTailor'
  },
  {
    path: 'security',
    redirectTo: 'security-whitepaper'
  },
  {
    path: 'whitepaper',
    redirectTo: 'security-whitepaper'
  },
  {
    path: 'cookie-settings',
    loadComponent: () => import('./pages/cookie-settings/cookie-settings.component').then(m => m.CookieSettingsComponent),
    title: 'Cookie Settings & Privacy Preferences — PDFTailor'
  },
  {
    path: 'cookies',
    redirectTo: 'cookie-settings'
  },
  {
    path: 'cookie-preferences',
    redirectTo: 'cookie-settings'
  },
  {
    path: 'press-media-kit',
    loadComponent: () => import('./pages/press-media-kit/press-media-kit.component').then(m => m.PressMediaKitComponent),
    title: 'Press & Media Kit — Official Brand Assets & Resources | PDFTailor'
  },
  {
    path: 'press',
    redirectTo: 'press-media-kit'
  },
  {
    path: 'media-kit',
    redirectTo: 'press-media-kit'
  },
  {
    path: '**',
    redirectTo: ''
  }
];
