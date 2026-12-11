export interface PricingTierConfig {
  id: 'free' | 'pro';
  name: string;
  audience: string;
  priceMonthly: string;
  billingCycle: string;
  summary: string;
  limits: {
    label: string;
    value: string;
  }[];
  ctaLabel: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeName: string;
}

export interface VerifiedTtsVoiceOption {
  id: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  label: string;
  description: string;
}

export const PLATFORM_CONFIG = {
  brandName: 'CONVERTIQ',
  tagline: 'Convert Anything. Instantly.',
  category: 'AI Multimodal Conversion Platform',
  verifiedTtsVoices: [
    { id: 'Kore', label: 'Kore', description: 'Balanced, clear' },
    { id: 'Puck', label: 'Puck', description: 'Bright, upbeat' },
    { id: 'Charon', label: 'Charon', description: 'Deep, steady' },
    { id: 'Fenrir', label: 'Fenrir', description: 'Warm, resonant' },
    { id: 'Zephyr', label: 'Zephyr', description: 'Smooth, conversational' },
  ] satisfies VerifiedTtsVoiceOption[],
  billingStatus: {
    active: false,
    notice:
      'Subscription billing is not connected in this release. Tier limits below represent configurable target specifications.',
  },
  newsletterStatus: {
    providerConfigured: false,
    unavailableMessage:
      'Newsletter signups are currently unavailable because no email provider is configured for this environment.',
  },
  contactStatus: {
    backendConfigured: false,
    locationPlaceholder:
      'Location placeholder: Configure business address or Google Maps embed once a verified office location is supplied.',
  },
  socialLinks: [] as { label: string; href: string }[],
  limits: {
    imageMaxBytes: 10 * 1024 * 1024, // 10 MB
    imageAcceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    imageAcceptedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    audioMaxBytes: 25 * 1024 * 1024, // 25 MB
    audioAcceptedMimeTypes: [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/wave',
      'audio/x-wav',
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
    ],
    audioAcceptedExtensions: ['.mp3', '.wav', '.webm', '.ogg', '.m4a', '.aac'],
    ttsMaxCharacters: 5000,
    ttsMinCharacters: 1,
  },
  conversionLanguages: [
    { code: 'auto', label: 'Auto-detect language', nativeName: 'Automatic' },
    { code: 'en', label: 'English', nativeName: 'English' },
    { code: 'hi', label: 'Hindi', nativeName: 'हिन्दी' },
    { code: 'bn', label: 'Bengali', nativeName: 'বাংলা' },
    { code: 'ta', label: 'Tamil', nativeName: 'தமிழ்' },
    { code: 'te', label: 'Telugu', nativeName: 'తెలుగు' },
    { code: 'mr', label: 'Marathi', nativeName: 'मराठी' },
    { code: 'es', label: 'Spanish', nativeName: 'Español' },
    { code: 'fr', label: 'French', nativeName: 'Français' },
    { code: 'de', label: 'German', nativeName: 'Deutsch' },
    { code: 'ja', label: 'Japanese', nativeName: '日本語' },
    { code: 'ar', label: 'Arabic', nativeName: 'العربية' },
  ] satisfies LanguageOption[],
  pricingTiers: [
    {
      id: 'free',
      name: 'Free',
      audience: 'For individual evaluation and occasional tasks',
      priceMonthly: '₹0',
      billingCycle: '',
      summary: 'Access all three core conversion workspaces with standard single-file limits.',
      limits: [
        { label: 'Image upload limit', value: '10 MB per file' },
        { label: 'Audio upload limit', value: '25 MB per file' },
        { label: 'Text-to-voice length', value: '5,000 characters' },
        { label: 'Exports', value: 'TXT & returned audio' },
        { label: 'Media retention', value: '30-day private history' },
      ],
      ctaLabel: 'Start with Image to Text',
    },
    {
      id: 'pro',
      name: 'Pro',
      audience: 'For recurring teams and higher volume workflows',
      priceMonthly: 'Configurable',
      billingCycle: '',
      summary: 'Designed for expanded throughput and dedicated rate allowances once billing is connected.',
      limits: [
        { label: 'Image upload limit', value: 'Configurable' },
        { label: 'Audio upload limit', value: 'Configurable' },
        { label: 'Text-to-voice length', value: 'Configurable' },
        { label: 'Exports', value: 'TXT & returned audio' },
        { label: 'Priority queue', value: 'Planned post-integration' },
      ],
      ctaLabel: 'Inquire via Contact',
    },
  ] satisfies PricingTierConfig[],
} as const;
