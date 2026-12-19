"""Connect bounded native approval carrier without adding a WebView entry or activating live BLE."""
from pathlib import Path
import argparse,shutil
p=argparse.ArgumentParser();p.add_argument('--phone-root',required=True,type=Path);a=p.parse_args();root=a.phone_root/'android/app/src/main/java/com/malvin/anthonyconsole'
for source in Path(__file__).with_name('android').glob('*.java'):shutil.copyfile(source,root/source.name)
testRoot=a.phone_root/'android/app/src/androidTest/java/com/malvin/anthonyconsole'
for source in Path(__file__).with_name('androidTest').glob('*.java'):shutil.copyfile(source,testRoot/source.name)
def edit(name,old,new):
 path=root/name;s=path.read_text()
 if new in s:return
 if s.count(old)!=1:raise ValueError('Unexpected Android source checkpoint: '+name)
 path.write_text(s.replace(old,new),newline='\n')
edit('Phase1TlsSession.java','private byte[] application;','private byte[] application;private byte[] serverNonce;')
edit('Phase1TlsSession.java','                state=State.AUTHORIZED;','                serverNonce=Arrays.copyOfRange(message,73,105);state=State.AUTHORIZED;')
edit('Phase1TlsSession.java','message[0]==3 && application==null','(message[0]==3 || message[0]==4) && application==null')
edit('Phase1TlsSession.java','    synchronized void send(byte[] data,long now)','    synchronized byte[] approvalNonce(long now)throws SSLException{check(now);if(state!=State.AUTHORIZED||serverNonce==null)throw new SSLException("Authenticated transcript unavailable");return serverNonce.clone();}\n    synchronized void sendControl(byte[] data,long now)throws SSLException{check(now);if(state!=State.AUTHORIZED||data==null||data.length<1||data.length>300||pending.position()!=0)throw new SSLException("Control unavailable or backpressured");pending.putInt(data.length+1).put((byte)4).put(data);}\n    synchronized void send(byte[] data,long now)')
edit('Phase1TlsSession.java','engine.closeOutbound();state=State.CLOSED;','engine.closeOutbound();state=State.CLOSED;if(serverNonce!=null)Arrays.fill(serverNonce,(byte)0);serverNonce=null;')
edit('Phase1GattTransport.java','synchronized CompletableFuture<byte[]> request(int purpose,byte[] payload){','''synchronized CompletableFuture<byte[]> request(int purpose,byte[] payload){return requestInternal(purpose,payload,false);}
    synchronized CompletableFuture<byte[]> approve(Phase1Bootstrap.Signed proof){
      if(proof==null||proof.key.length!=91||(proof.body.length!=108&&proof.body.length!=132)||proof.signature.length<8||proof.signature.length>72)throw new IllegalArgumentException("Signed native approval bounds");
      byte[] payload=ByteBuffer.allocate(94+proof.body.length+proof.signature.length).putShort((short)proof.body.length).put((byte)proof.signature.length).put(proof.key).put(proof.body).put(proof.signature).array();return requestInternal(0,payload,true);
    }
    private synchronized CompletableFuture<byte[]> requestInternal(int purpose,byte[] payload,boolean control){''')
edit('Phase1GattTransport.java','purpose<1||purpose>5','(!control&&purpose<1)||purpose>5')
edit('Phase1GattTransport.java','requestPurpose=purpose;requestBytes=ByteBuffer.allocate','requestPurpose=purpose;requestBytes=control?copy.clone():ByteBuffer.allocate')
edit('Phase1GattTransport.java','tls.send(requestBytes,now);','if(requestPurpose==0)tls.sendControl(requestBytes,now);else tls.send(requestBytes,now);')
edit('Phase1TlsSession.java','private byte[] application;private byte[] serverNonce;','private byte[] application;private byte[] serverNonce;private int applicationKind;')
edit('Phase1TlsSession.java','application=Arrays.copyOfRange(message,1,size);','applicationKind=message[0];application=Arrays.copyOfRange(message,1,size);')
edit('Phase1TlsSession.java','synchronized byte[] take(long now)throws SSLException{check(now);','synchronized byte[] take(long now)throws SSLException{return take(now,3);}\n    synchronized byte[] take(long now,int expectedKind)throws SSLException{check(now);if(application!=null&&applicationKind!=expectedKind){close();throw new SSLException("Application/control response kind mismatch");}')
path=root/'Phase1GattTransport.java';s=path.read_text();start=s.index('                byte[] response=tls.take(now');end=s.index('            }\n            work.postDelayed(this,10);',start)
parser='''                byte[] response=tls.take(now,requestPurpose==0?4:3);
                if(response!=null){try{
                  if(request==null)throw new IllegalStateException("Unexpected response");
                  byte[] value;
                  if(requestPurpose==0){if(response.length!=1||response[0]!=1)throw new IllegalStateException("Native approval denied");value=response.clone();}
                  else{if(response.length<19||response.length>1019)throw new IllegalStateException("Unexpected application response");ByteBuffer b=ByteBuffer.wrap(response);byte[] magic=new byte[8];b.get(magic);
                    if(!Arrays.equals(magic,"ALEXAPP1".getBytes(java.nio.charset.StandardCharsets.US_ASCII))||b.getLong()!=sequence||(b.get()&255)!=requestPurpose||(b.getShort()&65535)!=b.remaining())throw new IllegalStateException("Application response binding rejected");
                    value=new byte[b.remaining()];b.get(value);
                  }
                  CompletableFuture<byte[]> completed=request;request=null;completed.complete(value);
                }finally{Arrays.fill(response,(byte)0);}}
'''
path.write_text(s[:start]+parser+s[end:],newline='\n')
edit('Phase1GattTransport.java','    Phase1GattTransport(String o,','''    synchronized CompletableFuture<byte[]> sessionNonce(){
      CompletableFuture<byte[]> result=new CompletableFuture<>();if(closed){result.completeExceptionally(new IllegalStateException("Channel closed"));return result;}accepted.add(result);result.whenComplete((v,e)->accepted.remove(result));post(()->{try{if(tls==null)throw new IllegalStateException("TLS unavailable");result.complete(tls.approvalNonce(SystemClock.elapsedRealtime()));}catch(Exception failure){result.completeExceptionally(failure);}});return result;
    }
    Phase1GattTransport(String o,''')
print('Native Android approval carrier connected; owner-admin key and live activation are not provisioned.')
