// 피싱 시뮬레이터 안드로이드 앱: 게임 주소를 꽉 찬 화면으로 여는 창
package io.github.korean568.fish;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class GameActivity extends Activity {
    static final String URL = "https://korean568.github.io/fish/";
    static final String OFFLINE = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><body style='margin:0;height:100vh;display:grid;place-items:center;background:#2585ee;color:#fff;font:19px sans-serif;text-align:center'><div><p style='font-size:56px;margin:0'>🎣</p><p>인터넷에 연결할 수 없어요.<br>연결을 확인하고 다시 눌러 주세요.</p><a href='" + URL + "' style='display:inline-block;padding:11px 30px;border:4px solid #1b2440;border-radius:14px;background:#5fce5f;color:#fff;text-decoration:none'>다시 시도</a></div>";
    WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xff2585ee);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " FishApp/android-1.0");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                // 앱 안에서는 게임만 열고, 다른 주소는 브라우저로 보낸다
                Uri u = r.getUrl();
                if (u.toString().startsWith(URL)) return false;
                if ("https".equals(u.getScheme()) && r.hasGesture()) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* 브라우저 없음 */ }
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // 메모리가 모자라 화면이 꺼지면 다시 연다
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(URL);
    }

    @Override
    public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onBackPressed() {
        new AlertDialog.Builder(this).setMessage("게임을 끝낼까요?")
                .setPositiveButton("끝내기", (d, w) -> finish())
                .setNegativeButton("계속하기", null).show();
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onDestroy() {
        setContentView(new View(this));
        web.destroy();
        super.onDestroy();
    }
}
