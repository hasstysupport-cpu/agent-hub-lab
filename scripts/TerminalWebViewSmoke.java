package ai.agenthub.terminalqa;

import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Color;
import android.widget.FrameLayout;
import android.view.ViewGroup;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Independent test-only app, no network, no provider account, no production routing. */
public final class TerminalWebViewSmoke extends Activity {
  private WebView web;
  private FrameLayout root;
  private volatile int lastRows;
  private boolean resizeStarted;
  private boolean ready;
  private boolean imeStarted;
  private final StringBuilder inputBytes=new StringBuilder();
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
    root=new FrameLayout(this);
    root.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
    setContentView(root);
    try (InputStream in=getAssets().open("terminal.html")) {
      ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int n;
      while ((n=in.read(buffer))!=-1) out.write(buffer,0,n);
      web.loadDataWithBaseURL("file:///android_asset/terminal/",new String(out.toByteArray(),StandardCharsets.UTF_8),"text/html","UTF-8",null);
    } catch (Exception e){Log.e(TAG,"TERMINAL_QA_FAIL reading fixture",e);}
  }
  /** Actual Android WebView allocation changes, not a simulated CSS viewport. */
  private void verifyResize(){
    final int full=lastRows, original=web.getHeight();
    if(full<12||original<100){Log.e(TAG,"TERMINAL_QA_FAIL invalid initial size");return;}
    web.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,original/2));
    web.postDelayed(()->{
      final int half=lastRows;
      if(half>=full-5){Log.e(TAG,"TERMINAL_QA_FAIL viewport did not shrink "+full+" -> "+half);return;}
      web.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
      web.postDelayed(()->{
        int restored=lastRows;
        boolean valid=restored>=full-1&&restored>half+5;
        Log.i(TAG,(valid?"TERMINAL_QA_PASS_RESIZE":"TERMINAL_QA_FAIL viewport did not restore")+" "+full+" -> "+half+" -> "+restored);
      },1700);
    },1700);
  }
  @JavascriptInterface public void postMessage(String raw) {
    try {
      JSONObject msg=new JSONObject(raw);
      String type=msg.optString("type");
      if ("size".equals(type)) {lastRows=msg.optInt("rows");Log.i(TAG,"SIZE "+msg.optInt("cols")+" "+lastRows);}
      if ("selection_mode".equals(type) && msg.optBoolean("enabled")) {
        Log.i(TAG,"TERMINAL_QA_PASS_LONG_PRESS");
        runOnUiThread(()->{
          if(!resizeStarted){resizeStarted=true;web.postDelayed(this::verifyResize,2500);}
        });
      }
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
      if ("input".equals(type)) {
        String data=msg.optString("data");inputBytes.append(data);
        Log.i(TAG,"INPUT_RECEIVED "+data.length());
        if (!imeStarted && inputBytes.toString().equals("terminalQA")) {
          imeStarted=true;
          Log.i(TAG,"TERMINAL_QA_PASS_HARDWARE_TEXT");
          // Use Android’s actual WebView InputConnection after a physical adb
          // touch/key path. No direct DOM input event or local echo is injected.
          web.postDelayed(()->{
            try {
              InputConnection c=web.onCreateInputConnection(new EditorInfo());
              if(c==null) {Log.e(TAG,"TERMINAL_QA_FAIL no native input connection");return;}
              boolean first=c.setComposingText("كت",1);
              boolean second=c.setComposingText("كتابة",1);
              boolean end=c.finishComposingText();
              if(!first||!second||!end)Log.e(TAG,"TERMINAL_QA_FAIL native composition rejected");
            }catch(Exception e){Log.e(TAG,"TERMINAL_QA_FAIL native composition",e);}
          },500);
        }
        if (imeStarted && inputBytes.toString().equals("terminalQAكتابة")) Log.i(TAG,"TERMINAL_QA_PASS_NATIVE_IME");
      }
    } catch (Exception e) {Log.e(TAG,"TERMINAL_QA_FAIL bridge",e);}
  }
}
