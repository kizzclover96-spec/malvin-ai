package com.malvin.anthonyconsole;
import java.nio.ByteBuffer;
import java.security.*;
import java.util.Arrays;
import android.security.keystore.KeyInfo;

/** Native owner-admin signing only; no JavaScript aliases, exported keys or automatic enrollment. */
final class Phase1InstallationApproval {
 static final class Pending {
  private final byte[] body,key,nonce;private final Phase1Bootstrap.State state;private Signature signer;
  Pending(byte[] b,byte[] k,byte[] n,Phase1Bootstrap.State s,Signature signature){body=b;key=k;nonce=n.clone();state=s;signer=signature;}
  Signature signatureForOsAuthentication(){if(signer==null)throw new IllegalStateException("Approval consumed");return signer;}
  synchronized Phase1Bootstrap.Signed finish(Phase1Bootstrap.State current,byte[] currentNativeNonce,long[] bounds)throws Exception{
   Signature active=signer;signer=null;Phase1Bootstrap.need(active!=null&&current!=null&&bounds!=null&&bounds.length==2&&bounds[0]>=ByteBuffer.wrap(body,116,8).getLong()&&bounds[1]>=bounds[0]&&bounds[1]<=ByteBuffer.wrap(body,124,8).getLong()&&current.epoch==state.epoch&&current.revision==state.revision&&MessageDigest.isEqual(current.device,state.device)&&MessageDigest.isEqual(current.owner,state.owner)&&MessageDigest.isEqual(current.admin,state.admin)&&MessageDigest.isEqual(nonce,currentNativeNonce),"Approval expired, consumed or authorization changed");
   active.update(body);return new Phase1Bootstrap.Signed(body,key,active.sign());
  }
  synchronized void cancel(){signer=null;Arrays.fill(body,(byte)0);Arrays.fill(nonce,(byte)0);}
 }
 static Pending prepare(Phase1Bootstrap.State state,byte[] nativeSessionNonce,byte[] validatedPackage,long[] trustedBounds)throws Exception{
  Phase1Bootstrap.need(state!=null&&state.epoch>0&&nativeSessionNonce!=null&&nativeSessionNonce.length==32&&validatedPackage!=null&&validatedPackage.length>=48&&validatedPackage.length<=0x5F0000&&trustedBounds!=null&&trustedBounds.length==2,"Verified installation context required");
  Phase1Bootstrap.need(validatedPackage[0]=='A'&&validatedPackage[1]=='N'&&validatedPackage[2]=='T'&&validatedPackage[3]=='P',"ANTP framing required");
  long lower=trustedBounds[0],upper=trustedBounds[1];Phase1Bootstrap.need(lower>=state.floor&&upper>=lower&&upper-lower<10000&&lower>=1735689600000L&&upper<4102444680000L,"Root-bound current time required");
  KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
  KeyStore.Entry entry=store.getEntry("alex_phase1_owner_admin",null);
  Phase1Bootstrap.need(entry instanceof KeyStore.PrivateKeyEntry,"Explicit owner-admin key provisioning required; no automatic replacement");
  KeyStore.PrivateKeyEntry key=(KeyStore.PrivateKeyEntry)entry;byte[] publicKey=key.getCertificate().getPublicKey().getEncoded();
  Phase1Bootstrap.need(key.getPrivateKey().getEncoded()==null&&publicKey.length==91&&MessageDigest.isEqual(Phase1Bootstrap.hash(publicKey),state.admin),"Enrolled non-exportable owner-admin key required");
  KeyInfo info=KeyFactory.getInstance("EC","AndroidKeyStore").getKeySpec(key.getPrivateKey(),KeyInfo.class);
  Phase1Bootstrap.need(info.getKeySize()==256&&info.isUserAuthenticationRequired()&&info.getUserAuthenticationValidityDurationSeconds()<=0,"Fresh OS owner authentication required for each approval");
  byte[] digest=Phase1Bootstrap.hash(validatedPackage);
  byte[] body=ByteBuffer.allocate(132).put("BOOTINS1".getBytes(java.nio.charset.StandardCharsets.US_ASCII)).put(state.device).put(state.owner).putLong(state.epoch).put(nativeSessionNonce).put(digest).putInt(validatedPackage.length).putLong(lower).putLong(lower+120000).array();
  Signature signer=Signature.getInstance("SHA256withECDSA");signer.initSign(key.getPrivateKey());
  // Pass this exact initialized engine to the native OS prompt's CryptoObject,
  // then finish with current native state/time/transcript. No browser consent boolean.
  Arrays.fill(digest,(byte)0);return new Pending(body,publicKey,nativeSessionNonce,state,signer);
 }
}
