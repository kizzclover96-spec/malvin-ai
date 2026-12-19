#pragma once
#include "Phase1BootstrapVerifier.h"
#include "Phase1Tls13.h"
#include <string.h>

// Detached ECDSA-SHA256 owner-admin approvals. These are native control envelopes,
// never ANTP/AIM fields, browser permissions, pairing grants or root credentials.
namespace phase1_approval {
inline uint64_t u64(const uint8_t* p){uint64_t n=0;for(int i=0;i<8;i++)n=(n<<8)|p[i];return n;}
inline uint32_t u32(const uint8_t* p){return uint32_t(p[0])<<24|uint32_t(p[1])<<16|uint32_t(p[2])<<8|p[3];}
inline bool eq(const uint8_t*a,const uint8_t*b,size_t n){if(!a||!b)return false;unsigned d=0;for(size_t i=0;i<n;i++)d|=a[i]^b[i];return !d;}
inline bool nz(const uint8_t* p,size_t n){if(!p)return false;unsigned d=0;while(n--)d|=*p++;return d!=0;}
inline bool signedFor(const Phase1SignedView& proof,const char* tag,size_t size,const Phase1BootstrapOwner& state,const uint8_t sessionNonce[32],int64_t lower,int64_t upper){
 uint8_t pin[32];if(!state.epoch||!nz(state.phone,32)||!nz(sessionNonce,32)||lower<state.floor||upper<lower||!proof.body||proof.bodySize!=size||!proof.key||proof.keySize!=91||!proof.signature||proof.signatureSize<8||proof.signatureSize>72)return false;
 const uint8_t*b=proof.body;
 if(!eq(b,(const uint8_t*)tag,8)||!eq(b+8,state.device,16)||!eq(b+24,state.owner,16)||u64(b+40)!=state.epoch||!eq(b+48,sessionNonce,32)||alextls_bootstrap_hash(proof.key,91,pin)||!eq(pin,state.admin,32))return false;
 int64_t from=int64_t(u64(b+size-16)),until=int64_t(u64(b+size-8));
 return from>=1735689600000LL&&until>from&&until-from<=120000&&lower>=from&&upper<=until&&alextls_bootstrap_verify(proof.key,91,b,size,proof.signature,proof.signatureSize)==0;
}
}

class Phase1InstallationApproval {
 uint8_t hash_[32]{},nonce_[32]{},consumedNonce_[32]{};uint32_t size_=0;uint64_t epoch_=0;int64_t from_=0,until_=0;bool valid_=false,completed_=false;
public:
 bool completed()const{return completed_;}
 bool target(uint8_t hash[32],uint32_t& size)const{if((!valid_&&!completed_)||!hash)return false;memcpy(hash,hash_,32);size=size_;return true;}
 void clear(){memset(hash_,0,32);memset(nonce_,0,32);memset(consumedNonce_,0,32);size_=0;epoch_=0;from_=until_=0;valid_=completed_=false;}
 bool accept(const Phase1SignedView&p,const Phase1BootstrapOwner&s,const uint8_t nonce[32],int64_t lower,int64_t upper,uint32_t capacity){
  if(phase1_approval::eq(consumedNonce_,nonce,32)||valid_||completed_||!phase1_approval::signedFor(p,"BOOTINS1",132,s,nonce,lower,upper))return false;
  uint32_t size=phase1_approval::u32(p.body+112);if(size<48||size>capacity||!phase1_approval::nz(p.body+80,32))return false;
  memcpy(hash_,p.body+80,32);memcpy(nonce_,nonce,32);size_=size;epoch_=s.epoch;from_=int64_t(phase1_approval::u64(p.body+116));until_=int64_t(phase1_approval::u64(p.body+124));valid_=true;return true;
 }
 bool permits(const Phase1BootstrapOwner&s,const uint8_t nonce[32],int64_t lower,int64_t upper,const uint8_t hash[32],uint32_t size)const{
  return valid_&&s.epoch==epoch_&&lower>=s.floor&&lower>=from_&&upper>=lower&&upper<=until_&&size==size_&&phase1_approval::eq(hash,hash_,32)&&phase1_approval::eq(nonce,nonce_,32);
 }
 // Activation consumes the approval. Disconnect/revocation must also clear it.
 bool permitsInstalledQuery(const Phase1BootstrapOwner&s,const uint8_t nonce[32],int64_t lower,int64_t upper)const{
  return completed_&&s.epoch==epoch_&&lower>=s.floor&&lower>=from_&&upper>=lower&&upper<=until_&&phase1_approval::eq(nonce,nonce_,32);
 }
 void installed(){if(valid_){memcpy(consumedNonce_,nonce_,32);valid_=false;completed_=true;}}
};

inline bool phase1CheckCapabilityApproval(const Phase1SignedView&p,const Phase1BootstrapOwner&s,const uint8_t nonce[32],int64_t lower,int64_t upper,uint32_t& permissions){
 permissions=0;if(!phase1_approval::signedFor(p,"BOOTCAP1",108,s,nonce,lower,upper)||phase1_approval::u64(p.body+80)!=s.revision)return false;
 uint32_t mask=phase1_approval::u32(p.body+88);
 // ANTP always needs its own package-bound approval; it cannot be enabled by a durable broad grant.
 if(mask&~uint32_t(0x17))return false;permissions=mask;return true;
}
