#pragma once
#include "Phase1BootstrapVerifier.h"
#include <string.h>

// Bounded native commissioning messages only. Never accept physical events,
// trust roots, clock values, raw commands or operation approvals on this path.
struct Phase1ProvisioningFrame {
 uint8_t kind=0;
 Phase1SignedView proof[4]{};
 const uint8_t* certificate=nullptr;
 size_t certificateSize=0;
 bool decode(const uint8_t* data,size_t n){
  *this={};
  if(!data||n<2||n>3072||data[0]!=1)return false;
  kind=data[1];
  if(kind==5||kind==7)return n==2; // Request new signed time/ownership challenge.
  if(kind!=2&&kind!=3&&kind!=4)return false;
  size_t offset=2;
  auto take=[&](unsigned index,const char* domain,size_t length){
   if(n-offset<94+length)return false;
   const uint8_t* p=data+offset;
   if(((size_t(p[0])<<8)|p[1])!=length||p[2]<8||p[2]>72||
      n-offset<94+length+p[2]||memcmp(p+94,domain,8))return false;
   proof[index]={p+94,p+3,p+94+length,length,91,p[2]};
   offset+=94+length+p[2];return true;
  };
  if(kind==4)return take(0,"BOOTREV1",80)&&offset==n;
  if(kind==3)return take(0,"BOOTTIM1",128)&&take(1,"BOOTSED1",128)&&offset==n;
  if(!take(0,"BOOTGRN1",240)||!take(1,"BOOTTIM1",128)||!take(2,"BOOTSED1",128)||
     !take(3,"BOOTOWN1",105)||proof[3].body[104]!=1||n-offset<2)return false;
  certificateSize=(size_t(data[offset])<<8)|data[offset+1];offset+=2;
  certificate=data+offset;
  return certificateSize>0&&certificateSize<=1536&&certificateSize==n-offset;
 }
};
