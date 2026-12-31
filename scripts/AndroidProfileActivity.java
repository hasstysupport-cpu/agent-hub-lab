package ai.agenthub.profileqa;
import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import java.util.UUID;

/** Independent Activity, no Internet permission or real credential. */
public final class AndroidProfileActivity extends Activity {
 private static final String TAG="AH_NATIVE_PROFILE_QA";
 private static final String ORIGIN="https://profile-fixture.invalid";
 private static final String URL=ORIGIN+"/";
 private static final String A="fixture_a", B="fixture_b";
 private final Handler h=new Handler(Looper.getMainLooper());
 private final String nameA="agenthub-preview-"+UUID.randomUUID(), nameB="agenthub-preview-"+UUID.randomUUID();
 private WebView a,b;
 private Profile pa,pb;
 private CookieManager ca,cb,cd;
 private boolean finished=false, documentChecked=false;
 private void fail(String reason){if(finished)return;finished=true;Log.e(TAG,"PROFILE_QA_FAIL "+reason);finish();}
 private void check(boolean ok,String reason){if(!ok)throw new IllegalStateException(reason);}
 private void checked(Runnable work){if(finished)return;try{work.run();}catch(Throwable t){fail(t.getClass().getSimpleName()+": "+String.valueOf(t.getMessage()));}}
 private boolean has(CookieManager manager,String name){String s=manager.getCookie(URL);return s!=null&&s.contains(name+"=fixture");}
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  h.postDelayed(()->fail("internal Activity deadline"),45000);
  checked(()->{
   String version=WebView.getCurrentWebViewPackage()==null?"unknown":WebView.getCurrentWebViewPackage().versionName;
   boolean multi=ProfileHelper.supported();
   boolean document=WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
   Log.i(TAG,"PROFILE_QA_CAPABILITIES android="+android.os.Build.VERSION.SDK_INT+" webview="+version+" multi_profile="+multi+" document_start="+document);
   check(multi,"Installed WebView lacks MULTI_PROFILE (app fails closed)");
   check(document,"Installed WebView lacks DOCUMENT_START_SCRIPT");
   ProfileHelper.sweepStaleProfiles();
   a=new WebView(this);
   b=new WebView(this);
   WebViewCompat.setProfile(a,nameA);
   WebViewCompat.setProfile(b,nameB);
   pa=WebViewCompat.getProfile(a);
   pb=WebViewCompat.getProfile(b);
   check(nameA.equals(pa.getName())&&nameB.equals(pb.getName()),"Unexpected WebView profile");
   ca=pa.getCookieManager();cb=pb.getCookieManager();cd=CookieManager.getInstance();
   ca.setCookie(URL,A+"=fixture; Secure; Path=/",ok->checked(()->{
    check(Boolean.TRUE.equals(ok),"A cookie rejected");
    cb.setCookie(URL,B+"=fixture; Secure; Path=/",okB->checked(()->{
     check(Boolean.TRUE.equals(okB),"B cookie rejected");
     verifySeparated();
    }));
   }));
  });
 }
 private void verifySeparated(){
  check(has(ca,A)&&!has(ca,B)&&has(cb,B)&&!has(cb,A)&&!has(cd,A)&&!has(cd,B),"Profile cookie isolation failed");
  Log.i(TAG,"PROFILE_QA_COOKIE_ISOLATION_PASS");
  ProfileHelper.clearOwnedProfile(pb,nameA);
  check(has(cb,B),"Mismatched cleanup touched another session");
  // Actual document-start script in an isolated profile. Local synthetic page
  // only: no network permission, no native authentication or real host.
  WebViewCompat.addDocumentStartJavaScript(a,"window.__agentHubFixture='native-start-ok';",Collections.singleton(ORIGIN));
  a.getSettings().setJavaScriptEnabled(true);a.getSettings().setBlockNetworkLoads(true);
  a.getSettings().setAllowFileAccess(false);a.getSettings().setAllowContentAccess(false);
  a.setWebViewClient(new WebViewClient(){
   @Override public void onPageFinished(WebView view,String url){
    if(documentChecked||finished)return;documentChecked=true;
    view.evaluateJavascript("window.__agentHubFixture",value->checked(()->{
      check("\"native-start-ok\"".equals(value),"Document-start script did not execute");
      Log.i(TAG,"PROFILE_QA_DOCUMENT_START_PASS");
      ProfileHelper.clearOwnedProfile(pa,nameA);
      pollCleanup(50);
    }));
   }
  });
  setContentView(a);
  a.loadDataWithBaseURL(URL,"<!doctype html><title>Local QA</title><h1>Isolated WebView fixture</h1>","text/html","UTF-8",null);
 }
 private void pollCleanup(int remaining){checked(()->{
  if(has(ca,A)){
   check(remaining>0,"Owned cookie clear timed out");
   h.postDelayed(()->pollCleanup(remaining-1),200);return;
  }
  check(has(cb,B)&&!has(cd,A)&&!has(cd,B),"Cleanup affected another profile/default");
  Log.i(TAG,"PROFILE_QA_OWNED_CLEANUP_PASS");
  finished=true;Log.i(TAG,"ANDROID_NATIVE_PROFILE_ACTIVITY_PASS");finish();
 });}
 @Override protected void onDestroy(){
  h.removeCallbacksAndMessages(null);
  try{ProfileHelper.clearOwnedProfile(pa,nameA);}catch(Throwable ignored){}
  try{ProfileHelper.clearOwnedProfile(pb,nameB);}catch(Throwable ignored){}
  try{if(a!=null)a.destroy();}catch(Throwable ignored){}
  try{if(b!=null)b.destroy();}catch(Throwable ignored){}
  try{if(ProfileHelper.supported())ProfileStore.getInstance().deleteProfile(nameA);}catch(Throwable ignored){}
  try{if(ProfileHelper.supported())ProfileStore.getInstance().deleteProfile(nameB);}catch(Throwable ignored){}
  super.onDestroy();
 }
}
