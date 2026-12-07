/** SDK descriptor only. Existing AIM and ANTP remain the personalized configuration contracts. */
export const AISDK_MANIFEST={
  schemaVersion:1,sdkVersion:'0.8.0',entryPoint:'src/studio/aisdk/index.ts',
  portable:['aic','ami','awi','ake','ale','adaptive','behavior','speech','aisdk'],
  hostAdapters:['authenticated_installation','foreground_lifecycle','encrypted_ami_store','local_inference','bounded_https','microphone','offline_stt','offline_tts','audio_routes','native_tools','durable_operation_receipts','resource_storage'],
  excluded:['Firebase','Supabase credentials','Studio UI','Node evaluation tools','native implementation','MSS verification'],
  contracts:{antp:1,aim:1,configurationSync:2,operationalPolicy:2,emergency:2,ami:1,ake:1,ale:1,speech:1,adaptiveBehavior:1},
  androidExecutionValidated:false,productionReady:false,
};
