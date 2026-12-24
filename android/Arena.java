package in.neonrush.arena;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;

public class Arena extends Activity {
  private WebView game;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    enterImmersiveMode();
    home();
  }

  private void enterImmersiveMode() {
    View decor = getWindow().getDecorView();
    int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        | View.SYSTEM_UI_FLAG_FULLSCREEN
        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
    decor.setSystemUiVisibility(flags);
  }

  private void home() {
    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    ScrollView scroll = new ScrollView(this);
    scroll.setBackgroundColor(Color.rgb(4, 9, 20));
    LinearLayout layout = new LinearLayout(this);
    layout.setOrientation(LinearLayout.VERTICAL);
    layout.setPadding(64, 96, 64, 64);

    TextView title = new TextView(this);
    title.setText("NEON RUSH ARENA 2.0");
    title.setTextSize(26);
    title.setTextColor(Color.rgb(0, 240, 255));
    layout.addView(title);

    TextView sub = new TextView(this);
    sub.setText("Free Online 3D Multiplayer Racing");
    sub.setTextSize(14);
    sub.setTextColor(Color.rgb(148, 163, 184));
    layout.addView(sub);

    EditText url = new EditText(this);
    url.setSingleLine(true);
    url.setTextColor(Color.WHITE);
    url.setHintTextColor(Color.GRAY);
    url.setHint("https://your-race-server");
    url.setText(getPreferences(0).getString("server", ""));
    layout.addView(url, -1, -2);

    String[][] actions = new String[][]{
      {"RACE IN 3D (INDEPENDENT)", "/race", "landscape"},
      {"JOIN AS CONTROLLER PAD", "/player", "landscape"},
      {"GARAGE & ACCOUNT", "/garage", "any"},
      {"WATCH SPECTATOR LIVE", "/spectator", "landscape"},
      {"HOST A RACE", "/", "landscape"}
    };

    for (String[] action : actions) {
      Button b = new Button(this);
      b.setText(action[0]);
      b.setTextColor(Color.rgb(4, 9, 20));
      b.setBackgroundColor(Color.rgb(0, 210, 245));
      LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
      lp.topMargin = 24;
      layout.addView(b, lp);
      b.setOnClickListener(v -> launch(url, action[1], "landscape".equals(action[2])));
    }

    scroll.addView(layout);
    setContentView(scroll);
  }

  private void launch(EditText url, String path, boolean lockLandscape) {
    Uri u = Uri.parse(url.getText().toString().trim());
    if (!"https".equals(u.getScheme()) || u.getHost() == null || u.getUserInfo() != null) {
      url.setError("Enter a valid HTTPS server URL");
      return;
    }
    String base = "https://" + u.getEncodedAuthority();
    getPreferences(0).edit().putString("server", base).apply();

    if (lockLandscape) {
      setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }
    enterImmersiveMode();

    game = new WebView(this);
    WebSettings s = game.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setDatabaseEnabled(true);
    s.setCacheMode(WebSettings.LOAD_DEFAULT);
    if (Build.VERSION.SDK_INT >= 21) {
      s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    }
    game.setWebChromeClient(new WebChromeClient());
    game.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
        return !r.getUrl().toString().startsWith(base);
      }
    });
    String room = u.getQueryParameter("room");
    String target = base + path + (room != null && !room.isEmpty() ? "?room=" + Uri.encode(room) : "");
    setContentView(game);
    game.loadUrl(target);
  }

  @Override
  protected void onPause() {
    super.onPause();
    if (game != null) game.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    enterImmersiveMode();
    if (game != null) game.onResume();
  }

  @Override
  public void onBackPressed() {
    if (game == null) {
      super.onBackPressed();
      return;
    }
    game.destroy();
    game = null;
    home();
  }
}
