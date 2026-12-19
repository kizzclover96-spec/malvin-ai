"""Connect signed control envelopes over existing mutual TLS, with live activation still disabled."""
from pathlib import Path
import argparse,sys
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);a=p.parse_args();fw=a.firmware_root
path=fw/'Phase1SecureBle.cpp';s=path.read_text()
if 'bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes,bool& completed)' in s:
 assert 'constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;' in s
 print('Final installation checkpoint already connected; preserved.');sys.exit(0)
def replace(old,new):
 global s
 if new in s:return
 if s.count(old)!=1:raise ValueError('Unexpected secure source checkpoint')
 s=s.replace(old,new)
replace('#include "Phase1NativeApprovals.h"','#include "Phase1NativeApprovals.h"\n#include "Phase1NativeApplication.h"')
replace('void nativeControl();','void nativeControl();\nbool acceptNativeApproval(const Phase1SignedView&);')
replace('void phase1ReleaseApplication(){applicationCodec.clear();}','void phase1ReleaseApplication(){applicationCodec.clear();phase1CancelProtectedApplications();}')
old='if(buffer[4]!=3||!phase1DispatchApplication(buffer+5,len-1,pending+5,sizeof(pending)-5,produced)){clearSession();}else{size_t total=produced+1;'
new='''bool control=buffer[4]==4;bool ok=false;
                  if(control&&len>=1+3+91+8){const uint8_t*p=buffer+5;size_t bodySize=(size_t(p[0])<<8)|p[1],sigSize=p[2];if((bodySize==108||bodySize==132)&&sigSize>=8&&sigSize<=72&&len==1+3+91+bodySize+sigSize){Phase1SignedView proof{p+94,p+3,p+94+bodySize,bodySize,91,sigSize};pending[5]=acceptNativeApproval(proof)?1:0;produced=1;ok=true;}}
                  else if(buffer[4]==3)ok=phase1DispatchApplication(buffer+5,len-1,pending+5,sizeof(pending)-5,produced);
                  if(!ok){clearSession();}else{size_t total=produced+1;'''
replace(old,new)
replace('pending[4]=3;pendingSize=produced+5;used=0;','pending[4]=control?4:3;pendingSize=produced+5;used=0;')
replace('||purpose<1||purpose>5||purpose==PHASE1_ANTP)return false;','||purpose<1||purpose>5)return false;')
replace('bool ok=trustedClock(nullptr,&lower,&upper)==1&&nativeStore.load(r)&&(r.permissions&(1u<<(purpose-1)));','bool ok=trustedClock(nullptr,&lower,&upper)==1&&nativeStore.load(r);if(ok&&purpose==PHASE1_ANTP){uint8_t hash[32];uint32_t bytes=0;ok=nativeInstallationApproval.target(hash,bytes)&&nativeInstallationApproval.permits(r.owner,nativeSessionNonce,lower,upper,hash,bytes);}else ok=ok&&(r.permissions&(1u<<(purpose-1)));')
if 'bool phase1NativeInstallationTarget(' not in s:s+='''
bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes){return phase1CurrentApplicationPermission(PHASE1_ANTP)&&nativeInstallationApproval.target(hash,bytes);}
namespace {
bool acceptNativeApproval(const Phase1SignedView& proof){
 if(!PHASE1_LIVE_APPLICATION_ACTIVATION||!phase1IsSecureWorker()||!bound||!phase1ApplicationLinkCurrent())return false;
 int64_t lower,upper;Phase1NativeRecord r{};bool ok=false;
 if(trustedClock(nullptr,&lower,&upper)==1&&nativeStore.load(r)){
  uint32_t mask=0;if(proof.bodySize==132)ok=nativeInstallationApproval.accept(proof,r.owner,nativeSessionNonce,lower,upper,0x5F0000);
  else ok=phase1CheckCapabilityApproval(proof,r.owner,nativeSessionNonce,lower,upper,mask)&&nativeStore.commitPermissions(r.owner.revision,mask);
 }phase1SecretClear(&r,sizeof(r));return ok;
}
}
'''
path.write_text(s,newline='\n');print('Signed native control carrier and package-specific installation dispatch connected; activation remains disabled.')
