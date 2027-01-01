package com.cinephile.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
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
 *
 * Android 12 and newer let an app update itself without asking, once it may install apps at all.
 * Installing closes the app, so that waits until it is in the background and no video is open.
 * Wherever this isn't possible the page offers the update instead.
 */
@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {

    private static final String TAG = "OtaUpdater";
    private static final String UPDATE_FILE_NAME = "Cinephile-update.apk";
    private static final String RELEASE_PATH_PREFIX = "/chimt4chi/cinephile/releases/download/";
    private static final int MAX_REDIRECTS = 7;
    private static final String SILENT_ACTION = "com.cinephile.app.SILENT_UPDATE";
    private static final String PREFS = "ota";
    private static final String REFUSED = "silent_refused";
    // Someone who only glanced at another app is back by then
    private static final long INSTALL_AFTER_MS = 5000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable installWhenAway = this::installSilently;
    // Address of the verified update that is to be installed in the background, or null
    private volatile String silentUrl = null;
    private BroadcastReceiver silentResult = null;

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
        silentUrl = null;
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

        silentUrl = null;
        executor.execute(() -> {
            try {
                launchInstaller(download(downloadUrl, expectedSha256));
                call.resolve();
            } catch (InterruptedException e) {
                JSObject c = new JSObject();
                c.put("status", "cancelled");
                notifyListeners("downloadProgress", c);
                call.reject("Download cancelled");
            } catch (Exception e) {
                Logger.error(TAG, "Update download failed", e);
                JSObject err = new JSObject();
                err.put("status", "error");
                err.put("error", e.getMessage());
                notifyListeners("downloadProgress", err);
                call.reject("Update failed: " + e.getMessage());
            } finally {
                downloading.set(false);
            }
        });
    }

    /**
     * Downloads the update so it can be installed once the app is in the background.
     * Resolves { ready: false } when this device has to ask the person first.
     */
    @PluginMethod
    public void prepareSilentUpdate(PluginCall call) {
        final String url = call.getString("url");
        final String sha256 = normalizeSha256(call.getString("sha256"));
        JSObject no = new JSObject();
        no.put("ready", false);
        if (!isOfficialReleaseUrl(url) || sha256 == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S
            || !canInstallUnknownApps() || url.equals(prefs().getString(REFUSED, null))
            || !downloading.compareAndSet(false, true)) {
            call.resolve(no);
            return;
        }
        cancelled.set(false);
        executor.execute(() -> {
            try {
                File apk = getUpdateApkFile();
                if (apk.exists() && sha256.equals(sha256Of(apk))) verifyApk(apk);
                else download(url, sha256);
                silentUrl = url;
                JSObject yes = new JSObject();
                yes.put("ready", true);
                call.resolve(yes);
            } catch (Exception e) {
                Logger.error(TAG, "Background download failed", e);
                call.resolve(no);
            } finally {
                downloading.set(false);
            }
        });
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        if (silentUrl != null) handler.postDelayed(installWhenAway, INSTALL_AFTER_MS);
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        handler.removeCallbacks(installWhenAway);
    }

    @Override
    protected void handleOnDestroy() {
        handler.removeCallbacks(installWhenAway);
        if (silentResult != null) getContext().unregisterReceiver(silentResult);
        silentResult = null;
        super.handleOnDestroy();
    }

    private void installSilently() {
        final String url = silentUrl;
        if (url == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        // The screen is kept on for as long as a video is open: that person comes back to it
        int flags = getActivity().getWindow().getAttributes().flags;
        if ((flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0) return;
        silentUrl = null;
        listenForRefusal(url);
        executor.execute(() -> {
            try {
                File apk = getUpdateApkFile();
                verifyApk(apk);
                commitSilently(apk);
            } catch (Exception e) {
                Logger.error(TAG, "Background install failed", e);
                refuseSilent(url);
            }
        });
    }

    /** Hands the APK to Android. When it is installed, Android closes this process. */
    @RequiresApi(Build.VERSION_CODES.S)
    private void commitSilently(File apk) throws Exception {
        Context context = getContext();
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        params.setSize(apk.length());
        params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("base.apk", 0, apk.length())) {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                session.fsync(out);
            }
            Intent result = new Intent(SILENT_ACTION).setPackage(context.getPackageName());
            // Mutable: the system adds the outcome to it
            session.commit(PendingIntent.getBroadcast(context, id, result,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
        } catch (Exception e) {
            installer.abandonSession(id);
            throw e;
        }
    }

    /** Only heard when it did not work: Android wants to ask first, or refused the update. */
    private void listenForRefusal(String url) {
        if (silentResult != null) getContext().unregisterReceiver(silentResult);
        silentResult = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (status == PackageInstaller.STATUS_SUCCESS) return;
                Logger.warn(TAG, "Background install refused: " + status + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
                refuseSilent(url);
                if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) return;
                try {
                    context.getPackageManager().getPackageInstaller().abandonSession(intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
                } catch (Exception e) {
                    Logger.error(TAG, "Session already gone", e);
                }
            }
        };
        ContextCompat.registerReceiver(getContext(), silentResult, new IntentFilter(SILENT_ACTION), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    /** From now on this update is offered in the app instead. */
    private void refuseSilent(String url) {
        prefs().edit().putString(REFUSED, url).apply();
    }

    private android.content.SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String sha256Of(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[65536];
            int read;
            while ((read = in.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        return toHex(digest.digest());
    }

    /** Downloads the APK, checks it and returns it; reports progress to the page. */
    private File download(String downloadUrl, String expectedSha256) throws Exception {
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

            return apk;
        } finally {
            temp.delete();
            if (connection != null) connection.disconnect();
        }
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
