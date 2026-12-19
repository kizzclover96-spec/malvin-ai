package com.malvin.anthonyconsole;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.lang.reflect.*;
import java.security.KeyStore;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.net.ssl.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Native Android guard tests. Controlled constructor state is not TLS/enrollment evidence. */
@RunWith(AndroidJUnit4.class)
public class Phase1PrerequisiteCarrierTest {
 private static final String OWNER="11".repeat(16),DEVICE="22".repeat(16);
 private Phase1TlsSession guardSession()throws Exception{
  SSLContext context=SSLContext.getInstance("TLS");context.init(null,null,null);
  Constructor<Phase1TlsSession> c=Phase1TlsSession.class.getDeclaredConstructor(SSLEngine.class,String.class,String.class,long.class,Phase1TlsSession.Authority.class,long.class);c.setAccessible(true);
  return c.newInstance(context.createSSLEngine(),OWNER,DEVICE,1L,(Phase1TlsSession.Authority)(o,d,e)->true,1000L);
 }
 @Test public void nonceAndControlRequireCompletedNativeHandshake()throws Exception{
  try(Phase1TlsSession session=guardSession()){
   assertThrows(SSLException.class,()->session.approvalNonce(1001));
   assertThrows(SSLException.class,()->session.sendControl(new byte[299],1001));
  }
 }
 @Test public void applicationReplyCannotMasqueradeAsControlAcknowledgement()throws Exception{
  try(Phase1TlsSession session=guardSession()){
   for(String name:new String[]{"state","application","applicationKind"}){Field field=Phase1TlsSession.class.getDeclaredField(name);field.setAccessible(true);if(name.equals("state"))field.set(session,Phase1TlsSession.State.AUTHORIZED);else if(name.equals("application"))field.set(session,new byte[]{1});else field.setInt(session,3);}
   assertThrows(SSLException.class,()->session.take(1001,4));assertEquals(Phase1TlsSession.State.CLOSED,session.state());
  }
 }
 @Test public void missingOwnerAdminCredentialNeverGeneratesAReplacement()throws Exception{
  KeyStore keys=KeyStore.getInstance("AndroidKeyStore");keys.load(null);assertFalse("Isolated fixture requires absent owner-admin alias",keys.containsAlias("alex_phase1_owner_admin"));
  byte[] id=new byte[16],pin=new byte[32];Arrays.fill(id,(byte)1);Arrays.fill(pin,(byte)2);
  Phase1Bootstrap.State state=new Phase1Bootstrap.State(id,pin,id,1,pin,pin,pin,pin,1797000000000L,7);
  byte[] pack=new byte[48];pack[0]='A';pack[1]='N';pack[2]='T';pack[3]='P';
  assertThrows(GeneralSecurityException.class,()->Phase1InstallationApproval.prepare(state,new byte[32],pack,new long[]{1797000000000L,1797000000100L}));assertFalse(keys.containsAlias("alex_phase1_owner_admin"));
 }
 @Test public void unownedIdentityCannotPrepareAnInstallationApproval(){
  assertThrows(GeneralSecurityException.class,()->Phase1InstallationApproval.prepare(Phase1Bootstrap.State.unowned(new byte[16],new byte[32]),new byte[32],new byte[48],new long[]{1797000000000L,1797000000100L}));
 }
}
