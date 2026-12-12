package com.ukaab.appinspector;

import java.text.DateFormat;
import java.util.Date;
import java.util.Locale;

/** The plain-text report for one app, also used by the list's share action. */
final class Report {
    private Report() {
    }

    static String of(AppInfoLoader.Item app) {
        StringBuilder out = new StringBuilder();
        line(out, "APP INSPECTOR REPORT");
        line(out, "Generated " + DateFormat.getDateTimeInstance(DateFormat.MEDIUM,
                DateFormat.SHORT).format(new Date()));
        line(out, "");
        line(out, app.label);
        line(out, "Package        " + app.packageName);
        line(out, "Version        " + app.version + " (" + app.versionCode + ")");
        line(out, "APK size       " + AppInfoLoader.size(app.bytes));
        line(out, "Min SDK        " + sdk(app.minSdk));
        line(out, "Target SDK     " + sdk(app.targetSdk));
        line(out, "Installed      " + AppInfoLoader.date(app.installed));
        line(out, "Updated        " + AppInfoLoader.date(app.updated));
        line(out, "Source         " + (app.installer == null || app.installer.isEmpty()
                ? "sideloaded / unknown" : app.installer));
        line(out, "Type           " + (app.system ? "system app" : "user app"));
        line(out, "Enabled        " + (app.enabled ? "yes" : "no"));
        line(out, "");
        line(out, "SIGNING CERTIFICATES (SHA-256)");
        if (app.certs.isEmpty()) line(out, "  none reported");
        for (String cert : app.certs) line(out, "  " + cert);
        line(out, "");
        line(out, "REQUESTED PERMISSIONS (" + app.permissions.size() + ")");
        if (app.permissions.isEmpty()) line(out, "  none");
        for (String permission : app.permissions) line(out, "  • " + permission);
        return out.toString();
    }

    /** Short one-line summary used when sharing from the list. */
    static String summary(AppInfoLoader.Item app) {
        return app.label + " " + app.version + " (" + app.packageName + ")\n" +
                sdk(app.targetSdk) + ", " + AppInfoLoader.size(app.bytes) + "\n" +
                "Updated " + AppInfoLoader.date(app.updated);
    }

    static String sdk(int level) {
        if (level <= 0) return "—";
        String name;
        if (level >= 36) name = "Android 16";
        else if (level >= 35) name = "Android 15";
        else if (level >= 34) name = "Android 14";
        else if (level >= 33) name = "Android 13";
        else if (level >= 31) name = "Android 12";
        else if (level >= 30) name = "Android 11";
        else if (level >= 29) name = "Android 10";
        else if (level >= 28) name = "Android 9";
        else if (level >= 26) name = "Android 8";
        else if (level >= 24) name = "Android 7";
        else if (level >= 23) name = "Android 6";
        else name = "older Android";
        return String.format(Locale.US, "API %d (%s)", level, name);
    }

    private static void line(StringBuilder out, String text) {
        out.append(text).append('\n');
    }
}
