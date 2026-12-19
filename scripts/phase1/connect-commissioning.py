"""Upgrade only the GPIO47 native checkpoint. No factory sketch/boot/partition writes."""
import hashlib, json, shutil, sys
from pathlib import Path
fw=Path(sys.argv[1]).resolve()
here=Path(__file__).resolve().parent
baseline=json.loads((here.parents[1]/'.local/system-eval/phase1-prerequisites-20261211/build-03/security-candidate-result.json').read_text())
for name in ['Phase1SecureBle.cpp','Phase1NativeStore.cpp']:
 if hashlib.sha256((fw/name).read_bytes()).hexdigest()!=baseline['nativeSources'][name]:raise RuntimeError('Unexpected source: '+name)
ble=fw/'Phase1SecureBle.cpp'
source=ble.read_text()
def replace(a,b):
 global source
 if source.count(a)!=1:raise RuntimeError(a)
 source=source.replace(a,b)
replace('struct NativeControl {','struct NativeControl {uint64_t link=0;')
replace('void nativeControl();','''bool tlsRequested=false;
}
#include "Phase1ProvisioningGatt.h"
namespace {
void nativeControl();''')
replace('if(!connected || receiveStream.receive','if(!connected || commissioning || receiveStream.receive')
replace('ACCEPTED)resetRequested=true;', 'ACCEPTED)resetRequested=true;else tlsRequested=true;')
replace('if(live && !activeTls){','if(!reset && live && wantsTls && !activeTls){')
replace('bool live=connected && receiveStream.live(millis());','''bool wantsTls=tlsRequested;
    bool live=connected && (commissioning?uint32_t(millis()-commissionStart)<135000:receiveStream.live(millis()));
    bool timedOut=connected&&!live;''')
replace('if(reset || (!live && activeTls))','if(reset || timedOut || (!live && activeTls))')
replace('receiveStream.close();sendStream.close();','receiveStream.close();sendStream.close();commissioning=tlsRequested=false;publicProofSize=0;')
replace('  alextls_close();','  bootstrapController.cancel();nativeStore.discardPeer();alextls_close();')
replace('    // At most one bounded','    if(!activeTls&&(used||pendingSize)){used=pendingSize=0;memset(buffer,0,sizeof(buffer));memset(pending,0,sizeof(pending));}\n    // At most one bounded')
replace('publish(0);service->start();','registerCommissioning(service);publish(0);service->start();')
replace('if(!phase1IsSecureWorker())return false;\n  Phase1BootstrapOwner current;', 'if(!PHASE1_LIVE_BOOTSTRAP_ACTIVATION||!phase1IsSecureWorker())return false;\n  Phase1BootstrapOwner current;')
replace('if(item->kind==1){','''portENTER_CRITICAL(&mux);
 bool stale=item->link&&(item->link!=channel||!linkConnected||!connected||resetRequested);
 portEXIT_CRITICAL(&mux);
 if(stale){phase1SecretClear(item,sizeof(*item));heap_caps_free(item);return;}
 if(item->kind==1){''')
replace('if(queued){portENTER_CRITICAL(&mux);resetRequested=true;', 'if(queued){portENTER_CRITICAL(&mux);if(!commissioning)resetRequested=true;')
replace('PHASE1_LIVE_BOOTSTRAP_ACTIVATION?2:3;resetRequested=true;', 'PHASE1_LIVE_BOOTSTRAP_ACTIVATION?2:3;if(!commissioning)resetRequested=true;')
replace('if(p)p->kind=kind;', 'if(p){p->kind=kind;portENTER_CRITICAL(&mux);if(commissioning||kind==6)p->link=channel;portEXIT_CRITICAL(&mux);}')
replace('else if(item->kind==2){','else if(item->kind==2&&!latest.id){')
replace('else if(item->kind==4){','else if(item->kind==4&&!latest.id){')
replace('else if(item->kind==7){','else if(item->kind==7&&!latest.id){nativeStore.discardPeer();')
replace('else if(item->kind==3){','else if(item->kind==3&&!latest.id){')
replace('else if(item->kind==5){','else if(item->kind==5&&!latest.id){')
replace('xTaskCreate(run,"alx-tls13",16384','xTaskCreate(run,"alx-tls13",24576')
replace('  // Invocation must be a second explicit native physical event, never a transport success flag.', '  // Only a verified pending request and fresh GPIO event may reach this commit.')
# Retain the verified monotonic floor even between TLS sessions.
replace('if(trustedClock(nullptr,&existingLower,&existingUpper)==1&&lower<existingLower)','if(verifiedClock.matchesTrustedOwner(current,timeRoot)&&verifiedClock.bounds(now,existingLower,existingUpper)&&lower<existingLower)')
replace('if(trustedClock(nullptr,&existingLower,&existingUpper)==1&&current.floor<existingLower)','if(verifiedClock.matchesTrustedOwner(current,timeRoot)&&verifiedClock.bounds(now,existingLower,existingUpper)&&current.floor<existingLower)')
updated=source
store=fw/'Phase1NativeStore.cpp'
source=store.read_text()
replace('keys->size<4096||data->size<0x5000','keys->address!=0xC00000||keys->size!=0x1000||data->address!=0xC01000||data->size!=0xF000')
replace('if(!ok)phase1SecretClear(&out,sizeof(out));return ok;', '''if(ok){
 const auto& s=out.owner;
 ok=!(out.permissions&~uint32_t(0x17))&&s.revision>=s.epoch;
 if(!s.epoch)ok=ok&&!s.floor&&!s.revision&&!out.permissions&&!out.peerSize&&!nz(s.owner,16)&&!nz(s.phone,32)&&!nz(s.admin,32)&&!nz(s.recovery,32)&&!nz(s.timeKey,32);
 else {
  ok=ok&&nz(s.owner,16)&&nz(s.admin,32)&&nz(s.recovery,32)&&nz(s.timeKey,32)&&s.floor>=1735689600000LL&&s.floor<4102444800000LL;
  if(out.peerSize)ok=ok&&nz(s.phone,32)&&!alextls_bootstrap_hash(out.peer,out.peerSize,pin)&&same(pin,s.phone,32);
  else ok=ok&&!nz(s.phone,32)&&!out.permissions;
 }
}
if(!ok)phase1SecretClear(&out,sizeof(out));return ok;''')
replace('if(r.owner.epoch&&expected','if(r.owner.epoch&&r.peerSize&&expected')
for name in ['Phase1ProvisioningFrame.h','Phase1ProvisioningGatt.h']:
 target=fw/name
 if target.exists() and target.read_bytes()!=(here/'native'/name).read_bytes():raise RuntimeError(name)
 shutil.copyfile(here/'native'/name,target)
ble.write_text(updated,newline='\n')
store.write_text(source,newline='\n')
