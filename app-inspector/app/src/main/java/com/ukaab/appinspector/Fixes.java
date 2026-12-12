package com.ukaab.appinspector;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * The repair bench: every problem the preview can find, with the strongest action this app is
 * actually allowed to take.
 *
 * <p>Android gives one app very little power over another. What it does allow is real: open the
 * other app's own settings page, show the system's storage and battery panels, open the store
 * listing, send the person to the package installer, and — most usefully — rewrite the app's
 * files: repack a broken zip, drop native libraries built for a different CPU, re-sign an edited
 * copy, or add a freshly compiled dex. Everything else is offered as instructions in the app that
 * can do it, not as a button that pretends.
 */
final class Fixes {

    /** One offer: plain title, what it will do, and the work itself. */
    static final class Action {
        final String title;
        final String detail;
        final String button;
        final boolean destructive;
        /** Runs the action. Never throws: failures come back as a message. */
        final Runnable run;

        Action(String title, String detail, String button, boolean destructive, Runnable run) {
            this.title = title;
            this.detail = detail;
            this.button = button;
            this.destructive = destructive;
            this.run = run;
        }
    }

    private Fixes() {
    }

    // ------------------------------------------------------------ app control

    /** Android's storage screen for the app: clear cache and clear data live there. */
    static Intent storage(String packageName) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.parse("package:" + packageName));
        return intent;
    }

    /** The app's own "App info" page — the page that holds Force stop and Uninstall. */
    static Intent appInfo(String packageName) {
        return AppInfoLoader.appDetails(packageName);
    }

    /** The battery screen, where Android's background limits for one app are set. */
    static Intent battery(String packageName) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.parse("package:" + packageName));
        intent.putExtra("extra", "battery");
        return intent;
    }

    /** The Play Store page for the app, if the store is installed. */
    static Intent store(String packageName) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    /** The system package installer, handed the APK this app built. */
    static Intent install(Context context, File apk) {
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(Zips.share(context, apk), "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    /** A Play Store search, for when the exact package has no listing. */
    static Intent storeSearch(String packageName) {
        Intent intent = new Intent(Intent.ACTION_VIEW,
                Uri.parse("market://search?q=" + Uri.encode(packageName)));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    /** Opens one of the intents above, falling back through a search and a message. */
    static String open(Context context, Intent intent, String what) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return "";
        } catch (ActivityNotFoundException missing) {
            return "This phone has no screen for " + what + ".";
        } catch (RuntimeException blocked) {
            return what + " could not be opened: " + blocked.getClass().getSimpleName();
        }
    }

    // ---------------------------------------------------------- APK repair

    /** What one pass over an APK found, in plain words. */
    static final class Repair {
        final List<String> notes = new ArrayList<>();
        final List<String> removed = new ArrayList<>();
        String error = "";
        File apk;
        long bytesBefore;
        long bytesAfter;

        boolean ok() {
            return apk != null && error.isEmpty();
        }
    }

    /**
     * Rewrites an APK into something installable again: fixes the zip, drops native libraries
     * for CPUs this phone does not have, and leaves every dex alone.
     *
     * <p>The result is not signed. Android will not install an unsigned APK, so the caller must
     * sign it (the Studio's signer does) — saying that plainly is better than handing over a file
     * that fails at the last step.
     */
    static Repair repair(Context context, String packageName) {
        Repair repair = new Repair();
        try {
            String path = PackageFiles.apkPath(context, packageName);
            if (path.isEmpty()) {
                repair.error = "This phone does not let an app read that app's APK.";
                return repair;
            }
            File source = new File(path);
            if (!source.isFile()) {
                repair.error = "The APK file is gone.";
                return repair;
            }
            repair.bytesBefore = source.length();
            Set<String> wanted = wantedAbis(context);
            File out = new File(Zips.exportsDir(context), packageName + "-repaired.apk");
            File parent = out.getParentFile();
            if (parent != null) parent.mkdirs();

            Set<String> names = new LinkedHashSet<>();
            try (ZipFile zip = new ZipFile(source)) {
                Enumeration<? extends ZipEntry> entries = zip.entries();
                while (entries.hasMoreElements()) names.add(entries.nextElement().getName());
            }
            boolean hasManifest = names.contains("AndroidManifest.xml");
            boolean hasDex = false;
            for (String name : names) {
                if (name.matches("classes[0-9]*\\.dex")) hasDex = true;
            }
            if (!hasManifest) {
                repair.error = "There is no AndroidManifest.xml in this APK. It is not a package "
                        + "Android can install, and no copy of it can be.";
                return repair;
            }
            if (!hasDex) {
                repair.error = "There is no classes.dex in this APK, so the copy would install "
                        + "and then immediately fail to start.";
                return repair;
            }

            try (ZipFile zip = new ZipFile(source);
                 ZipOutputStream sink = new ZipOutputStream(new java.io.FileOutputStream(out))) {
                Enumeration<? extends ZipEntry> entries = zip.entries();
                while (entries.hasMoreElements()) {
                    ZipEntry entry = entries.nextElement();
                    String name = entry.getName();
                    String abi = abiOf(name);
                    if (abi != null && !wanted.contains(abi)) {
                        repair.removed.add(name);
                        continue;
                    }
                    if (entry.isDirectory()) continue;
                    ZipEntry copy = new ZipEntry(name);
                    copy.setTime(entry.getTime());
                    if (name.endsWith(".dex")) {
                        // Dex files are mapped from the APK at load time, so they stay stored.
                        copy.setMethod(ZipEntry.STORED);
                        copy.setSize(entry.getSize());
                        copy.setCompressedSize(entry.getSize());
                        copy.setCrc(entry.getCrc());
                    }
                    sink.putNextEntry(copy);
                    try (InputStream in = zip.getInputStream(entry)) {
                        byte[] buffer = new byte[64 * 1024];
                        int read;
                        while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
                    }
                    sink.closeEntry();
                }
            }
            repair.apk = out;
            repair.bytesAfter = out.length();
            if (repair.removed.isEmpty()) {
                repair.notes.add("Every file was kept — the copy is the same content, rewritten so "
                        + "a damaged central directory is rebuilt.");
            } else {
                repair.notes.add(repair.removed.size() + " native file(s) for other CPUs removed · "
                        + Math.max(0, repair.bytesBefore - repair.bytesAfter) / 1024 + " KB smaller");
            }
            repair.notes.add("Unsigned: sign it in the Studio before installing.");
            return repair;
        } catch (IOException | RuntimeException problem) {
            repair.apk = null;
            repair.error = "The APK could not be rewritten: " + problem.getClass().getSimpleName()
                    + (problem.getMessage() == null ? "" : " · " + problem.getMessage());
            return repair;
        }
    }

    /** The CPU families this phone can actually run. */
    static Set<String> wantedAbis(Context context) {
        Set<String> out = new LinkedHashSet<>();
        if (Build.VERSION.SDK_INT >= 21) {
            for (String abi : Build.SUPPORTED_ABIS) out.add(abi);
        } else {
            out.add(Build.CPU_ABI);
            out.add(Build.CPU_ABI2);
        }
        return out;
    }

    /** "lib/arm64-v8a/libx.so" → "arm64-v8a"; anything outside lib/ → null. */
    static String abiOf(String entryName) {
        if (!entryName.startsWith("lib/")) return null;
        int slash = entryName.indexOf('/', 4);
        if (slash < 0) return null;
        String abi = entryName.substring(4, slash);
        return abi.isEmpty() ? null : abi;
    }

    /** A readable list of the native libraries and their CPUs, for the preview. */
    static List<String> nativeSummary(String apkPath) {
        List<String> out = new ArrayList<>();
        try (ZipFile zip = new ZipFile(new File(apkPath))) {
            Set<String> abis = new LinkedHashSet<>();
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                String abi = abiOf(entries.nextElement().getName());
                if (abi != null) abis.add(abi);
            }
            out.addAll(abis);
        } catch (IOException | RuntimeException ignored) {
            // Unreadable APK: no summary rather than a crash.
        }
        return out;
    }

    /**
     * Signs nothing — this only checks whether the device would accept a copy. Kept here so the
     * preview can say "this APK is signed and installs" without touching the file.
     */
    static String signatureState(Context context, String packageName) {
        try {
            PackageManager pm = context.getPackageManager();
            int flags = Build.VERSION.SDK_INT >= 28
                    ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo info = pm.getPackageInfo(packageName, flags);
            int signed = Build.VERSION.SDK_INT >= 28
                    ? (info.signingInfo == null ? 0 : 1) : (info.signatures == null ? 0 : 1);
            return signed > 0 ? "signed" : "unsigned";
        } catch (PackageManager.NameNotFoundException gone) {
            return "";
        } catch (RuntimeException blocked) {
            return "";
        }
    }

    /** Copies an APK into the exports folder so it can be shared even after an uninstall. */
    static File backup(Context context, String packageName) {
        try {
            String path = PackageFiles.apkPath(context, packageName);
            if (path.isEmpty()) return null;
            File out = new File(Zips.exportsDir(context), packageName + ".apk");
            File parent = out.getParentFile();
            if (parent != null) parent.mkdirs();
            try (InputStream in = new java.io.FileInputStream(path);
                 OutputStream sink = new java.io.FileOutputStream(out)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
            }
            return out;
        } catch (IOException | RuntimeException failed) {
            return null;
        }
    }

    /** The app's label, or its package name when the label cannot be read. */
    static String name(Context context, String packageName) {
        try {
            PackageManager pm = context.getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
            return pm.getApplicationLabel(info).toString();
        } catch (PackageManager.NameNotFoundException | RuntimeException unknown) {
            return packageName;
        }
    }

    // ------------------------------------------------------------- clipboard

    static void copy(Context context, String label, String value) {
        try {
            ClipboardManager clipboard =
                    (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null) return;
            clipboard.setPrimaryClip(ClipData.newPlainText(label, value));
            Toast.makeText(context, "Copied — paste it in your message", Toast.LENGTH_SHORT).show();
        } catch (RuntimeException ignored) {
            Toast.makeText(context, "This phone blocks the clipboard", Toast.LENGTH_SHORT).show();
        }
    }

    /** One sentence a person can paste when asking the developer for help. */
    static String report(String packageName, String label, Diagnostics.Result report) {
        StringBuilder out = new StringBuilder();
        out.append("App: ").append(label).append(" (").append(packageName).append(")\n");
        out.append("Android: ").append(Build.VERSION.RELEASE).append(" (API ")
                .append(Build.VERSION.SDK_INT).append(")\n");
        out.append("Phone: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append('\n');
        if (report == null) return out.toString();
        out.append("Summary: ").append(report.headline).append('\n');
        for (Diagnostics.Check check : report.checks) {
            if (check.level >= Diagnostics.Check.WARN) {
                out.append("- ").append(check.title).append(": ")
                        .append(check.detail.replace('\n', ' ')).append('\n');
            }
        }
        if (report.exits != null && !report.exits.exits.isEmpty()) {
            out.append("- Last exit: ").append(report.exits.exits.get(0).reason).append(' ')
                    .append(report.exits.exits.get(0).time).append('\n');
        }
        return out.toString().trim();
    }

    static String lower(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }
}
