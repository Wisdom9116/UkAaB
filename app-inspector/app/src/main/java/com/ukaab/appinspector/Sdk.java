package com.ukaab.appinspector;

import java.util.Locale;

/** Android version names, shared by the reports and the diagnostics screen. */
final class Sdk {
    private Sdk() {
    }

    static String name(int level) {
        if (level <= 0) return "—";
        if (level >= 36) return "Android 16";
        if (level >= 35) return "Android 15";
        if (level >= 34) return "Android 14";
        if (level >= 33) return "Android 13";
        if (level >= 31) return "Android 12";
        if (level >= 30) return "Android 11";
        if (level >= 29) return "Android 10";
        if (level >= 28) return "Android 9";
        if (level >= 26) return "Android 8";
        if (level >= 24) return "Android 7";
        if (level >= 23) return "Android 6";
        return "older Android";
    }

    /** "API 33 (Android 13)". */
    static String at(int level) {
        if (level <= 0) return "—";
        return String.format(Locale.US, "API %d (%s)", level, name(level));
    }
}
