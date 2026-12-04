package com.cinephile.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Over-the-air updates from this project's GitHub Releases.
 * Safety checks before anything reaches the system installer:
 * - the download URL must be an HTTPS asset of chimt4chi/cinephile releases, and redirects may
 *   only lead to GitHub's own download hosts
 * - the SHA-256 published by GitHub for the asset must match, when provided
 * - the APK must be this app (same package) signed with the same certificate as the installed build
 */
@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {

    private static final String TAG = "OtaUpdater";
    private static final String UPDATE_FILE_NAME = "Cinephile-update.apk";
    private static final String RELEASE_PATH_PREFIX = "/chimt4chi/cinephile/releases/download/";
    private static final int MAX_REDIRECTS = 7;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @PluginMethod
    public void checkInstallPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", canInstallUnknownApps());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.resolve();
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            // Some Android TV builds have no per-app screen; fall back to the security settings
            try {
                Intent fallback = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
                call.resolve();
            } catch (Exception ex) {
                call.reject("Unable to open settings: " + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        File apk = getUpdateApkFile();
        if (!apk.exists() || apk.length() == 0) {
            call.reject("No downloaded update found to install.");
            return;
        }
        try {
            verifyApk(apk);
            launchInstaller(apk);
            call.resolve();
        } catch (Exception e) {
            Logger.error(TAG, "Install failed", e);
            call.reject("Installation failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String downloadUrl = call.getString("url");
        if (!isOfficialReleaseUrl(downloadUrl)) {
            call.reject("Update URL is not an official Cinephile release");
            return;
        }
        final String expectedSha256 = normalizeSha256(call.getString("sha256"));
        if (!downloading.compareAndSet(false, true)) {
            call.reject("A download is already in progress.");
            return;
        }
        cancelled.set(false);

        executor.execute(() -> {
            File apk = getUpdateApkFile();
            File temp = new File(apk.getParentFile(), UPDATE_FILE_NAME + ".tmp");
            HttpURLConnection connection = null;
            try {
                File dir = apk.getParentFile();
                if (dir != null && !dir.exists()) dir.mkdirs();
                if (temp.exists()) temp.delete();

                connection = openFollowingRedirects(downloadUrl);
                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new Exception("Server responded with HTTP " + connection.getResponseCode());
                }

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long total = connection.getContentLengthLong();
                long done = 0;
                long started = System.currentTimeMillis();
                long lastNotify = 0;
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelled.get()) throw new InterruptedException("cancelled");
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        done += read;
                        long now = System.currentTimeMillis();
                        // Throttled so the UI thread isn't flooded
                        if (now - lastNotify >= 200) {
                            lastNotify = now;
                            JSObject p = new JSObject();
                            p.put("status", "downloading");
                            p.put("progress", total > 0 ? (int) ((done * 100) / total) : -1);
                            p.put("downloadedBytes", done);
                            p.put("totalBytes", total);
                            p.put("bytesPerSec", (done * 1000) / Math.max(1, now - started));
                            notifyListeners("downloadProgress", p);
                        }
                    }
                }

                if (expectedSha256 != null && !expectedSha256.equals(toHex(digest.digest()))) {
                    throw new Exception("Checksum mismatch, download rejected");
                }
                verifyApk(temp);
                if (apk.exists()) apk.delete();
                if (!temp.renameTo(apk)) throw new Exception("Could not save the downloaded update");

                JSObject completed = new JSObject();
                completed.put("status", "completed");
                completed.put("progress", 100);
                completed.put("downloadedBytes", done);
                completed.put("totalBytes", total);
                notifyListeners("downloadProgress", completed);

                launchInstaller(apk);
                call.resolve();
            } catch (InterruptedException e) {
                temp.delete();
                JSObject c = new JSObject();
                c.put("status", "cancelled");
                notifyListeners("downloadProgress", c);
                call.reject("Download cancelled");
            } catch (Exception e) {
                temp.delete();
                Logger.error(TAG, "Update download failed", e);
                JSObject err = new JSObject();
                err.put("status", "error");
                err.put("error", e.getMessage());
                notifyListeners("downloadProgress", err);
                call.reject("Update failed: " + e.getMessage());
            } finally {
                downloading.set(false);
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static boolean isOfficialReleaseUrl(String raw) {
        if (raw == null) return false;
        try {
            URL url = new URL(raw);
            String host = url.getHost() == null ? "" : url.getHost().toLowerCase(Locale.ROOT);
            return "https".equals(url.getProtocol()) && host.equals("github.com")
                && url.getPath() != null && url.getPath().startsWith(RELEASE_PATH_PREFIX)
                && url.getPath().toLowerCase(Locale.ROOT).endsWith(".apk");
        } catch (Exception e) {
            return false;
        }
    }

    /** GitHub release downloads redirect to its asset CDN; nothing else is followed. */
    private HttpURLConnection openFollowingRedirects(String initialUrl) throws Exception {
        String current = initialUrl;
        for (int hop = 0; hop < MAX_REDIRECTS; hop++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", "Cinephile-Android-Updater");
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            int status = conn.getResponseCode();
            if (status < 300 || status >= 400) return conn;

            String location = conn.getHeaderField("Location");
            conn.disconnect();
            if (location == null || location.isEmpty()) throw new Exception("Redirect without a location");
            URL next = new URL(new URL(current), location);
            String host = next.getHost() == null ? "" : next.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(next.getProtocol())
                || !(host.equals("github.com") || host.endsWith(".githubusercontent.com"))) {
                throw new Exception("Update redirected to an untrusted location");
            }
            current = next.toExternalForm();
        }
        throw new Exception("Too many redirects");
    }

    @SuppressWarnings("deprecation")
    private void verifyApk(File apk) throws Exception {
        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        boolean modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P;
        int flags = modern ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (archive == null) throw new Exception("Downloaded file is not a valid APK");
        if (!context.getPackageName().equals(archive.packageName)) {
            throw new Exception("Downloaded APK is for a different app");
        }
        PackageInfo installed = pm.getPackageInfo(context.getPackageName(), flags);
        Signature[] a = signaturesOf(archive, modern);
        Signature[] b = signaturesOf(installed, modern);
        if (a == null || b == null || a.length == 0 || !Arrays.equals(a, b)) {
            throw new Exception("Update is signed with a different key than the installed app. Uninstall this version and install the update manually.");
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signaturesOf(PackageInfo info, boolean modern) {
        if (!modern) return info.signatures;
        SigningInfo si = info.signingInfo;
        if (si == null) return null;
        return si.hasMultipleSigners() ? si.getApkContentsSigners() : si.getSigningCertificateHistory();
    }

    private void launchInstaller(File apk) {
        Context context = getContext();
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }

    private File getUpdateApkFile() {
        Context context = getContext();
        File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = new File(context.getCacheDir(), "updates");
        return new File(dir, UPDATE_FILE_NAME);
    }

    private boolean canInstallUnknownApps() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private static String normalizeSha256(String raw) {
        if (raw == null) return null;
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if (v.startsWith("sha256:")) v = v.substring(7);
        return v.matches("[0-9a-f]{64}") ? v : null;
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
