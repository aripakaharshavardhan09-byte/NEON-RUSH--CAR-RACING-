package in.neonrush.arena;
import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.*;
import android.graphics.Color;
import android.view.View;
public class Arena extends Activity {
  WebView game;
  public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(128);
    home();
  }
  void home(){
    LinearLayout layout=new LinearLayout(this);
    layout.setOrientation(1);
    layout.setGravity(17);
    layout.setPadding(60,80,60,80);
    layout.setBackgroundColor(Color.rgb(8,16,29));
    TextView title=new TextView(this);
    title.setText("NEON RUSH   /   ARENA");
    title.setTextSize(25);
    title.setTextColor(Color.CYAN);
    layout.addView(title);
    EditText url=new EditText(this);
    url.setSingleLine(true);
    url.setHint("https://your-race-server");
    url.setText(getPreferences(0).getString("server",""));
    layout.addView(url,-1,-2);
    for(String mode:new String[]{"JOIN AS DRIVER","HOST A RACE"}){
      Button b=new Button(this); b.setText(mode);
      layout.addView(b,-1,-2);
      b.setOnClickListener(v->{
        Uri u=Uri.parse(url.getText().toString().trim());
        if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null){
          url.setError("Enter an HTTPS arena address");return;
        }
        String base="https://"+u.getEncodedAuthority();
        getPreferences(0).edit().putString("server",base).apply();
        game=new WebView(this);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        game.setWebChromeClient(new WebChromeClient());
        game.setWebViewClient(new WebViewClient(){
          public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r){
            return !r.getUrl().toString().startsWith(base+"/");
          }
        });
        setContentView(game);
        game.loadUrl(base+(mode.startsWith("JOIN")?"/player"+(u.getQueryParameter("room")==null?"":"?room="+Uri.encode(u.getQueryParameter("room"))):"/"));
      });
    }
    setContentView(layout);
  }
  public void onBackPressed(){
    if(game==null){super.onBackPressed();return;}
    home();game.destroy();game=null;
  }
}
