// Read the synthetic Android instrumentation fixture. Public evidence only.
#include "Phase1ProvisioningFrame.h"
#include "Phase1Tls13.h"
#include "Phase1NativeApprovals.h"
#include <cstdio>
#include <cstdlib>
#include <sys/random.h>
extern "C" int64_t alextls_millis(){return 1000;}
extern "C" int alextls_random(void*,unsigned char*out,size_t size){return getrandom(out,size,0)==(long)size?0:-1;}
extern "C" void* alextls_calloc(size_t n,size_t size){return size&&n<=196608/size?calloc(n,size):nullptr;}
extern "C" void alextls_free(void*p){free(p);}
#define CHECK(x) if(!(x)){printf("Failed check at line %d\n",__LINE__);return 1;}else ++checks
int main(int argc,char** argv){
 int checks=0;
 uint8_t input[144+3073]{};
 if(argc!=3)return 1;
 FILE* fp=fopen(argv[1],"rb");if(!fp)return 1;
 size_t count=fread(input,1,sizeof(input),fp);fclose(fp);
 CHECK(count>144&&count<sizeof(input));
 Phase1BootstrapInput p{};
 memcpy(p.enrollmentAuthority,input,32);memcpy(p.timeAuthority,input+32,32);
 memcpy(p.current.device,input+64,16);memcpy(p.current.deviceIdentity,input+80,32);
 memcpy(p.physicalNonce,input+112,32);p.operation=1;p.now=500;p.physicalOpenedAt=100;
 Phase1ProvisioningFrame frame;uint8_t* bytes=input+144;size_t n=count-144;
 CHECK(frame.decode(bytes,n)&&frame.kind==2);
 p.grant=frame.proof[0];p.anchor=frame.proof[1];p.seed=frame.proof[2];p.ownerProof=frame.proof[3];
 Phase1VerifiedBootstrap verified;Phase1BootstrapOwner next{};Phase1VerifiedUtc utc;
 CHECK(phase1CheckBootstrap(p,verified));
 CHECK(verified.candidateAfterPhysicalConfirmation(4100,p.current,next,utc)&&next.epoch==1);
 uint8_t digest[32];
 CHECK(!alextls_bootstrap_hash(frame.certificate,frame.certificateSize,digest)&&!memcmp(next.phone,digest,32));
 CHECK(!verified.candidateAfterPhysicalConfirmation(4200,next,next,utc));
 uint8_t approval[364]{};
 fp=fopen(argv[2],"rb");if(!fp)return 1;
 size_t m=fread(approval,1,sizeof(approval),fp);fclose(fp);
 CHECK(m>=299&&m<=363);
 // Independent Studio size/hash prefix, then native TLS nonce and Android-signed approval.
 const uint8_t* session=approval+36;
 const uint8_t* body=session+32;
 Phase1SignedView proof{body,body+132,body+223,132,91,m-291};
 Phase1InstallationApproval scope;
 int64_t lower,upper;
 CHECK(utc.bounds(4200,lower,upper));
 CHECK(!scope.accept(proof,next,digest,lower,upper,0x5F0000));
 CHECK(scope.accept(proof,next,session,lower,upper,0x5F0000));
 uint32_t size=phase1_approval::u32(approval);
 CHECK(scope.permits(next,session,lower,upper,approval+4,size));
 CHECK(!scope.permits(next,session,lower,upper,approval+4,size+1));
 CHECK(!scope.permits(next,session,lower,upper,digest,size));
 scope.installed();
 CHECK(!scope.permits(next,session,lower,upper,approval+4,size)&&scope.permitsInstalledQuery(next,session,lower,upper));
 CHECK(!scope.accept(proof,next,session,lower,upper,0x5F0000));
 scope.clear();
 CHECK(!scope.permitsInstalledQuery(next,session,lower,upper));
 for(size_t i=0;i<n;i++)if(frame.decode(bytes,i))return 1;
 CHECK(!frame.decode(bytes,n+1));
 bytes[1]=1;CHECK(!frame.decode(bytes,n));bytes[1]=2;
 bytes[96]^=1;CHECK(!phase1CheckBootstrap(p,verified));bytes[96]^=1;
 p.physicalNonce[0]^=1;CHECK(!phase1CheckBootstrap(p,verified));
 printf("ANDROID_NATIVE_WIRE=%d; all %zu truncated prefixes rejected\n",checks,n);
}
