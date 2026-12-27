export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number
];

export type DieKind =
  | 'd2'
  | 'd3'
  | 'd4'
  | 'd5'
  | 'd6'
  | 'd7'
  | 'd8'
  | 'd9'
  | 'd10'
  | 'd00'
  | 'd12'
  | 'd20';

export type D2Variant =
  | 'round'
  | 'oval'
  | 'rounded_square'
  | 'hexagon'
  | 'octagon'
  | 'shield';

export type D4Variant =
  | 'classic_vertex'
  | 'classic_base'
  | 'crystal'
  | 'arch'
  | 'pendulum'
  | 'truncated';

export type D3Variant = 'truncated_barrel' | 'rounded_prism';
export type OddDieVariant = 'trapezohedron' | 'crystal' | 'prism';
export type D6Variant = 'cube' | 'rhombic' | 'truncated' | 'crystal';
export type D8Variant = 'octahedron' | 'shard' | 'crystal';
export type D10Variant = 'trapezohedron' | 'crystal';
export type D12Variant = 'pentagonal' | 'rhombic' | 'crystal';
export type D10NumberingMode = '0_9' | '1_10';
export type D00OrientationMode = 'horizontal' | 'vertical';
export type D20NumberingMode = 'balanced' | 'spindown';
export type SixNineIndicator = 'dot' | 'bar' | 'none';
export type SetPresetId = 'standard' | 'mini' | 'chonk';
export type SetTemplateId =
  | 'coin_twin_10'
  | 'rpg_7'
  | 'standard_9'
  | 'advantage_8'
  | 'maker_11'
  | 'duality_9'
  | 'rhombic_7'
  | 'crystal_7'
  | 'dcc_chain_10'
  | 'continuum_12'
  | 'd6_pool_6'
  | 'd10_pool_10';
export type ViewportMode = 'single' | 'tray' | 'xray' | 'supports' | 'mold';
export type InspectorTab = 'shape' | 'typography' | 'blanks' | 'export' | 'mold';
export type ExportScope = 'enabled' | 'selected' | 'mold_only';
export type ResinPreviewPreset = 'master_grey' | 'arcane_sapphire' | 'cure_clear' | 'obsidian_cyan';
export type ThemePreference = 'dark' | 'light' | 'system';

export interface FaceSubLabel {
  id: string;
  text: string;
  /** Normalized 2D local position offset inside the face frame (relative to face inradius) */
  offsetXFactor: number;
  offsetYFactor: number;
  /** Additional 2D local rotation in radians */
  rotationRad: number;
  /** Scale multiplier relative to single-label size */
  scaleFactor: number;
}

export interface HalfSpacePlane {
  id: string;
  normal: Vec3;
  distance: number;
  isNumbered: boolean;
  role: 'primary' | 'cap' | 'chamfer';
  faceLabel?: string;
  subLabels?: FaceSubLabel[];
  upHint?: Vec3;
}

export interface ClippedFace {
  id: string;
  normal: Vec3;
  distance: number;
  role: 'primary' | 'cap' | 'chamfer';
  vertices3D: Vec3[];
  vertices2D: Vec2[];
  tangentRight: Vec3;
  tangentUp: Vec3;
  origin3D: Vec3;
  inradius2D: number;
  opticalCenter2D: Vec2;
  isNumbered: boolean;
  faceLabel?: string;
  subLabels?: FaceSubLabel[];
}

export interface FaceOverride {
  customText?: string;
  svgId?: string | null;
  scaleMultiplier: number;
  offsetXMm: number;
  offsetYMm: number;
  rotationDeg: number;
}

