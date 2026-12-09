# Graph Report - PDF-Tool  (2026-12-09)

## Corpus Check
- 403 files · ~479,939 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 62 file(s) not represented in the graph (top: .css 36, .woff 14, (none) 7)

## Summary
- 6985 nodes · 15528 edges · 231 communities (140 shown, 91 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 398 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `40e12875`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- pdf.worker.min.mjs
- benchmark-watermark.ts
- exporter.ts
- powerpoint-to-pdf.service.ts
- DropzoneComponent
- edit-pdf-ocr.route.ts
- shadow
- ConfigNamespace
- PageTransitionService
- pdf-to-word.route.ts
- .success
- pdf-size-report.ts
- StringObject
- detect.ts
- pt-faq-accordion.component.ts
- HeroParticlesComponent
- PartialEvaluator
- LocaleSetNamespace
- IntegerObject
- CalRGBCS
- RefSetCache
- ViewportNavigationService
- Option01
- getStringOption
- EditPdfComponent
- DiskDocumentStorage
- pdf-to-powerpoint/build.ts
- Jbig2Error
- ContentObject
- excel-to-pdf.component.ts
- Lexer
- @angular/core
- angular.json
- PostScriptParser
- pdf-layout-extractor.ts
- EditElement
- web/package.json
- pkcs12-browser.ts
- warn
- api/package.json
- pdf-to-excel/build.ts
- Text
- pdf-to-excel.component.ts
- SignPdfComponent
- CFFCompiler
- excel-to-pdf.route.ts
- CMap
- Annotation
- DeviceRgbCS
- watermark-export.service.ts
- XFAFactory
- TextMeasure
- ExpressionBuilderVisitor
- @angular/common
- StructElementNode
- ._create
- SignSignatureDialogComponent
- CalGrayCS
- watermark-image.service.ts
- Parser
- Glyph
- watermark-pdf.ts
- hero-particle-icons.ts
- GuidedTourService
- unreachable
- FontInfo
- hero-particle-physics.ts
- RefSet
- JpgToPdfOptions
- PdfExportService
- JpgToPdfOptions
- ref_pdf_lib
- src/app.ts
- CFFParser
- .getTextContent
- .createDocumentHandler
- HeaderComponent
- .constructor
- watermark-export.service.ts
- DeviceRgbaCS
- ToolPlaceholderComponent
- watermark-export.service.ts
- Util
- .checkAndRepair
- PDFDocument
- Builder
- Dict
- HomeComponent
- Binder
- XhtmlObject
- ExclGroup
- ColorSpace
- pdf-to-jpg.service.ts
- MergePdfComponent
- PdfToExcelComponent
- scripts
- Root
- PDFWorkerStreamReader
- JpgToPdfComponent
- SelectionOverlayComponent
- inspect-docx-rows.mjs
- PdfToPowerPointComponent
- PdfToJpgComponent
- FontFinder
- StructTreePage
- XmlObject
- WordToPdfComponent
- AppError
- CCITTFaxDecoder
- SimpleXMLParser
- TextEditElement
- SignatureStorageService
- XMLParserBase
- ImageProbeService
- sign-core/package.json
- PdfTextExtractionService
- compilerOptions
- typescript
- WatermarkTextShaper
- .constructPostScript
- XFAAttribute
- .#B
- ChunkedStream
- SigningRequestRecord
- SignRequestService
- ConsentService
- .failRun
- WordToPdfComponent
- Datasets
- SingleIntersector
- assert
- SignWorkflowService
- SignStampDialogComponent
- compilerOptions
- Jt
- NullOptimizer
- ChunkedStreamManager
- typing.ts
- Ma
- Br
- WatermarkStorageService
- interfaces.ts
- UploadConsentDialogComponent
- generate-fixtures.ts
- generate-ai-manifests.js
- DecodeStream
- ImageResizer
- sign-workflow.service.ts
- SystemFontInfo
- SignPanelComponent
- about-us.component.ts
- Color
- WatermarkPreviewComponent
- contracts/src/index.ts
- JpegImage
- coordinate-transform.ts
- CFFDict
- JpegSanitizer
- CookieSettingsComponent
- PDFImage
- FooterComponent
- LabCS
- SignFieldBoxComponent
- pdf-to-word.service.ts
- MetadataParser
- DeviceCmykCS
- PrivacyPolicyComponent
- MeshStreamReader
- Type1Parser
- Parser
- gdpr-compliance.component.ts
- FormatError
- coverage.ts
- pdf-to-excel/index.ts
- scripts
- compilerOptions
- watermark-pdf.component.ts
- word-to-pdf.service.ts
- custom-environment.js
- ContactUsComponent
- serve-prod.mjs
- SigningRequestRepository
- engine.mjs
- serve
- BinaryCMapStream
- t
- SmoothScrollService
- angular-cli
- build
- options
- web
- development
- production
- staging
- document-model.ts
- dev.mjs
- xdp_Xdp
- Button
- @angular/core
- PressMediaKitComponent
- TextState
- .handleResize
- WatermarkPdfComponent
- Ui
- Stream
- certificate.ts
- web/src/types/fontkit.d.ts
- sign-core/src/types/fontkit.d.ts
- terms-and-conditions.component.ts
- OfficeConversionPool
- AlternateCS
- pt-step-list.component.ts
- @angular/router
- signature_Signature
- environment.prod.ts
- environment.staging.ts
- XFAObject
- resolveParticleBudget
- ToolDefinition

## God Nodes (most connected - your core abstractions)
1. `XFAObject` - 217 edges
2. `@angular/core` - 179 edges
3. `warn()` - 168 edges
4. `EditPdfComponent` - 165 edges
5. `ConfigNamespace` - 141 edges
6. `TemplateNamespace` - 115 edges
7. `SignPdfComponent` - 114 edges
8. `shadow()` - 99 edges
9. `WatermarkPdfComponent` - 93 edges
10. `FormatError` - 88 edges

## Surprising Connections (you probably didn't know these)
- `TestCaseConfig` --references--> `WatermarkFileSettings`  [EXTRACTED]
  scripts/benchmark-watermark.ts → packages/contracts/src/watermark-pdf.ts
- `SanitisedPdfResult` --references--> `PdfPageBoxMetrics`  [EXTRACTED]
  apps/api/src/services/sign/sanitise-pdf.ts → packages/contracts/src/sign-pdf.ts
- `ConvertPdfToWordOptions` --references--> `PdfToWordMode`  [EXTRACTED]
  apps/api/src/services/pdf-to-word/index.ts → packages/contracts/src/pdf-to-word.ts
- `runBenchmark()` --calls--> `WatermarkExportService`  [EXTRACTED]
  scripts/benchmark-watermark.ts → apps/web/src/app/core/services/watermark-pdf/watermark-export.service.ts
- `SignStampDialogComponent` --references--> `SignStampShape`  [EXTRACTED]
  apps/web/src/app/pages/sign-pdf/components/stamp-dialog/stamp-dialog.component.ts → packages/contracts/src/sign-pdf.ts

## Import Cycles
- None detected.

## Communities (231 total, 91 thin omitted)

### Community 0 - "pdf.worker.min.mjs"
Cohesion: 0.01
Nodes (225): aa, ac, addChildren(), addHex(), ae, ai, an, Ao (+217 more)

### Community 1 - "benchmark-watermark.ts"
Cohesion: 0.14
Nodes (12): WatermarkTokenContext, WatermarkTokenService, BenchmarkResult, buildTestConfigs(), computeP95(), DIMENSIONS, generateMarkdownReport(), generateSamplePdf() (+4 more)

### Community 2 - "exporter.ts"
Cohesion: 0.16
Nodes (20): normalizePageRotation(), normalizeSignFieldElement(), pdfPointToScreenPointCoords(), pdfRectToScreenRectCoords(), screenPointToPdfPointCoords(), computeMediaDrawPlacement(), dataUrlToBytes(), exportSignedPdf() (+12 more)

### Community 3 - "powerpoint-to-pdf.service.ts"
Cohesion: 0.10
Nodes (18): DeckInfo, getDeckInfo(), revokeDeckThumbnail(), ConvertedPowerPointToPdfResult, PowerPointToPdfService, SUPPORTED_EXTENSIONS, handoutOptionsSchema, HandoutPerPage (+10 more)

### Community 4 - "DropzoneComponent"
Cohesion: 0.12
Nodes (5): clamp(), DropzoneComponent, easeOutBack(), easeOutCubic(), lerp()

### Community 5 - "edit-pdf-ocr.route.ts"
Cohesion: 0.05
Nodes (48): ocrRateLimiter, editPdfOcrRouter, JOB_RETENTION_MS, OCR_MAX_FILE_SIZE, OCR_MAX_PAGES, OcrJobItem, ocrJobStore, upload (+40 more)

### Community 6 - "shadow"
Cohesion: 0.05
Nodes (20): Catalog, addPageError(), appendIfJavaScriptDict(), parseNestedOrder(), parseOrder(), _collectJS(), createValidAbsoluteUrl(), DatasetReader (+12 more)

### Community 7 - "ConfigNamespace"
Cohesion: 0.01
Nodes (81): Acrobat, Acrobat7, ADBE_JSConsole, ADBE_JSDebugger, Agent, Attributes, AutoSave, BatchOutput (+73 more)

### Community 9 - "pdf-to-word.route.ts"
Cohesion: 0.04
Nodes (29): pruneExpiredJobs(), pruneExpiredOcrJobs(), ExcelPdfOutputFile, ExcelToPdfJob, excelToPdfRouter, jobStore, pruneExpiredJobs(), upload (+21 more)

### Community 10 - ".success"
Cohesion: 0.05
Nodes (40): applyAssist(), ariaLabel(), Caption, CheckButton, checkDimensions(), ChoiceList, computeBbox(), Corner (+32 more)

### Community 11 - "pdf-size-report.ts"
Cohesion: 0.10
Nodes (26): analyzePdfSize(), CategorySummary, ContentStreamDetail, extractImagePlacementsFromPdfjs(), FontDetail, formatBytes(), ImageDetail, isBinaryAvailable() (+18 more)

### Community 12 - "StringObject"
Cohesion: 0.02
Nodes (43): Amd, AppearanceFilter, Base, Certificate, config_Picture, connection_set_Uri, ConnectionSet, ConnectionSetNamespace (+35 more)

### Community 13 - "detect.ts"
Cohesion: 0.20
Nodes (17): LayoutPage, TextRun, assignTextToGrid(), DetectedCell, detectHeaderRow(), detectLatticeTables(), detectStreamTables(), extractRulingLines() (+9 more)

### Community 16 - "PartialEvaluator"
Cohesion: 0.05
Nodes (17): addCachedImageOps(), CMapFactory, ErrorFont, EvalState, fetchBinaryData(), getTilingPatternIR(), getXfaFontDict(), getXfaFontName() (+9 more)

### Community 17 - "LocaleSetNamespace"
Cohesion: 0.03
Nodes (22): CalendarSymbols, CurrencySymbol, CurrencySymbols, DatePattern, DatePatterns, Day, Era, EraNames (+14 more)

### Community 18 - "IntegerObject"
Cohesion: 0.05
Nodes (13): AdjustData, AdobeExtensionLevel, CompressObjectStream, Copies, CurrentPage, IntegerObject, Level, MsgId (+5 more)

### Community 20 - "RefSetCache"
Cohesion: 0.05
Nodes (16): AppearanceStreamEvaluator, BaseLocalCache, GlobalColorSpaceCache, GlobalImageCache, isDict(), isRefsEqual(), LocalColorSpaceCache, LocalFunctionCache (+8 more)

### Community 22 - "Option01"
Cohesion: 0.03
Nodes (20): AddSilentPrint, AddViewerPreferences, Change, CompressLogicalStructure, config_Encrypt, ContentCopy, DocumentAssembly, Embed (+12 more)

### Community 23 - "getStringOption"
Cohesion: 0.03
Nodes (26): Data, DayNames, DigestMethods, Encodings, Encryption, EncryptionMethods, getFloat(), getInteger() (+18 more)

### Community 25 - "DiskDocumentStorage"
Cohesion: 0.16
Nodes (4): DiskDocumentStorage, ensureDir(), InMemoryDocumentStorage, StoredDocumentCiphertext

### Community 26 - "pdf-to-powerpoint/build.ts"
Cohesion: 0.16
Nodes (16): OcrPageResult, PdfLayoutModel, BASELINE_RATIO, buildPptx(), BuildPptxResult, cleanHex(), estimateTextWidth(), MAX_SLIDE_INCH (+8 more)

### Community 27 - "Jbig2Error"
Cohesion: 0.06
Nodes (26): ArithmeticDecoder, ContextCache, decodeBitmap(), decodeIAID(), decodeInteger(), decodeMMRBitmap(), decodeRefinement(), decodeTextRegion() (+18 more)

### Community 28 - "ContentObject"
Cohesion: 0.02
Nodes (23): AlwaysEmbed, BehaviorOverride, BooleanElement, ContentObject, DateElement, DateTime, DateTimeSymbols, Decimal (+15 more)

### Community 29 - "excel-to-pdf.component.ts"
Cohesion: 0.09
Nodes (22): ConvertedExcelToPdfResult, ExcelToPdfService, SUPPORTED_EXTENSIONS, ValidatedExcelFile, getSpreadsheetSheetNames(), SheetInfo, ConvertedExcelFileItem, ExcelMargins (+14 more)

### Community 30 - "Lexer"
Cohesion: 0.20
Nodes (4): Cmd, Lexer, Linearization, toHexDigit()

### Community 31 - "@angular/core"
Cohesion: 0.04
Nodes (27): EDIT_PDF_IMAGE_MAX_BYTES, CookieInventoryRow, EditPdfHeroComponent, EditPdfTopNavComponent, DrawPanelComponent, ElementInfoPanelComponent, HighlightPanelComponent, ImagePanelComponent (+19 more)

### Community 32 - "angular.json"
Cohesion: 0.25
Nodes (7): cli, analytics, packageManager, newProjectRoot, projects, $schema, version

### Community 34 - "pdf-layout-extractor.ts"
Cohesion: 0.19
Nodes (10): ReconstructedDocument, SemanticElement, SemanticElementType, SemanticTableRow, VisualLine, generateDocxDocument(), ExtractedPdfDocument, extractPdfDocument() (+2 more)

### Community 35 - "EditElement"
Cohesion: 0.13
Nodes (4): AreaDragMode, AreaSelectionState, EditElement, AreaSelectionService

### Community 36 - "web/package.json"
Cohesion: 0.04
Nodes (61): dependencies, @angular/cdk@^22.2.4, @angular/common@^22.2.0, @angular/compiler@^22.2.0, @angular/core@^22.2.0, @angular/forms@^22.2.0, @angular/material@^22.2.4, @angular/platform-browser@^22.2.0 (+53 more)

### Community 37 - "pkcs12-browser.ts"
Cohesion: 0.17
Nodes (26): RFC-5652, Asn1Node, buildDetachedCmsSignedData(), concatBytes(), decodeOid(), decryptPbes2(), derInt(), derNull() (+18 more)

### Community 38 - "warn"
Cohesion: 0.05
Nodes (8): AnnotationFactory, CmykICCBasedCS, fetchSync(), IccColorSpace, JpxError, JpxImage, Page, warn()

### Community 39 - "api/package.json"
Cohesion: 0.03
Nodes (81): dependencies, cors@^2.8.5, docx@^9.14.0, dotenv@^16.4.7, exceljs@^4.4.0, express@^4.21.2, helmet@^8.0.0, jszip@^3.10.2 (+73 more)

### Community 40 - "pdf-to-excel/build.ts"
Cohesion: 0.23
Nodes (14): buildExcelWorkbook(), BuildWorkbookOptions, BuildWorkbookResult, cutAtWordBoundary(), getUniqueSheetName(), OutsideTextBlock, resolveFont(), sanitizeFormulaInjection() (+6 more)

### Community 42 - "pdf-to-excel.component.ts"
Cohesion: 0.04
Nodes (38): BuildPptxOptions, ConvertPdfToPptxOptions, BrowserPdfService, CompressedPdfItem, SplitPdfOptions, SplitPdfOutputFile, ValidatedPdfFile, ConvertedExcelResult (+30 more)

### Community 44 - "CFFCompiler"
Cohesion: 0.12
Nodes (3): CFFCompiler, CFFIndex, CFFOffsetTracker

### Community 45 - "excel-to-pdf.route.ts"
Cohesion: 0.05
Nodes (81): fast-xml-parser@^5.11.2, convertCsvToXlsxBuffer(), CsvConversionResult, detectDelimiter(), detectEncoding(), parseDelimitedText(), convertExcelToPdf(), ExcelConversionItemResult (+73 more)

### Community 47 - "Annotation"
Cohesion: 0.06
Nodes (6): Annotation, AnnotationBorderStyle, getRgbColor(), getTransformMatrix(), lookupRect(), PopupAnnotation

### Community 49 - "watermark-export.service.ts"
Cohesion: 0.17
Nodes (7): analyzeStreamGraphicsBalance(), StreamBalanceInfo, WatermarkExportOptions, WatermarkExportService, exportService, layoutService, WATERMARK_DEFAULT_SETTINGS

### Community 51 - "TextMeasure"
Cohesion: 0.19
Nodes (3): FontSelector, text_FontInfo, TextMeasure

### Community 52 - "ExpressionBuilderVisitor"
Cohesion: 0.08
Nodes (12): AstArgument, AstBinaryOperation, AstLiteral, AstMin, AstNode, AstVariable, AstVariableDefinition, buildAddOperation() (+4 more)

### Community 53 - "@angular/common"
Cohesion: 0.04
Nodes (27): App, appConfig, routes, DEFAULT_EN_TRANSLATIONS, toolTransitionResolver(), AnimationService, CATEGORY_LABELS, PageTransitionHosts (+19 more)

### Community 55 - "._create"
Cohesion: 0.07
Nodes (18): CaretAnnotation, CircleAnnotation, FileAttachmentAnnotation, getPdfColorArray(), getQuadPoints(), HighlightAnnotation, LineAnnotation, LinkAnnotation (+10 more)

### Community 59 - "watermark-image.service.ts"
Cohesion: 0.20
Nodes (5): ImageFormat, ImageHeaderInfo, ProcessedWatermarkImage, ValidatedWatermarkImage, WatermarkImageService

### Community 60 - "Parser"
Cohesion: 0.10
Nodes (6): InvalidPDFException, isCmd(), Ref, XRef, XRefEntryException, XRefParseException

### Community 61 - "Glyph"
Cohesion: 0.07
Nodes (6): CompositeGlyph, Contour, GlyfTable, Glyph, GlyphHeader, SimpleGlyph

### Community 63 - "watermark-pdf.ts"
Cohesion: 0.18
Nodes (10): parseWatermarkPages(), WatermarkPageSelectionResult, ImageWatermarkConfig, TextWatermarkConfig, WatermarkCommonConfig, WatermarkExportWarning, WatermarkMarginUnit, WatermarkPageFilterPreset (+2 more)

### Community 64 - "hero-particle-icons.ts"
Cohesion: 0.14
Nodes (20): buildFallbackGeometry(), COLOR_MAP, createSeededRng(), drawDocumentBasePath(), drawDocumentFoldCrease(), drawParticleActionBanner(), FALLBACK_2D_MOBILE_COUNT, FALLBACK_2D_PARTICLE_COUNT (+12 more)

### Community 65 - "GuidedTourService"
Cohesion: 0.09
Nodes (7): GuidedTourService, SpotlightRect, TourConfig, ArrowPlacement, PopoverStyle, PtGuidedTourComponent, TourLayoutInfo

### Community 66 - "unreachable"
Cohesion: 0.06
Nodes (4): BasePdfManager, BaseStream, IdentityCMap, unreachable()

### Community 68 - "hero-particle-physics.ts"
Cohesion: 0.07
Nodes (30): DESKTOP_PARTICLE_COUNT, HeroParticleIconMeta, SampledIconGeometry, createParticlePhysicsWorkerSource(), ParticleSimulationBuffers, PHYSICS_BOUNDARY_MARGIN_PX, PHYSICS_BOUNDARY_RESTITUTION, PHYSICS_COULOMB_KQ (+22 more)

### Community 69 - "RefSet"
Cohesion: 0.10
Nodes (6): ChoiceWidgetAnnotation, collectActions(), getInheritableProperty(), ObjectLoader, objectSize(), RefSet

### Community 70 - "JpgToPdfOptions"
Cohesion: 0.13
Nodes (12): JpgToPdfImageItem, JpgToPdfOptions, JpgToPdfWarning, MeasurementUnit, PageSizeOption, SupportedImageFormat, INCH_TO_PT, MAX_PDF_PAGE_DIM_PT (+4 more)

### Community 72 - "JpgToPdfOptions"
Cohesion: 0.21
Nodes (4): ComputedPageLayout, JpgToPdfBuildResult, JpgToPdfProgress, JpgToPdfService

### Community 73 - "ref_pdf_lib"
Cohesion: 0.06
Nodes (45): createApp(), execFileAsync, findGhostscriptBinary(), isGhostscriptEngineEnabled(), runGhostscriptOptimization(), extractImageDisplayDimensions(), ImageOptimizationStats, isBilevelScan() (+37 more)

### Community 74 - "src/app.ts"
Cohesion: 0.06
Nodes (42): express-rate-limit@^8.7.1, env, envFile, envSchema, isSignRequestsEnabled(), openApiSpec, app, errorHandler() (+34 more)

### Community 75 - "CFFParser"
Cohesion: 0.09
Nodes (7): CFF, CFFCharset, CFFEncoding, CFFFDSelect, CFFHeader, CFFParser, CFFStrings

### Community 76 - ".getTextContent"
Cohesion: 0.11
Nodes (16): Commands, addFakeSpaces(), appendEOL(), applyInverseRotation(), buildTextContentItem(), compareWithLastPosition(), ensureTextContentItem(), flushTextContentItem() (+8 more)

### Community 77 - ".createDocumentHandler"
Cohesion: 0.18
Nodes (12): getNewAnnotationsMap(), getVerbosityLevel(), WorkerMessageHandler, ensureNotTerminated(), finishWorkerTask(), loadDocument(), setupDoc(), onFailure() (+4 more)

### Community 79 - ".constructor"
Cohesion: 0.06
Nodes (13): AES128Cipher, AES256Cipher, AESBaseCipher, ARCFourCipher, calculateMD5(), CipherTransform, CipherTransformFactory, isArrayEqual() (+5 more)

### Community 80 - "watermark-export.service.ts"
Cohesion: 0.22
Nodes (7): WatermarkDocumentModel, ProcessingLimitInfo, ProcessingProgressEvent, WatermarkProcessingService, WATERMARK_LIMITS, WatermarkFileSettings, WatermarkProcessResult

### Community 83 - "watermark-export.service.ts"
Cohesion: 0.21
Nodes (9): convertMarginToPoints(), VisualPageBox, WatermarkPageLayout, WatermarkPlacement, AutoFitResult, RotatedBoundingBox, WatermarkLayoutService, WatermarkGridPosition (+1 more)

### Community 84 - "Util"
Cohesion: 0.08
Nodes (3): OperatorList, TranslatedFont, Util

### Community 85 - ".checkAndRepair"
Cohesion: 0.03
Nodes (47): adjustWidths(), amendFallbackToUnicode(), applyStandardFontGlyphMap(), buildToFontChar(), CFFFont, compileCharString(), CompiledFont, convertCidString() (+39 more)

### Community 86 - "PDFDocument"
Cohesion: 0.08
Nodes (3): clearGlobalCaches(), find(), PDFDocument

### Community 87 - "Builder"
Cohesion: 0.11
Nodes (4): Builder, Empty, UnknownNamespace, XFAParser

### Community 88 - "Dict"
Cohesion: 0.05
Nodes (18): ButtonWidgetAnnotation, codePointIter(), DefaultAppearanceEvaluator, Dict, escapeString(), FakeUnicodeFont, FreeTextAnnotation, getModificationDate() (+10 more)

### Community 91 - "Binder"
Cohesion: 0.26
Nodes (3): Binder, createText(), searchNode()

### Community 92 - "XhtmlObject"
Cohesion: 0.06
Nodes (13): _a, Body, Html, _i, Li, Ol, P, Span (+5 more)

### Community 93 - "ExclGroup"
Cohesion: 0.05
Nodes (11): addHTML(), Area, createLine(), ExclGroup, flushHTML(), getAvailableSpace(), getContainedChildren(), Image (+3 more)

### Community 95 - "pdf-to-jpg.service.ts"
Cohesion: 0.08
Nodes (29): calculateSafeRenderDpi(), checkCombinedHeightLimit(), getMaxSafeCanvasArea(), isMobileOrRestrictedEnvironment(), SafeDpiResult, buildCombinedFilename(), buildExtractedImageFilename(), buildPageFilename() (+21 more)

### Community 98 - "scripts"
Cohesion: 0.06
Nodes (36): author, description, devDependencies, cross-env@^10.1.0, typescript@^5.9.3, vite@^6.4.5, typescript, vite (+28 more)

### Community 100 - "PDFWorkerStreamReader"
Cohesion: 0.12
Nodes (3): PDFWorkerStream, PDFWorkerStreamRangeReader, PDFWorkerStreamReader

### Community 101 - "JpgToPdfComponent"
Cohesion: 0.05
Nodes (6): ImageAlignmentOption, ImageFitOption, ImageQualityOption, MarginOption, PageOrientationOption, JpgToPdfComponent

### Community 106 - "PdfToJpgComponent"
Cohesion: 0.08
Nodes (4): formatPageRange(), parsePageRange(), RangeParseResult, PdfToJpgComponent

### Community 108 - "StructTreePage"
Cohesion: 0.14
Nodes (4): NameOrNumberTree, NumberTree, StructTreePage, nodeToSerializable()

### Community 109 - "XmlObject"
Cohesion: 0.10
Nodes (3): encodeToXmlString(), utf8StringToString(), XmlObject

### Community 112 - "AppError"
Cohesion: 0.04
Nodes (46): multer@^2.5.0, AppError, hasValidPremiumOcrToken(), requirePremiumForOcr(), CompressedFileResult, CompressionJob, compressRouter, jobStore (+38 more)

### Community 114 - "SimpleXMLParser"
Cohesion: 0.11
Nodes (5): DatasetXMLParser, parseXFAPath(), SimpleDOMNode, SimpleXMLParser, updateXFA()

### Community 115 - "TextEditElement"
Cohesion: 0.14
Nodes (11): ContentEditableModelDirective, TextEditElement, TextFormattingService, ALLOWED_STYLE_PROPS, ALLOWED_TAGS, DROP_ENTIRE_SUBTREE_TAGS, escapeHtmlText(), sanitizeInlineStyle() (+3 more)

### Community 119 - "sign-core/package.json"
Cohesion: 0.13
Nodes (19): dependencies, @paperflow/contracts@*, pdf-lib@^1.17.1, @pdf-lib/fontkit@^1.1.1, regenerator-runtime@^0.14.1, devDependencies, typescript@^5.7.0, @paperflow/contracts (+11 more)

### Community 120 - "PdfTextExtractionService"
Cohesion: 0.18
Nodes (5): TextLineBounds, GlyphItem, LineSegment, PdfTextExtractionService, TextBlock

### Community 121 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir (+6 more)

### Community 122 - "typescript"
Cohesion: 0.17
Nodes (12): devDependencies, typescript@^5.7.0, typescript, main, name, private, scripts, build (+4 more)

### Community 123 - "WatermarkTextShaper"
Cohesion: 0.09
Nodes (11): FontPackInfo, SCRIPT_METADATA, WatermarkDetectedScript, WatermarkFontService, bidi, GlyphPathCommand, PositionedGlyph, ShapedLine (+3 more)

### Community 124 - ".constructPostScript"
Cohesion: 0.11
Nodes (6): PDFFunction, PostScriptCompiler, PostScriptEvaluator, PostScriptLexer, PostScriptStack, toNumberArray()

### Community 126 - ".#B"
Cohesion: 0.19
Nodes (4): ColorSpaceUtils, IndexedCS, MathClamp(), PatternCS

### Community 129 - "SigningRequestRecord"
Cohesion: 0.12
Nodes (5): DiskSigningRequestRepository, writeJsonAtomic(), InMemorySigningRequestRepository, SenderOtpChallenge, SigningRequestRecord

### Community 131 - "ConsentService"
Cohesion: 0.16
Nodes (4): ConsentService, CookieConsentPreferences, DEFAULT_PREFERENCES, STORAGE_CONSENT_KEY

### Community 134 - "Datasets"
Cohesion: 0.20
Nodes (3): Datasets, datasets_Data, DatasetsNamespace

### Community 137 - "assert"
Cohesion: 0.26
Nodes (3): assert(), CssFontInfo, toRomanNumerals()

### Community 138 - "SignWorkflowService"
Cohesion: 0.21
Nodes (7): appendAuditEntry(), generateToken256(), hashSecretToken(), SignerRecord, nowIso(), revokeSignerTokens(), SignWorkflowService

### Community 141 - "compilerOptions"
Cohesion: 0.17
Nodes (11): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir, skipLibCheck (+3 more)

### Community 142 - "Jt"
Cohesion: 0.11
Nodes (9): AbortException, DNLMarkerError, Jt, MessageHandler, ParserEOFException, PasswordException, ResponseException, UnknownErrorException (+1 more)

### Community 146 - "ChunkedStreamManager"
Cohesion: 0.14
Nodes (3): arrayBuffersToBytes(), ChunkedStreamManager, NetworkPdfManager

### Community 148 - "typing.ts"
Cohesion: 0.27
Nodes (13): CellType, cleanString(), CURRENCY_SYMBOLS, DateConvention, inferColumnDateConvention(), inferColumnSeparator(), MONTH_NAMES, mustStayText() (+5 more)

### Community 149 - "Ma"
Cohesion: 0.25
Nodes (6): B, Ma(), doRun(), receiveInstance(), updateMemoryViews(), enqueueChunk()

### Community 152 - "interfaces.ts"
Cohesion: 0.11
Nodes (9): signerMatchesTokenHash(), OutboxEmailService, InMemoryEmailService, InMemoryScheduler, DocumentStorage, EmailMessage, EmailService, Scheduler (+1 more)

### Community 155 - "generate-fixtures.ts"
Cohesion: 0.30
Nodes (11): createPhotoBuffer(), createScannedPageImage(), createSlideBackgroundPng(), FIXTURES_DIR, generateFullFontPdf(), generatePhotoBrochurePdf(), generatePowerPointPngPdf(), generateScanned20PagePdf() (+3 more)

### Community 156 - "generate-ai-manifests.js"
Cohesion: 0.15
Nodes (8): availableTools, catalog, fs, liveSet, path, queriesMap, webPublicDir, wellKnownDir

### Community 157 - "DecodeStream"
Cohesion: 0.05
Nodes (11): Ascii85Stream, AsciiHexStream, CCITTFaxStream, DecodeStream, DecryptStream, Jbig2Stream, JpxStream, LZWStream (+3 more)

### Community 158 - "ImageResizer"
Cohesion: 0.22
Nodes (3): convertBlackAndWhiteToRGBA(), convertToRGBA(), ImageResizer

### Community 161 - "sign-workflow.service.ts"
Cohesion: 0.09
Nodes (24): computeEntryHash(), verifyAuditChain(), decryptDocumentAtRest(), encryptDocumentAtRest(), resolveMasterKey(), sha256Hex(), buildCompletionEmail(), buildSignerInviteEmail() (+16 more)

### Community 164 - "about-us.component.ts"
Cohesion: 0.22
Nodes (5): AboutUsComponent, ExecutionSpec, FaqItem, ToolCategoryGroup, ToolItem

### Community 168 - "contracts/src/index.ts"
Cohesion: 0.03
Nodes (70): PdfInspectionService, SignExportService, AppliedPagesTarget, buildSignedFilename(), DefaultDateOption, PdfInspectionSummary, SavedSignatureRecord, SIGN_DATE_FORMAT_OPTIONS (+62 more)

### Community 171 - "coordinate-transform.ts"
Cohesion: 0.07
Nodes (15): DrawPoint, PageDimensions, AreaDragMoveState, MarqueeDragState, CanvasInteractionService, CoordinateTransformService, PdfPoint, PdfRect (+7 more)

### Community 172 - "CFFDict"
Cohesion: 0.16
Nodes (3): CFFDict, CFFPrivateDict, CFFTopDict

### Community 173 - "JpegSanitizer"
Cohesion: 0.15
Nodes (11): fflate@^0.8.3, JpegSanitizer, PNG_METADATA_CHUNKS, PngSanitizer, PngSanitizeResult, SanitizeResult, buildChunk(), buildPng() (+3 more)

### Community 180 - "pdf-to-word.service.ts"
Cohesion: 0.16
Nodes (5): FileDownloadService, FileSystemFileHandle, FileSystemWritableFileStream, SaveFilePickerOptions, Window

### Community 187 - "Type1Parser"
Cohesion: 0.22
Nodes (5): decrypt(), isHexDigit(), isSpecial(), Type1CharString, Type1Parser

### Community 190 - "Parser"
Cohesion: 0.19
Nodes (4): EvaluatorPreprocessor, findBlock(), isWhiteSpace(), Parser

### Community 191 - "gdpr-compliance.component.ts"
Cohesion: 0.25
Nodes (5): FlowStep, GdprComplianceComponent, GdprPrinciple, SecurityControl, SubjectRight

### Community 192 - "FormatError"
Cohesion: 0.10
Nodes (8): BaseShading, DummyShading, FlateStream, FormatError, getB(), MeshShading, Pattern, RadialAxialShading

### Community 193 - "coverage.ts"
Cohesion: 0.67
Nodes (5): applyCoverageGuard(), computeCoverage(), CoverageResult, extractNormalisedWords(), extractWorkbookWords()

### Community 196 - "pdf-to-excel/index.ts"
Cohesion: 0.18
Nodes (17): extractPdfWithOcr(), analyzePdf(), getScanner(), LayoutBox, LayoutImage, LayoutLine, LayoutSegment, nativeImport() (+9 more)

### Community 198 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, build:dev, build:prod, build:staging, ng, prebuild, start (+3 more)

### Community 199 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir (+4 more)

### Community 200 - "watermark-pdf.component.ts"
Cohesion: 0.06
Nodes (12): TourStep, WatermarkComplianceReport, WatermarkComplianceService, WatermarkThumbnailsPanelComponent, AVAILABLE_FONTS, COLOR_SWATCHES, FontOption, QUICK_TEXT_CHIPS (+4 more)

### Community 201 - "word-to-pdf.service.ts"
Cohesion: 0.16
Nodes (9): ConvertedWordToPdfResult, SUPPORTED_EXTENSIONS, ValidatedWordFile, WordToPdfService, ConvertedPdfFileItem, WordToPdfImageQuality, WordToPdfJobResponse, WordToPdfOptions (+1 more)

### Community 209 - "serve-prod.mjs"
Cohesion: 0.13
Nodes (6): __dirname, DIST_DIR, __filename, MIME_TYPES, PORT, server

### Community 213 - "engine.mjs"
Cohesion: 0.19
Nodes (15): analyzePdf(), apply(), cleanFontName(), det(), mul(), parseColor(), sanitizePdfText(), buildDocx() (+7 more)

### Community 214 - "serve"
Cohesion: 0.29
Nodes (7): serve, host, proxyConfig, builder, configurations, defaultConfiguration, options

### Community 218 - "t"
Cohesion: 0.06
Nodes (32): adjustMapping(), buildComponentData(), buildHuffmanTable(), parseOperand(), compileGlyf(), readBits(), decodeScan(), decodeBlock() (+24 more)

### Community 221 - "angular-cli"
Cohesion: 0.50
Nodes (3): cmd.exe, angular-cli, @angular/cli

### Community 222 - "build"
Cohesion: 0.29
Nodes (7): build, test, builder, configurations, defaultConfiguration, builder, architect

### Community 225 - "options"
Cohesion: 0.33
Nodes (6): options, allowedCommonJsDependencies, assets, browser, styles, tsConfig

### Community 226 - "web"
Cohesion: 0.33
Nodes (6): web, prefix, projectType, root, schematics, sourceRoot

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
Cohesion: 0.10
Nodes (17): BaseEditElement, DrawEditElement, ElementType, HighlightEditElement, ImageEditElement, LinkEditElement, LowConfidenceWord, OcrLineItem (+9 more)

### Community 238 - "Button"
Cohesion: 0.25
Nodes (4): A, Button, fixURL(), recoverJsURL()

### Community 240 - "@angular/core"
Cohesion: 0.05
Nodes (46): CompressPdfResult, MergeResult, SplitPdfResult, LayoutService, ValidatedPowerPointFile, SeoService, LoadPdfOptions, PdfPasswordError (+38 more)

### Community 247 - ".handleResize"
Cohesion: 0.33
Nodes (3): HeroParticleIconId, packRenderVertexStaging(), stepParticlePhysicsSubstep()

### Community 255 - "Stream"
Cohesion: 0.09
Nodes (4): LocalPdfManager, NullStream, Stream, Type1Font

### Community 258 - "certificate.ts"
Cohesion: 0.47
Nodes (5): AuditLogEntry, appendCertificateOfCompletionPage(), CertificateOfCompletionInput, CertificateSignerSummary, safeAscii()

### Community 261 - "terms-and-conditions.component.ts"
Cohesion: 0.29
Nodes (4): ServiceSpecRow, StatutoryCard, TermsAndConditionsComponent, TermsGroup

### Community 266 - "@angular/router"
Cohesion: 0.07
Nodes (17): ServerActionGuard, ContactService, UploadConsentOptions, UploadConsentService, UploadConsentState, ContactFormData, OcrProgressUpdate, OcrService (+9 more)

### Community 281 - "XFAObject"
Cohesion: 0.01
Nodes (62): Arc, Assist, Barcode, Bind, BindItems, Bookend, Border, Break (+54 more)

### Community 326 - "ToolDefinition"
Cohesion: 0.12
Nodes (8): WebMcpService, WebMcpTool, WebMcpToolSchema, LIVE_TOOL_IDS, ProcessingMode, ToolCategory, ToolDefinition, ToolStatus

## Knowledge Gaps
- **5 isolated node(s):** `RFC-5987`, `cmd.exe`, `@angular/cli`, `RFC-5652`, `RFC-5987`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 2137 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **91 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Output` connect `WatermarkPreviewComponent` to `pdf.worker.min.mjs`, `XFAObject`, `TextEditElement`, `HeroParticlesComponent`?**
  _High betweenness centrality (0.281) - this node is a cross-community bridge._
- **What connects `RFC-5987`, `cmd.exe`, `@angular/cli` to the rest of the system?**
  _5 weakly-connected nodes found - possible missing edges._
- **Should `pdf.worker.min.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.011100953375995821 - nodes in this community are weakly interconnected._
- **Why does `WatermarkPreviewComponent` connect `WatermarkPreviewComponent` to `contracts/src/index.ts`, `WatermarkPdfComponent`, `watermark-export.service.ts`, `watermark-pdf.component.ts`?**
  _High betweenness centrality (0.119) - this node is a cross-community bridge._
- **Should `benchmark-watermark.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1368421052631579 - nodes in this community are weakly interconnected._
- **Why does `ContentEditableModelDirective` connect `TextEditElement` to `@angular/core`, `WatermarkPreviewComponent`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **Should `powerpoint-to-pdf.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10333333333333333 - nodes in this community are weakly interconnected._