# Graph Report - PDF-Tool  (2026-12-03)

## Corpus Check
- 389 files · ~452,743 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 62 file(s) not represented in the graph (top: .css 36, .woff 14, (none) 7)

## Summary
- 6684 nodes · 14664 edges · 252 communities (141 shown, 111 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 246 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `36c79ff5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- pdf.worker.min.mjs
- XFAObject
- StringObject
- powerpoint-to-pdf.service.ts
- DropzoneComponent
- OptionObject
- shadow
- Dict
- range-parser.ts
- detect.ts
- .success
- .replaceField
- contracts/src/index.ts
- Parser
- pt-faq-accordion.component.ts
- HeroParticlesComponent
- PartialEvaluator
- sign-workflow.service.ts
- LocaleSetNamespace
- CalRGBCS
- RefSetCache
- SigningRequestRecord
- JpegStream
- RefSet
- EditPdfComponent
- pdf-to-powerpoint.route.ts
- Jbig2Error
- ContentObject
- edit-pdf.component.spec.ts
- SignPanelComponent
- pdf-to-excel/build.ts
- angular.json
- compress.route.ts
- WidgetAnnotation
- XFAObjectArray
- SignRequestComponent
- pkcs12-browser.ts
- Page
- api/package.json
- .createDocumentHandler
- Option01
- SmoothScrollService
- SignPdfComponent
- CFFCompiler
- powerpoint-to-pdf.route.ts
- CMap
- Annotation
- excel-to-pdf.component.ts
- getStringOption
- @angular/router
- StringStream
- ExpressionBuilderVisitor
- PDFDocument
- devDependencies
- IccColorSpace
- SignSignatureDialogComponent
- Jt
- sign.route.ts
- IntegerObject
- powerpoint-to-pdf.route.ts
- Glyph
- BrowserPdfService
- .getTextContent
- hero-particle-icons.ts
- GuidedTourService
- unreachable
- FontInfo
- hero-particle-physics.ts
- .constructor
- JpgToPdfOptions
- AppError
- JpgToPdfOptions
- word-to-pdf.service.ts
- src/app.ts
- compileCharString
- benchmark-watermark.ts
- pdf-to-jpg.ts
- HeaderComponent
- calculateSHA512
- FormatError
- pdf-to-jpg.service.ts
- ToolPlaceholderComponent
- watermark-layout.service.ts
- PdfExportService
- edit-pdf.component.ts
- web/package.json
- Builder
- ._create
- WatermarkFileSettings
- HomeComponent
- Binder
- Value
- ExclGroup
- CFFParser
- PdfToJpgService
- MergePdfComponent
- PdfToExcelComponent
- scripts
- PDFWorkerStreamReader
- JpgToPdfComponent
- SelectionOverlayComponent
- analyze.mjs
- PdfToPowerPointComponent
- BasePdfManager
- PdfToJpgComponent
- ContentEditableModelDirective
- StructTreePage
- XmlObject
- CFFDict
- ExcelToPdfComponent
- pdf-size-report.ts
- XFAFactory
- SimpleXMLParser
- TextEditElement
- Datasets
- XMLParserBase
- ImageProbeService
- sign-core/package.json
- PostScriptStack
- compilerOptions
- typescript
- WatermarkTextShaper
- PageTransitionService
- XFAAttribute
- SignFieldType
- watermark-text-shaper.ts
- info
- .setBorderStyle
- SignRequestService
- ConsentService
- PdfToWordComponent
- WordToPdfComponent
- edit-pdf-ocr.engine.ts
- SingleIntersector
- Util
- assert
- PowerPointToPdfComponent
- JpegImage
- stamp-dialog.component.js
- compilerOptions
- PDFBase
- ViewportNavigationService
- .wrap
- NullOptimizer
- Ma
- formatSigningDate
- typing.ts
- MessageHandler
- AESBaseCipher
- WatermarkStorageService
- SignatureImageService
- IdentityToUnicodeMap
- UploadConsentDialogComponent
- generate-fixtures.ts
- pdf-to-excel/index.ts
- DecodeStream
- PageArea
- Ui
- TextMeasure
- SystemFontInfo
- .initBuffersFromIcon
- Template
- xdp_Xdp
- ErrorFont
- WatermarkPreviewComponent
- sign-pdf.component.ts
- StructElementNode
- coordinate-transform.ts
- scripts
- JpegSanitizer
- CookieSettingsComponent
- PDFImage
- FooterComponent
- DeviceRgbCS
- EvalState
- SignFieldBoxComponent
- ExData
- MetadataParser
- Stream
- canvas-limits.ts
- PrivacyPolicyComponent
- PageSet
- signature_Signature
- Type1Parser
- Border
- FontFinder
- PageDimensions
- BackToTopComponent
- CFFOffsetTracker
- ImageEdit
- XhtmlObject
- Type1CharString
- Linear
- .checkAndRepair
- scripts
- compilerOptions
- ChunkedStreamManager
- browser-pdf.service.ts
- Margin
- Stylesheet
- OperatorList
- AnimationService
- MurmurHash3_64
- custom-environment.js
- ContactUsComponent
- serve-prod.mjs
- Occur
- DeviceCmykCS
- pt-workspace-layout.component.ts
- Overflow
- serve
- BinaryCMapStream
- Bind
- Type1Font
- CFFFDSelect
- DateTimeEdit
- Hyphenation
- angular-cli
- build
- .#B
- Items
- options
- web
- Manifest
- template_Font
- WorkerMessageHandler
- development
- production
- staging
- engine.mjs
- dev.mjs
- @angular/core
- PressMediaKitComponent
- XFAParser
- Color
- WatermarkPdfComponent
- web/src/types/fontkit.d.ts
- sign-core/src/types/fontkit.d.ts
- pt-step-list.component.ts
- ColorSpace
- environment.prod.ts
- environment.staging.ts
- TemplateNamespace
- WebMcpService

## God Nodes (most connected - your core abstractions)
1. `XFAObject` - 217 edges
2. `@angular/core` - 176 edges
3. `warn()` - 168 edges
4. `EditPdfComponent` - 153 edges
5. `ConfigNamespace` - 141 edges
6. `TemplateNamespace` - 115 edges
7. `SignPdfComponent` - 113 edges
8. `shadow()` - 99 edges
9. `WatermarkPdfComponent` - 89 edges
10. `FormatError` - 88 edges

## Surprising Connections (you probably didn't know these)
- `TestCaseConfig` --references--> `WatermarkFileSettings`  [EXTRACTED]
  scripts/benchmark-watermark.ts → packages/contracts/src/watermark-pdf.ts
- `SanitisedPdfResult` --references--> `PdfPageBoxMetrics`  [EXTRACTED]
  apps/api/src/services/sign/sanitise-pdf.ts → packages/contracts/src/sign-pdf.ts
- `OcrJobItem` --references--> `EditPdfOcrResult`  [EXTRACTED]
  apps/api/src/routes/edit-pdf-ocr.route.ts → packages/contracts/src/edit-pdf-ocr.ts
- `SignPdfComponent` --references--> `SignFieldElement`  [EXTRACTED]
  apps/web/src/app/pages/sign-pdf/sign-pdf.component.ts → packages/contracts/src/sign-pdf.ts
- `SignPdfComponent` --references--> `SignFieldType`  [EXTRACTED]
  apps/web/src/app/pages/sign-pdf/sign-pdf.component.ts → packages/contracts/src/sign-pdf.ts

## Import Cycles
- None detected.

## Communities (252 total, 111 thin omitted)

### Community 0 - "pdf.worker.min.mjs"
Cohesion: 0.01
Nodes (195): A, aa, ac, addChildren(), addHex(), ae, ai, an (+187 more)

### Community 1 - "XFAObject"
Cohesion: 0.02
Nodes (19): Bookend, BreakAfter, Certificates, Compress, config_Area, Connect, DefaultUi, EncryptData (+11 more)

### Community 2 - "StringObject"
Cohesion: 0.02
Nodes (38): Amd, Base, Certificate, config_Picture, connection_set_Uri, ConnectionSetNamespace, Creator, EffectiveInputPolicy (+30 more)

### Community 3 - "powerpoint-to-pdf.service.ts"
Cohesion: 0.12
Nodes (20): DeckInfo, getDeckInfo(), revokeDeckThumbnail(), ConvertedPowerPointToPdfResult, PowerPointToPdfService, SUPPORTED_EXTENSIONS, ValidatedPowerPointFile, WorkspaceState (+12 more)

### Community 4 - "DropzoneComponent"
Cohesion: 0.12
Nodes (5): clamp(), DropzoneComponent, easeOutBack(), easeOutCubic(), lerp()

### Community 5 - "OptionObject"
Cohesion: 0.01
Nodes (63): Acrobat7, ADBE_JSConsole, ADBE_JSDebugger, Attributes, AutoSave, Cache, Compression, config_Encryption (+55 more)

### Community 6 - "shadow"
Cohesion: 0.05
Nodes (19): Catalog, appendIfJavaScriptDict(), parseNestedOrder(), parseOrder(), collectActions(), _collectJS(), createValidAbsoluteUrl(), FeatureTest (+11 more)

### Community 7 - "Dict"
Cohesion: 0.06
Nodes (8): codePointIter(), Dict, FakeUnicodeFont, FreeTextAnnotation, Name, stringToAsciiOrUTF16BE(), stringToUTF16HexString(), stringToUTF16String()

### Community 8 - "range-parser.ts"
Cohesion: 0.47
Nodes (3): formatPageRange(), parsePageRange(), RangeParseResult

### Community 9 - "detect.ts"
Cohesion: 0.13
Nodes (27): analyzePdf(), getScanner(), LayoutBox, LayoutImage, LayoutLine, LayoutPage, LayoutSegment, nativeImport() (+19 more)

### Community 10 - ".success"
Cohesion: 0.08
Nodes (32): applyAssist(), ariaLabel(), CheckButton, checkDimensions(), ChoiceList, computeBbox(), Corner, createWrapper() (+24 more)

### Community 12 - "contracts/src/index.ts"
Cohesion: 0.06
Nodes (28): WatermarkComplianceReport, WatermarkComplianceService, analyzeStreamGraphicsBalance(), StreamBalanceInfo, WatermarkExportOptions, ImageFormat, ImageHeaderInfo, ProcessedWatermarkImage (+20 more)

### Community 13 - "Parser"
Cohesion: 0.10
Nodes (8): Cmd, EvaluatorPreprocessor, findBlock(), isWhiteSpace(), Lexer, Linearization, Parser, toHexDigit()

### Community 15 - "HeroParticlesComponent"
Cohesion: 0.13
Nodes (3): resolveParticleBudget(), createParticlePhysicsWorkerSource(), HeroParticlesComponent

### Community 16 - "PartialEvaluator"
Cohesion: 0.09
Nodes (15): addCachedImageOps(), CMapFactory, fetchBinaryData(), getTilingPatternIR(), getXfaFontDict(), getXfaFontName(), isNumberArray(), isPDFFunction() (+7 more)

### Community 17 - "sign-workflow.service.ts"
Cohesion: 0.09
Nodes (28): appendAuditEntry(), computeEntryHash(), verifyAuditChain(), decryptDocumentAtRest(), encryptDocumentAtRest(), generateToken256(), hashSecretToken(), resolveMasterKey() (+20 more)

### Community 18 - "LocaleSetNamespace"
Cohesion: 0.03
Nodes (25): CalendarSymbols, CurrencySymbol, CurrencySymbols, DatePattern, DatePatterns, DateTimeSymbols, Day, DayNames (+17 more)

### Community 20 - "RefSetCache"
Cohesion: 0.04
Nodes (13): BaseLocalCache, GlobalColorSpaceCache, GlobalImageCache, LocalColorSpaceCache, LocalFunctionCache, LocalGStateCache, LocalImageCache, LocalTilingPatternCache (+5 more)

### Community 21 - "SigningRequestRecord"
Cohesion: 0.06
Nodes (18): constantTimeEqualHex(), DiskDocumentStorage, DiskSigningRequestRepository, ensureDir(), OutboxEmailService, writeJsonAtomic(), InMemoryDocumentStorage, InMemoryEmailService (+10 more)

### Community 22 - "JpegStream"
Cohesion: 0.09
Nodes (4): CmykICCBasedCS, JpegStream, JpxError, JpxImage

### Community 23 - "RefSet"
Cohesion: 0.13
Nodes (3): addPageError(), ObjectLoader, RefSet

### Community 26 - "pdf-to-powerpoint.route.ts"
Cohesion: 0.14
Nodes (22): PdfToPowerPointJob, PowerPointOutputFileResult, PdfLayoutModel, BASELINE_RATIO, buildPptx(), BuildPptxOptions, BuildPptxResult, cleanHex() (+14 more)

### Community 27 - "Jbig2Error"
Cohesion: 0.06
Nodes (26): ArithmeticDecoder, ContextCache, decodeBitmap(), decodeIAID(), decodeInteger(), decodeMMRBitmap(), decodeRefinement(), decodeTextRegion() (+18 more)

### Community 28 - "ContentObject"
Cohesion: 0.02
Nodes (22): AlwaysEmbed, BehaviorOverride, BooleanElement, ContentObject, DateElement, DateTime, Decimal, DefaultTypeface (+14 more)

### Community 29 - "edit-pdf.component.spec.ts"
Cohesion: 0.12
Nodes (9): ServerActionGuard, UploadConsentOptions, UploadConsentService, UploadConsentState, OcrProgressUpdate, OcrService, EditPdfOcrOptions, EditPdfOcrResult (+1 more)

### Community 30 - "SignPanelComponent"
Cohesion: 0.10
Nodes (6): DrawPanelComponent, HighlightPanelComponent, SignPanelComponent, TextPanelComponent, ColorPalettePickerComponent, ColorPreset

### Community 31 - "pdf-to-excel/build.ts"
Cohesion: 0.25
Nodes (13): buildExcelWorkbook(), BuildWorkbookOptions, cutAtWordBoundary(), getUniqueSheetName(), OutsideTextBlock, resolveFont(), sanitizeFormulaInjection(), sanitizeSheetName() (+5 more)

### Community 32 - "angular.json"
Cohesion: 0.25
Nodes (7): cli, analytics, packageManager, newProjectRoot, projects, $schema, version

### Community 33 - "compress.route.ts"
Cohesion: 0.10
Nodes (32): sharp@^0.35.5, CompressedFileResult, CompressionJob, compressRouter, jobStore, upload, execFileAsync, findGhostscriptBinary() (+24 more)

### Community 34 - "WidgetAnnotation"
Cohesion: 0.11
Nodes (6): ButtonWidgetAnnotation, ChoiceWidgetAnnotation, getInheritableProperty(), getModificationDate(), SignatureWidgetAnnotation, WidgetAnnotation

### Community 35 - "XFAObjectArray"
Cohesion: 0.02
Nodes (30): Acrobat, Agent, Common, Config, config_FontInfo, ConnectionSet, Data, Desc (+22 more)

### Community 36 - "SignRequestComponent"
Cohesion: 0.11
Nodes (3): AppliedPagesTarget, SignRequestComponent, SignFieldElement

### Community 37 - "pkcs12-browser.ts"
Cohesion: 0.19
Nodes (25): RFC-5652, Asn1Node, buildDetachedCmsSignedData(), concatBytes(), decodeOid(), decryptPbes2(), derInt(), derNull() (+17 more)

### Community 38 - "Page"
Cohesion: 0.09
Nodes (4): AnnotationFactory, isRefsEqual(), Page, StreamsSequenceStream

### Community 39 - "api/package.json"
Cohesion: 0.06
Nodes (44): dependencies, cors@^2.8.5, docx@^9.14.0, dotenv@^16.4.7, exceljs@^4.4.0, express@^4.21.2, fast-xml-parser@^5.11.2, helmet@^8.0.0 (+36 more)

### Community 40 - ".createDocumentHandler"
Cohesion: 0.17
Nodes (12): AbortException, getNewAnnotationsMap(), getVerbosityLevel(), ensureNotTerminated(), finishWorkerTask(), loadDocument(), setupDoc(), onFailure() (+4 more)

### Community 41 - "Option01"
Cohesion: 0.03
Nodes (20): AddSilentPrint, AddViewerPreferences, Change, CompressLogicalStructure, config_Encrypt, ContentCopy, DocumentAssembly, Embed (+12 more)

### Community 45 - "powerpoint-to-pdf.route.ts"
Cohesion: 0.04
Nodes (57): ExcelPdfOutputFile, ExcelToPdfJob, excelToPdfRouter, jobStore, upload, jobStore, PdfOutputFile, upload (+49 more)

### Community 48 - "excel-to-pdf.component.ts"
Cohesion: 0.11
Nodes (22): ConvertedExcelToPdfResult, ExcelToPdfService, SUPPORTED_EXTENSIONS, ValidatedExcelFile, getSpreadsheetSheetNames(), SheetInfo, WorkspaceState, ConvertedExcelFileItem (+14 more)

### Community 49 - "getStringOption"
Cohesion: 0.06
Nodes (14): BatchOutput, Execute, getFloat(), getInteger(), getKeyword(), getMeasurement(), getRatio(), getRelevant() (+6 more)

### Community 50 - "@angular/router"
Cohesion: 0.03
Nodes (41): @ngx-translate/core@^18.1.0, App, appConfig, routes, DEFAULT_EN_TRANSLATIONS, toolTransitionResolver(), SeoService, SUPPORTED_LANGUAGES (+33 more)

### Community 51 - "StringStream"
Cohesion: 0.16
Nodes (8): DefaultAppearanceEvaluator, escapeString(), getPdfColor(), InkAnnotation, numberToString(), parseDefaultAppearance(), StringStream, TextWidgetAnnotation

### Community 52 - "ExpressionBuilderVisitor"
Cohesion: 0.08
Nodes (12): AstArgument, AstBinaryOperation, AstLiteral, AstMin, AstNode, AstVariable, AstVariableDefinition, buildAddOperation() (+4 more)

### Community 53 - "PDFDocument"
Cohesion: 0.05
Nodes (9): clearGlobalCaches(), decodeString(), find(), InvalidPDFException, PDFDocument, stringToUTF8String(), XRef, XRefEntryException (+1 more)

### Community 54 - "devDependencies"
Cohesion: 0.08
Nodes (24): devDependencies, jest@^29.7.0, supertest@^7.0.0, ts-jest@^29.2.5, tsx@^4.19.3, @types/cors@^2.8.17, @types/express@^4.17.21, @types/jest@^29.5.14 (+16 more)

### Community 55 - "IccColorSpace"
Cohesion: 0.15
Nodes (7): fetchSync(), getUint8ArrayMemory0(), IccColorSpace, passArray8ToWasm0(), __wbg_finalize_init(), __wbg_get_imports(), __wbg_init()

### Community 57 - "Jt"
Cohesion: 0.06
Nodes (43): adjustMapping(), BinaryCMapReader, buildComponentData(), buildHuffmanTable(), createBuiltInCMap(), decodeScan(), decodeBlock(), decodeHuffman() (+35 more)

### Community 58 - "sign.route.ts"
Cohesion: 0.06
Nodes (32): isSignRequestsEnabled(), certUpload, csrfProtection(), parseCookies(), requireSignRequestsEnabled(), signCreateRateLimiter, signEmail, signOtpRateLimiter (+24 more)

### Community 59 - "IntegerObject"
Cohesion: 0.05
Nodes (13): AdjustData, AdobeExtensionLevel, CompressObjectStream, Copies, CurrentPage, IntegerObject, Level, MsgId (+5 more)

### Community 60 - "powerpoint-to-pdf.route.ts"
Cohesion: 0.08
Nodes (28): jobStore, MAX_FILES, PowerPointPdfOutputFile, PowerPointToPdfJob, powerpointToPdfRouter, upload, convertPowerPointToPdf(), mergePowerPointPdfOutputs() (+20 more)

### Community 61 - "Glyph"
Cohesion: 0.08
Nodes (5): CompositeGlyph, Contour, Glyph, GlyphHeader, SimpleGlyph

### Community 62 - "BrowserPdfService"
Cohesion: 0.15
Nodes (5): BrowserPdfService, SplitPdfOptions, PageRange, SplitRangeParser, SplitRangeParseResult

### Community 63 - ".getTextContent"
Cohesion: 0.08
Nodes (18): Commands, addFakeSpaces(), appendEOL(), applyInverseRotation(), buildTextContentItem(), compareWithLastPosition(), ensureTextContentItem(), flushTextContentItem() (+10 more)

### Community 64 - "hero-particle-icons.ts"
Cohesion: 0.11
Nodes (28): buildFallbackGeometry(), COLOR_MAP, createSeededRng(), DESKTOP_PARTICLE_COUNT, drawDocumentBasePath(), drawDocumentFoldCrease(), drawParticleActionBanner(), FALLBACK_2D_MOBILE_COUNT (+20 more)

### Community 65 - "GuidedTourService"
Cohesion: 0.09
Nodes (8): GuidedTourService, SpotlightRect, TourConfig, TourStep, ArrowPlacement, PopoverStyle, PtGuidedTourComponent, TourLayoutInfo

### Community 66 - "unreachable"
Cohesion: 0.12
Nodes (3): BaseStream, Pattern, unreachable()

### Community 68 - "hero-particle-physics.ts"
Cohesion: 0.10
Nodes (19): PHYSICS_BOUNDARY_MARGIN_PX, PHYSICS_BOUNDARY_RESTITUTION, PHYSICS_COULOMB_KQ, PHYSICS_DAMPING_RATIO, PHYSICS_PLUMMER_EPS_PX, PHYSICS_QUAD_DRAG, PHYSICS_REPULSION_RADIUS_PX, PHYSICS_SCATTER_THERMAL_BOOST (+11 more)

### Community 69 - ".constructor"
Cohesion: 0.12
Nodes (7): ARCFourCipher, calculateMD5(), CipherTransform, CipherTransformFactory, NullCipher, stringToBytes(), toHexUtil()

### Community 70 - "JpgToPdfOptions"
Cohesion: 0.16
Nodes (10): JpgToPdfImageItem, JpgToPdfOptions, MeasurementUnit, PageSizeOption, INCH_TO_PT, MAX_PDF_PAGE_DIM_PT, MiniPreviewStyle, MM_TO_PT (+2 more)

### Community 71 - "AppError"
Cohesion: 0.09
Nodes (24): AppError, buildDocxFromPages(), ExtractedPageContent, extractPdfPageContents(), jobStore, PdfToWordJob, pdfToWordRouter, upload (+16 more)

### Community 72 - "JpgToPdfOptions"
Cohesion: 0.24
Nodes (4): ComputedPageLayout, JpgToPdfBuildResult, JpgToPdfProgress, JpgToPdfService

### Community 73 - "word-to-pdf.service.ts"
Cohesion: 0.18
Nodes (9): ConvertedWordToPdfResult, SUPPORTED_EXTENSIONS, ValidatedWordFile, WordToPdfService, ConvertedPdfFileItem, WordToPdfImageQuality, WordToPdfJobResponse, WordToPdfOptions (+1 more)

### Community 74 - "src/app.ts"
Cohesion: 0.03
Nodes (58): express-rate-limit@^8.7.1, multer@^2.5.0, zod@^4.6.7, createApp(), env, envFile, envSchema, openApiSpec (+50 more)

### Community 75 - "compileCharString"
Cohesion: 0.07
Nodes (14): parseOperand(), compileCharString(), CompiledFont, compileGlyf(), readBits(), FontRendererFactory, getFloat214(), I (+6 more)

### Community 76 - "benchmark-watermark.ts"
Cohesion: 0.11
Nodes (13): WatermarkExportService, WatermarkTokenContext, WatermarkTokenService, BenchmarkResult, buildTestConfigs(), computeP95(), DIMENSIONS, generateMarkdownReport() (+5 more)

### Community 77 - "pdf-to-jpg.ts"
Cohesion: 0.18
Nodes (10): ConvertedPageItem, ConvertPagesOptions, ConvertPagesOptionsSchema, ExtractedImageItem, ExtractImagesOptions, ExtractImagesOptionsSchema, PdfToJpgDpiPreset, PdfToJpgMode (+2 more)

### Community 79 - "calculateSHA512"
Cohesion: 0.10
Nodes (11): AES128Cipher, calculateSHA384(), calculateSHA512(), ch(), littleSigma(), littleSigmaPrime(), maj(), PDF20 (+3 more)

### Community 80 - "FormatError"
Cohesion: 0.07
Nodes (12): BaseShading, DummyShading, FlateStream, FormatError, getB(), MeshShading, PDFFunction, PostScriptCompiler (+4 more)

### Community 81 - "pdf-to-jpg.service.ts"
Cohesion: 0.39
Nodes (7): buildCombinedFilename(), buildExtractedImageFilename(), buildPageFilename(), buildZipFilename(), sanitizeBaseName(), computeImageHash(), ConversionProgress

### Community 83 - "watermark-layout.service.ts"
Cohesion: 0.22
Nodes (9): convertMarginToPoints(), VisualPageBox, WatermarkPageLayout, WatermarkPlacement, AutoFitResult, RotatedBoundingBox, WatermarkLayoutService, WatermarkGridPosition (+1 more)

### Community 85 - "edit-pdf.component.ts"
Cohesion: 0.05
Nodes (44): EditPdfHeroComponent, EditPdfTopNavComponent, ElementInfoPanelComponent, ImagePanelComponent, LinkPanelComponent, OcrPanelComponent, SelectionPanelComponent, ShapePanelComponent (+36 more)

### Community 86 - "web/package.json"
Cohesion: 0.04
Nodes (65): dependencies, @angular/cdk@^22.2.4, @angular/common@^22.2.0, @angular/compiler@^22.2.0, @angular/core@^22.2.0, @angular/forms@^22.2.0, @angular/material@^22.2.4, @angular/platform-browser@^22.2.0 (+57 more)

### Community 87 - "Builder"
Cohesion: 0.14
Nodes (4): Builder, Empty, Root, UnknownNamespace

### Community 88 - "._create"
Cohesion: 0.10
Nodes (17): CaretAnnotation, CircleAnnotation, FileAttachmentAnnotation, getPdfColorArray(), getQuadPoints(), getRgbColor(), HighlightAnnotation, LineAnnotation (+9 more)

### Community 89 - "WatermarkFileSettings"
Cohesion: 0.16
Nodes (8): WatermarkDocumentModel, WatermarkProcessingService, TextWatermarkConfig, WatermarkCommonConfig, WatermarkFileSettings, WatermarkMarginUnit, WatermarkProcessResult, WatermarkTab

### Community 91 - "Binder"
Cohesion: 0.21
Nodes (6): Binder, createDataNode(), createText(), parseExpression(), parseIndex(), searchNode()

### Community 92 - "Value"
Cohesion: 0.11
Nodes (5): Draw, Field, Image, _setValue(), Value

### Community 93 - "ExclGroup"
Cohesion: 0.06
Nodes (9): addHTML(), Area, createLine(), ExclGroup, flushHTML(), getAvailableSpace(), getContainedChildren(), Subform (+1 more)

### Community 95 - "PdfToJpgService"
Cohesion: 0.21
Nodes (7): embedJpegDpi(), isValidJpeg(), JpegDpiInfo, readJpegDpi(), PdfToJpgService, PdfToJpgConversionResult, PdfToJpgOptions

### Community 98 - "scripts"
Cohesion: 0.06
Nodes (36): author, description, devDependencies, cross-env@^10.1.0, typescript@^5.9.3, vite@^6.4.5, typescript, vite (+28 more)

### Community 100 - "PDFWorkerStreamReader"
Cohesion: 0.12
Nodes (3): PDFWorkerStream, PDFWorkerStreamRangeReader, PDFWorkerStreamReader

### Community 101 - "JpgToPdfComponent"
Cohesion: 0.06
Nodes (6): ImageAlignmentOption, ImageFitOption, ImageQualityOption, MarginOption, PageOrientationOption, JpgToPdfComponent

### Community 103 - "analyze.mjs"
Cohesion: 0.33
Nodes (9): pngjs@^7.0.0, analyzePdf(), apply(), cleanFontName(), det(), mul(), parseColor(), sanitizePdfText() (+1 more)

### Community 108 - "StructTreePage"
Cohesion: 0.17
Nodes (3): NameOrNumberTree, NumberTree, StructTreePage

### Community 109 - "XmlObject"
Cohesion: 0.10
Nodes (3): encodeToXmlString(), utf8StringToString(), XmlObject

### Community 110 - "CFFDict"
Cohesion: 0.16
Nodes (3): CFFDict, CFFPrivateDict, CFFTopDict

### Community 112 - "pdf-size-report.ts"
Cohesion: 0.05
Nodes (38): analyzePdfSize(), CategorySummary, ContentStreamDetail, extractImagePlacementsFromPdfjs(), FontDetail, formatBytes(), ImageDetail, isBinaryAvailable() (+30 more)

### Community 114 - "SimpleXMLParser"
Cohesion: 0.10
Nodes (6): DatasetReader, DatasetXMLParser, parseXFAPath(), SimpleDOMNode, SimpleXMLParser, updateXFA()

### Community 115 - "TextEditElement"
Cohesion: 0.13
Nodes (7): TextEditElement, TextLineBounds, GlyphItem, LineSegment, PdfTextExtractionService, TextBlock, TextFormattingService

### Community 116 - "Datasets"
Cohesion: 0.20
Nodes (3): Datasets, datasets_Data, DatasetsNamespace

### Community 118 - "ImageProbeService"
Cohesion: 0.22
Nodes (4): ImageProbeService, ImageProbeResult, JpgToPdfWarning, SupportedImageFormat

### Community 119 - "sign-core/package.json"
Cohesion: 0.13
Nodes (19): dependencies, @paperflow/contracts@*, pdf-lib@^1.17.1, @pdf-lib/fontkit@^1.1.1, regenerator-runtime@^0.14.1, devDependencies, typescript@^5.7.0, @paperflow/contracts (+11 more)

### Community 121 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir (+6 more)

### Community 122 - "typescript"
Cohesion: 0.17
Nodes (12): devDependencies, typescript@^5.7.0, typescript, main, name, private, scripts, build (+4 more)

### Community 123 - "WatermarkTextShaper"
Cohesion: 0.14
Nodes (5): FontPackInfo, SCRIPT_METADATA, WatermarkDetectedScript, WatermarkFontService, WatermarkTextShaper

### Community 127 - "watermark-text-shaper.ts"
Cohesion: 0.15
Nodes (8): bidi, GlyphPathCommand, PositionedGlyph, ShapedLine, TextShapingOptions, TextShapingResult, exportService, layoutService

### Community 131 - "ConsentService"
Cohesion: 0.16
Nodes (4): ConsentService, CookieConsentPreferences, DEFAULT_PREFERENCES, STORAGE_CONSENT_KEY

### Community 134 - "edit-pdf-ocr.engine.ts"
Cohesion: 0.15
Nodes (18): detectSkewAngle(), executePdfOcrJob(), getPdfjs(), OCR_CONCURRENCY, OCR_JOB_TIMEOUT_MS, OCR_PAGE_TIMEOUT_MS, processPageOcr(), extractPdfWithOcr() (+10 more)

### Community 136 - "Util"
Cohesion: 0.11
Nodes (3): getTransformMatrix(), lookupRect(), Util

### Community 137 - "assert"
Cohesion: 0.26
Nodes (3): assert(), CssFontInfo, toRomanNumerals()

### Community 141 - "compilerOptions"
Cohesion: 0.17
Nodes (11): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir, skipLibCheck (+3 more)

### Community 142 - "PDFBase"
Cohesion: 0.36
Nodes (3): AES256Cipher, isArrayEqual(), PDFBase

### Community 146 - "Ma"
Cohesion: 0.25
Nodes (6): B, Ma(), doRun(), receiveInstance(), updateMemoryViews(), enqueueChunk()

### Community 147 - "formatSigningDate"
Cohesion: 0.14
Nodes (3): DefaultDateOption, formatSigningDate(), SignDateFormat

### Community 148 - "typing.ts"
Cohesion: 0.27
Nodes (13): CellType, cleanString(), CURRENCY_SYMBOLS, DateConvention, inferColumnDateConvention(), inferColumnSeparator(), MONTH_NAMES, mustStayText() (+5 more)

### Community 155 - "generate-fixtures.ts"
Cohesion: 0.30
Nodes (11): createPhotoBuffer(), createScannedPageImage(), createSlideBackgroundPng(), FIXTURES_DIR, generateFullFontPdf(), generatePhotoBrochurePdf(), generatePowerPointPngPdf(), generateScanned20PagePdf() (+3 more)

### Community 156 - "pdf-to-excel/index.ts"
Cohesion: 0.29
Nodes (12): BuildWorkbookResult, applyCoverageGuard(), computeCoverage(), CoverageResult, extractNormalisedWords(), extractWorkbookWords(), ConvertMultiplePdfsInput, ConvertMultiplePdfsResult (+4 more)

### Community 157 - "DecodeStream"
Cohesion: 0.06
Nodes (10): Ascii85Stream, AsciiHexStream, CCITTFaxStream, DecodeStream, DecryptStream, Jbig2Stream, JpxStream, LZWStream (+2 more)

### Community 161 - "TextMeasure"
Cohesion: 0.13
Nodes (6): Caption, FontSelector, layoutNode(), layoutText(), text_FontInfo, TextMeasure

### Community 163 - ".initBuffersFromIcon"
Cohesion: 0.22
Nodes (5): HeroParticleIconId, packRenderVertexStaging(), ParticleSimulationBuffers, stepParticlePhysicsSubstep(), triggerSlidePhysicsExplosion()

### Community 168 - "sign-pdf.component.ts"
Cohesion: 0.03
Nodes (87): LoadPdfOptions, PdfPasswordError, SharedPdfjsService, PdfInspectionService, SignExportService, buildSignedFilename(), PdfInspectionSummary, SavedSignatureRecord (+79 more)

### Community 171 - "coordinate-transform.ts"
Cohesion: 0.08
Nodes (12): DrawPoint, CanvasInteractionService, CoordinateTransformService, PdfPoint, PdfRect, ScreenPoint, ScreenRect, FreehandDrawingService (+4 more)

### Community 172 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, dev:prod, dev:staging, start, start:prod, start:staging (+1 more)

### Community 173 - "JpegSanitizer"
Cohesion: 0.16
Nodes (10): JpegSanitizer, PNG_METADATA_CHUNKS, PngSanitizer, PngSanitizeResult, SanitizeResult, buildChunk(), buildPng(), createStreamingZip() (+2 more)

### Community 175 - "PDFImage"
Cohesion: 0.12
Nodes (5): convertBlackAndWhiteToRGBA(), convertToRGBA(), ImageResizer, PDFImage, resizeImageMask()

### Community 182 - "Stream"
Cohesion: 0.12
Nodes (3): NullStream, StampAnnotation, Stream

### Community 183 - "canvas-limits.ts"
Cohesion: 0.48
Nodes (5): calculateSafeRenderDpi(), checkCombinedHeightLimit(), getMaxSafeCanvasArea(), isMobileOrRestrictedEnvironment(), SafeDpiResult

### Community 187 - "Type1Parser"
Cohesion: 0.30
Nodes (4): decrypt(), isHexDigit(), isSpecial(), Type1Parser

### Community 190 - "PageDimensions"
Cohesion: 0.07
Nodes (9): AreaSelectionState, EditElement, PageDimensions, AreaDragMoveState, AreaSelectionService, MarqueeDragState, Command, CommandHistoryService (+1 more)

### Community 194 - "XhtmlObject"
Cohesion: 0.06
Nodes (13): _a, Br, Html, _i, Li, Ol, P, Span (+5 more)

### Community 197 - ".checkAndRepair"
Cohesion: 0.04
Nodes (44): adjustWidths(), amendFallbackToUnicode(), applyStandardFontGlyphMap(), buildToFontChar(), CFFFont, convertCidString(), createCmapTable(), createNameTable() (+36 more)

### Community 198 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, build:dev, build:prod, build:staging, ng, prebuild, start (+3 more)

### Community 199 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, rootDir (+4 more)

### Community 200 - "ChunkedStreamManager"
Cohesion: 0.08
Nodes (5): arrayBuffersToBytes(), ChunkedStream, ChunkedStreamManager, MissingDataException, NetworkPdfManager

### Community 201 - "browser-pdf.service.ts"
Cohesion: 0.05
Nodes (22): PdfToExcelJob, ValidatedPdfFile, ConvertedExcelResult, PdfToExcelService, PdfToPowerPointService, ConvertedWordResult, PdfToWordService, WorkspaceState (+14 more)

### Community 209 - "serve-prod.mjs"
Cohesion: 0.13
Nodes (6): __dirname, DIST_DIR, __filename, MIME_TYPES, PORT, server

### Community 214 - "serve"
Cohesion: 0.25
Nodes (8): serve, allowedHosts, host, proxyConfig, builder, configurations, defaultConfiguration, options

### Community 217 - "Type1Font"
Cohesion: 0.21
Nodes (3): CFFCharset, CFFHeader, Type1Font

### Community 221 - "angular-cli"
Cohesion: 0.50
Nodes (3): cmd.exe, angular-cli, @angular/cli

### Community 222 - "build"
Cohesion: 0.29
Nodes (7): build, test, builder, configurations, defaultConfiguration, builder, architect

### Community 223 - ".#B"
Cohesion: 0.07
Nodes (7): AppearanceStreamEvaluator, CalGrayCS, ColorSpaceUtils, IndexedCS, LabCS, MathClamp(), PDFFunctionFactory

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
Cohesion: 0.40
Nodes (5): production, budgets, buildTarget, fileReplacements, outputHashing

### Community 233 - "staging"
Cohesion: 0.40
Nodes (5): staging, budgets, buildTarget, fileReplacements, outputHashing

### Community 235 - "engine.mjs"
Cohesion: 0.29
Nodes (8): buildDocx(), cleanHex(), resolveFont(), sanitizeXmlText(), convertPdfToDocx(), __dirname, __filename, getAutoEmbedFonts()

### Community 240 - "@angular/core"
Cohesion: 0.04
Nodes (39): CompressedPdfItem, CompressPdfResult, MergeResult, SplitPdfOutputFile, SplitPdfResult, LayoutService, CATEGORY_LABELS, PageTransitionHosts (+31 more)

### Community 266 - "ColorSpace"
Cohesion: 0.08
Nodes (5): AlternateCS, ColorSpace, DeviceGrayCS, DeviceRgbaCS, PatternCS

### Community 281 - "TemplateNamespace"
Cohesion: 0.02
Nodes (33): AppearanceFilter, Arc, Assist, Barcode, BindItems, Break, BreakBefore, Button (+25 more)

### Community 326 - "WebMcpService"
Cohesion: 0.16
Nodes (6): WebMcpService, LIVE_TOOL_IDS, ProcessingMode, ToolCategory, ToolSeo, ToolStatus

## Knowledge Gaps
- **5 isolated node(s):** `cmd.exe`, `@angular/cli`, `RFC-5652`, `RFC-5987`, `RFC-5987`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 2010 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **111 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Output` connect `ContentEditableModelDirective` to `pdf.worker.min.mjs`, `XFAObject`, `HeroParticlesComponent`, `WatermarkPreviewComponent`?**
  _High betweenness centrality (0.256) - this node is a cross-community bridge._
- **What connects `cmd.exe`, `@angular/cli`, `RFC-5652` to the rest of the system?**
  _5 weakly-connected nodes found - possible missing edges._
- **Should `pdf.worker.min.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.012290769966523195 - nodes in this community are weakly interconnected._
- **Why does `WatermarkPreviewComponent` connect `WatermarkPreviewComponent` to `ContentEditableModelDirective`, `WatermarkPdfComponent`, `watermark-layout.service.ts`, `contracts/src/index.ts`?**
  _High betweenness centrality (0.129) - this node is a cross-community bridge._
- **Should `XFAObject` be split into smaller, more focused modules?**
  _Cohesion score 0.020618556701030927 - nodes in this community are weakly interconnected._
- **Why does `ConfigNamespace` connect `OptionObject` to `pdf.worker.min.mjs`, `XFAObject`, `StringObject`, `XFAObjectArray`, `Option01`, `ContentEditableModelDirective`, `@angular/core`, `getStringOption`, `IntegerObject`, `ContentObject`?**
  _High betweenness centrality (0.112) - this node is a cross-community bridge._
- **Should `StringObject` be split into smaller, more focused modules?**
  _Cohesion score 0.018489254108723135 - nodes in this community are weakly interconnected._