export interface DieSettings {
  id: string;
  kind: DieKind;
  /** Optional maker tag such as "Logo", "Numbers", "Hope", "Fear", "Spindown" */
  customLabel?: string;
  enabled: boolean;
  /** Primary face-to-face or diameter caliper size in mm */
  sizeMm: number;
  /** Secondary caliper dimension in mm (Coin thickness, Crystal/Arch/D3 length) */
  secondarySizeMm: number;
  edgeChamferMm: number;
  d2Variant: D2Variant;
  d4Variant: D4Variant;
  d3Variant: D3Variant;
  oddVariant: OddDieVariant;
  d6Variant: D6Variant;
  d8Variant: D8Variant;
  d10Variant: D10Variant;
  d12Variant: D12Variant;
  d10Numbering: D10NumberingMode;
  d00Orientation: D00OrientationMode;
  d20Numbering: D20NumberingMode;
  /** Per-die font scale multiplier (1.0 = global) */
  fontScaleMultiplier: number;
  /** Optional per-die font override (null = use global activeFontId) */
  fontIdOverride: string | null;
  /** Optional per-die engraving depth override in mm (null = use global engravingDepthMm) */
  engravingDepthOverrideMm: number | null;
  /** Optional per-die high-face emblem toggle override (null = use global useHighFaceEmblem) */
  useHighFaceEmblemOverride: boolean | null;
  /** Optional per-die high-face emblem SVG asset id override (null = use global highFaceSvgId) */
  highFaceSvgIdOverride: string | null;
  /** Optional per-die blank clearance override in mm (null = use global blank clearance) */
  blankClearanceOverrideMm: number | null;
  /** Per-face overrides keyed by face id (e.g. "face_20") */
  faceOverrides: Record<string, FaceOverride>;
}

export type BundledFontCategory =
  | 'Fantasy & Medieval'
  | 'Gothic & Dark'
  | 'Sci-Fi & Cyberpunk'
  | 'Art Deco & Vintage'
  | 'Clean RPG & Classic'
  | 'Cozy & Playful'
  | 'Boutique & Brush';

export interface FontEntry {
  id: string;
  name: string;
  family: string;
  source: 'bundled' | 'system' | 'uploaded';
  category?: BundledFontCategory;
  /** Unique @font-face family alias used to render live numeral previews in the UI */
  previewFamily?: string;
  /** Companion verbatim SIL OFL 1.1 license filename inside public/fonts/ */
  licenseFile?: string;
  url?: string;
  systemPath?: string;
  dataBase64?: string;
}

export interface SvgAsset {
  id: string;
  name: string;
  svgContent: string;
  builtIn?: boolean;
}

export interface TypographyConfig {
  activeFontId: string;
  fontScalePct: number;
  engravingDepthMm: number;
  draftAngleDeg: number;
  sixNineIndicator: SixNineIndicator;
  twoDigitTrackingEm: number;
  useHighFaceEmblem: boolean;
  highFaceSvgId: string;
}

export interface BlankConfig {
  includeBlanksOnExport: boolean;
  clearanceMm: number;
  bubbleBevelMm: number;
}

export interface SupportConfig {
  enabled: boolean;
  pointDown: boolean;
  bumperContactWidthMm: number;
  finThicknessMm: number;
  raftThicknessMm: number;
  liftHeightMm: number;
  bumperGapMm: number;
}

export interface ExportConfig {
  exportStl: boolean;
  export3mf: boolean;
  exportSpecSheet: boolean;
  shrinkageCompensationPct: number;
}

export type MoldHousingShape = 'round_cylinder' | 'rounded_rect' | 'single_die_cup';
export type MoldSizingMode = 'auto_fit' | 'manual';
export type MoldWallProfile = 'flanged_slim' | 'smooth_taper' | 'straight';
export type MoldLogoSide = 'front' | 'back' | 'left' | 'right';
export type MoldLogoVerticalAlign = 'below_pour' | 'center' | 'upper';
export type MoldKeyPreset = 'pro_sop' | 'v2_asymmetric' | 'tapered_dimples' | 'four_corner' | 'none';
export type MoldTapeFaceMode = 'highest' | 'lowest' | 'flattest';
export type MoldEmbossStyle = 'emboss' | 'deboss';
export type MoldPreviewStage = 'base_pour' | 'cap_pour' | 'print_bed';
export type PressurePotPreset = 'none' | 'pot_2_5_gal' | 'pot_5_gal' | 'custom';

