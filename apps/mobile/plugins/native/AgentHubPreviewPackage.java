package ai.agenthub.app;
import android.graphics.Color;
import android.net.Uri;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.FrameLayout;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.ProfileStore;
import androidx.webkit.Profile;
import android.util.Log;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.uimanager.ViewManager;
import com.facebook.react.uimanager.annotations.ReactProp;
import com.facebook.react.uimanager.UIManagerHelper;
import com.facebook.react.uimanager.events.Event;
import com.facebook.react.uimanager.events.EventDispatcher;
import java.util.*;
import java.io.ByteArrayInputStream;

/** Android-only per-view browser profile. Never falls back to default WebView. */
public final class AgentHubPreviewPackage implements ReactPackage {
 static boolean supported(){try{return WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);}catch(Throwable e){return false;}}
 private static final String PROFILE_PREFIX="agenthub-preview-";
 private static final String CLEANUP_TAG="AgentHubPreview";
 // All calls run on the UI thread. Sweep exactly once, before the first
 // preview profile is created or loaded in this process. Never touch Default
 // or unrelated profiles, and never reuse yesterday's random profile.
 private static boolean staleSweepDone=false;
 static boolean ownedProfileName(String name){
  return name!=null&&name.matches("^agenthub-preview-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
 }
 static void sweepStaleProfiles(){
  if(staleSweepDone||!supported())return;
  staleSweepDone=true;
  try{
   ProfileStore store=ProfileStore.getInstance();
   for(String name:new ArrayList<>(store.getAllProfileNames())){
    if(!ownedProfileName(name))continue;
    // Do not call getProfile/getOrCreateProfile here: loading a profile into
    // memory makes deleteProfile reject it until a fresh process.
    try{if(store.deleteProfile(name))Log.d(CLEANUP_TAG,"stale preview profile deleted");
        else Log.d(CLEANUP_TAG,"stale preview profile deletion deferred");}
    catch(Throwable ignored){Log.d(CLEANUP_TAG,"stale preview profile deletion deferred");}
   }
  }catch(Throwable ignored){Log.d(CLEANUP_TAG,"stale preview profile sweep deferred");}
 }
 static void clearOwnedProfile(Profile owned,String expected){
  if(owned==null||!ownedProfileName(expected))return;
  // A partially failed setProfile may leave Default attached. Never clear it.
  try{if(!expected.equals(owned.getName()))return;}catch(Throwable ignored){return;}
  try{
   final CookieManager cookies=owned.getCookieManager();
   // Only this profile's cookies (including the short-lived scoped cookie).
   // The callback confirms removal has finished; flush persists that removal.
   cookies.removeAllCookies(removed->{
    try{cookies.flush();Log.d(CLEANUP_TAG,"preview cookie cleanup complete");}
    catch(Throwable ignored){Log.d(CLEANUP_TAG,"preview cookie cleanup deferred");}
   });
  }catch(Throwable ignored){Log.d(CLEANUP_TAG,"preview cookie cleanup deferred");}
  try{owned.getWebStorage().deleteAllData();}catch(Throwable ignored){}
  try{owned.getGeolocationPermissions().clearAll();}catch(Throwable ignored){}
 }

 @Override public List<NativeModule> createNativeModules(ReactApplicationContext c){return Collections.singletonList(new Status(c));}
 @Override public List<ViewManager> createViewManagers(ReactApplicationContext c){return Collections.singletonList(new Manager());}
 static final class Status extends ReactContextBaseJavaModule{
  Status(ReactApplicationContext c){super(c);}
  @NonNull @Override public String getName(){return "AgentHubWebPreviewStatus";}
  @Override public Map<String,Object> getConstants(){return Collections.<String,Object>singletonMap("available",supported());}
 }
 static final class PreviewEvent extends Event<PreviewEvent>{
  final WritableMap data;
  PreviewEvent(int surfaceId,int tag,WritableMap data){super(surfaceId,tag);this.data=data;}
  @NonNull @Override public String getEventName(){return "topPreviewState";}
  @Override public boolean canCoalesce(){return false;}
  @Override protected WritableMap getEventData(){return data;}
 }
 static final class Preview extends FrameLayout{
  final ThemedReactContext context; WebView web;
  String profile,origin,prefix;
  boolean failed=false,loaded=false,disposed=false;
  Preview(ThemedReactContext c){super(c);context=c;setBackgroundColor(Color.TRANSPARENT);}
  // Fabric lays out the managed FrameLayout, but its WebView is an internally
  // added Android child. Re-measure after source creation and every parent
  // resize so the real browser always receives the full available viewport.
  void fitWeb(){
   final WebView child=web;
   if(disposed||child==null||getWidth()<=0||getHeight()<=0)return;
   child.measure(MeasureSpec.makeMeasureSpec(getWidth(),MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(getHeight(),MeasureSpec.EXACTLY));
   child.layout(0,0,getWidth(),getHeight());
  }
  @Override protected void onSizeChanged(int w,int h,int oldw,int oldh){super.onSizeChanged(w,h,oldw,oldh);post(this::fitWeb);}
  @Override protected void onLayout(boolean changed,int l,int t,int r,int b){super.onLayout(changed,l,t,r,b);fitWeb();}
  void event(String state,int status,int progress){
   if(getId()==NO_ID||disposed)return;
   WritableMap m=Arguments.createMap();m.putString("state",state);m.putInt("status",status);m.putInt("progress",progress);
   EventDispatcher dispatch=UIManagerHelper.getEventDispatcherForReactTag(context,getId());
   if(dispatch!=null)dispatch.dispatchEvent(new PreviewEvent(UIManagerHelper.getSurfaceId(context),getId(),m));
  }
  boolean sameOrigin(Uri u){try{return origin!=null&&"https".equals(u.getScheme())&&u.getUserInfo()==null&&origin.equals("https://"+u.getAuthority());}catch(Exception e){return false;}}
  boolean navigation(Uri u){
   if(!sameOrigin(u)||u.getPath()==null)return false;String p=u.getPath();
   // After the exact session bootstrap, the real app is rooted at '/'. The
   // profile cookie is web-only; deny navigation to gateway control routes.
   if(p.startsWith("/web/"))return p.equals(prefix.substring(0,prefix.length()-1))||p.startsWith(prefix);
   return !p.equals("/health")&&!p.matches("^/(auth/github|[.]well-known|api/sessions|ws/client|ws/runner)(/.*)?$");
  }
  void start(ReadableMap source){
   if(loaded||disposed)return;loaded=true;
   if(!supported()){post(()->event("unsupported",0,0));return;}
   String url,token,sid;
   try{url=source.getString("url");token=source.getString("token");sid=source.getString("sid");}catch(Exception e){event("denied",0,0);return;}
   if(url==null||token==null||sid==null||!sid.matches("[a-f0-9]{16,64}")||token.length()<32||token.length()>8192||!token.matches("[A-Za-z0-9_.-]+")){event("denied",0,0);return;}
   Uri target=Uri.parse(url);prefix="/web/"+sid+"/";origin="https://"+target.getAuthority();
   if(!navigation(target)||!prefix.equals(target.getPath())||target.getQuery()!=null||target.getFragment()!=null){event("denied",0,0);return;}
   try{
    sweepStaleProfiles();
    web=new WebView(context);
    // Profile assigned before settings, clients or any network load.
    profile=PROFILE_PREFIX+UUID.randomUUID().toString();
    WebViewCompat.setProfile(web,profile);
    // Release app only: no remote debugging of authenticated web content.
    if((context.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)==0)WebView.setWebContentsDebuggingEnabled(false);
    WebViewCompat.getProfile(web).getCookieManager().setAcceptThirdPartyCookies(web,false);
   }catch(Throwable e){destroyPreview();event("unsupported",0,0);return;}
   WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
   s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);
   s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);s.setSupportZoom(true);s.setUseWideViewPort(true);s.setBuiltInZoomControls(true);s.setDisplayZoomControls(false);
   web.setWebChromeClient(new WebChromeClient(){
    @Override public void onProgressChanged(WebView v,int p){if(!failed)event("loading",0,p);}
    @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
   });
   web.setWebViewClient(new WebViewClient(){
    @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){boolean deny=!r.isForMainFrame()||!navigation(r.getUrl());if(deny)event("blocked",0,0);return deny;}
    @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
     Uri u=r.getUrl();if(sameOrigin(u))return null;
     return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    @Override public void onPageStarted(WebView v,String u,android.graphics.Bitmap b){if(!navigation(Uri.parse(u))){failed=true;v.stopLoading();event("denied",0,0);}else event("loading",0,0);}
    @Override public void onPageFinished(WebView v,String u){if(!failed&&navigation(Uri.parse(u)))event("loaded",0,100);}
    @Override public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse resp){if(r.isForMainFrame()){failed=true;event("httpError",resp.getStatusCode(),0);}}
    @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame()){failed=true;event("networkError",0,0);}}
    @Override public void onReceivedSslError(WebView v,SslErrorHandler handler,android.net.http.SslError e){handler.cancel();failed=true;event("networkError",0,0);}
   });
   addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
   post(this::fitWeb);
   event("loading",0,0);
   web.loadUrl(url,Collections.singletonMap("Authorization","Bearer "+token));
  }
  void destroyPreview(){
   final String name=profile;
   final WebView current=web;
   // Detach references first; delayed events cannot restart this preview.
   profile=null;web=null;
   if(current!=null){
    Profile owned=null;
    if(ownedProfileName(name)){
     try{owned=WebViewCompat.getProfile(current);}catch(Throwable ignored){}
    }
    // Stop navigation/script activity before clearing the private profile.
    try{current.stopLoading();current.getSettings().setJavaScriptEnabled(false);}catch(Throwable ignored){}
    clearOwnedProfile(owned,name);
    try{removeView(current);}catch(Throwable ignored){}
    try{current.destroy();}catch(Throwable ignored){}
   }
   if(ownedProfileName(name)){
    // WebKit may reject deletion of a loaded profile even after destroy.
    // Never reload it. Data clearance above is immediate best effort, and
    // the next fresh process sweeps only our previously generated names.
    try{if(ProfileStore.getInstance().deleteProfile(name))Log.d(CLEANUP_TAG,"preview profile deleted");
        else Log.d(CLEANUP_TAG,"preview profile deletion deferred");}
    catch(Throwable ignored){Log.d(CLEANUP_TAG,"preview profile deletion deferred");}
   }
  }
 }
 static final class Manager extends SimpleViewManager<Preview>{
  @NonNull @Override public String getName(){return "AgentHubIsolatedPreview";}
  @NonNull @Override protected Preview createViewInstance(@NonNull ThemedReactContext c){return new Preview(c);}
  @ReactProp(name="source") public void setSource(Preview view,ReadableMap source){if(source!=null)view.post(()->view.start(source));}
  @Override public void onDropViewInstance(@NonNull Preview view){view.disposed=true;view.destroyPreview();super.onDropViewInstance(view);}
  @Override public Map<String,Object> getExportedCustomDirectEventTypeConstants(){return Collections.<String,Object>singletonMap("topPreviewState",Collections.singletonMap("registrationName","onPreviewState"));}
 }
}

