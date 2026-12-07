export interface VoicePack {
  id: string;
  name: string;
  version: string;
  language: string;
  accent: string;
  gender: 'feminine' | 'masculine' | 'neutral';
  description: string;
}
