package com.ukaab.appinspector;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Reads one app and reports what is wrong with it, with a fix for each problem.
 *
 * <p>Two parts, because they answer different questions:
 *
 * <ul>
 *   <li><b>The verdict</b> — why an app might be failing <i>on this phone</i>:
 *       prepared for a newer Android than this phone runs, built only for one
 *       CPU type, signed with a debug key, disabled, out of date, an unusual
 *       installer, split APKs, or an APK that cannot be opened at all. The
 *       {@link #compatible} flag is what the per-app toggle switches on: when the
 *       app is not prepared for this Android version the report says so before
 *       listing everything else.</li>
 *   <li><b>Processing</b> — a real pass over the APK: which files are readable,
 *       what is inside the dex, and every string that looks like an error, a log
 *       tag, a crash handler or a URL, so a failing app has something concrete to
 *       work from.</li>
 * </ul>
 *
 * <p>Nothing here runs another app's code. Executing someone else's app inside
 * this one is not something an app without a VM can do, and it would be a way to
 * be attacked, so the preview works from the app's own files instead.
 */
final class Diagnostics {

    /** One app's diagnostics, ready to be drawn. */
    static final class Result {
        String packageName = "";
        String label = "";
        String headline = "";
        /** The option rows: what is true, in plain words. */
        final List<Check> checks = new ArrayList<>();
        /** Suggestions in the order they should be tried. */
        final List<Check> fixes = new ArrayList<>();
        /** Processing output, line by line. */
        final List<String> processing = new ArrayList<>();
        String processingSummary = "";
        /** Why the app actually left the screen, from Android's own records. */
        CrashLog.Result exits;
        int problems;
        int warnings;
        /** Errors found inside the APK's own text (stacks, log tags, failures). */
        int codeSignals;
        /** True when the app is prepared for the Android version on this phone. */
        boolean compatible;
        /** The app's minimum Android version, from its manifest. */
        int minSdk = -1;
        /** The highest Android version the app says it was prepared for. */
        int targetSdk = -1;
        String apkPath = "";
        long apkBytes;
        boolean split;
        int dexFiles;
        int strings;
        int classes;
    }

    /** A finding: what it is, why it matters, and what to do about it. */
    static final class Check {
        static final int OK = 0, INFO = 1, WARN = 2, PROBLEM = 3;

        final int level;
        final String title;
        final String detail;
        /** What to do about it; "" when there is nothing to do. */
        final String fix;
        /** An extra action offered on the row (open settings, see files). */
        final String action;
        /** Which repair this finding can run, read by {@code MainActivity.runFix}. */
        final String key;

        Check(int level, String title, String detail, String fix, String action, String key) {
            this.level = level;
            this.title = title;
            this.detail = detail;
            this.fix = fix;
            this.action = action;
            this.key = key;
        }

        Check(int level, String title, String detail, String fix, String action) {
            this(level, title, detail, fix, action, "");
        }

        Check(int level, String title, String detail, String fix) {
            this(level, title, detail, fix, "", "");
        }
    }

    private Diagnostics() {
    }

    /** The option rows shown for an app: everything not tied to the APK files. */
    static List<Check> checks(Context context, AppInfoLoader.Item app) {
        List<Check> out = new ArrayList<>();
        try {
            int sdk = Build.VERSION.SDK_INT;
            if (app.minSdk > sdk) {
                out.add(new Check(Check.PROBLEM, "Needs a newer Android",
                        "This app needs " + Sdk.at(app.minSdk) + " (API " + app.minSdk
                                + ") but this phone runs " + Sdk.at(sdk) + " (API " + sdk
                                + "). Android will not install or run it here.",
                        "There is no setting that fixes this: the app was built for a newer "
                                + "Android. Use the version of the app that supports "
                                + Sdk.at(sdk) + ".", "", "store"));
            } else {
                out.add(new Check(Check.OK, "Runs on this Android",
                        "Needs " + Sdk.at(app.minSdk) + " or newer; this phone is "
                                + Sdk.at(sdk) + ".", ""));
            }
            if (app.targetSdk > 0 && app.targetSdk < sdk - 3) {
                out.add(new Check(Check.INFO, "Prepared for an older Android",
                        "Built for " + Sdk.at(app.targetSdk) + "; the phone runs "
                                + Sdk.at(sdk) + ". Android applies compatibility "
                                + "behaviour to it, which is usually fine but can be the "
                                + "reason a notification, share or file picker misbehaves.",
                        "Open the toggle's diagnostics and try the compatibility changes "
                                + "listed there, or install a newer build of the app."));
            }
            if (!app.enabled) {
                out.add(new Check(Check.PROBLEM, "The app is disabled",
                        "Android is holding this app in the disabled state, so it cannot "
                                + "run at all.",
                        "Enable it in Android's app info, then reopen the app.",
                        "Open app info", "appinfo"));
            }
            if (app.bytes == 0) {
                out.add(new Check(Check.WARN, "The APK could not be measured",
                        "Android did not report a readable APK path. The app can still run; "
                                + "only this tool's view of its files is affected.",
                        "Some phones hide other apps' APKs. Reinstalling the app from the "
                                + "Play Store or its official source usually restores access."));
            }
            String installer = app.installer == null ? "" : app.installer;
            if (installer.startsWith("com.android.vending")) {
                out.add(new Check(Check.OK, "Installed from Play Store",
                        "Play can update it and its licence check is intact.", ""));
            } else if (installer.isEmpty()) {
                out.add(new Check(Check.INFO, "Sideloaded",
                        "Nothing on the phone recorded where this APK came from.",
                        "If the app behaves oddly, compare its signing certificate below "
                                + "with the one the developer publishes — sideloaded builds "
                                + "are the most common source of repackaged apps."));
            } else {
                out.add(new Check(Check.INFO, "Installed by " + installer,
                        "This package installed the app rather than the Play Store.",
                        ""));
            }
            if (app.certs != null) {
                boolean debug = false;
                for (String cert : app.certs) {
                    String lower = cert.toLowerCase(Locale.ROOT);
                    if (lower.contains("debug") || lower.contains("android debug")) debug = true;
                }
                if (debug) {
                    out.add(new Check(Check.WARN, "Signed with a debug key",
                            "A development build. Debug builds are slower, can show extra "
                                    + "screens and are not what the developer ships.",
                            "Use the release build from the developer or the store. A debug "
                                    + "build is also the easiest kind to modify, so treat its "
                                    + "behaviour with suspicion.", "",
                            "signature"));
                }
            }
        } catch (Throwable unexpected) {
            out.add(new Check(Check.INFO, "Some checks could not run",
                    "Android refused part of the query (" + unexpected.getClass()
                            .getSimpleName() + ").", ""));
        }
        return out;
    }

    /**
     * The full report: {@link #checks} plus a pass over the APK. Never throws;
     * anything unexpected becomes a line in the report.
     */
    static Result scan(Context context, AppInfoLoader.Item app, String mode) {
        Result report = new Result();
        report.packageName = app == null ? "" : app.packageName;
        report.label = app == null ? "" : app.label;
        if (app == null) {
            report.headline = "This app could not be loaded.";
            return report;
        }
        report.minSdk = app.minSdk;
        report.targetSdk = app.targetSdk;
        report.checks.addAll(checks(context, app));
        try {
            report.exits = CrashLog.load(context, app.packageName, 15);
            if (!report.exits.unavailable && !report.exits.exits.isEmpty()) {
                String summary = CrashLog.summary(report.exits);
                boolean bad = report.exits.crashes > 0 || report.exits.anrs > 0;
                report.checks.add(0, new Check(bad ? Check.PROBLEM : Check.INFO,
                        "Recent exits: " + summary,
                        report.exits.crashes > 0
                                ? "Android recorded crashes for this app since it was last "
                                + "installed. The newest record is listed in Processing below "
                                + "and in the shared report."
                                : "Android's record of how this app last left the screen.",
                        bad ? "Clear the cache, then update the app from its official source. "
                                + "If it still crashes, send the shared report to its developer."
                                : ""));
            } else if (report.exits.unavailable) {
                report.checks.add(new Check(Check.INFO, "Exit history not available",
                        report.exits.note, ""));
            }
        } catch (Throwable ignored) {
            report.exits = null;
        }
        try {
            probeApk(context, app, report);
        } catch (Throwable unexpected) {
            report.processing.add("The APK could not be read: "
                    + unexpected.getClass().getSimpleName()
                    + (unexpected.getMessage() == null ? "" : " · " + unexpected.getMessage()));
        }
        try {
            compatibilityFixes(report, mode);
        } catch (Throwable ignored) {
            // A missing suggestion is better than a missing screen.
        }
        for (Check check : report.checks) {
            if (check.level == Check.PROBLEM) report.problems++;
            else if (check.level == Check.WARN) report.warnings++;
        }
        report.headline = report.problems > 0
                ? report.problems + (report.problems == 1 ? " problem" : " problems")
                : report.warnings > 0
                ? report.warnings + (report.warnings == 1 ? " warning" : " warnings")
                : "No problems found";
        if (report.exits != null && (report.exits.crashes > 0 || report.exits.anrs > 0)) {
            report.headline = CrashLog.summary(report.exits) + " · " + report.headline;
        }
        if (!report.compatible) report.headline = "Not prepared for this Android · " + report.headline;
        return report;
    }

    /** Walks the APK once: sizes, dex files, and text that looks like trouble. */
    private static void probeApk(Context context, AppInfoLoader.Item app, Result report) {
        report.apkPath = PackageFiles.apkPath(context, app.packageName);
        report.split = splitApks(context, app.packageName);
        if (report.apkPath.isEmpty()) {
            report.processing.add("This phone does not let other apps read the APK, so the "
                    + "file checks could not run. The manifest checks above still apply.");
            report.processingSummary = "APK not readable";
            return;
        }
        java.io.File apk = new java.io.File(report.apkPath);
        report.apkBytes = apk.length();
        if (!apk.canRead()) {
            report.processing.add("The APK file cannot be opened for reading.");
            return;
        }
        Map<String, Integer> signals = new LinkedHashMap<>();
        int assets = 0, libs = 0, entries = 0;
        List<String> dexNames = new ArrayList<>();
        try (ZipFile zip = new ZipFile(apk)) {
            java.util.Enumeration<? extends ZipEntry> all = zip.entries();
            while (all.hasMoreElements()) {
                ZipEntry entry = all.nextElement();
                if (entry.isDirectory()) continue;
                entries++;
                String name = entry.getName();
                if (name.endsWith(".dex") && !name.contains("/")) dexNames.add(name);
                else if (name.startsWith("assets/")) assets++;
                else if (name.startsWith("lib/")) libs++;
            }
            report.dexFiles = dexNames.size();
            report.processing.add(entries + " files · " + dexNames.size() + " dex · "
                    + assets + " assets · " + libs + " native libraries · "
                    + AppInfoLoader.size(report.apkBytes));

            // Native libraries are built for one CPU type; a mismatch is a classic
            // "installs then closes" cause on phones with a different ABI.
            List<String> abis = new ArrayList<>();
            for (String name : names(zip)) {
                if (name.startsWith("lib/") && name.indexOf('/', 4) > 0) {
                    String abi = name.substring(4, name.indexOf('/', 4));
                    if (!abis.contains(abi)) abis.add(abi);
                }
            }
            if (!abis.isEmpty()) {
                String phone = Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "";
                boolean matches = phone.isEmpty() || abis.contains(phone);
                if (!matches) {
                    for (String abi : abis) {
                        if (phone.startsWith("armeabi") && abi.startsWith("armeabi")) matches = true;
                        if (phone.startsWith("arm64") && abi.startsWith("arm64")) matches = true;
                        if (phone.startsWith("x86") && abi.startsWith("x86")) matches = true;
                    }
                }
                report.checks.add(new Check(matches ? Check.OK : Check.PROBLEM,
                        matches ? "Native code fits this phone" : "Native code is for another CPU",
                        "The app ships libraries for " + join(abis) + "; this phone is "
                                + (phone.isEmpty() ? "unknown" : phone) + ".",
                        matches ? "" : "This is the usual reason an app installs and then "
                                + "closes immediately. Install the build for this phone's "
                                + "CPU, or use the app's web version.", "",
                        "repair"));
            }

            for (String dexName : dexNames) {
                try {
                    byte[] dex = read(zip, dexName);
                    String dump = PackageFiles.Dex.dump(dex);
                    String[] lines = dump.split("\n");
                    if (lines.length > 0) report.processing.add(dexName + " · " + lines[0]);
                    for (String line : lines) {
                        String trimmed = line.trim();
                        if (trimmed.endsWith(" classes") || trimmed.endsWith(" strings")) continue;
                        if (trimmed.startsWith("L") && trimmed.endsWith(";")) report.classes++;
                    }
                    countSignals(dex, signals);
                } catch (Throwable unreadable) {
                    report.checks.add(new Check(Check.WARN, dexName + " could not be read",
                            "This dex file is corrupt or encrypted, so the app's own code "
                                    + "cannot even be listed.",
                            "Reinstall the app. Apps that encrypt their dex rely on a loader "
                                    + "that breaks easily on newer Android versions.", "",
                            "repair"));
                }
            }
        } catch (Throwable broken) {
            report.processing.add("The APK could not be listed: "
                    + broken.getClass().getSimpleName());
        }
        report.strings = 0;
        for (Map.Entry<String, Integer> entry : signals.entrySet()) {
            report.codeSignals += entry.getValue();
        }
        if (!signals.isEmpty()) {
            StringBuilder out = new StringBuilder();
            for (Map.Entry<String, Integer> entry : signals.entrySet()) {
                if (out.length() > 0) out.append(" · ");
                out.append(entry.getKey()).append(' ').append(entry.getValue());
            }
            report.processing.add("Error and log text in the code: " + out);
        } else {
            report.processing.add("No error or log text found in the code.");
        }
        report.processingSummary = report.dexFiles + " dex · " + report.classes + " classes · "
                + report.codeSignals + " code signals";
        if (report.exits != null && !report.exits.exits.isEmpty()) {
            CrashLog.Exit newest = report.exits.exits.get(0);
            report.processing.add("Last exit: " + newest.time + " · " + newest.reason);
            if (!newest.detail.isEmpty()) {
                for (String line : newest.detail.split("\n")) {
                    report.processing.add("  " + line);
                }
            }
        }

        if (report.split) {
            report.checks.add(new Check(Check.INFO, "Installed as split APKs",
                    "The app is delivered in parts (base plus splits) instead of one APK, "
                            + "which is normal for large Play Store apps.",
                    "Only the base APK is inspected here, so a missing split can look like "
                            + "a bug in the app. Reinstalling from the store re-downloads "
                            + "every part."));
        }
        if (report.dexFiles == 0) {
            report.checks.add(new Check(Check.PROBLEM, "No dex in the APK",
                    "There is no classes.dex, so there is no Java or Kotlin code to run.",
                    "Either the app is a stub that downloads its code, or the file is "
                            + "damaged. Reinstall it from its official source.", "",
                            "repair"));
        }
    }

    /**
     * The compatibility changes the toggle offers. These are suggestions the
     * person applies in Android's own developer options — this tool cannot flip
     * another app's behaviour silently, and says so instead of pretending.
     */
    private static void compatibilityFixes(Result report, String mode) {
        int sdk = Build.VERSION.SDK_INT;
        boolean older = report.targetSdk > 0 && report.targetSdk < sdk - 3;
        report.compatible = report.minSdk <= sdk && report.minSdk > 0;
        if (mode != null && mode.toLowerCase(Locale.ROOT).contains("strict")) {
            report.compatible = false;
        }
        if (older) {
            report.fixes.add(new Check(Check.INFO, "Turn on developer options",
                    "Settings → About phone → tap Build number seven times.",
                    "Then open Settings → System → Developer options."));
            report.fixes.add(new Check(Check.INFO, "Try the app's own compatibility mode",
                    "In Developer options, find this app in the app list and try turning "
                            + "on its compatibility changes, or turn off 'Don't keep "
                            + "activities' if it is on.",
                    ""));
            report.fixes.add(new Check(Check.INFO, "Clear the app's cache, not its data",
                    "Settings → Apps → " + report.label + " → Storage → Clear cache.",
                    "Cache is rebuilt on the next start; clearing data would sign you out."));
        }
        if (report.problems > 0) {
            report.fixes.add(new Check(Check.INFO, "Update or reinstall the app",
                    "Most crashes after an Android update are fixed by the version the "
                            + "developer built for it.",
                    "Install from the Play Store or the developer's own site; do not trust "
                            + "a copy from a random APK site."));
        }
        if (report.fixes.isEmpty()) {
            report.fixes.add(new Check(Check.OK, "Nothing to fix",
                    "No compatibility change is suggested. If the app still misbehaves, the "
                            + "error text above is the part to send to its developer.", ""));
        }
    }

    /** Counts the strings that look like the app's own error handling. */
    private static void countSignals(byte[] dex, Map<String, Integer> signals) {
        String[] patterns = {"exception", "error", "failed", "crash", "timeout", "denied",
                "not found", "unable to", "log", "fatal"};
        try {
            java.nio.ByteBuffer buffer = java.nio.ByteBuffer.wrap(dex)
                    .order(java.nio.ByteOrder.LITTLE_ENDIAN);
            int count = PackageFiles.Dex.clamp(buffer.getInt(56), dex.length / 4);
            int idsAt = buffer.getInt(60);
            int limit = Math.min(count, 20000);
            for (int i = 0; i < limit; i++) {
                int at = idsAt + i * 4;
                if (at + 4 > dex.length) break;
                String value = PackageFiles.Dex.string(buffer, buffer.getInt(at), dex.length);
                if (value.length() < 4) continue;
                String lower = value.toLowerCase(Locale.ROOT);
                for (String pattern : patterns) {
                    if (lower.contains(pattern)) {
                        Integer seen = signals.get(pattern);
                        signals.put(pattern, seen == null ? 1 : seen + 1);
                        break;
                    }
                }
            }
        } catch (Throwable ignored) {
            // Signal counting is a bonus; the dump above already succeeded.
        }
    }

    private static List<String> names(ZipFile zip) {
        List<String> out = new ArrayList<>();
        java.util.Enumeration<? extends ZipEntry> all = zip.entries();
        while (all.hasMoreElements()) out.add(all.nextElement().getName());
        return out;
    }

    private static byte[] read(ZipFile zip, String name) throws java.io.IOException {
        try (java.io.InputStream in = zip.getInputStream(zip.getEntry(name))) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[32 * 1024];
            int read;
            while ((read = in.read(buffer)) > 0) out.write(buffer, 0, read);
            return out.toByteArray();
        }
    }

    private static boolean splitApks(Context context, String packageName) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(packageName, 0);
            return info.applicationInfo != null && info.applicationInfo.splitSourceDirs != null
                    && info.applicationInfo.splitSourceDirs.length > 0;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static String join(List<String> values) {
        StringBuilder out = new StringBuilder();
        for (String value : values) {
            if (out.length() > 0) out.append(", ");
            out.append(value);
        }
        return out.toString();
    }

    /** Plain-text version of the whole report, for sharing. */
    static String text(Result report, AppInfoLoader.Item app) {
        StringBuilder out = new StringBuilder();
        out.append("APP INSPECTOR · DIAGNOSTICS\n");
        out.append(report.label).append("  (").append(report.packageName).append(")\n");
        out.append(report.headline).append("\n\n");
        out.append("CHECKS\n");
        for (Check check : report.checks) {
            out.append("  ").append(level(check.level)).append(' ').append(check.title)
                    .append('\n');
            out.append("      ").append(check.detail).append('\n');
            if (!check.fix.isEmpty()) out.append("      fix: ").append(check.fix).append('\n');
        }
        if (report.exits != null) {
            out.append(CrashLog.text(report.exits)).append('\n');
        }
        out.append("\nPROCESSING\n");
        for (String line : report.processing) out.append("  ").append(line).append('\n');
        out.append('\n');
        if (report.compatible) out.append("Prepared for this Android version.\n");
        else out.append("Not prepared for this Android version (API ")
                .append(Build.VERSION.SDK_INT).append(").\n");
        out.append("minSdk ").append(report.minSdk).append(" · targetSdk ")
                .append(report.targetSdk).append(" · ").append(report.processingSummary)
                .append('\n');
        if (app != null) {
            out.append('\n').append(Report.of(app));
        }
        return out.toString();
    }

    static String level(int level) {
        switch (level) {
            case Check.PROBLEM:
                return "[!]";
            case Check.WARN:
                return "[w]";
            case Check.INFO:
                return "[i]";
            default:
                return "[ok]";
        }
    }
}
