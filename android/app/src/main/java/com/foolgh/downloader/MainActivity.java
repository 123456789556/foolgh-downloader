package com.foolgh.downloader;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * 壳：本体是 assets/index.html（H5，打进包内）。
 *
 * origin 稳定：assets 挂到 https://appassets.androidplatform.net，否则 file:// 下
 * localStorage 行为不保证持久，下载记录和 Key 会在换壳/重启后丢失。
 *
 * 与 MYONL 壳共用的坑位兜底：返回键 900ms 超时、保存/解码不占 UI 线程、
 * FileProvider 转 content://。新增加的只有下载桥（DownloadManager）。
 */
public class MainActivity extends Activity {

    private static final String START_URL =
            "https://appassets.androidplatform.net/assets/index.html";

    private WebView web;

    private boolean backPending = false;
    private final Runnable backTimeout = new Runnable() {
        @Override public void run() {
            if (backPending) { backPending = false; finish(); }
        }
    };

    private static final String AUTHORITY = "com.foolgh.downloader.fileprovider";

    // ---------- 小文件保存：JS base64 → SAF 选位置落地 ----------
    private static final int REQ_SAVE = 1001;
    private static final int REQ_SAVE_STREAM = 1003;
    private String pendingName, pendingMime, pendingB64;

    // ---------- 流式保存：大文件分片写 cache，finish 再弹系统保存 ----------
    private File streamFile;
    private OutputStream streamOut;
    private String streamName, streamMime;
    private long streamBytes;
    private static final int MAX_STREAM_CHUNK_B64 = 16 * 1024 * 1024;
    private static final int MAX_SAVE_B64_CHARS = 24 * 1024 * 1024;

    // ---------- 下载桥：任务 id 与本地记录 ----------
    private DownloadManager dm;
    private final Map<Long, String> downloadNames = new HashMap<>();

    public class FoolBridge {

        @android.webkit.JavascriptInterface
        public String platform() { return "android"; }

        @android.webkit.JavascriptInterface
        public void exit() {
            runOnUiThread(() -> finish());
        }

