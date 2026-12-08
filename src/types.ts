export type AppModule =
  | 'home'
  | 'sermons'
  | 'conferences'
  | 'editor'
  | 'media'
  | 'bible'
  | 'remote'
  | 'projection'
  | 'ai'
  | 'settings';

export type PresentationKind = 'sermon' | 'conference';

export type SlideTemplate =
  | 'bible_verse'
  | 'impact_quote'
  | 'conference_title'
  | 'fullscreen_photo'
  | 'fullscreen_video'
  | 'explanatory_text'
  | 'congregation_question'
  | 'image_with_text'
  | 'conclusion';

export type SlideFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type SlideTransition = 'fade' | 'slide' | 'zoom' | 'none';
export type SlideMediaType = 'none' | 'image' | 'video';
export type SlideTextPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type SlideStylePreset =
  | 'cinematic'
  | 'biblical'
  | 'minimalist'
  | 'elegant'
  | 'modern'
  | 'inspirational'
  | 'dark'
  | 'luminous';

export type SlideLightingEffect =
  | 'none'
  | 'golden_rays'
  | 'spotlight'
  | 'vignette'
  | 'warm_glow'
  | 'soft_duotone';

export type SlideMediaFilter =
  | 'none'
  | 'cinematic'
  | 'warm'
  | 'bw'
  | 'sepia'
  | 'dramatic';

export interface SlideDesignConfig {
  // Typography & Text styling
  bold?: boolean;
  italic?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  textShadow?: 'none' | 'soft' | 'strong';
  textOutline?: 'none' | 'subtle' | 'bold';
  textSpacing?: 'tight' | 'normal' | 'wide';
  textOpacity?: number;
  textScale?: number;
  textRotation?: number;
  lockText?: boolean;

  // Media / Foreground image adjustments
  mediaScale?: number;
  mediaOffsetX?: number;
  mediaOffsetY?: number;
  mediaRotation?: number;
  mediaFit?: 'cover' | 'contain';
  mediaBrightness?: number;
  mediaContrast?: number;
  mediaSaturation?: number;
  mediaTemperature?: number;
  mediaOpacity?: number;
  mediaFilter?: SlideMediaFilter;
  lockMedia?: boolean;

  // Background, Layers & Presets
  textLayerOrder?: 'front' | 'back';
  stylePreset?: SlideStylePreset;
  backgroundGradient?: string;
  lightingEffect?: SlideLightingEffect;
  backgroundVideoUrl?: string;
  bgScale?: number;
  bgOffsetX?: number;
  bgOffsetY?: number;
  bgFit?: 'cover' | 'contain';
  bgOverlayOpacity?: number;
  bgBlur?: number;
  lockBg?: boolean;
  extraNotesText?: string;
}

export interface SlideSpeakerCabin {
  topic?: string;
  biblicalContext?: string;
  keyIdeas?: string;
  rememberPhrases?: string;
  privateSlideNotes?: string;
}

