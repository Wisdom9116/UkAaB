package com.ukaab.appinspector;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.PermissionInfo;
import android.content.pm.Signature;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import java.io.ByteArrayInputStream;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Reads everything this app shows from the system, without extra permissions. */
final class AppInfoLoader {
    /**
     * The list screen only needs labels, sizes and dates. Asking for
     * permissions and signing certificates up front means hashing every
     * certificate on the phone before the first row can be drawn, which is what
     * made startup slow; those two are loaded for one app when it is opened.
     */
    private static final int LIST_FLAGS = 0;
    private static final int FLAGS =
            PackageManager.GET_PERMISSIONS | PackageManager.GET_SIGNING_CERTIFICATES;

    static final class Item {
        long bytes;
        String packageName = "";
        String label = "";
        String version = "—";
        long versionCode;
        int targetSdk;
        int minSdk;
        long installed;
        long updated;
        boolean system;
        boolean enabled;
        Drawable icon;
        /** Set while an icon is being decoded, so a scrolling list asks once. */
        boolean iconLoading;
        List<String> permissions = Collections.emptyList();
        List<String> certs = Collections.emptyList();
        /** Never null: "" means the system did not say. */
        String installer = "";
    }

    private AppInfoLoader() {
    }

    /**
     * Everything the list needs, and nothing it does not: no icons, no
     * certificates, no permission labels, no installer lookups. Icons are drawn
     * lazily by the list adapter, so the first screen appears as soon as the
     * package manager has been asked once.
     */
    static List<Item> loadAll(Context context) {
        PackageManager pm = context.getPackageManager();
        List<Item> items = new ArrayList<>();
        String self = context.getPackageName();
        for (PackageInfo info : pm.getInstalledPackages(LIST_FLAGS)) {
            Item item = quick(pm, info, self);
            if (item != null) items.add(item);
        }
        // The list stays alphabetical so people can find an app by name.
        items.sort((a, b) -> a.label.compareToIgnoreCase(b.label));
        return items;
    }

