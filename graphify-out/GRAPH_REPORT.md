# Graph Report - PDF-Tool  (2026-12-11)

## Corpus Check
- 471 files · ~530,574 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 65 file(s) not represented in the graph (top: .css 39, .woff 14, (none) 7)

## Summary
- 7560 nodes · 17273 edges · 243 communities (155 shown, 88 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 471 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9438d581`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- pdf.worker.min.mjs
- ooxml-security.ts
- jpg-to-pdf.component.ts
- powerpoint-to-pdf.service.ts
- DropzoneComponent
- src/app.ts
- shadow
- TextEditElement
- pdf-decrypt.ts
- .createDocumentHandler
- .success
- ConnectionSetNamespace
- StringObject
- detect.ts
- pt-faq-accordion.component.ts
- HeroParticlesComponent
- warn
- compileCharString
- OptionObject
- getInteger
- RefSetCache
- SignFieldElement
- PdfContentRedactor
- .#B
- EditPdfComponent
- pdf-content-redactor.ts
- pdf-to-powerpoint/index.ts
- Jbig2Error
- ContentObject
- excel-to-pdf.component.ts
- XRef
- @angular/core
- angular.json
- pdf-to-jpg.component.ts
- ChunkedStreamManager
- getPdfColorArray
- pdf-export-fonts.ts
- pkcs12-browser.ts
- shadow
- api/package.json
- word-to-pdf.service.ts
- pdf-size-report.ts
- PageOperationsController
- SignPdfComponent
- CFFCompiler
- TemplateNamespace
- CMap
- Annotation
- OfficeConversionPool
- web/package.json
- XFAFactory
- TextMeasure
- ExpressionBuilderVisitor
- edit-pdf.component.ts
- ColorSpace
- AnimationService
- SignSignatureDialogComponent
- .announce
- Jt
- IntegerObject
- SignatureStorageService
- Glyph
- info
- page-layout.controller.ts
- hero-particle-icons.ts
- GuidedTourService
- unreachable
- FontInfo
- hero-particle-physics.ts
- edit-pdf-ocr.ts
- jpg-to-pdf.models.ts
- PageTransitionService
- JpgToPdfService
- sign.route.ts
- BasePdfManager
- CFFParser
- .getTextContent
- pdf-page-images.ts
- HeaderComponent
- SigningRequestRepository
- SigningRequestRecord
- benchmark-watermark.ts
- ToolPlaceholderComponent
- ImageController
- ExportFontResolver
- .checkAndRepair
- .parseObject
- Builder
- BrowserPdfService
- HomeComponent
- Binder
- watermark-image.service.ts
- ExcelToPdfComponent
- ocr/index.ts
- pdf-to-jpg.service.ts
- MergePdfComponent
- PdfToExcelComponent
- scripts
- SigningRequestRecord
- PDFWorkerStreamReader
- JpgToPdfComponent
- SelectionOverlayComponent
- PageVisibilityTracker
- jpg-to-pdf.service.ts
- watermark-layout.service.ts
- PdfToJpgComponent
- pdf-to-excel.service.ts
- StructTreePage
- XmlObject
- FileDownloadService
- pdf-to-excel.route.ts
- Dict
- sign-workflow.service.ts
- rich-text-sanitizer.ts
- ._create
- XMLParserBase
- ImageProbeService
- sign-core/package.json
- PdfTextExtractionService
- compilerOptions
- typescript
- Stream
- WatermarkTextShaper
- XFAAttribute
- ImageResizer
- file.controller.ts
- pdf-export.service.ts
- pdf-annotations.ts
- SignRequestService
- ConsentService
- .failRun
- ExcelToPdfComponent
- Datasets
- SingleIntersector
- Util
- assert
- sign-workflow.service.ts
- SignFieldType
- SignStampDialogComponent
- compilerOptions
- ref_pdf_lib
- OriginalFace
- CalRGBCS
- OperatorList
- PdfToPowerPointComponent
- watermark-export.service.ts
- generate-fixtures.ts
- NullOptimizer
- WidgetAnnotation
- WatermarkStorageService
- .setBorderStyle
- IccColorSpace
- UploadConsentDialogComponent
- generate-ai-manifests.js
- SmoothScrollService
- BinaryCMapStream
- WatermarkFileSettings
- RefSet
- WidgetAnnotation
- SystemFontInfo
- SignPanelComponent
- scripts
- PDFImage
- WordToPdfComponent
- WatermarkPreviewComponent
- sign-pdf.component.ts
- LabCS
- XFAParser
- ShapeController
- Parser
- PDFBase
- CookieSettingsComponent
- pdf-source-style.service.ts
- FooterComponent
- PostScriptParser
- XhtmlObject
- SignFieldBoxComponent
- post.ts
- MetadataParser
- IdentityToUnicodeMap
- TextLayerController
- PrivacyPolicyComponent
- DeviceRgbCS
- SelectionController
- Type1Parser
- watermark-compliance.service.ts
- SimpleXMLParser
- AESBaseCipher
- XFAObject
- DeviceRgbaCS
- DeviceCmykCS
- ErrorFont
- watermark-export.service.ts
- EvalState
- scripts
- compilerOptions
- ViewportController
- MurmurHash3_64
- .replaceField
- FontFinder
- .constructor
- inspect-docx-rows.mjs
- custom-environment.js
- ContactUsComponent
- serve-prod.mjs
- certificate.ts
- engine.mjs
- serve
- FormatError
- PostScriptStack
- ViewportNavigationService
- MathClamp
- angular-cli
- build
- Button
- options
- web
- about-us.component.ts
- StructElementNode
- TextStyleController
- development
- production
- staging
- document-model.ts
- tunnel.mjs
- pdf-content-redactor.spec.ts
- InMemoryScheduler
- signature_Signature
- Stylesheet
- WatermarkPdfComponent
- PressMediaKitComponent
- web/src/types/fontkit.d.ts
- sign-core/src/types/fontkit.d.ts
- pt-step-list.component.ts
- environment.prod.ts
- environment.staging.ts
- Ui
- contracts/src/index.ts

## God Nodes (most connected - your core abstractions)
1. `XFAObject` - 217 edges
2. `@angular/core` - 199 edges
3. `warn()` - 168 edges
4. `ConfigNamespace` - 141 edges
5. `SignPdfComponent` - 116 edges
6. `TemplateNamespace` - 115 edges
7. `shadow()` - 99 edges
8. `WatermarkPdfComponent` - 93 edges
9. `FormatError` - 88 edges
10. `getStringOption()` - 85 edges

## Surprising Connections (you probably didn't know these)
- `OcrJobItem` --references--> `EditPdfOcrResult`  [EXTRACTED]
  apps/api/src/routes/edit-pdf-ocr.route.ts → packages/contracts/src/edit-pdf-ocr.ts
- `SanitisedPdfResult` --references--> `PdfPageBoxMetrics`  [EXTRACTED]
  apps/api/src/services/sign/sanitise-pdf.ts → packages/contracts/src/sign-pdf.ts
- `TestCaseConfig` --references--> `WatermarkFileSettings`  [EXTRACTED]
  scripts/benchmark-watermark.ts → packages/contracts/src/watermark-pdf.ts
- `WordOutputFileResult` --references--> `PdfToWordMode`  [EXTRACTED]
  apps/api/src/routes/pdf-to-word.route.ts → packages/contracts/src/pdf-to-word.ts
- `PdfToWordJob` --references--> `PdfToWordMode`  [EXTRACTED]
  apps/api/src/routes/pdf-to-word.route.ts → packages/contracts/src/pdf-to-word.ts

## Import Cycles
- None detected.

## Communities (243 total, 88 thin omitted)

### Community 0 - "pdf.worker.min.mjs"
Cohesion: 0.01
Nodes (220): aa, ac, addChildren(), addHex(), adjustWidths(), ae, AES128Cipher, ai (+212 more)

### Community 1 - "ooxml-security.ts"
Cohesion: 0.05
Nodes (74): convertCsvToXlsxBuffer(), CsvConversionResult, detectDelimiter(), detectEncoding(), parseDelimitedText(), convertExcelToPdf(), ExcelConversionItemResult, MAX_PDF_PAGES (+66 more)

### Community 2 - "jpg-to-pdf.component.ts"
Cohesion: 0.13
Nodes (9): ImageAlignmentOption, ImageFitOption, ImageQualityOption, JpgToPdfWarning, MarginOption, MeasurementUnit, PageOrientationOption, PageSizeOption (+1 more)

### Community 3 - "powerpoint-to-pdf.service.ts"
Cohesion: 0.07
Nodes (23): DeckInfo, getDeckInfo(), revokeDeckThumbnail(), ConvertedWordResult, PdfToWordService, ConvertedPowerPointToPdfResult, PowerPointToPdfService, SUPPORTED_EXTENSIONS (+15 more)

### Community 4 - "DropzoneComponent"
Cohesion: 0.12
Nodes (5): clamp(), DropzoneComponent, easeOutBack(), easeOutCubic(), lerp()

### Community 5 - "src/app.ts"
Cohesion: 0.07
Nodes (29): env, envFile, envSchema, openApiSpec, app, apiRateLimiter, contactRateLimiter, conversionRateLimiter (+21 more)

### Community 6 - "shadow"
Cohesion: 0.06
Nodes (10): Catalog, appendIfJavaScriptDict(), parseNestedOrder(), parseOrder(), fetchDest(), fetchRemoteDest(), FileSpec, NameTree (+2 more)

### Community 7 - "TextEditElement"
Cohesion: 0.07
Nodes (12): CommandHistoryService, blockText(), buildSearchRegex(), DocumentSearchService, escapeRegExp(), excerptAround(), replaceInHtml(), SearchMatch (+4 more)

### Community 8 - "pdf-decrypt.ts"
Cohesion: 0.08
Nodes (48): aesCbcDecrypt(), aesCbcEncryptNoPad(), aesKey(), bytesOf(), computeKeyR4(), computeKeyR6(), computeU(), concat() (+40 more)

### Community 9 - ".createDocumentHandler"
Cohesion: 0.08
Nodes (19): AbortException, fetchSync(), Jt, MessageHandler, ParserEOFException, PasswordException, ResponseException, UnknownErrorException (+11 more)

### Community 10 - ".success"
Cohesion: 0.05
Nodes (41): applyAssist(), ariaLabel(), Caption, CheckButton, checkDimensions(), ChoiceList, computeBbox(), ContentArea (+33 more)

### Community 11 - "ConnectionSetNamespace"
Cohesion: 0.06
Nodes (12): connection_set_Uri, ConnectionSetNamespace, EffectiveInputPolicy, EffectiveOutputPolicy, Operation, RootElement, SoapAction, SoapAddress (+4 more)

### Community 12 - "StringObject"
Cohesion: 0.02
Nodes (44): Amd, AppearanceFilter, Base, Certificate, config_Picture, Creator, CurrencySymbol, DatePattern (+36 more)

### Community 13 - "detect.ts"
Cohesion: 0.05
Nodes (79): extractPdfWithOcr(), analyzePdf(), getScanner(), LayoutBox, LayoutImage, LayoutLine, LayoutPage, LayoutSegment (+71 more)

### Community 15 - "HeroParticlesComponent"
Cohesion: 0.10
Nodes (3): HeroParticleIconId, packRenderVertexStaging(), HeroParticlesComponent

### Community 16 - "warn"
Cohesion: 0.04
Nodes (23): addCachedImageOps(), BaseShading, CmykICCBasedCS, convertCidString(), DummyShading, fetchBinaryData(), getTilingPatternIR(), getXfaFontDict() (+15 more)

### Community 17 - "compileCharString"
Cohesion: 0.05
Nodes (25): bytesToString(), parseOperand(), CipherTransform, compileCharString(), CompiledFont, compileGlyf(), FontRendererFactory, getFloat214() (+17 more)

### Community 18 - "OptionObject"
Cohesion: 0.01
Nodes (80): Acrobat7, ADBE_JSConsole, ADBE_JSDebugger, AddSilentPrint, AddViewerPreferences, Attributes, AutoSave, Cache (+72 more)

### Community 19 - "getInteger"
Cohesion: 0.02
Nodes (31): addHTML(), Arc, Area, Border, Comb, config_Area, createLine(), Draw (+23 more)

### Community 20 - "RefSetCache"
Cohesion: 0.04
Nodes (16): AppearanceStreamEvaluator, BaseLocalCache, clearGlobalCaches(), GlobalColorSpaceCache, GlobalImageCache, isDict(), isRefsEqual(), LocalColorSpaceCache (+8 more)

### Community 21 - "SignFieldElement"
Cohesion: 0.10
Nodes (3): AppliedPagesTarget, SignRequestComponent, SignFieldElement

### Community 22 - "PdfContentRedactor"
Cohesion: 0.15
Nodes (11): apply(), bboxOfPoints(), concatBytes(), contains(), encodeLatin1(), intersects(), mul(), PdfContentRedactor (+3 more)

### Community 23 - ".#B"
Cohesion: 0.12
Nodes (4): AlternateCS, ColorSpaceUtils, DeviceGrayCS, PatternCS

### Community 24 - "EditPdfComponent"
Cohesion: 0.05
Nodes (4): KeyboardController, PointerController, StrokeController, EditPdfComponent

### Community 25 - "pdf-content-redactor.ts"
Cohesion: 0.08
Nodes (31): BBox, buildFontMetrics(), cmykToRgb(), colourFromComponents(), ContentOp, decodeParms(), DELIM, encodeName() (+23 more)

### Community 26 - "pdf-to-powerpoint/index.ts"
Cohesion: 0.14
Nodes (13): PdfToPowerPointJob, PowerPointOutputFileResult, OcrPageResult, BuildPptxOptions, ConvertPdfToPptxOptions, ConvertPdfToPptxResult, ConvertedPowerPointResult, PdfToPowerPointService (+5 more)

### Community 27 - "Jbig2Error"
Cohesion: 0.08
Nodes (19): ArithmeticDecoder, ContextCache, decodeBitmap(), decodeIAID(), decodeInteger(), decodeMMRBitmap(), decodeRefinement(), decodeTextRegion() (+11 more)

### Community 28 - "ContentObject"
Cohesion: 0.02
Nodes (23): AlwaysEmbed, BehaviorOverride, BooleanElement, ContentObject, DateElement, DateTime, Decimal, DefaultTypeface (+15 more)

### Community 29 - "excel-to-pdf.component.ts"
Cohesion: 0.09
Nodes (21): ConvertedExcelToPdfResult, ExcelToPdfService, SUPPORTED_EXTENSIONS, ValidatedExcelFile, getSpreadsheetSheetNames(), SheetInfo, ConvertedExcelFileItem, ExcelMargins (+13 more)

### Community 30 - "XRef"
Cohesion: 0.11
Nodes (4): InvalidPDFException, XRef, XRefEntryException, XRefParseException

### Community 31 - "@angular/core"
Cohesion: 0.03
Nodes (52): gsap@^3.15.0, @ngx-translate/core@^18.1.0, App, appConfig, routes, ServerActionGuard, DEFAULT_EN_TRANSLATIONS, toolTransitionResolver() (+44 more)

### Community 32 - "angular.json"
Cohesion: 0.25
Nodes (7): cli, analytics, packageManager, newProjectRoot, projects, $schema, version

### Community 33 - "pdf-to-jpg.component.ts"
Cohesion: 0.06
Nodes (48): CompressedPdfItem, CompressPdfResult, MergeResult, SplitPdfOptions, SplitPdfOutputFile, SplitPdfResult, ValidatedPdfFile, LayoutService (+40 more)

### Community 34 - "ChunkedStreamManager"
Cohesion: 0.08
Nodes (5): arrayBuffersToBytes(), ChunkedStream, ChunkedStreamManager, MissingDataException, NetworkPdfManager

### Community 35 - "getPdfColorArray"
Cohesion: 0.20
Nodes (6): getPdfColorArray(), getQuadPoints(), getRgbColor(), isNumberArray(), LinkAnnotation, lookupRect()

### Community 36 - "pdf-export-fonts.ts"
Cohesion: 0.11
Nodes (12): SourceFontInfo, WIN_ANSI_HIGH, classifyFamily(), COMPLEX_SCRIPT, defaultFontLoader(), DrawTextOptions, FamilyClass, FONT_URLS (+4 more)

### Community 37 - "pkcs12-browser.ts"
Cohesion: 0.14
Nodes (26): SignExportService, RFC-5652, Asn1Node, buildDetachedCmsSignedData(), concatBytes(), decodeOid(), decryptPbes2(), derInt() (+18 more)

### Community 38 - "shadow"
Cohesion: 0.04
Nodes (13): AnnotationFactory, createValidAbsoluteUrl(), decodeString(), FeatureTest, find(), getNewAnnotationsMap(), isName(), objectSize() (+5 more)

### Community 39 - "api/package.json"
Cohesion: 0.04
Nodes (71): dependencies, cors@^2.8.5, docx@^9.14.0, dotenv@^16.4.7, exceljs@^4.4.0, express@^4.21.2, express-rate-limit@^8.7.1, fast-xml-parser@^5.11.2 (+63 more)

### Community 40 - "word-to-pdf.service.ts"
Cohesion: 0.16
Nodes (9): ConvertedWordToPdfResult, SUPPORTED_EXTENSIONS, ValidatedWordFile, WordToPdfService, ConvertedPdfFileItem, WordToPdfImageQuality, WordToPdfJobResponse, WordToPdfOptions (+1 more)

### Community 41 - "pdf-size-report.ts"
Cohesion: 0.10
Nodes (26): analyzePdfSize(), CategorySummary, ContentStreamDetail, extractImagePlacementsFromPdfjs(), FontDetail, formatBytes(), ImageDetail, isBinaryAvailable() (+18 more)

### Community 44 - "CFFCompiler"
Cohesion: 0.09
Nodes (4): CFFCompiler, CFFFont, CFFIndex, CFFOffsetTracker

### Community 45 - "TemplateNamespace"
Cohesion: 0.01
Nodes (53): Assist, Barcode, BatchOutput, Bind, BindItems, Bookend, Break, BreakAfter (+45 more)

### Community 47 - "Annotation"
Cohesion: 0.08
Nodes (3): Annotation, Body, PopupAnnotation

### Community 49 - "web/package.json"
Cohesion: 0.05
Nodes (58): dependencies, @angular/cdk@^22.2.4, @angular/common@^22.2.0, @angular/compiler@^22.2.0, @angular/core@^22.2.0, @angular/material@^22.2.4, @angular/platform-browser@^22.2.0, @angular/router@^22.2.0 (+50 more)

### Community 51 - "TextMeasure"
Cohesion: 0.19
Nodes (3): FontSelector, text_FontInfo, TextMeasure

### Community 52 - "ExpressionBuilderVisitor"
Cohesion: 0.07
Nodes (13): AstArgument, AstBinaryOperation, AstLiteral, AstMin, AstNode, AstVariable, AstVariableDefinition, buildAddOperation() (+5 more)

### Community 53 - "edit-pdf.component.ts"
Cohesion: 0.04
Nodes (30): SpotlightRect, TourConfig, TourStep, EDIT_PDF_IMAGE_MAX_BYTES, CropMaskComponent, EditPdfHeroComponent, EditPdfTopNavComponent, FindBarComponent (+22 more)

### Community 57 - ".announce"
Cohesion: 0.14
Nodes (3): DefaultDateOption, formatSigningDate(), SignDateFormat

### Community 58 - "Jt"
Cohesion: 0.08
Nodes (24): adjustMapping(), buildComponentData(), buildHuffmanTable(), decodeScan(), decodeBlock(), decodeHuffman(), decodeMcu(), readBit() (+16 more)

### Community 59 - "IntegerObject"
Cohesion: 0.05
Nodes (13): AdjustData, AdobeExtensionLevel, CompressObjectStream, Copies, CurrentPage, IntegerObject, Level, MsgId (+5 more)

### Community 61 - "Glyph"
Cohesion: 0.07
Nodes (6): CompositeGlyph, Contour, GlyfTable, Glyph, GlyphHeader, SimpleGlyph

### Community 62 - "info"
Cohesion: 0.33
Nodes (3): CCITTFaxDecoder, sanitizeTTProgram(), info()

### Community 63 - "page-layout.controller.ts"
Cohesion: 0.10
Nodes (17): CropPanelComponent, HeaderFooterPanelComponent, PageCrop, PageLayoutController, PageLayoutHost, buildHeaderFooter(), HeaderFooterSettings, isHeaderFooter() (+9 more)

### Community 64 - "hero-particle-icons.ts"
Cohesion: 0.13
Nodes (25): buildFallbackGeometry(), COLOR_MAP, createSeededRng(), DESKTOP_PARTICLE_COUNT, drawDocumentBasePath(), drawDocumentFoldCrease(), drawParticleActionBanner(), FALLBACK_2D_MOBILE_COUNT (+17 more)

### Community 66 - "unreachable"
Cohesion: 0.11
Nodes (3): BaseStream, Pattern, unreachable()

### Community 68 - "hero-particle-physics.ts"
Cohesion: 0.04
Nodes (60): clamp(), clamp01(), computeExpectedRutherfordDeflection(), createParticlePhysicsWorkerSource(), finiteOr(), ParticleSimulationBuffers, ParticleWorkerStepMessage, PHYSICS_AMBIENT_FORCE (+52 more)

### Community 69 - "edit-pdf-ocr.ts"
Cohesion: 0.06
Nodes (37): @napi-rs/canvas@^0.1.80, ocrRateLimiter, editPdfOcrRouter, JOB_RETENTION_MS, OCR_MAX_FILE_SIZE, OCR_MAX_PAGES, OcrJobItem, ocrJobStore (+29 more)

### Community 70 - "jpg-to-pdf.models.ts"
Cohesion: 0.16
Nodes (8): JpgToPdfImageItem, JpgToPdfOptions, INCH_TO_PT, MAX_PDF_PAGE_DIM_PT, MiniPreviewStyle, MM_TO_PT, OptionsValidationErrors, PageLayoutService

### Community 72 - "JpgToPdfService"
Cohesion: 0.21
Nodes (4): ComputedPageLayout, JpgToPdfBuildResult, JpgToPdfProgress, JpgToPdfService

### Community 73 - "sign.route.ts"
Cohesion: 0.09
Nodes (22): isSignRequestsEnabled(), certUpload, csrfProtection(), getSenderOtpToken(), getSignerOtpToken(), parseCookies(), requireSignRequestsEnabled(), signCreateRateLimiter (+14 more)

### Community 75 - "CFFParser"
Cohesion: 0.06
Nodes (10): CFF, CFFCharset, CFFDict, CFFHeader, CFFParser, CFFPrivateDict, CFFStrings, CFFTopDict (+2 more)

### Community 76 - ".getTextContent"
Cohesion: 0.14
Nodes (15): addFakeSpaces(), appendEOL(), applyInverseRotation(), buildTextContentItem(), compareWithLastPosition(), ensureTextContentItem(), flushTextContentItem(), getCurrentTextTransform() (+7 more)

### Community 77 - "pdf-page-images.ts"
Cohesion: 0.06
Nodes (28): PageImageSource, PageStructureService, isImportedElement(), isImportedUnchanged(), writeAnnotations(), removeUnreachableObjects(), streamBytes(), PdfExportService (+20 more)

### Community 80 - "SigningRequestRecord"
Cohesion: 0.11
Nodes (4): DiskSigningRequestRepository, writeJsonAtomic(), InMemorySigningRequestRepository, SigningRequestRecord

### Community 81 - "benchmark-watermark.ts"
Cohesion: 0.14
Nodes (12): WatermarkTokenContext, WatermarkTokenService, BenchmarkResult, buildTestConfigs(), computeP95(), DIMENSIONS, generateMarkdownReport(), generateSamplePdf() (+4 more)

### Community 84 - "ExportFontResolver"
Cohesion: 0.21
Nodes (3): ExportFontResolver, PdfLibFace, TextFace

### Community 85 - ".checkAndRepair"
Cohesion: 0.05
Nodes (31): createCmapTable(), createNameTable(), createOS2Table(), createPostscriptName(), createPostTable(), Font, readNameTable(), readTableEntry() (+23 more)

### Community 86 - ".parseObject"
Cohesion: 0.30
Nodes (5): ContentParser, decodeName(), hexVal(), isRegular(), latin1()

### Community 87 - "Builder"
Cohesion: 0.13
Nodes (4): Builder, Empty, Root, UnknownNamespace

### Community 88 - "BrowserPdfService"
Cohesion: 0.17
Nodes (3): BrowserPdfService, SplitRangeParser, SplitRangeParseResult

### Community 91 - "Binder"
Cohesion: 0.26
Nodes (3): Binder, createText(), searchNode()

### Community 92 - "watermark-image.service.ts"
Cohesion: 0.18
Nodes (6): ImageFormat, ImageHeaderInfo, ProcessedWatermarkImage, ValidatedWatermarkImage, WatermarkImageService, WATERMARK_LIMITS

### Community 94 - "ocr/index.ts"
Cohesion: 0.06
Nodes (49): tesseract.js@^7.0.0, AppError, hasValidPremiumOcrToken(), requirePremiumForOcr(), ALLOWED_OCR_CODES, buildDocxFromPages(), ExtractedPageContent, extractPdfPageContents() (+41 more)

### Community 95 - "pdf-to-jpg.service.ts"
Cohesion: 0.09
Nodes (28): calculateSafeRenderDpi(), checkCombinedHeightLimit(), getMaxSafeCanvasArea(), isMobileOrRestrictedEnvironment(), SafeDpiResult, buildCombinedFilename(), buildExtractedImageFilename(), buildPageFilename() (+20 more)

### Community 98 - "scripts"
Cohesion: 0.06
Nodes (37): author, description, devDependencies, cross-env@^10.1.0, typescript@^5.9.3, vite@^6.4.5, typescript, vite (+29 more)

### Community 99 - "SigningRequestRecord"
Cohesion: 0.11
Nodes (13): signerMatchesTokenHash(), DiskDocumentStorage, ensureDir(), OutboxEmailService, InMemoryDocumentStorage, InMemoryEmailService, DocumentStorage, EmailMessage (+5 more)

### Community 100 - "PDFWorkerStreamReader"
Cohesion: 0.12
Nodes (3): PDFWorkerStream, PDFWorkerStreamRangeReader, PDFWorkerStreamReader

### Community 103 - "PageVisibilityTracker"
Cohesion: 0.14
Nodes (4): pageIndexOf(), PageVisibilityTracker, FakeObserver, VisibilityChange

### Community 104 - "jpg-to-pdf.service.ts"
Cohesion: 0.15
Nodes (11): fflate@^0.8.3, JpegSanitizer, PNG_METADATA_CHUNKS, PngSanitizer, PngSanitizeResult, SanitizeResult, buildChunk(), buildPng() (+3 more)

### Community 105 - "watermark-layout.service.ts"
Cohesion: 0.22
Nodes (9): convertMarginToPoints(), VisualPageBox, WatermarkPageLayout, WatermarkPlacement, AutoFitResult, RotatedBoundingBox, WatermarkLayoutService, WatermarkGridPosition (+1 more)

### Community 106 - "PdfToJpgComponent"
Cohesion: 0.08
Nodes (5): formatPageRange(), parsePageRange(), RangeParseResult, PdfToJpgComponent, PdfToJpgQualityPreset

### Community 107 - "pdf-to-excel.service.ts"
Cohesion: 0.15
Nodes (10): PdfToExcelJob, ConvertedExcelResult, PdfToExcelService, MultiFileOutput, PdfToExcelMode, PdfToExcelOptionsSchema, PdfToExcelResponse, PdfToExcelTable (+2 more)

### Community 108 - "StructTreePage"
Cohesion: 0.14
Nodes (4): NameOrNumberTree, NumberTree, StructTreePage, nodeToSerializable()

### Community 109 - "XmlObject"
Cohesion: 0.10
Nodes (3): encodeToXmlString(), utf8StringToString(), XmlObject

### Community 110 - "FileDownloadService"
Cohesion: 0.08
Nodes (14): DownloadCelebration, DownloadSuccessService, FileDownloadService, FileSystemFileHandle, FileSystemWritableFileStream, SaveFilePickerOptions, Window, advance() (+6 more)

### Community 112 - "pdf-to-excel.route.ts"
Cohesion: 0.04
Nodes (49): multer@^2.5.0, CompressedFileResult, CompressionJob, compressRouter, jobStore, pruneExpiredJobs(), upload, pruneExpiredOcrJobs() (+41 more)

### Community 113 - "Dict"
Cohesion: 0.07
Nodes (3): Dict, FakeUnicodeFont, FreeTextAnnotation

### Community 114 - "sign-workflow.service.ts"
Cohesion: 0.14
Nodes (20): decryptDocumentAtRest(), encryptDocumentAtRest(), resolveMasterKey(), sha256Hex(), buildCompletionEmail(), buildSignerInviteEmail(), escapeHtml(), sanitiseHeaderValue() (+12 more)

### Community 115 - "rich-text-sanitizer.ts"
Cohesion: 0.09
Nodes (14): Output, PagePaintingController, ContentEditableModelDirective, TextEditElement, CleanPage, TextFormattingService, ALLOWED_STYLE_PROPS, ALLOWED_TAGS (+6 more)

### Community 116 - "._create"
Cohesion: 0.08
Nodes (18): CaretAnnotation, ChoiceWidgetAnnotation, CircleAnnotation, FileAttachmentAnnotation, HighlightAnnotation, LineAnnotation, MarkupAnnotation, PolygonAnnotation (+10 more)

### Community 119 - "sign-core/package.json"
Cohesion: 0.13
Nodes (19): dependencies, @paperflow/contracts@*, pdf-lib@^1.17.1, @pdf-lib/fontkit@^1.1.1, regenerator-runtime@^0.14.1, devDependencies, typescript@^5.7.0, @paperflow/contracts (+11 more)

### Community 121 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir (+6 more)

### Community 122 - "typescript"
Cohesion: 0.17
Nodes (12): devDependencies, typescript@^5.7.0, typescript, main, name, private, scripts, build (+4 more)

### Community 123 - "Stream"
Cohesion: 0.03
Nodes (15): Ascii85Stream, AsciiHexStream, CCITTFaxStream, DecodeStream, DecryptStream, FlateStream, Jbig2Stream, JpegStream (+7 more)

### Community 124 - "WatermarkTextShaper"
Cohesion: 0.09
Nodes (11): FontPackInfo, SCRIPT_METADATA, WatermarkDetectedScript, WatermarkFontService, bidi, GlyphPathCommand, PositionedGlyph, ShapedLine (+3 more)

### Community 127 - "file.controller.ts"
Cohesion: 0.06
Nodes (9): isPdfEncrypted(), FileController, SessionController, exportPdf(), EditSession, EditSessionStoreService, IndexedDbBackend, MemorySessionBackend (+1 more)

### Community 128 - "pdf-export.service.ts"
Cohesion: 0.08
Nodes (19): FormController, FormFieldEditElement, buildCleanPage(), CleanPageService, RemovalRegion, RemovalResult, RichSpan, createFormField() (+11 more)

### Community 129 - "pdf-annotations.ts"
Cohesion: 0.06
Nodes (24): ElementController, annotationId(), borderWidth(), bounds(), corners(), describe(), DistributiveOmit, elementId() (+16 more)

### Community 131 - "ConsentService"
Cohesion: 0.16
Nodes (4): ConsentService, CookieConsentPreferences, DEFAULT_PREFERENCES, STORAGE_CONSENT_KEY

### Community 134 - "Datasets"
Cohesion: 0.20
Nodes (3): Datasets, datasets_Data, DatasetsNamespace

### Community 136 - "Util"
Cohesion: 0.07
Nodes (4): Commands, getTransformMatrix(), StateManager, Util

### Community 137 - "assert"
Cohesion: 0.26
Nodes (3): assert(), CssFontInfo, toRomanNumerals()

### Community 138 - "sign-workflow.service.ts"
Cohesion: 0.16
Nodes (9): appendAuditEntry(), generateToken256(), hashSecretToken(), SignerRecord, assertRequestInProgress(), assertRequestTransition(), nowIso(), revokeSignerTokens() (+1 more)

### Community 141 - "compilerOptions"
Cohesion: 0.17
Nodes (11): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir, skipLibCheck (+3 more)

### Community 142 - "ref_pdf_lib"
Cohesion: 0.06
Nodes (45): createApp(), errorHandler(), execFileAsync, findGhostscriptBinary(), isGhostscriptEngineEnabled(), runGhostscriptOptimization(), extractImageDisplayDimensions(), ImageOptimizationStats (+37 more)

### Community 143 - "OriginalFace"
Cohesion: 0.27
Nodes (4): FontMetrics, beginActualText(), endActualText(), OriginalFace

### Community 147 - "watermark-export.service.ts"
Cohesion: 0.18
Nodes (8): parseWatermarkPages(), WatermarkPageSelectionResult, TextWatermarkConfig, WatermarkCommonConfig, WatermarkExportWarning, WatermarkMarginUnit, WatermarkPageFilterPreset, WatermarkPageMode

### Community 148 - "generate-fixtures.ts"
Cohesion: 0.30
Nodes (11): createPhotoBuffer(), createScannedPageImage(), createSlideBackgroundPng(), FIXTURES_DIR, generateFullFontPdf(), generatePhotoBrochurePdf(), generatePowerPointPngPdf(), generateScanned20PagePdf() (+3 more)

### Community 150 - "WidgetAnnotation"
Cohesion: 0.14
Nodes (10): codePointIter(), DefaultAppearanceEvaluator, escapeString(), getPdfColor(), InkAnnotation, numberToString(), parseDefaultAppearance(), StringStream (+2 more)

### Community 153 - "IccColorSpace"
Cohesion: 0.19
Nodes (6): getUint8ArrayMemory0(), IccColorSpace, passArray8ToWasm0(), __wbg_finalize_init(), __wbg_get_imports(), __wbg_init()

### Community 155 - "generate-ai-manifests.js"
Cohesion: 0.15
Nodes (8): availableTools, catalog, fs, liveSet, path, queriesMap, webPublicDir, wellKnownDir

### Community 159 - "WatermarkFileSettings"
Cohesion: 0.23
Nodes (6): WatermarkDocumentModel, ProcessingLimitInfo, ProcessingProgressEvent, WatermarkProcessingService, WatermarkFileSettings, WatermarkProcessResult

### Community 160 - "RefSet"
Cohesion: 0.11
Nodes (6): addPageError(), collectActions(), _collectJS(), getInheritableProperty(), ObjectLoader, RefSet

### Community 161 - "WidgetAnnotation"
Cohesion: 0.18
Nodes (3): ButtonWidgetAnnotation, getModificationDate(), WidgetAnnotation

### Community 163 - "SignPanelComponent"
Cohesion: 0.10
Nodes (7): DrawPanelComponent, HighlightPanelComponent, SignPanelComponent, TextPanelComponent, WhiteoutPanelComponent, ColorPalettePickerComponent, ColorPreset

### Community 164 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, dev:prod, dev:staging, start, start:prod, start:staging (+1 more)

### Community 165 - "PDFImage"
Cohesion: 0.19
Nodes (4): convertBlackAndWhiteToRGBA(), convertToRGBA(), PDFImage, resizeImageMask()

### Community 168 - "sign-pdf.component.ts"
Cohesion: 0.04
Nodes (81): @angular/forms@^22.2.0, PdfInspectionService, buildSignedFilename(), PdfInspectionSummary, SavedSignatureRecord, SIGN_DATE_FORMAT_OPTIONS, SIGN_FIELD_PALETTE, SignatureDialogKind (+73 more)

### Community 172 - "Parser"
Cohesion: 0.11
Nodes (7): Cmd, EvaluatorPreprocessor, isWhiteSpace(), Lexer, Linearization, Parser, toHexDigit()

### Community 173 - "PDFBase"
Cohesion: 0.36
Nodes (3): AES256Cipher, isArrayEqual(), PDFBase

### Community 175 - "pdf-source-style.service.ts"
Cohesion: 0.39
Nodes (3): GlyphProbe, baseFontNameOf(), PdfSourceStyleService

### Community 178 - "XhtmlObject"
Cohesion: 0.04
Nodes (21): _a, B, Br, readBits(), Html, _i, I, Li (+13 more)

### Community 180 - "post.ts"
Cohesion: 0.33
Nodes (5): PAGE_SIZES, PostProcessOptions, PostProcessResult, HandoutOptions, PowerPointToPdfOptions

### Community 183 - "TextLayerController"
Cohesion: 0.14
Nodes (5): TextLayerController, LowConfidenceWord, OcrWorkflowService, EditPdfOcrMode, EditPdfOcrResult

### Community 186 - "SelectionController"
Cohesion: 0.10
Nodes (8): SelectionController, alignElements(), AlignMode, deleteElements(), isPageText(), shiftElement(), shiftElements(), ids

### Community 187 - "Type1Parser"
Cohesion: 0.22
Nodes (5): decrypt(), isHexDigit(), isSpecial(), Type1CharString, Type1Parser

### Community 188 - "watermark-compliance.service.ts"
Cohesion: 0.33
Nodes (3): WatermarkComplianceReport, WatermarkComplianceService, WatermarkFileItem

### Community 189 - "SimpleXMLParser"
Cohesion: 0.10
Nodes (6): DatasetReader, DatasetXMLParser, parseXFAPath(), SimpleDOMNode, SimpleXMLParser, updateXFA()

### Community 191 - "XFAObject"
Cohesion: 0.01
Nodes (49): Acrobat, Agent, CalendarSymbols, Common, Config, config_FontInfo, ConnectionSet, CurrencySymbols (+41 more)

### Community 196 - "watermark-export.service.ts"
Cohesion: 0.17
Nodes (6): analyzeStreamGraphicsBalance(), StreamBalanceInfo, WatermarkExportOptions, WatermarkExportService, exportService, layoutService

### Community 198 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, build:dev, build:prod, build:staging, ng, prebuild, start (+3 more)

### Community 199 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir (+4 more)

### Community 204 - ".constructor"
Cohesion: 0.20
Nodes (4): ARCFourCipher, calculateMD5(), CipherTransformFactory, NullCipher

### Community 209 - "serve-prod.mjs"
Cohesion: 0.14
Nodes (6): __dirname, DIST_DIR, __filename, MIME_TYPES, PORT, server

### Community 212 - "certificate.ts"
Cohesion: 0.27
Nodes (8): computeEntryHash(), verifyAuditChain(), AuditEventType, AuditLogEntry, appendCertificateOfCompletionPage(), CertificateOfCompletionInput, CertificateSignerSummary, safeAscii()

### Community 213 - "engine.mjs"
Cohesion: 0.19
Nodes (15): analyzePdf(), apply(), cleanFontName(), det(), mul(), parseColor(), sanitizePdfText(), buildDocx() (+7 more)

### Community 214 - "serve"
Cohesion: 0.29
Nodes (7): serve, host, proxyConfig, builder, configurations, defaultConfiguration, options

### Community 215 - "FormatError"
Cohesion: 0.09
Nodes (17): expectInt(), expectString(), FormatError, getB(), isCmd(), MeshShading, parseBfChar(), parseBfRange() (+9 more)

### Community 219 - "MathClamp"
Cohesion: 0.22
Nodes (3): Color, IndexedCS, MathClamp()

### Community 221 - "angular-cli"
Cohesion: 0.50
Nodes (3): cmd.exe, angular-cli, @angular/cli

### Community 222 - "build"
Cohesion: 0.29
Nodes (7): build, test, builder, configurations, defaultConfiguration, builder, architect

### Community 224 - "Button"
Cohesion: 0.25
Nodes (4): A, Button, fixURL(), recoverJsURL()

### Community 225 - "options"
Cohesion: 0.33
Nodes (6): options, allowedCommonJsDependencies, assets, browser, styles, tsConfig

### Community 226 - "web"
Cohesion: 0.33
Nodes (6): web, prefix, projectType, root, schematics, sourceRoot

### Community 227 - "about-us.component.ts"
Cohesion: 0.22
Nodes (5): AboutUsComponent, ExecutionSpec, FaqItem, ToolCategoryGroup, ToolItem

### Community 230 - "TextStyleController"
Cohesion: 0.13
Nodes (3): TextStyleController, unwrapHtml(), unwrapText()

### Community 231 - "development"
Cohesion: 0.40
Nodes (5): development, buildTarget, extractLicenses, optimization, sourceMap

### Community 232 - "production"
Cohesion: 0.33
Nodes (6): production, budgets, buildTarget, fileReplacements, optimization, outputHashing

### Community 233 - "staging"
Cohesion: 0.33
Nodes (6): staging, budgets, buildTarget, fileReplacements, optimization, outputHashing

### Community 235 - "document-model.ts"
Cohesion: 0.04
Nodes (40): AreaDragMode, AreaSelectionState, BaseEditElement, DrawEditElement, DrawPoint, EditElement, ElementType, FormFieldType (+32 more)

### Community 236 - "tunnel.mjs"
Cohesion: 0.15
Nodes (11): api, web, args, ensureLocalStack(), main(), portFlagIndex, printUsageBanner(), requestJson() (+3 more)

### Community 237 - "pdf-content-redactor.spec.ts"
Cohesion: 0.33
Nodes (3): parseContentStream(), shownText(), __testing

### Community 249 - "WatermarkPdfComponent"
Cohesion: 0.04
Nodes (3): WatermarkPdfComponent, ImageWatermarkConfig, WatermarkTab

### Community 326 - "contracts/src/index.ts"
Cohesion: 0.05
Nodes (23): SeoService, LoadPdfOptions, PdfPasswordError, SharedPdfjsService, LIVE_TOOL_IDS, ToolRegistryService, WebMcpService, WebMcpTool (+15 more)

## Knowledge Gaps
- **5 isolated node(s):** `cmd.exe`, `@angular/cli`, `RFC-5987`, `RFC-5987`, `RFC-5652`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 2193 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **88 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Output` connect `rich-text-sanitizer.ts` to `pdf.worker.min.mjs`, `WatermarkPreviewComponent`, `HeroParticlesComponent`, `XFAObject`?**
  _High betweenness centrality (0.288) - this node is a cross-community bridge._
- **What connects `cmd.exe`, `@angular/cli`, `RFC-5987` to the rest of the system?**
  _5 weakly-connected nodes found - possible missing edges._
- **Should `pdf.worker.min.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.010585697693711631 - nodes in this community are weakly interconnected._
- **Why does `ContentEditableModelDirective` connect `rich-text-sanitizer.ts` to `edit-pdf.component.ts`?**
  _High betweenness centrality (0.140) - this node is a cross-community bridge._
- **Should `ooxml-security.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.053019145802650956 - nodes in this community are weakly interconnected._
- **Why does `WatermarkPreviewComponent` connect `WatermarkPreviewComponent` to `pdf-to-jpg.component.ts`, `contracts/src/index.ts`, `watermark-layout.service.ts`, `rich-text-sanitizer.ts`, `WatermarkPdfComponent`?**
  _High betweenness centrality (0.114) - this node is a cross-community bridge._
- **Should `jpg-to-pdf.component.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13450292397660818 - nodes in this community are weakly interconnected._