import {SPEECH_EXPRESSIONS} from './types.ts';
export const SPEECH_CONTRACT={schemaVersion:1,adapterVersion:'1.0.0',aicAuthorityPreserved:true,voiceProfileSchema:1,expressions:SPEECH_EXPRESSIONS,nonverbals:['laughter','sigh','yawn'],
  maximumCaptureSeconds:30,maximumInputBytes:960000,inputFormat:{format:'pcm_s16le',rate:16000,channels:1},maximumOutputSeconds:60,maximumOutputBytes:5760000,
  maximumTextCharacters:1200,maximumSessionMs:60000,defaultSessionMs:45000,cleanupDeadlineMs:750,halfDuplex:true,
  customNeuralSpineWakeValidated:false,bleAudioProtocolInstalled:false,bluetoothClassicRequired:false,earbudsRoute:'smartphone-os-only',
  remoteSpeechFallback:false,silentVoiceSubstitution:false,rawAudioRetentionDefault:false,universalSpeechModelsInAntp:false,
  requiredHostFeatures:['live-owner-mode-voice-epoch','microphone-consent','verified-model-catalog','codec-and-capacity-check','cancelable-adapters','temporary-audio-erasure','audio-focus-background-lease'],
  engineEvaluationOnly:['whisper.cpp','vosk','piper'],unexecutedCandidates:['kokoro','openvoice','f5-tts'],
  nativeEmotionValidation:'per-engine-per-voice-evidence-required',nonverbalPolicy:'licensed-selected-identity-assets-only'};