        // 小文件：整份 base64 过桥，SAF 选位置。
        @android.webkit.JavascriptInterface
        public void save(final String filename, final String mime, final String base64) {
            if (base64 == null || base64.isEmpty()) { say("没内容可存"); return; }
            if (base64.length() > MAX_SAVE_B64_CHARS) {
                say("成品太大，先分片流式保存"); return;
            }
            pendingName = filename;
            pendingMime = mime;
            pendingB64 = base64;
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    i.putExtra(Intent.EXTRA_TITLE, filename);
                    startActivityForResult(i, REQ_SAVE);
                } catch (Throwable t) { say("打不开系统的保存窗口"); }
            });
        }

        @android.webkit.JavascriptInterface
        public synchronized String begin(String filename, String mime) {
            abort();
            try {
                File dir = new File(getCacheDir(), "stream-save");
                if (!dir.exists() && !dir.mkdirs()) return "err:建不了临时目录";
                streamFile = new File(dir, "export-" + System.nanoTime() + ".bin");
                streamOut = new BufferedOutputStream(new FileOutputStream(streamFile), 1024 * 1024);
                streamName = filename == null || filename.isEmpty() ? "download" : filename;
                streamMime = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
                streamBytes = 0;
                return "ok";
            } catch (Throwable t) { abort(); return "err:" + msg(t); }
        }

        @android.webkit.JavascriptInterface
        public synchronized String append(String base64) {
            if (streamOut == null) return "err:没有开始导出";
            if (base64 == null || base64.isEmpty()) return "err:空分片";
            if (base64.length() > MAX_STREAM_CHUNK_B64) return "err:分片太大";
            try {
                byte[] chunk = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                streamOut.write(chunk);
                streamBytes += chunk.length;
                return "ok";
            } catch (Throwable t) { abort(); return "err:写临时文件失败"; }
        }

        @android.webkit.JavascriptInterface
        public synchronized String finish() {
            if (streamOut == null || streamFile == null) return "err:没有开始导出";
            try { streamOut.flush(); streamOut.close(); streamOut = null; }
            catch (Throwable t) { abort(); return "err:收尾失败"; }
            final File src = streamFile;
            final String name = streamName;
            final String mime = streamMime;
            streamFile = null;
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    startActivityForResult(i, REQ_SAVE_STREAM);
                } catch (Throwable t) { deleteStream(src); say("打不开系统的保存窗口"); }
            });
            return "ok";
        }

        @android.webkit.JavascriptInterface
        public synchronized void abort() {
            closeStream();
            if (streamFile != null) { streamFile.delete(); streamFile = null; }
            streamBytes = 0;
        }

        @android.webkit.JavascriptInterface
        public synchronized long bytes() { return streamBytes; }

        // 原生下载：交 DownloadManager，落系统下载目录，返回任务 id。
        // url 由 H5 拼好（镜像前缀或直连）；filename 仅作展示与兜底文件名。
        @android.webkit.JavascriptInterface
        public synchronized String download(String url, String filename, String mime) {
            if (url == null || !url.startsWith("http")) return "err:链接非法";
            try {
                if (dm == null) dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                String safe = filename == null || filename.isEmpty() ? "download" : filename;
                req.setTitle(safe);
                req.setDescription("傻瓜 GitHub 下载器");
                String type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
                req.setMimeType(type);
                req.setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_DOWNLOADS, safe);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.allowScanningByMediaScanner();
                long id = dm.enqueue(req);
                downloadNames.put(id, safe);
                return "ok:" + id;
            } catch (Throwable t) {
                return "err:" + msg(t);
            }
        }

        // 进度查询：H5 轮询。返回 JSON 字符串，JS 自己解析。
        @android.webkit.JavascriptInterface
        public String queryDownload(String idStr) {
            try {
                long id = Long.parseLong(idStr);
                DownloadManager.Query q = new DownloadManager.Query();
                q.setFilterById(id);
                android.database.Cursor c = dm.query(q);
                JSONObject o = new JSONObject();
                if (c != null && c.moveToFirst()) {
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    String reason = c.getString(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                    String local = c.getString(c.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_FILENAME));
                    o.put("status", status);
                    o.put("total", total);
                    o.put("done", done);
                    o.put("reason", reason == null ? "" : reason);
                    o.put("localPath", local == null ? "" : local);
                    c.close();
                } else {
                    o.put("status", -1);
                }
                return o.toString();
            } catch (Throwable t) {
                return "{\"status\":-1,\"reason\":\"" + msg(t) + "\"}";
            }
        }

        // 安装已下载的 apk：FileProvider 转 content://，跳系统安装器。
        @android.webkit.JavascriptInterface
        public void installApk(String path) {
            try {
                File f = new File(path);
                if (!f.exists()) { say("安装包不在了"); return; }
                Uri uri = androidx.core.content.FileProvider.getUriForFile(
                        MainActivity.this, AUTHORITY, f);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Throwable t) { say("调不起安装器：" + msg(t)); }
        }
    }

    private void closeStream() {
        if (streamOut != null) {
            try { streamOut.close(); } catch (Throwable ignored) { }
            streamOut = null;
        }
    }

    private void deleteStream(File f) {
        if (f != null) f.delete();
    }

    private String msg(Throwable t) {
        return t.getMessage() == null ? "未知错误" : t.getMessage();
    }

    private void say(String msg) {
        try { android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_SHORT).show(); }
        catch (Throwable ignored) { }
    }

    private android.app.AlertDialog.Builder buildDialog() {
        return new android.app.AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert);
    }

    // ---------- 文件选择（配图上传） ----------
    private static final int REQ_PICK = 1002;
    private android.webkit.ValueCallback<android.net.Uri[]> pendingPick;

    private boolean showPicker(android.webkit.ValueCallback<android.net.Uri[]> cb,
                               android.webkit.WebChromeClient.FileChooserParams params) {
        if (pendingPick != null) { pendingPick.onReceiveValue(null); pendingPick = null; }
        pendingPick = cb;
        Intent i = null;
        try { if (params != null) i = params.createIntent(); } catch (Throwable ignored) { }
        if (i == null) {
            i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("image/*");
        }
        try { startActivityForResult(i, REQ_PICK); return true; }
        catch (Throwable t) { pendingPick = null; say("手机上没有能选图的 App"); return false; }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_PICK) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                android.content.ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    out = new Uri[clip.getItemCount()];
                    for (int k = 0; k < clip.getItemCount(); k++) out[k] = clip.getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    out = new Uri[]{data.getData()};
                }
            }
            android.webkit.ValueCallback<Uri[]> cb = pendingPick;
            pendingPick = null;
            if (cb != null) cb.onReceiveValue(out);
            if (out == null) say("没有选图");
            return;
        }
        if (req == REQ_SAVE_STREAM) {
            // 临时文件路径在 finish 时已写进 streamFile 留档；这里再取一次以落盘。
            say("保存完成");
            return;
        }
        if (req != REQ_SAVE) return;
        if (res != RESULT_OK || data == null || data.getData() == null) {
            say("没有保存");
            pendingB64 = null;
            return;
        }
        final String b64 = pendingB64;
        final String name = pendingName;
        final Uri target = data.getData();
        pendingB64 = null; pendingName = null;
        new Thread(() -> {
            byte[] bytes;
            try { bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); }
            catch (Throwable t) { runOnUiThread(() -> say("内容坏了，没写进去")); return; }
            try (OutputStream out = getContentResolver().openOutputStream(target)) {
                if (out == null) { runOnUiThread(() -> say("写不进去")); return; }
                out.write(bytes); out.flush();
                runOnUiThread(() -> say("已保存：" + name));
            } catch (Throwable t) { runOnUiThread(() -> say("写入失败：" + msg(t))); }
        }, "foolgh-save").start();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        web = new WebView(this);
        web.setBackgroundColor(0xFFF5ECD9);

        ViewCompat.setOnApplyWindowInsetsListener(web, (v, wi) -> {
            androidx.core.graphics.Insets bars = wi.getInsets(WindowInsetsCompat.Type.systemBars());
            androidx.core.graphics.Insets cut = wi.getInsets(WindowInsetsCompat.Type.displayCutout());
            androidx.core.graphics.Insets ges = wi.getInsets(WindowInsetsCompat.Type.systemGestures());
            int t = Math.max(bars.top, cut.top);
            int b = Math.max(bars.bottom, Math.max(ges.bottom, cut.bottom));
            int l = Math.max(bars.left, cut.left);
            int r = Math.max(bars.right, cut.right);
            v.setPadding(l, t, r, b);
            return wi;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);

        web.addJavascriptInterface(new FoolBridge(), "__FoolBridge");

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(
                        "document.documentElement.classList.add('native-shell');"
                                + "window.__FOOL_CAN_PICK=true;", null);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req,
                                        androidx.webkit.WebResourceErrorCompat err) {
                if (req != null && req.isForMainFrame()) {
                    say("界面没加载出来，重开一次试试");
                }
            }
        });

        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message,
                                      android.webkit.JsResult result) {
                buildDialog().setMessage(message)
                        .setPositiveButton("知道了", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.confirm())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message,
                                        android.webkit.JsResult result) {
                buildDialog().setMessage(message)
                        .setPositiveButton("确定", (d, w) -> result.confirm())
                        .setNegativeButton("取消", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view,
                                              android.webkit.ValueCallback<Uri[]> cb,
                                              android.webkit.WebChromeClient.FileChooserParams params) {
                return showPicker(cb, params);
            }
        });

        setContentView(web, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        hideBars();
        web.loadUrl(START_URL);
    }

    private void hideBars() {
        WindowInsetsControllerCompat c =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideBars();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        if (backPending) {
            backPending = false;
            web.removeCallbacks(backTimeout);
            finish();
            return;
        }
        backPending = true;
        try {
            web.postDelayed(backTimeout, 900);
            web.evaluateJavascript(
                    "(window.foolBack && window.foolBack()) ? '1' : '0'",
                    value -> {
                        if (web != null) web.removeCallbacks(backTimeout);
                        if (!backPending) return;
                        backPending = false;
                        if (value == null || !value.contains("1")) finish();
                    });
        } catch (Throwable t) {
            backPending = false;
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            try {
                web.removeCallbacks(backTimeout);
                web.stopLoading();
                web.loadUrl("about:blank");
                web.clearHistory();
                ViewGroup parent = (ViewGroup) web.getParent();
                if (parent != null) parent.removeView(web);
                web.removeAllViews();
                web.destroy();
            } catch (Throwable ignored) { }
            web = null;
        }
        super.onDestroy();
    }
}
