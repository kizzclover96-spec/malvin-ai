#pragma once
#include "Phase1Application.h"
#include <string.h>

// Native composition root for Phase 2–8 handlers. No registration from ANTP or a WebView.
// Every operation is re-authorized separately, including operations sharing a transport purpose.
class Phase1ApplicationRouter {
 Phase1ApplicationHandler handlers_[5]{};
 bool(*gate_)(Phase1Purpose,const uint8_t*,size_t)=nullptr;
 bool sealed_=false;
public:
 bool bind(Phase1Purpose purpose,Phase1ApplicationHandler handler){if(sealed_||purpose<1||purpose>5||!handler||handlers_[purpose-1])return false;handlers_[purpose-1]=handler;return true;}
 bool seal(bool(*gate)(Phase1Purpose,const uint8_t*,size_t)){if(sealed_||!gate)return false;gate_=gate;sealed_=true;return true;}
 bool dispatch(Phase1Purpose purpose,const uint8_t* in,size_t n,uint8_t* out,size_t cap,size_t& used){
  used=0;if(!sealed_||!in||!n||n>1000||!out||!cap||cap>1000||purpose<1||purpose>5||!handlers_[purpose-1]||!gate_(purpose,in,n))return false;
  bool ok=handlers_[purpose-1](purpose,in,n,out,cap,used)&&used<=cap&&gate_(purpose,in,n);
  if(!ok){volatile uint8_t*p=out;for(size_t i=0;i<cap;i++)p[i]=0;used=0;}return ok;
 }
};