export interface Presentation {
  id: string;
  ownerId: string;
  kind: PresentationKind;
  title: string;
  centralTheme: string;
  date: string;
  description: string;
  mainScripture: string;
  objective: string;
  introduction: string;
  development: string;
  conclusion: string;
  privateNotes: string;
  slideCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Slide {
  id: string;
  presentationId: string;
  ownerId: string;
  order: number;
  template: SlideTemplate;
  title: string;
  subtitle: string;
  body: string;
  scriptureRef: string;
  scriptureText: string;
  mediaUrl: string;
  mediaType: SlideMediaType;
  backgroundImageUrl: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  fontSize: SlideFontSize;
  transition: SlideTransition;
  autoPlayVideo: boolean;
  textPosition?: SlideTextPosition;
  textOffsetX?: number;
  textOffsetY?: number;
  design?: SlideDesignConfig;
  speakerCabin?: SlideSpeakerCabin;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SlideSummary {
  id: string;
  order: number;
  template: SlideTemplate;
  title: string;
  subtitle: string;
  body: string;
  scriptureRef: string;
  scriptureText: string;
  mediaUrl: string;
  mediaType: SlideMediaType;
  backgroundImageUrl: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  fontSize: SlideFontSize;
  transition: SlideTransition;
  autoPlayVideo: boolean;
  textPosition?: SlideTextPosition;
  textOffsetX?: number;
  textOffsetY?: number;
  design?: SlideDesignConfig;
}

export interface MediaFolder {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  createdAt?: unknown;
}

export interface MediaItem {
  id: string;
  ownerId: string;
  folderId: string;
  name: string;
  category: string;
  mediaType: 'image' | 'video';
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  sizeBytes: number;
  source: 'upload' | 'ai' | 'url' | 'library';
  createdAt?: unknown;
}

export interface BibleFavorite {
  id: string;
  ownerId: string;
  translation: string;
  book: string;
  chapter: number;
  verseRange: string;
  text: string;
  note: string;
  createdAt?: unknown;
}

export interface BibleCustomVerse {
  id: string;
  ownerId: string;
  translationName: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
  createdAt?: unknown;
}

export type VideoCommand = 'none' | 'play' | 'pause' | 'restart' | 'stop';

export interface ProjectionSession {
  id: string;
  ownerId: string;
  presentationId: string;
  presentationTitle: string;
  status: 'active' | 'ended';
  currentSlideIndex: number;
  totalSlides: number;
  slidesSummary: SlideSummary[];
  isBlackScreen: boolean;
  isPlaying: boolean;
  videoCommand: VideoCommand;
  videoCommandSeq: number;
  videoVolume: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  defaultTranslation: string;
  preferredTheme: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const BUILTIN_LIBRARY_ASSETS: Omit<MediaItem, 'ownerId' | 'createdAt'>[] = [
  {
    id: 'builtin-sanctuary',
    folderId: '',
    name: 'Auditorio y Púlpito Minimalista',
    category: 'Fondos',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/hero_pulpit_sanctuary_1796740974922.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
  {
    id: 'builtin-gold-rays',
    folderId: '',
    name: 'Haces de Luz Dorada',
    category: 'Fondos',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/bg_golden_light_rays_1796740974405.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
  {
    id: 'builtin-olive-hills',
    folderId: '',
    name: 'Colinas de Olivos al Atardecer',
    category: 'Paisajes',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/bg_olive_wilderness_1796740975547.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
  {
    id: 'builtin-ancient-scroll',
    folderId: '',
    name: 'Escrituras Antiguas en Madera',
    category: 'Ilustraciones bíblicas',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/bg_ancient_scroll_parchment_1796740976064.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
  {
    id: 'builtin-mountain-dawn',
    folderId: '',
    name: 'Cumbre al Amanecer',
    category: 'Paisajes',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/bg_mountain_summit_dawn_1796740975879.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
  {
    id: 'builtin-galilee-calm',
    folderId: '',
    name: 'Aguas Tranquilas al Crepúsculo',
    category: 'Paisajes',
    mediaType: 'image',
    storagePath: '',
    downloadUrl: '/src/assets/images/bg_sea_galilee_calm_1796740976861.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    source: 'library',
  },
];

export const SLIDE_TEMPLATES: {
  id: SlideTemplate;
  label: string;
  description: string;
}[] = [
  { id: 'bible_verse', label: 'Versículo bíblico', description: 'Pasaje central con referencia visible' },
  { id: 'impact_quote', label: 'Frase de impacto', description: 'Declaración clave centrada' },
  { id: 'conference_title', label: 'Título de conferencia', description: 'Portada principal con tema y expositor' },
  { id: 'fullscreen_photo', label: 'Fotografía a pantalla completa', description: 'Imagen 16:9 sin distracciones' },
  { id: 'fullscreen_video', label: 'Video a pantalla completa', description: 'Reproducción audiovisual sincronizada' },
  { id: 'explanatory_text', label: 'Texto explicativo', description: 'Desarrollo de puntos y enseñanza' },
  { id: 'congregation_question', label: 'Pregunta para la congregación', description: 'Reflexión participativa en pantalla' },
  { id: 'image_with_text', label: 'Imagen con texto', description: 'Composición equilibrada 50/50' },
  { id: 'conclusion', label: 'Diapositiva de conclusión', description: 'Llamado final y cierre del mensaje' },
];
