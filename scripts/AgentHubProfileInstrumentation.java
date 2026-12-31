package ai.agenthub.app;

import android.app.Instrumentation;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Actual Android WebKit test in an independent instrumentation APK.
 * No provider, network request, credentials, TLS bypass, or new app route. */
@RunWith(AndroidJUnit4.class)
public final class AgentHubProfileInstrumentation {
  private final Instrumentation instrumentation=InstrumentationRegistry.getInstrumentation();
  private void main(Runnable task) { AtomicReference<Throwable> err=new AtomicReference<>(); instrumentation.runOnMainSync(()->{try{task.run();}catch(Throwable t){err.set(t);}}); if(err.get()!=null)throw new AssertionError("Main-thread QA operation failed",err.get()); }
  private static final String URL="https://profile-fixture.invalid/";
  private static final String MARK_A="agenthub_queue_a";
  private static final String MARK_B="agenthub_queue_b";
  private final AtomicReference<Throwable> failure=new AtomicReference<>();
  private void cookie(CookieManager manager,String name) throws Exception {
    CountDownLatch done=new CountDownLatch(1);
    main(()->manager.setCookie(URL,name+"=fixture; Secure; Path=/",(ok)->{
      if(!Boolean.TRUE.equals(ok))failure.set(new AssertionError("WebKit rejected fixture cookie"));
      done.countDown();
    }));
    assertTrue("Cookie callback timed out",done.await(15,TimeUnit.SECONDS));
    if(failure.get()!=null) throw new AssertionError("Setting cookie failed",failure.get());
  }
  private String read(CookieManager manager) {
    AtomicReference<String> value=new AtomicReference<>();
    main(()->value.set(manager.getCookie(URL)));
    return value.get()==null?"":value.get();
  }
  @Test public void actualAndroidIsolatedProfilesAndCleanup() throws Exception {
    AtomicReference<WebView> a=new AtomicReference<>(),b=new AtomicReference<>();
    AtomicReference<Profile> pa=new AtomicReference<>(),pb=new AtomicReference<>();
    String nameA="agenthub-preview-"+UUID.randomUUID(),nameB="agenthub-preview-"+UUID.randomUUID();
    try {
      main(()->{
        // The real release feature checks, not an emulated browser API.
        assertTrue("Installed emulator WebView lacks MULTI_PROFILE",AgentHubPreviewPackage.supported());
        assertTrue("Installed emulator WebView lacks DOCUMENT_START_SCRIPT",
          WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT));
        AgentHubPreviewPackage.sweepStaleProfiles();
        a.set(new WebView(instrumentation.getTargetContext()));
        b.set(new WebView(instrumentation.getTargetContext()));
        WebViewCompat.setProfile(a.get(),nameA);
        WebViewCompat.setProfile(b.get(),nameB);
        pa.set(WebViewCompat.getProfile(a.get()));
        pb.set(WebViewCompat.getProfile(b.get()));
        assertEquals(nameA,pa.get().getName());
        assertEquals(nameB,pb.get().getName());
      });
      AtomicReference<CookieManager> ma=new AtomicReference<>(),mb=new AtomicReference<>(),md=new AtomicReference<>();
      main(()->{ma.set(pa.get().getCookieManager());mb.set(pb.get().getCookieManager());md.set(CookieManager.getInstance());});
      CookieManager ca=ma.get(),cb=mb.get(),cd=md.get();
      cookie(ca,MARK_A);
      cookie(cb,MARK_B);
      assertTrue(read(ca).contains(MARK_A));
      assertFalse(read(cb).contains(MARK_A));
      assertTrue(read(cb).contains(MARK_B));
      assertFalse(read(ca).contains(MARK_B));
      assertFalse(read(cd).contains(MARK_A));
      assertFalse(read(cd).contains(MARK_B));
      // Exact production cleanup helper must not clear a different profile.
      main(()->AgentHubPreviewPackage.clearOwnedProfile(pb.get(),nameA));
      assertTrue(read(cb).contains(MARK_B));
      main(()->AgentHubPreviewPackage.clearOwnedProfile(pa.get(),nameA));
      for(int i=0;i<30&&read(ca).contains(MARK_A);i++)Thread.sleep(200);
      assertFalse("Owned profile cookie not cleared",read(ca).contains(MARK_A));
      assertTrue("Other session cookie unexpectedly removed",read(cb).contains(MARK_B));
      assertFalse(read(cd).contains(MARK_A));
      assertFalse(read(cd).contains(MARK_B));
      System.out.println("ANDROID_NATIVE_PROFILE_ISOLATION_AND_OWNED_CLEANUP_PASS");
    } finally {
      main(()->{
        if(pb.get()!=null)AgentHubPreviewPackage.clearOwnedProfile(pb.get(),nameB);
        if(pa.get()!=null)AgentHubPreviewPackage.clearOwnedProfile(pa.get(),nameA);
        if(a.get()!=null)a.get().destroy();
        if(b.get()!=null)b.get().destroy();
        try{if(AgentHubPreviewPackage.supported())ProfileStore.getInstance().deleteProfile(nameA);}catch(Throwable ignored){}
        try{if(AgentHubPreviewPackage.supported())ProfileStore.getInstance().deleteProfile(nameB);}catch(Throwable ignored){}
      });
    }
  }
}
