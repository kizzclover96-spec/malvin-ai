// Main-loop-only wrapper around the original ANTP parser/staging/activation code.
static bool p1InstallerContext=false;static uint8_t* p1InstallerResponse=nullptr;static size_t p1InstallerCapacity=0,p1InstallerUsed=0;
bool phase1CandidateInstallerContext(){return p1InstallerContext&&phase1MainLoopOperationCurrent(PHASE1_ANTP);}
bool phase1CandidateInstallerCapturing(){return p1InstallerContext;}
void phase1CandidateInstallerResponse(const uint8_t* data,size_t n){if(phase1CandidateInstallerContext()&&p1InstallerResponse&&n<=p1InstallerCapacity){memcpy(p1InstallerResponse,data,n);p1InstallerUsed=n;}}
bool phase1CandidateInstall(Phase1Purpose purpose,const uint8_t* input,size_t n,uint8_t* out,size_t capacity,size_t& used){
 used=0;uint8_t approvedHash[32];uint32_t approvedBytes=0;
 if(purpose!=PHASE1_ANTP||!phase1MainLoopInstallationTarget(approvedHash,approvedBytes)||n<8||n>1000||input[0]!=FRAME_SOF0||input[1]!=FRAME_SOF1)return false;
 uint16_t length=uint16_t(input[4])|(uint16_t(input[5])<<8);if(n!=size_t(length)+8||crc16Ccitt(input+2,length+4)!=(uint16_t(input[n-2])|(uint16_t(input[n-1])<<8)))return false;
 uint8_t type=input[2];String expectedHash=hexBytes(approvedHash,32);
 if(type==MSG_BEGIN){StaticJsonDocument<512> request;if(deserializeJson(request,input+6,length)||request["size"].as<uint32_t>()!=approvedBytes||request["sha256"].as<String>()!=expectedHash)return false;}
 else if(type==MSG_DATA||type==MSG_END||type==MSG_ABORT){if(stagingSlot<0||transferExpectedSize!=approvedBytes||transferExpectedSha!=expectedHash)return false;}
 else if(type==MSG_COMMIT){if(stagingSlot>=0){if(transferExpectedSize!=approvedBytes||transferExpectedSha!=expectedHash)return false;}else{if(!alexPackageInstalled||alexPackageSha!=expectedHash||activeSlot<0||activeSlot>1)return false;File installed=SPIFFS.open(slots[activeSlot],"r");if(!installed||installed.size()!=approvedBytes){if(installed)installed.close();return false;}installed.close();}}
 else if(type!=MSG_HELLO&&type!=MSG_STATUS)return false;
 if(!phase1MainLoopOperationCurrent(purpose))return false;
 p1InstallerContext=true;p1InstallerResponse=out;p1InstallerCapacity=capacity;p1InstallerUsed=0;
 bool handled=handleTransferFrame(type,input[3],input+6,length);
 if(type==MSG_COMMIT&&stagingSlot<0&&alexPackageInstalled&&alexPackageSha==expectedHash)phase1MainLoopInstallationCommitted();
 p1InstallerContext=false;p1InstallerResponse=nullptr;used=p1InstallerUsed;p1InstallerUsed=p1InstallerCapacity=0;
 return handled&&used>0&&phase1MainLoopOperationCurrent(purpose);
}
