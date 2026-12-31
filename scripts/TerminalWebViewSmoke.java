package ai.agenthub.terminalqa;

import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Color;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Independent test-only app, no network, no provider account, no production routing. */
public final class TerminalWebViewSmoke extends Activity {
  private WebView web;
  private boolean ready;
  private static final String TAG="AH_TERMINAL_QA";
  private static final String AR="مرحبا بالعالم";
  private static final String MIXED="git status ثم افتح الملف 123";
  @Override public void onCreate(Bundle saved) {
    super.onCreate(saved);
    getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    web=new WebView(this);
    web.setBackgroundColor(Color.rgb(10,14,21));
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setAllowContentAccess(false);
    web.getSettings().setDomStorageEnabled(false);
    web.addJavascriptInterface(this,"ReactNativeWebView");
    web.setWebViewClient(new WebViewClient());
    setContentView(web);
    try (InputStream in=getAssets().open("terminal.html")) {
      ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int n;
      while ((n=in.read(buffer))!=-1) out.write(buffer,0,n);
      web.loadDataWithBaseURL("file:///android_asset/terminal/",new String(out.toByteArray(),StandardCharsets.UTF_8),"text/html","UTF-8",null);
    } catch (Exception e){Log.e(TAG,"TERMINAL_QA_FAIL reading fixture",e);}
  }
  @JavascriptInterface public void postMessage(String raw) {
    try {
      JSONObject msg=new JSONObject(raw);
      String type=msg.optString("type");
      if ("size".equals(type)) Log.i(TAG,"SIZE "+msg.optInt("cols")+" "+msg.optInt("rows"));
      if ("ready".equals(type) && !ready) {
        ready=true;
        final String fixture="\u001b[32mARABIC / UTF-8\u001b[0m\r\n"+AR+"\r\n"+MIXED+"\r\n"+"printf '%s' 123\r\n"+"$ ";
        runOnUiThread(()->web.evaluateJavascript("window.__ahWrite("+JSONObject.quote(fixture)+"); setTimeout(()=>window.__ahGetSelection('visible'),750);",null));
      }
      if ("selection".equals(type)) {
        String out=msg.optString("data");
        boolean valid=out.contains(AR)&&out.contains(MIXED)&&out.contains("printf '%s' 123");
        Log.i(TAG,valid?"TERMINAL_QA_PASS_LOGICAL_COPY":"TERMINAL_QA_FAIL logical copy");
        runOnUiThread(()->web.evaluateJavascript("JSON.stringify({width:document.querySelector('.xterm-screen').getBoundingClientRect().width,height:document.querySelector('.xterm-screen').getBoundingClientRect().height,viewport:innerHeight})", value->Log.i(TAG,"SCREEN "+value)));
        runOnUiThread(()->web.evaluateJavascript("(function(){var a=[...document.querySelectorAll('.ah-arabic-run')].find(e=>e.textContent==='مرحبا بالعالم');return !!(a&&getComputedStyle(a).direction==='rtl'&&getComputedStyle(a).unicodeBidi==='isolate'&&document.fonts.check('15px AH Arabic','مرحبا'));})()", value->Log.i(TAG,"true".equals(value)?"TERMINAL_QA_PASS_RTL_FONT":"TERMINAL_QA_FAIL rtl font")));
      }
      if ("input".equals(type)) Log.i(TAG,"INPUT_RECEIVED "+msg.optString("data").length());
    } catch (Exception e) {Log.e(TAG,"TERMINAL_QA_FAIL bridge",e);}
  }
}