    private static Item quick(PackageManager pm, PackageInfo info, String self) {
        ApplicationInfo app = info.applicationInfo;
        if (app == null || info.packageName.equals(self)) return null;
        Item item = new Item();
        item.packageName = info.packageName;
        // The label is needed to draw a row; the icon is not (see Rows.getView).
        try {
            item.label = name(pm, app);
        } catch (RuntimeException missing) {
            item.label = info.packageName;
        }
        item.version = info.versionName == null ? "—" : info.versionName;
        item.versionCode = version(info);
        item.targetSdk = app.targetSdkVersion;
        item.minSdk = app.minSdkVersion;
        item.installed = info.firstInstallTime;
        item.updated = info.lastUpdateTime;
        item.system = (app.flags & (ApplicationInfo.FLAG_SYSTEM
                | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0;
        item.enabled = app.enabled;
        item.bytes = fileSize(app);
        return item;
    }

    /** One app, in full: label, icon, certificates, permissions, installer. */
    static Item loadOne(Context context, String packageName) {
        PackageManager pm = context.getPackageManager();
        try {
            PackageInfo info = pm.getPackageInfo(packageName, FLAGS);
            return convert(context, pm, info);
        } catch (PackageManager.NameNotFoundException missing) {
            return null;
        }
    }

    static Drawable icon(Context context, String packageName) {
        try {
            return context.getPackageManager().getApplicationIcon(packageName);
        } catch (PackageManager.NameNotFoundException | RuntimeException missing) {
            return null;
        }
    }

    private static Item convert(Context context, PackageManager pm, PackageInfo info) {
        ApplicationInfo app = info.applicationInfo;
        if (app == null || info.packageName.equals(context.getPackageName())) return null;
        boolean system = (app.flags & ApplicationInfo.FLAG_SYSTEM) != 0 ||
                (app.flags & ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0;
        Item item = new Item();
        item.packageName = info.packageName;
        item.label = name(pm, app);
        item.version = info.versionName == null ? "—" : info.versionName;
        item.versionCode = version(info);
        item.targetSdk = app.targetSdkVersion;
        item.minSdk = app.minSdkVersion;
        item.installed = info.firstInstallTime;
        item.updated = info.lastUpdateTime;
        item.system = system;
        item.enabled = app.enabled;
        item.icon = app.loadIcon(pm);
        item.bytes = fileSize(app);
        item.certs = fingerprints(info);
        item.permissions = permissions(pm, info);
        item.installer = installer(context, pm, info.packageName);
        return item;
    }

    static String name(PackageManager pm, ApplicationInfo app) {
        String label = pm.getApplicationLabel(app).toString().trim();
        return label.isEmpty() ? app.packageName : label;
    }

    @SuppressWarnings("deprecation")
    private static long version(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private static long fileSize(ApplicationInfo app) {
        try {
            long total = 0;
            if (app.sourceDir != null) total += new java.io.File(app.sourceDir).length();
            if (app.splitSourceDirs != null) {
                for (String split : app.splitSourceDirs) {
                    if (split != null && !split.equals(app.sourceDir)) {
                        total += new java.io.File(split).length();
                    }
                }
            }
            return total;
        } catch (RuntimeException ignored) {
            return 0;
        }
    }

    static List<String> permissions(PackageManager pm, PackageInfo info) {
        List<String> result = new ArrayList<>();
        if (info.requestedPermissions == null) return result;
        for (String permission : info.requestedPermissions) {
            try {
                PermissionInfo details = pm.getPermissionInfo(permission, 0);
                CharSequence label = details.loadLabel(pm);
                if (label != null && label.length() > 0) permission = label + " (" + permission + ")";
            } catch (PackageManager.NameNotFoundException | RuntimeException ignored) {
                // A permission from a package that is gone: the raw name is fine.
            }
            result.add(permission);
        }
        Collections.sort(result, String.CASE_INSENSITIVE_ORDER);
        return result;
    }

    /** SHA-256 of each signing certificate, plus a human-readable digest. */
    @SuppressWarnings("deprecation")
    static List<String> fingerprints(PackageInfo info) {
        List<String> result = new ArrayList<>();
        Signature[] signatures;
        if (Build.VERSION.SDK_INT >= 28) {
            if (info.signingInfo == null) return result;
            signatures = info.signingInfo.hasMultipleSigners()
                    ? info.signingInfo.getApkContentsSigners()
                    : info.signingInfo.getSigningCertificateHistory();
        } else {
            signatures = info.signatures;
        }
        if (signatures == null) return result;
        for (Signature signature : signatures) {
            try {
                X509Certificate cert = (X509Certificate) CertificateFactory.getInstance("X.509")
                        .generateCertificate(new ByteArrayInputStream(signature.toByteArray()));
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(signature.toByteArray());
                result.add(label(digest) + ":" + hex(digest));
            } catch (Exception ignored) {
                // Keep going: one unreadable certificate should not hide the rest.
            }
        }
        return result;
    }

    /** Play Store's style label for a SHA-256 digest: comma-separated groups. */
    private static String label(byte[] digest) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < digest.length; i++) {
            if (i % 4 == 0 && i > 0) out.append(':');
            out.append(String.format(Locale.US, "%02X", digest[i]));
        }
        return out.toString();
    }

    static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) out.append(String.format(Locale.US, "%02x", b));
        return out.toString();
    }

    private static String installer(Context context, PackageManager pm, String pkg) {
        try {
            String source = pm.getInstallSourceInfo(pkg).getInstallingPackageName();
            if (source != null) return source;
        } catch (PackageManager.NameNotFoundException | RuntimeException ignored) {
            // Fall back to the intent used to open it, or nothing at all.
        }
        try {
            String source = context.getPackageManager().getInstallerPackageName(pkg);
            return source == null ? "" : source;
        } catch (RuntimeException ignored) {
            return "";
        }
    }

    static String date(long millis) {
        if (millis <= 0) return "—";
        return DateFormat.getDateInstance(DateFormat.MEDIUM).format(new Date(millis));
    }

    static String size(long bytes) {
        if (bytes <= 0) return "—";
        String[] units = {"B", "KB", "MB", "GB"};
        double value = bytes;
        int unit = 0;
        while (value >= 1024 && unit < units.length - 1) {
            value /= 1024;
            unit++;
        }
        return (value >= 100 || unit == 0)
                ? String.format(Locale.US, "%.0f %s", value, units[unit])
                : String.format(Locale.US, "%.1f %s", value, units[unit]);
    }

    static Intent appDetails(String packageName) {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + packageName));
    }
}
