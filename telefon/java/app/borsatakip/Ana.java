package app.borsatakip;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Uygulamanin icindeki sayfayi gosterir. Baska siteye gitmez. */
public class Ana extends Activity {
    private static final String ALAN = "appassets.androidplatform.net"; // Google'in bu is icin ayirdigi ad: sifreleme yalnizca https sayfada calisir
    private WebView sayfa;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        sayfa = new WebView(this);
        sayfa.setBackgroundColor(getColor(R.color.zemin));
        WebSettings a = sayfa.getSettings();
        a.setJavaScriptEnabled(true);
        a.setDomStorageEnabled(true);
        a.setAllowFileAccess(false);
        a.setAllowContentAccess(false);
        sayfa.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView w, String u, String yazi, JsResult sonuc) {
                new AlertDialog.Builder(Ana.this).setMessage(yazi)
                    .setPositiveButton("Evet", (d, x) -> sonuc.confirm())
                    .setNegativeButton("Vazgeç", (d, x) -> sonuc.cancel())
                    .setOnCancelListener((d) -> sonuc.cancel())
                    .show();
                return true;
            }
        });
        sayfa.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!ALAN.equals(u.getHost())) return null;
                String ad = "/".equals(u.getPath()) ? "index.html" : String.valueOf(u.getLastPathSegment());
                try {
                    return new WebResourceResponse(ad.endsWith(".js") ? "text/javascript" : "text/html", "utf-8", getAssets().open(ad));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Yok", null, new ByteArrayInputStream(new byte[0]));
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return !ALAN.equals(r.getUrl().getHost());
            }
        });
        FrameLayout kutu = new FrameLayout(this);
        kutu.addView(sayfa);
        kutu.setOnApplyWindowInsetsListener((v, i) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                Insets k = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(k.left, k.top, k.right, k.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        setContentView(kutu);
        sayfa.loadUrl("https://" + ALAN + "/");
    }

    @Override
    protected void onPause() {
        sayfa.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        sayfa.onResume();
    }

    @Override
    protected void onDestroy() {
        sayfa.destroy();
        super.onDestroy();
    }
}
