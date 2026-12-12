package com.ukaab.appinspector;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.text.TextUtils;

import java.util.ArrayList;
import java.util.List;

/**
 * Reads the manifest, signature and permissions of an .apk the user shared with
 * the app, and compares it with the installed copy. This is the check that
 * exposes re-signed or repackaged builds.
 */
final class ApkFile {
    private ApkFile() {
    }

    static final class Result {
        String name = "";
        String packageName = "";
        String versionName = "—";
        long versionCode;
        int targetSdk;
        int minSdk;
        long bytes;
        String installer = "";
        List<String> permissions = new ArrayList<>();
        List<String> certs = new ArrayList<>();
        String installedPackage;
        String installedVersion = "";
        boolean sameSignature;
        String signature;

        String summary() {
            StringBuilder out = new StringBuilder();
            out.append("APK check · ").append(name).append('\n');
            out.append("Package: ").append(packageName).append('\n');
            out.append("Version: ").append(versionName).append(" (").append(versionCode).append(")\n");
            out.append("Size: ").append(AppInfoLoader.size(bytes)).append('\n');
            out.append("Target: ").append(Report.sdk(targetSdk)).append('\n');
            out.append("SHA-256: ").append(signature).append('\n');
            if (installedPackage != null) {
                out.append("Installed: ").append(installedVersion)
                        .append(sameSignature ? " (same signature)" : " (signature differs!)")
                        .append('\n');
            }
            out.append("Permissions: ").append(permissions.size()).append('\n');
            return out.toString();
        }
    }

    /** Returns null when the URI cannot be read as an APK. */
    @SuppressWarnings("deprecation")
    static Result read(Context context, Uri uri) {
        PackageManager pm = context.getPackageManager();
        int flags = PackageManager.GET_PERMISSIONS | PackageManager.GET_SIGNING_CERTIFICATES;
        PackageInfo info = null;
        try {
            info = pm.getPackageArchiveInfo(uri.getPath(), flags);
        } catch (RuntimeException ignored) {
            // Non-file schemes such as a content:// stream are not readable this way.
        }
        if (info == null) return null;

        Result result = new Result();
        result.name = displayName(context, uri);
        result.packageName = info.packageName;
        result.versionName = info.versionName == null ? "—" : info.versionName;
        result.versionCode = android.os.Build.VERSION.SDK_INT >= 28
                ? info.getLongVersionCode() : info.versionCode;
        result.minSdk = info.applicationInfo == null ? 0 : info.applicationInfo.minSdkVersion;
        result.targetSdk = info.applicationInfo == null ? 0 : info.applicationInfo.targetSdkVersion;
        try {
            result.bytes = new java.io.File(uri.getPath()).length();
        } catch (RuntimeException ignored) {
            result.bytes = 0;
        }
        result.installer = info.applicationInfo == null || info.applicationInfo.sourceDir == null
                ? "" : info.applicationInfo.sourceDir;
        result.permissions = AppInfoLoader.permissions(pm, info);
        result.certs = AppInfoLoader.fingerprints(info);
        result.signature = result.certs.isEmpty() ? "unsigned" : result.certs.get(0);

        try {
            PackageInfo installed = pm.getPackageInfo(info.packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES);
            result.installedPackage = installed.packageName;
            result.installedVersion = (installed.versionName == null ? "—" : installed.versionName);
            List<String> device = AppInfoLoader.fingerprints(installed);
            result.sameSignature = !device.isEmpty() && !result.certs.isEmpty() &&
                    device.get(0).equals(result.certs.get(0));
        } catch (PackageManager.NameNotFoundException ignored) {
            // The APK is simply not installed yet.
        }
        return result;
    }

    private static String displayName(Context context, Uri uri) {
        String path = uri.getLastPathSegment();
        if (TextUtils.isEmpty(path)) path = "shared.apk";
        return path.substring(path.lastIndexOf('/') + 1);
    }

}
