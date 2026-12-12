package com.ukaab.appinspector;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * The installer: takes any APK the person picks, checks it, copies it somewhere Android's own
 * package installer can read, and hands it over.
 *
 * <p>Two rules shape this. Android installs apps through its own installer and its own
 * permission screen — an app cannot install silently, and pretending otherwise would be a lie.
 * And a file is checked before it reaches that screen, because the installer is the last place
 * a bad build should be discovered: it is where "install" turns into "this app has been
 * replaced".
 */
final class Installer {

    private Installer() {
    }

    /** Everything worth knowing about a picked APK before it is installed. */
    static final class Plan {
        String name = "";
        long bytes;
        String packageName = "";
        String versionName = "—";
        long versionCode;
        int minSdk = -1;
        int targetSdk = -1;
        boolean hasManifest;
        boolean hasDex;
        int dexCount;
        List<String> abis = new ArrayList<>();
        String signer = "";
        String signerKey = "";
        boolean signed;
        boolean v2Signed;

        /** The installed copy, or null when the package is not on this phone. */
        String installedVersion = "";
        long installedVersionCode;
        boolean installed;
        boolean sameSigner;
        boolean debugBuild;
        String error = "";

        /** The one line that decides whether tapping Install is a good idea. */
        String verdict() {
            if (!error.isEmpty()) return error;
            if (!hasManifest) {
                return "This file has no AndroidManifest.xml, so it is not an app. Android will "
                        + "refuse it.";
            }
            if (!hasDex) {
                return "This app has no classes.dex. It can install and then fail to start.";
            }
            int sdk = android.os.Build.VERSION.SDK_INT;
            if (minSdk > sdk) {
                return "Needs " + Sdk.at(minSdk) + " (API " + minSdk + "); this phone runs "
                        + Sdk.at(sdk) + ". Android will refuse to install it.";
            }
            if (!signed) {
                return "Unsigned. Android will not install an unsigned APK — it needs signing "
                        + "with the developer's key again.";
            }
            if (installed && !sameSigner) {
                return "A different copy of " + packageName + " is installed, signed with another "
                        + "key. Android will refuse this as an update, and it cannot replace the "
                        + "installed app — uninstall first, which erases that app's data.";
            }
            if (installed && versionCode < installedVersionCode) {
                return "This is an older build (" + versionCode + ") than the installed one ("
                        + installedVersionCode + "). Android may refuse it as a downgrade.";
            }
            if (phoneCannotRunAbis()) {
                return "The native code here is built for " + join(abis) + "; this phone is "
                        + (android.os.Build.SUPPORTED_ABIS.length > 0
                        ? android.os.Build.SUPPORTED_ABIS[0] : "unknown")
                        + ". It may install and then close immediately.";
            }
            if (installed && sameSigner) {
                return "A signed update to the copy already on this phone. Installing keeps its "
                        + "data.";
            }
            return signed ? "A signed APK that this phone can run." : "Ready.";
        }

        boolean phoneCannotRunAbis() {
            if (abis.isEmpty()) return false;
            java.util.Set<String> wanted = new java.util.LinkedHashSet<>();
            if (android.os.Build.VERSION.SDK_INT >= 21) {
                for (String abi : android.os.Build.SUPPORTED_ABIS) wanted.add(abi);
            } else {
                wanted.add(android.os.Build.CPU_ABI);
                wanted.add(android.os.Build.CPU_ABI2);
            }
            for (String abi : abis) {
                if (wanted.contains(abi)) return false;
                if (abi.startsWith("armeabi") && wanted.contains("armeabi-v7a")) return false;
            }
            return true;
        }

        String summary() {
            StringBuilder out = new StringBuilder();
            out.append(packageName).append(' ').append(versionName)
                    .append(" (").append(versionCode).append(")\n");
            out.append(AppInfoLoader.size(bytes)).append(" · ")
                    .append(dexCount).append(" dex");
            if (!abis.isEmpty()) out.append(" · ").append(join(abis));
            out.append('\n');
            out.append(verdict());
            return out.toString();
        }

        static String join(List<String> values) {
            StringBuilder out = new StringBuilder();
            for (String value : values) {
                if (out.length() > 0) out.append(", ");
                out.append(value);
            }
            return out.toString();
        }
    }

