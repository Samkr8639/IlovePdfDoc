import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import { SeoService } from '../../core/services/seo.service';

interface BrandAssetItem {
  id: string;
  name: string;
  category: string;
  format: 'SVG' | 'PNG' | 'ICO';
  dimensions: string;
  filesize: string;
  previewUrl: string;
  downloadUrl: string;
  bgMode: 'light' | 'dark' | 'checker';
  description: string;
  guidelines: string;
}

interface ColorToken {
  name: string;
  role: string;
  hex: string;
  rgb: string;
  cmyk: string;
  isDarkText: boolean;
}

@Component({
  selector: 'app-press-media-kit',
  standalone: true,
  imports: [RouterLink, NgClass],
  templateUrl: './press-media-kit.component.html',
  styleUrl: './press-media-kit.component.css'
})
export class PressMediaKitComponent implements OnInit {
  private seo = inject(SeoService);

  readonly copiedId = signal<string | null>(null);

  readonly officialInfo = {
    name: 'PDFTailor',
    url: 'https://pdftailor.in',
    tagline: 'Private, High-Speed Document Processing in Your Browser',
    founded: 'Production Architecture Active 2026',
    headquarters: 'Distributed / Cloud Edge & Client-Side Execution',
    pressContact: 'jhonesjr01@gmail.com',
    supportRoute: '/contact-us'
  };

  readonly shortBoilerplate = 
    `PDFTailor is a privacy-first web document processing platform providing fast, browser-based PDF utilities. Built with modern WebAssembly and minimal server footprint, PDFTailor empowers users to merge, split, compress, and convert documents without forced accounts, file retention, or invasive ad-tracking networks.`;

  readonly extendedBoilerplate = 
    `PDFTailor is a bespoke web-based document platform engineered for privacy, speed, and usability. By executing supported file manipulations directly inside the user's browser sandbox via WebAssembly and limiting complex conversions to ephemeral, RAM-only processing without permanent disk storage, PDFTailor sets a new standard for document utility confidentiality. The platform provides specialized PDF workflows—including conversion, page extraction, password encryption, and compression—free of mandatory account signups and third-party advertising trackers.`;

  readonly colorTokens: ColorToken[] = [
    {
      name: 'Eggshell Canvas',
      role: 'Page canvas, button surfaces, and card surfaces — warm off-white for calm reading',
      hex: '#FDFCFC',
      rgb: 'rgb(253, 252, 252)',
      cmyk: 'C:0 M:0 Y:0 K:1',
      isDarkText: true
    },
    {
      name: 'Warm Taupe',
      role: 'Section bands, feature cards, and secondary surface level',
      hex: '#F5F3F1',
      rgb: 'rgb(245, 243, 241)',
      cmyk: 'C:3 M:4 Y:5 K:0',
      isDarkText: true
    },
    {
      name: 'Stone Hairline',
      role: 'Hairline borders, dividers, and icon plate backgrounds',
      hex: '#EBE8E4',
      rgb: 'rgb(235, 232, 228)',
      cmyk: 'C:7 M:8 Y:10 K:0',
      isDarkText: true
    },
    {
      name: 'Pure Ink',
      role: 'Primary typography, filled pill CTAs, navigation, and crisp editorial contrast',
      hex: '#000000',
      rgb: 'rgb(0, 0, 0)',
      cmyk: 'C:0 M:0 Y:0 K:100',
      isDarkText: false
    },
    {
      name: 'Violet Spark',
      role: 'Product visual accent inside signature spinners and artwork highlights',
      hex: '#0447FF',
      rgb: 'rgb(4, 71, 255)',
      cmyk: 'C:98 M:72 Y:0 K:0',
      isDarkText: false
    },
    {
      name: 'Ember Orange',
      role: 'Secondary product artwork spark paired cleanly with Violet Spark inside illustrations',
      hex: '#FF4704',
      rgb: 'rgb(255, 71, 4)',
      cmyk: 'C:0 M:72 Y:98 K:0',
      isDarkText: false
    }
  ];

