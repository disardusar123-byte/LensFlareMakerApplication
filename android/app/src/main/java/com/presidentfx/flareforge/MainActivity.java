package com.presidentfx.flareforge;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/** Shows the app's own files in a WebView. It has no internet permission, so it works fully offline. */
public class MainActivity extends Activity {
    private static final String TAG = "FlareForge";
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_FILES = 1;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(0x12, 0x13, 0x16));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(0x12, 0x13, 0x16));
        root.addView(web);
        setContentView(root);

        // Android 15 draws apps behind the system bars, so keep the page clear of them and the keyboard.
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        web.addJavascriptInterface(new Saver(), "AndroidBridge");
        web.setWebViewClient(new AssetClient());
        web.setWebChromeClient(new FileChooser());
        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** Serves the files packed inside the APK and blocks everything else. */
    private class AssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = url.getPath() == null ? "" : url.getPath().replaceFirst("^/", "");
            if (path.isEmpty()) path = "index.html";
            try {
                return new WebResourceResponse(mimeOf(path), "utf-8", getAssets().open(path));
            } catch (IOException e) {
                InputStream empty = new ByteArrayInputStream(new byte[0]);
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, empty);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }
    }

    private static String mimeOf(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        return "text/plain";
    }

    /** The Import button and image elements open the system file picker. */
    private class FileChooser extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            String[] accept = params.getAcceptTypes();
            boolean images = accept.length == 1 && accept[0].startsWith("image/");
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(images ? "image/*" : "*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(intent, PICK_FILES);
            } catch (Exception e) {
                fileCallback = null;
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILES || fileCallback == null) return;
        Uri[] uris = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                uris = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                uris = new Uri[] { data.getData() };
            }
        }
        fileCallback.onReceiveValue(uris);
        fileCallback = null;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.ffBack && window.ffBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /** One file being written. */
    private static class Save {
        Uri uri;
        OutputStream out;
        String folder;
    }

    /**
     * Writes exported files where the phone's gallery and other apps can find them:
     * videos in Movies, pictures in Pictures, everything else in Download, each in a FlareForge folder.
     */
    private class Saver {
        private final Map<Integer, Save> open = new HashMap<>();
        private int next = 0;

        @JavascriptInterface
        public synchronized int beginSave(String name, String mime) {
            try {
                Uri collection;
                String folder;
                if (mime.startsWith("video/")) {
                    collection = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                    folder = Environment.DIRECTORY_MOVIES;
                } else if (mime.startsWith("image/")) {
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    folder = Environment.DIRECTORY_PICTURES;
                } else {
                    collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    folder = Environment.DIRECTORY_DOWNLOADS;
                }
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]", ""));
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, folder + "/FlareForge");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Save save = new Save();
                save.folder = folder + "/FlareForge";
                save.uri = getContentResolver().insert(collection, values);
                if (save.uri == null) return -1;
                save.out = getContentResolver().openOutputStream(save.uri);
                open.put(++next, save);
                return next;
            } catch (Exception e) {
                Log.e(TAG, "Could not create " + name, e);
                return -1;
            }
        }

        @JavascriptInterface
        public synchronized boolean writeSave(int id, String base64) {
            Save save = open.get(id);
            if (save == null) return false;
            try {
                save.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                Log.e(TAG, "Write failed", e);
                return false;
            }
        }

        /** Returns where the file ended up, or an empty string on failure. */
        @JavascriptInterface
        public synchronized String endSave(int id) {
            Save save = open.get(id);
            if (save == null) return "";
            try {
                save.out.close();
                ContentResolver resolver = getContentResolver();
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(save.uri, done, null, null);
                String name = "";
                try (Cursor c = resolver.query(save.uri,
                        new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                    if (c != null && c.moveToFirst()) name = c.getString(0);
                }
                open.remove(id);
                return save.folder + "/" + name;
            } catch (Exception e) {
                Log.e(TAG, "Could not finish file", e);
                return "";
            }
        }

        @JavascriptInterface
        public synchronized void cancelSave(int id) {
            Save save = open.remove(id);
            if (save == null) return;
            try {
                save.out.close();
            } catch (Exception ignored) {
                // The file is being thrown away anyway.
            }
            getContentResolver().delete(save.uri, null, null);
        }

        @JavascriptInterface
        public void toast(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
        }
    }
}