export interface MoldDiePlacementOverride {
  xMm: number;
  yMm: number;
  rotationDeg: number;
}

export interface MoldFrameConfig {
  includeInBatchExport: boolean;
  includeTapeGuideSvg: boolean;
  housingShape: MoldHousingShape;
  sizingMode: MoldSizingMode;
  singleDieTargetId: string | null;
  manualOuterDiameterMm: number;
  manualRectWidthMm: number;
  manualRectDepthMm: number;
  rectCornerRadiusMm: number;
  manualTotalHeightMm: number;
  wallThicknessMm: number;
  wallProfile: MoldWallProfile;
  /** Slim upper wall thickness (mm) for flanged_slim & smooth_taper profiles (inner bore stays vertical) */
  slimUpperWallMm: number;
  minInterDieWallMm: number;
  minOuterWallMm: number;
  baseOverpourMm: number;
  capThicknessMm: number;
  pushHeadroomMm: number;
  enableLockRing: boolean;
  lockRingWidthMm: number;
  lockRingHeightMm: number;
  keyPreset: MoldKeyPreset;
  keyProtrusionMm: number;
  keyDepthMm: number;
  keyTaperDeg: number;
  enableResinReliefVents: boolean;
  enableAlignmentIndex: boolean;
  tapeFaceMode: MoldTapeFaceMode;
  standCoinsOnEdge: boolean;
  diePlacements: Record<string, MoldDiePlacementOverride>;
  enableOuterSvg: boolean;
  outerSvgId: string;
  outerSvgCount: 0 | 1 | 2 | 4;
  /** Active sides displaying the always-on Dice Chaos Masters App Logo (at least 1 side) */
  outerSvgSides: MoldLogoSide[];
  /** Vertical placement zone on the outer wall ('below_pour' keeps witness rings off the logo) */
  outerSvgVerticalAlign: MoldLogoVerticalAlign;
  /** Angular rotation offset in degrees around round/cup cylinders (-45°..+45°) */
  outerSvgAngleOffsetDeg: number;
  outerSvgStyle: MoldEmbossStyle;
  outerSvgReliefMm: number;
  outerSvgHeightMm: number;
  enableOuterLabel: boolean;
  outerLabelText: string;
  outerLabelStyle: MoldEmbossStyle;
  enableOuterPourRings: boolean;
  /** Hardcoded "DiceChaos.com/masters" front base-rim mark style ('deboss' | 'emboss') */
  brandMarkStyle: MoldEmbossStyle;
  siliconeDensityGPerMl: number;
  pressurePotPreset: PressurePotPreset;
  customPotDiameterMm: number;
}

export interface MoldKeyFootprint {
  id: string;
  label: string;
  polygon2D: Vec2[];
  anchorAngleDeg: number;
  maxProtrusionMm: number;
}

export interface PlacedMoldDie {
  dieId: string;
  kind: DieKind;
  shortTag: string;
  restingFaceLabel: string;
  /** Column-major 4x4 transform mapping die local CAD coords -> seated on Z=0 at origin (before xMm/yMm/rotationDeg) */
  seatingMat4: Mat4;
  /** Exact 2D convex hull in seated local XY (centered around origin) */
  localHull2D: Vec2[];
  /** Transformed 2D convex hull at placed (xMm, yMm, rotationDeg) */
  worldHull2D: Vec2[];
  xMm: number;
  yMm: number;
  rotationDeg: number;
  seatedHeightMm: number;
  boundingRadiusMm: number;
  volumeMm3: number;
  minInterDieGapMm: number;
  minOuterWallGapMm: number;
  minKeyGapMm: number;
  status: 'ok' | 'tight' | 'collision';
  collidingWith: string[];
}