    /**
     * Reads a picked file. Never throws: a file that cannot be read comes back with
     * {@link Build#error} set and a sentence explaining why.
     */
    static Plan inspect(Context context, Uri uri) {
        Plan build = new Plan();
        try {
            build.name = displayName(context, uri);
            File copy = stage(context, uri);
            if (copy == null) {
                build.error = "This file could not be copied out of the app that shared it.";
                return build;
            }
            build.bytes = copy.length();
            if (!build.name.toLowerCase(Locale.ROOT).endsWith(".apk")
                    && !build.name.toLowerCase(Locale.ROOT).endsWith(".apks")
                    && !build.name.toLowerCase(Locale.ROOT).endsWith(".xapk")) {
                build.name = build.name.isEmpty() ? "picked file" : build.name;
            }
            if (build.name.toLowerCase(Locale.ROOT).endsWith(".apks")
                    || build.name.toLowerCase(Locale.ROOT).endsWith(".xapk")) {
                build.error = "This is a bundle of split APKs, not a single APK. Android installs "
                        + "those through its own split installer; export a single APK instead.";
                return build;
            }

            // Structure: a manifest, at least one dex, and which CPUs the native code targets.
            try (ZipFile zip = new ZipFile(copy)) {
                java.util.Enumeration<? extends ZipEntry> entries = zip.entries();
                while (entries.hasMoreElements()) {
                    ZipEntry entry = entries.nextElement();
                    if (entry.isDirectory()) continue;
                    String name = entry.getName();
                    if (name.equals("AndroidManifest.xml")) build.hasManifest = true;
                    if (name.matches("classes[0-9]*\\.dex")) {
                        build.hasDex = true;
                        build.dexCount++;
                    }
                    String abi = Fixes.abiOf(name);
                    if (abi != null && !build.abis.contains(abi)) build.abis.add(abi);
                }
            } catch (IOException notZip) {
                build.error = "This file is not a readable APK (its zip is damaged).";
                return build;
            }

            // The package itself, read through Android's own parser rather than a hand-rolled one.
            PackageManager pm = context.getPackageManager();
            PackageInfo info = pm.getPackageArchiveInfo(copy.getAbsolutePath(), 0);
            if (info != null) {
                build.packageName = info.packageName == null ? "" : info.packageName;
                build.versionName = info.versionName == null ? "—" : info.versionName;
                build.versionCode = versionCode(info);
                if (Build.VERSION.SDK_INT >= 24) {
                    build.minSdk = info.applicationInfo == null ? -1 : info.applicationInfo.minSdkVersion;
                }
                if (info.applicationInfo != null) {
                    build.targetSdk = info.applicationInfo.targetSdkVersion;
                    build.debugBuild = (info.applicationInfo.flags
                            & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
                }
            }

            // Signer: the digest of the signing certificate, and whether it matches the
            // installed app's — that is what decides "update" versus "another app entirely".
            Signature[] signatures = signatures(info);
            if (signatures != null && signatures.length > 0) {
                build.signed = true;
                build.signerKey = sha256(signatures[0].toByteArray());
                build.signer = build.signerKey;
                if (signatures.length > 1) build.v2Signed = true;
            }

            if (!build.packageName.isEmpty()) {
                try {
                    PackageInfo installed = pm.getPackageInfo(build.packageName, 0);
                    build.installed = true;
                    build.installedVersion = installed.versionName == null ? "—"
                            : installed.versionName;
                    build.installedVersionCode = versionCode(installed);
                    Signature[] there = signatures(installed);
                    if (there != null && there.length > 0 && build.signed) {
                        build.sameSigner = sha256(there[0].toByteArray()).equals(build.signerKey);
                    }
                } catch (PackageManager.NameNotFoundException notInstalled) {
                    build.installed = false;
                }
            }
            staged = copy;
            return build;
        } catch (Throwable unexpected) {
            build.error = "This file could not be read: " + unexpected.getClass().getSimpleName()
                    + (unexpected.getMessage() == null ? "" : " · " + unexpected.getMessage());
            return build;
        }
    }

    /**
     * The most recent inspection, so the install step does not copy the file twice. It lives in
     * the app's cache, which is the only place {@link ExportsProvider} will serve from.
     */
    private static volatile File staged;

    static File stagedCopy() {
        return staged;
    }

    /** Copies the picked file into the cache under a safe name, so it can be read again. */
    private static File stage(Context context, Uri uri) {
        try {
            File dir = new File(context.getCacheDir(), "installer");
            if (!dir.exists() && !dir.mkdirs()) return null;
            File out = new File(dir, "picked.apk");
            try (InputStream in = context.getContentResolver().openInputStream(uri)) {
                if (in == null) return null;
                try (FileOutputStream sink = new FileOutputStream(out)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
                }
            }
            return out;
        } catch (IOException | SecurityException blocked) {
            return null;
        }
    }

    /** Hands the checked copy to Android's package installer. */
    static Intent launch(Context context, File apk) {
        // Serving it from our own provider avoids the "this app cannot share files" failure that
        // a file:// path causes on Android 7 and newer.
        Uri uri = Zips.install(context, apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    /** The file picker, limited to the APK type where the phone honours it. */
    static Intent pick() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                "application/vnd.android.package-archive", "application/octet-stream",
                "application/zip", "*/*"});
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return intent;
    }

    private static long versionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) return info.getLongVersionCode();
        return info.versionCode;
    }

    private static Signature[] signatures(PackageInfo info) {
        if (info == null) return null;
        try {
            if (Build.VERSION.SDK_INT >= 28) {
                if (info.signingInfo == null) return null;
                return info.signingInfo.hasMultipleSigners()
                        ? info.signingInfo.getApkContentsSigners()
                        : info.signingInfo.getSigningCertificateHistory();
            }
            return info.signatures;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static String sha256(byte[] data) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(data);
            StringBuilder out = new StringBuilder(hash.length * 2);
            for (byte b : hash) out.append(String.format(Locale.US, "%02X", b));
            return out.toString();
        } catch (Exception impossible) {
            return "";
        }
    }

    private static String displayName(Context context, Uri uri) {
        try (Cursor cursor = context.getContentResolver()
                .query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (RuntimeException ignored) {
            // Falls back to the last path segment below.
        }
        String last = uri.getLastPathSegment();
        return last == null ? "picked file" : last;
    }
}
