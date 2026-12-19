"""Connect native-only approval and application dispatch ports. No live activation switch."""
from pathlib import Path
import argparse,hashlib,sys
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);a=p.parse_args();fw=a.firmware_root
current=(fw/'Phase1SecureBle.cpp').read_text()
if 'bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes,bool& completed)' in current:
 assert 'constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;' in current
 print('Final prerequisite checkpoint already connected; preserved without replaying older transformations.');sys.exit(0)
def edit(name,old,new):
 path=fw/name;s=path.read_text();
 if new in s:return
 if s.count(old)!=1:raise ValueError('Unexpected source checkpoint: '+name)
 path.write_text(s.replace(old,new),newline='\n')
edit('Phase1NativeStore.h',' bool stagePeer(const uint8_t*,size_t);void discardPeer();',' bool stagePeer(const uint8_t*,size_t);void discardPeer();\n bool commitPermissions(uint64_t expectedRevision,uint32_t permissions);')
path=fw/'Phase1NativeStore.cpp'
if 'Phase1NativeStore::commitPermissions' not in path.read_text():
 with path.open('a') as out:out.write('''
// Invoked only after owner-admin signature validation on the single crypto worker.
bool Phase1NativeStore::commitPermissions(uint64_t expected,uint32_t permissions){
 Phase1NativeRecord r{};if(!phase1IsSecureWorker()||(permissions&~uint32_t(0x17))||!load(r))return false;
 bool ok=false;if(r.owner.epoch&&expected<MAX_REV-1&&r.owner.revision==expected){
  r.owner.revision++;r.permissions=permissions;nvs_handle_t h;
  if(nvs_open_from_partition("alx_secure","phase1",NVS_READWRITE,&h)==ESP_OK){esp_err_t e=nvs_set_blob(h,"record",&r,sizeof(r));if(e==ESP_OK)e=nvs_commit(h);nvs_close(h);
   Phase1NativeRecord checked{};ok=e==ESP_OK&&load(checked)&&memcmp(&checked,&r,sizeof(r))==0;phase1SecretClear(&checked,sizeof(checked));}
 }phase1SecretClear(&r,sizeof(r));return ok;
}
''')
edit('Phase1SecureBle.h','bool phase1QueueNativeTimeChallenge();','''bool phase1QueueNativeTimeChallenge();
// Native owner-admin signed approval only. Queuing is not acceptance or activation.
bool phase1QueueNativeOperationApproval(const Phase1SignedView&);
bool phase1InstallationPermits(const uint8_t packageHash[32],uint32_t packageBytes);
void phase1InstallationCompleted();
// Public transcript nonce is available only on the current mutually authenticated session.
bool phase1ReadNativeSessionNonce(uint8_t out[32]);
''')
edit('Phase1SecureBle.cpp','#include "Phase1ApplicationCodec.h"','#include "Phase1ApplicationCodec.h"\n#include "Phase1NativeApprovals.h"')
edit('Phase1SecureBle.cpp','Phase1ApplicationHandler applicationHandler=nullptr;Phase1ApplicationCodec applicationCodec;','''Phase1ApplicationHandler applicationHandler=nullptr;Phase1ApplicationCodec applicationCodec;
uint8_t nativeSessionNonce[32]{};Phase1InstallationApproval nativeInstallationApproval;
// Physical activation deliberately remains disabled in this software checkpoint.
constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;
''')
edit('Phase1SecureBle.cpp','alextls_close();activeTls=bound=false;applicationCodec.clear();phase1ReleaseApplication();','alextls_close();activeTls=bound=false;applicationCodec.clear();phase1ReleaseApplication();memset(nativeSessionNonce,0,32);nativeInstallationApproval.clear();')
edit('Phase1SecureBle.cpp','esp_fill_random(pending+77,32);pendingSize=109;','esp_fill_random(pending+77,32);memcpy(nativeSessionNonce,pending+77,32);pendingSize=109;')
edit('Phase1SecureBle.cpp',' else if(item->kind==5){uint8_t nonce[32];if(bootstrapController.timeChallenge(nonce))publishNativeProof("BOOTTCH1",nonce,false);}',''' else if(item->kind==5){uint8_t nonce[32];if(bootstrapController.timeChallenge(nonce))publishNativeProof("BOOTTCH1",nonce,false);}
 else if(item->kind==6&&PHASE1_LIVE_APPLICATION_ACTIVATION&&bound){
  int64_t lower,upper;Phase1NativeRecord r{};
  if(trustedClock(nullptr,&lower,&upper)==1&&nativeStore.load(r)){
   Phase1SignedView proof=item->proofs[0].view();uint32_t permissions=0;
   if(proof.bodySize==132)nativeInstallationApproval.accept(proof,r.owner,nativeSessionNonce,lower,upper,0x5F0000);
   else if(phase1CheckCapabilityApproval(proof,r.owner,nativeSessionNonce,lower,upper,permissions))nativeStore.commitPermissions(r.owner.revision,permissions);
  }phase1SecretClear(&r,sizeof(r));
 }''')
path=fw/'Phase1SecureBle.cpp'
if 'bool phase1QueueNativeOperationApproval(' not in path.read_text():
 with path.open('a') as out:out.write('''
bool phase1QueueNativeOperationApproval(const Phase1SignedView& proof){auto* item=allocateControl(6);if(!item)return false;if(!copyProof(item->proofs[0],proof)){phase1SecretClear(item,sizeof(*item));heap_caps_free(item);return false;}return queueControl(item);}
bool phase1ReadNativeSessionNonce(uint8_t out[32]){if(!out||!phase1IsSecureWorker()||!bound)return false;memcpy(out,nativeSessionNonce,32);return true;}
bool phase1InstallationPermits(const uint8_t hash[32],uint32_t bytes){
 if(!PHASE1_LIVE_APPLICATION_ACTIVATION||!phase1IsSecureWorker()||!bound)return false;
 int64_t lower,upper;Phase1NativeRecord r{};bool ok=trustedClock(nullptr,&lower,&upper)==1&&nativeStore.load(r)&&nativeInstallationApproval.permits(r.owner,nativeSessionNonce,lower,upper,hash,bytes);phase1SecretClear(&r,sizeof(r));return ok;
}
void phase1InstallationCompleted(){if(phase1IsSecureWorker())nativeInstallationApproval.installed();}
''')
edit('Phase1SecureBle.cpp','if(!live||!phase1IsSecureWorker()||!bound||purpose<1||purpose>5||purpose==PHASE1_ANTP)return false;','if(!PHASE1_LIVE_APPLICATION_ACTIVATION||!live||!phase1IsSecureWorker()||!bound||purpose<1||purpose>5||purpose==PHASE1_ANTP)return false;')
print('Native signed approvals, durable grant CAS and session nonce connected; live application activation remains false.')
path=fw/'Phase1SecureBle.cpp'
if 'bool phase1ApplicationLinkCurrent()' not in path.read_text():
 with path.open('a') as out:out.write('''
// Cross-thread cancellation check only; it never creates permission or establishes ownership.
bool phase1ApplicationLinkCurrent(){portENTER_CRITICAL(&mux);bool current=linkConnected&&connected&&!resetRequested;portEXIT_CRITICAL(&mux);return current;}
''')