  readonly brandAssets: BrandAssetItem[] = [
    {
      id: 'logo-primary-svg',
      name: 'Primary Brand Logo (Horizontal)',
      category: 'Official Logo / Vector',
      format: 'SVG',
      dimensions: '420 × 90 px (Scalable Vector)',
      filesize: '1.2 KB',
      previewUrl: '/pdftailor-logo.svg',
      downloadUrl: '/pdftailor-logo.svg',
      bgMode: 'light',
      description: 'The standard horizontal brandmark featuring the Studio Notebook emblem and wordmark.',
      guidelines: 'Use on Eggshell (#FDFCFC) or Warm Taupe (#F5F3F1) backgrounds. Maintain at least 24px clear margin around all sides.'
    },
    {
      id: 'logo-white-svg',
      name: 'White / Reverse Brand Logo',
      category: 'Official Logo / Dark Backgrounds',
      format: 'SVG',
      dimensions: '420 × 90 px (Scalable Vector)',
      filesize: '1.2 KB',
      previewUrl: '/pdftailor-logo-white.svg',
      downloadUrl: '/pdftailor-logo-white.svg',
      bgMode: 'dark',
      description: 'The inverted Eggshell wordmark variant designed specifically for Pure Ink (#000000) containers and video overlays.',
      guidelines: 'Exclusively for Pure Ink (#000000) or deep charcoal backgrounds. Do not apply over light surfaces.'
    },
    {
      id: 'mark-teal-svg',
      name: 'Brand Symbol / App Icon',
      category: 'Logomark / Icon',
      format: 'SVG',
      dimensions: '120 × 120 px (Scalable Vector)',
      filesize: '0.9 KB',
      previewUrl: '/pdftailor-icon.svg',
      downloadUrl: '/pdftailor-icon.svg',
      bgMode: 'light',
      description: 'Standalone tailored document symbol with signature spark for mobile app icons, favicons, and avatars.',
      guidelines: 'Minimum rendering size is 24 × 24 px. Do not alter internal proportions.'
    },
    {
      id: 'mark-white-svg',
      name: 'White App Icon / Symbol',
      category: 'Logomark / Icon',
      format: 'SVG',
      dimensions: '120 × 120 px (Scalable Vector)',
      filesize: '0.9 KB',
      previewUrl: '/pdftailor-icon-white.svg',
      downloadUrl: '/pdftailor-icon-white.svg',
      bgMode: 'dark',
      description: 'White monochrome tailored document emblem for dark surfaces.',
      guidelines: 'Use on dark surfaces or inverted themes.'
    },
    {
      id: 'favicon-ico',
      name: 'Browser Favicon Package',
      category: 'Web Asset',
      format: 'ICO',
      dimensions: 'Multi-resolution (16/32/48 px)',
      filesize: '15.1 KB',
      previewUrl: '/favicon.ico',
      downloadUrl: '/favicon.ico',
      bgMode: 'light',
      description: 'Standard multi-layer ICO container for browser tab headers and bookmark icons.',
      guidelines: 'Use strictly for browser tab bookmarks and application shortcut links.'
    }
  ];

  readonly confirmedFacts = [
    {
      title: 'Browser-Local Execution',
      detail: 'Core PDF manipulations (merging, splitting, page rotation) run directly inside client WebAssembly, requiring zero cloud upload.'
    },
    {
      title: 'Ephemeral Cloud Architecture',
      detail: 'Complex document conversions execute in isolated, RAM-only server environments with automated memory wipe upon file completion.'
    },
    {
      title: 'Zero Forced Accounts',
      detail: 'Users can convert, merge, compress, and edit documents immediately without registration, passwords, or credit card collection.'
    },
    {
      title: 'No Third-Party Ad Trackers',
      detail: 'PDFTailor contains zero Meta pixels, Google AdSense tags, or behavioral remarketing beacons. We do not sell user data.'
    },
    {
      title: '20+ Specialized Utilities',
      detail: 'Comprehensive suite covering PDF conversion (Word, Excel, PowerPoint, JPG), page extraction, OCR, compression, encryption, and repair.'
    },
    {
      title: 'Universal Device Support',
      detail: 'Fully responsive web application optimized for modern Chromium, WebKit, and Gecko browser engines across desktop, tablet, and mobile.'
    }
  ];

  ngOnInit(): void {
    this.seo.setSeoData({
      title: 'Press & Media Kit — Official Brand Assets & Resources | PDFTailor',
      description: 'Download official high-resolution logos, brand guidelines, color palettes, and verified product information for PDFTailor.',
      keywords: [
        'pdftailor press kit',
        'pdftailor media kit',
        'pdftailor logo download',
        'brand assets',
        'official press resources',
        'pdftailor brand kit'
      ],
      canonical: 'https://pdftailor.in/press-media-kit',
      faqs: []
    });
  }

  copyToClipboard(text: string, id: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        this.copiedId.set(id);
        setTimeout(() => {
          if (this.copiedId() === id) {
            this.copiedId.set(null);
          }
        }, 2200);
      }).catch(() => {
        this.fallbackCopy(text, id);
      });
    } else {
      this.fallbackCopy(text, id);
    }
  }

  private fallbackCopy(text: string, id: string): void {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      this.copiedId.set(id);
      setTimeout(() => {
        if (this.copiedId() === id) {
          this.copiedId.set(null);
        }
      }, 2200);
    } catch {
      // Ignore
    }
  }
}
