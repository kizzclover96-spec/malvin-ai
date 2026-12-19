from pathlib import Path
import argparse
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);a=p.parse_args();path=a.firmware_root/'Phase1SecureBle.cpp';s=path.read_text()
old='nativeInstallationApproval.target(hash,bytes)&&nativeInstallationApproval.permits(r.owner,nativeSessionNonce,lower,upper,hash,bytes);'
new='nativeInstallationApproval.target(hash,bytes)&&(nativeInstallationApproval.permits(r.owner,nativeSessionNonce,lower,upper,hash,bytes)||nativeInstallationApproval.permitsInstalledQuery(r.owner,nativeSessionNonce,lower,upper));'
if new not in s:
 assert s.count(old)==1;s=s.replace(old,new)
old='bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes){return phase1CurrentApplicationPermission(PHASE1_ANTP)&&nativeInstallationApproval.target(hash,bytes);}'
new='bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes,bool& completed){completed=nativeInstallationApproval.completed();return phase1CurrentApplicationPermission(PHASE1_ANTP)&&nativeInstallationApproval.target(hash,bytes);}'
if new not in s:
 assert s.count(old)==1;s=s.replace(old,new)
old='used=0;return phase1IsSecureWorker()&&applicationCodec.dispatch(input,n,output,cap,used,phase1CurrentApplicationPermission,applicationHandler);'
new='used=0;bool ok=phase1IsSecureWorker()&&applicationCodec.dispatch(input,n,output,cap,used,phase1CurrentApplicationPermission,applicationHandler);if(ok&&phase1TakeInstallationCommit())nativeInstallationApproval.installed();return ok;'
if new not in s:
 assert s.count(old)==1;s=s.replace(old,new)
path.write_text(s,newline='\n');print('Successful installation consumes mutation authority; bounded COMMIT/status retry remains available for the same installed package.')
