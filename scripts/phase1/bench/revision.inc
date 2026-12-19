// Read-only control, only inside an authenticated, bound mTLS connection.
// The device revision changes independently from phone-local clock bookkeeping.
if(control && len==9 && !memcmp(buffer+5,"BOOTRDN1",8)) {
  int64_t lo,hi;
  Phase1BootstrapOwner owner{}; uint8_t root[32],time[32];
  if(PHASE1_LIVE_APPLICATION_ACTIVATION && trustedClock(nullptr,&lo,&hi)==1 &&
     nativeStore.read(owner,root,time) && owner.epoch==enrollment.epoch &&
     !memcmp(owner.phone,enrollment.pin,32) && !memcmp(owner.owner,enrollment.owner,16) &&
     !memcmp(owner.device,enrollment.device,16) && phase1ApplicationLinkCurrent()) {
    memcpy(pending+5,"BOOTRDN1",8);
    for(int j=0;j<8;++j) pending[13+j]=uint8_t(owner.revision>>(56-8*j));
    memcpy(pending+21,nativeSessionNonce,32);
    produced=48;ok=true;
  }
}
