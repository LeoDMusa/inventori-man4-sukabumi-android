package id.sch.man4sukabumi.inventori;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {

    private static final String APP_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String LOCAL_DB_FILE = "inventori-local.json";
    private static final String DOWNLOAD_SUBDIR = "InventoriMAN4";

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;

    private final ActivityResultLauncher<Intent> filePickerLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] uris = null;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        int count = data.getClipData().getItemCount();
                        uris = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            uris[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        uris = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(uris);
                filePathCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#103E34"));
        window.setNavigationBarColor(Color.parseColor("#FFFFFF"));
        WindowInsetsControllerCompat insetsController =
                new WindowInsetsControllerCompat(window, window.getDecorView());
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(true);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F3F7F5"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(false);
        settings.setTextZoom(100);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClientCompat() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "application/octet-stream"
                });
                try {
                    filePickerLauncher.launch(Intent.createChooser(intent, "Pilih File Excel (.xlsx)"));
                    return true;
                } catch (Exception e) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Tidak dapat membuka pemilih file.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript(
                        "(function(){ return window.__handleAndroidBack ? window.__handleAndroidBack() : false; })()",
                        value -> {
                            if ("true".equals(value)) {
                                return;
                            }
                            long now = System.currentTimeMillis();
                            if (now - lastBackPressMs < 2000L) {
                                finish();
                            } else {
                                lastBackPressMs = now;
                                Toast.makeText(MainActivity.this, "Tekan sekali lagi untuk keluar", Toast.LENGTH_SHORT).show();
                            }
                        }
                );
            }
        });

        webView.loadUrl(APP_URL);
    }

    @Override
    protected void onDestroy() {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private static String sanitizeFilename(String name) {
        if (name == null || name.trim().isEmpty()) {
            return "laporan-inventori-man4.xlsx";
        }
        String clean = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        while (clean.startsWith(".")) {
            clean = clean.substring(1);
        }
        return clean.isEmpty() ? "laporan-inventori-man4.xlsx" : clean;
    }

    private boolean isPackageInstalled(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0));
            } else {
                pm.getPackageInfo(pkg, 0);
            }
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private static String jsonOk(String key, String val) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("ok", true);
            if (key != null) obj.put(key, val);
            return obj.toString();
        } catch (Exception e) {
            return "{\"ok\":true}";
        }
    }

    private static String jsonErr(String msg) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("ok", false);
            obj.put("error", msg == null ? "Terjadi kesalahan." : msg);
            return obj.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"Terjadi kesalahan.\"}";
        }
    }

    private final class AndroidBridge {

        @JavascriptInterface
        public String saveLocalBackup(String jsonData) {
            try {
                File dir = getFilesDir();
                File tmp = new File(dir, "." + LOCAL_DB_FILE + ".tmp");
                File target = new File(dir, LOCAL_DB_FILE);
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(jsonData.getBytes(StandardCharsets.UTF_8));
                    fos.getFD().sync();
                }
                if (target.exists() && !target.delete()) {
                    // Fallback overwrite if delete fails
                    try (FileOutputStream fos = new FileOutputStream(target)) {
                        fos.write(jsonData.getBytes(StandardCharsets.UTF_8));
                        fos.getFD().sync();
                    }
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                } else if (!tmp.renameTo(target)) {
                    try (FileOutputStream fos = new FileOutputStream(target)) {
                        fos.write(jsonData.getBytes(StandardCharsets.UTF_8));
                        fos.getFD().sync();
                    }
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                }
                return jsonOk("file", LOCAL_DB_FILE);
            } catch (Exception e) {
                return jsonErr("Gagal menyimpan database lokal: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public String loadLocalBackup() {
            File target = new File(getFilesDir(), LOCAL_DB_FILE);
            if (!target.isFile()) {
                return "";
            }
            try (FileInputStream fis = new FileInputStream(target);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int read;
                while ((read = fis.read(buf)) != -1) {
                    bos.write(buf, 0, read);
                }
                return new String(bos.toByteArray(), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String saveToDownloads(String filename, String mimeType, String base64Data) {
            try {
                String safeName = sanitizeFilename(filename);
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeMime = (mimeType == null || mimeType.isEmpty()) ? "application/octet-stream" : mimeType;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOAD_SUBDIR);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return jsonErr("Gagal membuat file di folder Download.");
                    }
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os == null) {
                            return jsonErr("Tidak dapat membuka aliran penyimpanan.");
                        }
                        os.write(bytes);
                        os.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return jsonOk("path", "Download/" + DOWNLOAD_SUBDIR + "/" + safeName);
                } else {
                    File baseDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (baseDir == null) {
                        baseDir = getFilesDir();
                    }
                    File outDir = new File(baseDir, DOWNLOAD_SUBDIR);
                    if (!outDir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        outDir.mkdirs();
                    }
                    File outFile = new File(outDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return jsonOk("path", outFile.getAbsolutePath());
                }
            } catch (Exception e) {
                return jsonErr("Gagal menyimpan file: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public String shareToWhatsApp(String filename, String mimeType, String base64Data) {
            try {
                String safeName = sanitizeFilename(filename);
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeMime = (mimeType == null || mimeType.isEmpty()) ? "application/octet-stream" : mimeType;

                File shareDir = new File(getCacheDir(), "shared");
                if (!shareDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    shareDir.mkdirs();
                }
                File outFile = new File(shareDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                Uri uri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );

                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType(safeMime);
                shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
                shareIntent.putExtra(Intent.EXTRA_TEXT, "Laporan Inventori MAN 4 Sukabumi (" + safeName + ")");
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                final boolean hasWa = isPackageInstalled("com.whatsapp");
                final boolean hasWaBiz = !hasWa && isPackageInstalled("com.whatsapp.w4b");
                if (hasWa) {
                    shareIntent.setPackage("com.whatsapp");
                } else if (hasWaBiz) {
                    shareIntent.setPackage("com.whatsapp.w4b");
                }

                runOnUiThread(() -> {
                    try {
                        if (hasWa || hasWaBiz) {
                            startActivity(shareIntent);
                        } else {
                            startActivity(Intent.createChooser(shareIntent, "Kirim Laporan via…"));
                        }
                    } catch (Exception ex) {
                        Intent fallback = new Intent(shareIntent);
                        fallback.setPackage(null);
                        startActivity(Intent.createChooser(fallback, "Kirim Laporan via…"));
                    }
                });

                return jsonOk("message", (hasWa || hasWaBiz) ? "Membuka WhatsApp…" : "Membuka menu berbagi…");
            } catch (Exception e) {
                return jsonErr("Gagal membagikan file: " + e.getMessage());
            }
        }
    }
}
