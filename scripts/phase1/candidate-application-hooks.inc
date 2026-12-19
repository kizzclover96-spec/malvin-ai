// Isolated candidate only: original factory sketch is not edited.
// Snapshot pagination runs on the original sensor/SPIFFS main loop, not TLS callbacks.
static uint8_t p1HardwareSnapshot[3072];static size_t p1HardwareSize=0;static uint32_t p1HardwareGeneration=0;
bool phase1CandidateHardware(Phase1Purpose purpose,const uint8_t* in,size_t n,uint8_t* out,size_t capacity,size_t& used){
 used=0;if(purpose!=PHASE1_HARDWARE||!phase1MainLoopOperationCurrent(purpose)||n!=9||in[0]!=1||capacity<12)return false;
 uint32_t generation=(uint32_t(in[1])<<24)|(uint32_t(in[2])<<16)|(uint32_t(in[3])<<8)|in[4];
 uint32_t offset=(uint32_t(in[5])<<24)|(uint32_t(in[6])<<16)|(uint32_t(in[7])<<8)|in[8];
 if(offset==0){if(generation!=0)return false;DynamicJsonDocument document(3072);phase7HardwareSnapshot(document);size_t length=measureJson(document);if(document.overflowed()||length>sizeof(p1HardwareSnapshot))return false;p1HardwareSize=serializeJson(document,p1HardwareSnapshot,sizeof(p1HardwareSnapshot));if(++p1HardwareGeneration==0)++p1HardwareGeneration;}
 else if(generation!=p1HardwareGeneration)return false;
 if(offset>=p1HardwareSize)return false;size_t count=min<size_t>(capacity-12,p1HardwareSize-size_t(offset));
 uint32_t values[3]={p1HardwareGeneration,(uint32_t)p1HardwareSize,offset};for(int k=0;k<3;k++)for(int j=0;j<4;j++)out[k*4+j]=uint8_t(values[k]>>(24-j*8));
 memcpy(out+12,p1HardwareSnapshot+offset,count);used=count+12;return phase1MainLoopOperationCurrent(purpose);
}
void phase1CandidateBegin(){phase1BindProtectedHandler(PHASE1_HARDWARE,phase1CandidateHardware);phase1BindProtectedHandler(PHASE1_ANTP,phase1CandidateInstall);phase1BeginProtectedApplications();}
