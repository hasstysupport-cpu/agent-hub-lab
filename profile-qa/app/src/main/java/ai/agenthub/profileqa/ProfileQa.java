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
 @Override public void onCreate(Bundle state){super.onCreate(state);try{
   if(!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)){Log.i(TAG,"PROFILE_UNSUPPORTED_FAIL_CLOSED");return;}
   a=new WebView(this);b=new WebView(this);ap="qa-a-"+UUID.randomUUID();bp="qa-b-"+UUID.randomUUID();
   WebViewCompat.setProfile(a,ap);WebViewCompat.setProfile(b,bp);
   CookieManager ca=WebViewCompat.getProfile(a).getCookieManager(),cb=WebViewCompat.getProfile(b).getCookieManager();
   ca.setAcceptThirdPartyCookies(a,false);cb.setAcceptThirdPartyCookies(b,false);
   ca.setCookie(ORIGIN,"isolation=alpha; Path=/; Secure; HttpOnly",ok1->{
     cb.setCookie(ORIGIN,"isolation=bravo; Path=/; Secure; HttpOnly",ok2->{
       String va=ca.getCookie(ORIGIN),vb=cb.getCookie(ORIGIN),vd=CookieManager.getInstance().getCookie(ORIGIN);
       if(ok1&&ok2&&va!=null&&va.contains("isolation=alpha")&&!va.contains("bravo")&&vb!=null&&vb.contains("isolation=bravo")&&!vb.contains("alpha")&&(vd==null||!vd.contains("isolation=")))Log.i(TAG,"PROFILE_COOKIE_ISOLATION_PASS");
       else {Log.e(TAG,"PROFILE_FAIL cross-profile cookie");return;}
       a.destroy();b.destroy();boolean da=ProfileStore.getInstance().deleteProfile(ap),db=ProfileStore.getInstance().deleteProfile(bp);
       if(da&&db)Log.i(TAG,"PROFILE_DELETE_PASS");else Log.e(TAG,"PROFILE_FAIL delete");
     });
   });
 }catch(Throwable e){Log.e(TAG,"PROFILE_FAIL native exception",e);}}
}