export interface MoldSiliconeEstimate {
  baseMl: number;
  baseG: number;
  capMl: number;
  capG: number;
  totalMl: number;
  totalG: number;
  partAG: number;
  partBG: number;
  totalDiceVolumeMm3: number;
  lockFeatureVolumeMm3: number;
}

export interface MoldPressurePotCheck {
  enabled: boolean;
  preset: PressurePotPreset;
  potDiameterMm: number;
  frameFootprintMm: number;
  fits: boolean;
  marginMm: number;
}

export interface MoldFrameMaterialEstimate {
  wallProfile: MoldWallProfile;
  baseWallMm: number;
  effectiveUpperWallMm: number;
  volumeCm3: number;
  plaGrams: number;
  resinMl: number;
  straightVolumeCm3: number;
  savedPct: number;
}

export interface MoldLayoutSolution {
  housingShape: MoldHousingShape;
  outerDiameterMm: number;
  innerDiameterMm: number;
  outerWidthMm: number;
  outerDepthMm: number;
  innerWidthMm: number;
  innerDepthMm: number;
  cornerRadiusMm: number;
  wallThicknessMm: number;
  lockRingInnerDiameterMm: number;
  totalHeightMm: number;
  tallestDieMm: number;
  basePourHeightMm: number;
  capThicknessMm: number;
  placedDice: PlacedMoldDie[];
  keyFootprints: MoldKeyFootprint[];
  silicone: MoldSiliconeEstimate;
  potCheck: MoldPressurePotCheck;
  frameMaterial: MoldFrameMaterialEstimate;
  hasCollisions: boolean;
  hasTightClearance: boolean;
  minClearanceMm: number;
}

export interface GeneratedMoldFrameResult {
  frameMesh: MeshBufferData;
  layout: MoldLayoutSolution;
  detail: MeshDetailLevel;
  generationMs: number;
}

export interface DiceProjectState {
  version: 1;
  setName: string;
  presetId: SetPresetId;
  dieOrder: string[];
  activeDie: string;
  selectedDice: string[];
  selectedFaceId: string | null;
  viewportMode: ViewportMode;
  activeTab: InspectorTab;
  typography: TypographyConfig;
  blanks: BlankConfig;
  supports: SupportConfig;
  exportConfig: ExportConfig;
  moldFrame: MoldFrameConfig;
  dice: Record<string, DieSettings>;
  uploadedFonts: Array<{ id: string; name: string; dataBase64: string }>;
  svgAssets: SvgAsset[];
}

export type MeshDetailLevel = 'preview' | 'full';

export interface MeshBufferData {
  positions: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
  /** Optional worker-precomputed crease-split display buffers for zero-stall Three.js rendering */
  displayPositions?: Float32Array;
  displayNormals?: Float32Array;
  boundsMin: Vec3;
  boundsMax: Vec3;
  triangleCount: number;
  volumeMm3: number;
  manifoldStatus: string;
}

export interface FacePreviewInfo {
  id: string;
  label: string;
  origin3D: Vec3;
  normal: Vec3;
  inradius2D: number;
  isNumbered: boolean;
}

export interface BlankBreachReport {
  hasBreach: boolean;
  breachVolumeMm3: number;
  minimumWallClearanceMm: number;
  blankFitsInsideMaster: boolean;
}

export interface CaliperMetrics {
  masterFaceToFaceMm: number;
  masterHeightMm: number;
  blankFaceToFaceMm: number;
  blankHeightMm: number;
  masterSlicerF2FMm: number;
  blankSlicerF2FMm: number;
  effectiveClearanceMm: number;
}

export interface GeneratedDieResult {
  dieId: string;
  kind: DieKind;
  detail?: MeshDetailLevel;
  masterMesh: MeshBufferData;
  blankMesh: MeshBufferData | null;
  supportMesh: MeshBufferData | null;
  faces: FacePreviewInfo[];
  calipers: CaliperMetrics;
  breach: BlankBreachReport;
  generationMs: number;
}

export interface ExportFileEntry {
  relativePath: string;
  bytes: Uint8Array;
}
