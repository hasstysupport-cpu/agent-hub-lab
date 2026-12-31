package ai.agenthub.profileqa;
import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.UUID;
/** Synthetic cookies only. No network permission or production session. */
public final class ProfileQa extends Activity {
 static final String TAG="AH_PROFILE_QA", ORIGIN="https://qa.invalid/";
 WebView a,b; String ap,bp;
 void remove(String name) {try {ProfileStore.getInstance().deleteProfile(name);} catch(IllegalStateException e){Log.i(TAG,"PROFILE_DELETE_DEFERRED");}}
 @Override public void onCreate(Bundle state){super.onCreate(state);try{
   if(!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)){Log.i(TAG,"PROFILE_UNSUPPORTED_FAIL_CLOSED");return;}
   if(getPreferences(0).getBoolean("used",false)){
     // Fresh process: no WebView/Profile object has been opened.
     for(String n:ProfileStore.getInstance().getAllProfileNames())if(n.startsWith("qa-a-")||n.startsWith("qa-b-"))ProfileStore.getInstance().deleteProfile(n);
     boolean remains=false;for(String n:ProfileStore.getInstance().getAllProfileNames())if(n.startsWith("qa-a-")||n.startsWith("qa-b-"))remains=true;
     if(remains)Log.e(TAG,"PROFILE_FAIL stale names");else Log.i(TAG,"PROFILE_FRESH_PROCESS_DELETE_PASS");
     return;
   }
   a=new WebView(this);b=new WebView(this);ap="qa-a-"+UUID.randomUUID();bp="qa-b-"+UUID.randomUUID();
   WebViewCompat.setProfile(a,ap);WebViewCompat.setProfile(b,bp);
   CookieManager ca=WebViewCompat.getProfile(a).getCookieManager(),cb=WebViewCompat.getProfile(b).getCookieManager();
   ca.setAcceptThirdPartyCookies(a,false);cb.setAcceptThirdPartyCookies(b,false);
   ca.setCookie(ORIGIN,"isolation=alpha; Path=/; Secure; HttpOnly",ok1->{
     cb.setCookie(ORIGIN,"isolation=bravo; Path=/; Secure; HttpOnly",ok2->{
       try {
       String va=ca.getCookie(ORIGIN),vb=cb.getCookie(ORIGIN),vd=CookieManager.getInstance().getCookie(ORIGIN);
       if(ok1&&ok2&&va!=null&&va.contains("isolation=alpha")&&!va.contains("bravo")&&vb!=null&&vb.contains("isolation=bravo")&&!vb.contains("alpha")&&(vd==null||!vd.contains("isolation=")))Log.i(TAG,"PROFILE_COOKIE_ISOLATION_PASS");
       else {Log.e(TAG,"PROFILE_FAIL cross-profile cookie");return;}
       WebViewCompat.getProfile(a).getWebStorage().deleteAllData();WebViewCompat.getProfile(b).getWebStorage().deleteAllData();
       ca.removeAllCookies(clearedA->{cb.removeAllCookies(clearedB->{
         try {
           ca.flush();cb.flush();
           String va2=ca.getCookie(ORIGIN),vb2=cb.getCookie(ORIGIN);
           if((va2!=null&&!va2.isEmpty())||(vb2!=null&&!vb2.isEmpty())){Log.e(TAG,"PROFILE_FAIL cookie clear");return;}
           Log.i(TAG,"PROFILE_COOKIE_CLEAR_PASS");
           getPreferences(0).edit().putBoolean("used",true).commit();
           a.destroy();b.destroy();a=null;b=null;remove(ap);remove(bp);
           Log.i(TAG,"PROFILE_TEARDOWN_PASS");
         }catch(Throwable e){Log.e(TAG,"PROFILE_FAIL teardown",e);}
       });});
       }catch(Throwable e){Log.e(TAG,"PROFILE_FAIL verify",e);}
     });
   });
 }catch(Throwable e){Log.e(TAG,"PROFILE_FAIL native exception",e);}}
}
