package com.ukaab.appinspector;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;

/**
 * Why an app actually left the screen: Android keeps a short history of every
 * process exit per package, and from Android 11 an app can read that history for
 * another package (with {@code QUERY_ALL_PACKAGES}, which this app already holds).
 *
 * <p>Each record carries the reason, when it happened and, when the system has
 * one, a description. That turns "it keeps closing" into "it crashed 3 times
 * since this morning, twice with an unhandled exception, once by running out of
 * memory" — which is the part a developer needs.
 *
 * <p>The API is reached through reflection so the app still builds and runs on
 * every Android version this project targets; on anything older than 11 the
 * history simply is not there and the screen says so.
 */
final class CrashLog {

    // ApplicationExitInfo reason codes (android.app.ApplicationExitInfo).
    private static final int REASON_EXIT_SELF = 1, REASON_SIGNALED = 2, REASON_LOW_MEMORY = 3,
            REASON_CRASH = 4, REASON_CRASH_NATIVE = 5, REASON_ANR = 6,
            REASON_INITIALIZATION_FAILURE = 7, REASON_PERMISSION_CHANGE = 8,
            REASON_EXCESSIVE_RESOURCE_USAGE = 9, REASON_USER_REQUESTED = 10,
            REASON_USER_STOPPED = 11;

    /** One recorded exit. */
    static final class Exit {
        long when;
        String time = "";
        String reason = "";
        String plain = "";
        String detail = "";
        String process = "";
        int reasonCode;
        boolean crash;
    }

    static final class Result {
        String note = "";
        final List<Exit> exits = new ArrayList<>();
        int crashes;
        int anrs;
        int lmk;
        boolean unavailable;
    }

    private CrashLog() {
    }

    /** Reads up to {@code limit} recent exits for a package. Never throws. */
    static Result load(Context context, String packageName, int limit) {
        Result result = new Result();
        if (packageName == null || packageName.isEmpty()) {
            result.note = "No package to look up.";
            result.unavailable = true;
            return result;
        }
        if (Build.VERSION.SDK_INT < 30) {
            result.note = "Android keeps these records per app from version 11 onwards. "
                    + "On this phone the history is not available; the checks above still "
                    + "say whether the APK itself is sound.";
            result.unavailable = true;
            return result;
        }
        try {
            ActivityManager manager = (ActivityManager)
                    context.getSystemService(Context.ACTIVITY_SERVICE);
            if (manager == null) {
                result.note = "The activity manager is not available.";
                result.unavailable = true;
                return result;
            }
            Method history = ActivityManager.class.getMethod(
                    "getHistoricalProcessExitReasons", String.class, int.class, int.class);
            Object raw = history.invoke(manager, packageName, 0, Math.max(limit, 1));
            if (!(raw instanceof List)) {
                result.note = "Android returned no exit history for this app.";
                result.unavailable = true;
                return result;
            }
            for (Object item : (List<?>) raw) {
                if (item == null) continue;
                Exit exit = convert(item);
                result.exits.add(exit);
                if (exit.crash) result.crashes++;
                if (exit.reasonCode == REASON_ANR) result.anrs++;
                if (exit.reasonCode == REASON_LOW_MEMORY) result.lmk++;
            }
            if (result.exits.isEmpty()) {
                result.note = "No crashes or force-stops recorded for this app. Android only "
                        + "keeps the most recent exits, and only for this phone.";
            }
        } catch (Throwable broken) {
            Throwable cause = broken instanceof java.lang.reflect.InvocationTargetException
                    && broken.getCause() != null ? broken.getCause() : broken;
            result.unavailable = true;
            if (cause instanceof SecurityException) {
                result.note = "Android refused this app's exit history: some phones keep it "
                        + "for system apps only. The checks above are unaffected.";
            } else {
                result.note = "The exit history could not be read ("
                        + cause.getClass().getSimpleName() + "). The checks above are "
                        + "unaffected.";
            }
        }
        return result;
    }

    private static Exit convert(Object info) {
        Exit exit = new Exit();
        try {
            exit.when = number(info, "getTimestamp");
            exit.time = AppInfoLoader.date(exit.when) + " "
                    + android.text.format.DateFormat.format("HH:mm", exit.when);
        } catch (Throwable ignored) {
            exit.time = "unknown time";
        }
        exit.reasonCode = (int) number(info, "getReason");
        exit.reason = reasonName(exit.reasonCode);
        exit.plain = plain(exit.reasonCode);
        try {
            Object name = info.getClass().getMethod("getProcessName").invoke(info);
            exit.process = name == null ? "" : name.toString();
        } catch (Throwable ignored) {
            exit.process = "";
        }
        try {
            Object description = info.getClass().getMethod("getDescription").invoke(info);
            exit.detail = description == null ? "" : description.toString().trim();
        } catch (Throwable ignored) {
            exit.detail = "";
        }
        exit.crash = exit.reasonCode == REASON_CRASH || exit.reasonCode == REASON_CRASH_NATIVE
                || exit.reasonCode == REASON_INITIALIZATION_FAILURE;
        return exit;
    }

    private static long number(Object target, String method) {
        try {
            Object value = target.getClass().getMethod(method).invoke(target);
            return value instanceof Number ? ((Number) value).longValue() : 0L;
        } catch (Throwable missing) {
            return 0L;
        }
    }

    private static String reasonName(int reason) {
        switch (reason) {
            case REASON_EXIT_SELF:
                return "Exited normally";
            case REASON_SIGNALED:
                return "Killed by a signal";
            case REASON_LOW_MEMORY:
                return "Killed for memory";
            case REASON_CRASH:
                return "Crashed (Java)";
            case REASON_CRASH_NATIVE:
                return "Crashed (native)";
            case REASON_ANR:
                return "Not responding";
            case REASON_INITIALIZATION_FAILURE:
                return "Failed to start";
            case REASON_PERMISSION_CHANGE:
                return "Permissions changed";
            case REASON_EXCESSIVE_RESOURCE_USAGE:
                return "Too much memory";
            case REASON_USER_REQUESTED:
                return "Stopped by you";
            case REASON_USER_STOPPED:
                return "Stopped by the system";
            case 12:
                return "A dependency died";
            case 13:
                return "Other";
            case 14:
                return "Frozen by the system";
            case 15:
                return "Package state changed";
            case 16:
                return "Package updated";
            default:
                return "Reason " + reason;
        }
    }

    /** What that reason means for the person, and what to try. */
    private static String plain(int reason) {
        switch (reason) {
            case REASON_EXIT_SELF:
                return "It closed itself on purpose — usually a quiet restart, not a fault.";
            case REASON_SIGNALED:
                return "The system killed the process, often after a crash or a watchdog.";
            case REASON_LOW_MEMORY:
                return "The phone was out of memory and closed it. Free memory, or keep "
                        + "fewer apps open; this is the phone, not the app.";
            case REASON_CRASH:
                return "An unhandled exception in the app's own code. Its developer needs "
                        + "this record; clear the cache and update the app first.";
            case REASON_CRASH_NATIVE:
                return "A crash inside compiled C/C++ code — often a library built for a "
                        + "different CPU or a broken update. Reinstall from the official source.";
            case REASON_ANR:
                return "It stopped responding: something blocked the main thread for more "
                        + "than five seconds. Clear the cache, then update the app.";
            case REASON_INITIALIZATION_FAILURE:
                return "It failed while starting — usually a damaged or half-installed "
                        + "package, or a missing split APK. Reinstall it.";
            case REASON_PERMISSION_CHANGE:
                return "It was stopped because its permissions changed.";
            case REASON_EXCESSIVE_RESOURCE_USAGE:
                return "The system closed it for using too much memory or CPU in the "
                        + "background.";
            case REASON_USER_REQUESTED:
                return "You (or a cleaner app) force-stopped it.";
            case REASON_USER_STOPPED:
                return "The system stopped it, for example when it was force-stopped or "
                        + "disabled.";
            case 15:
            case 16:
                return "It went away because the package itself changed — an update, or a "
                        + "change of state. Not a crash.";
            default:
                return "Android recorded an exit without a specific reason.";
        }
    }

    /** One line for the headline: "3 crashes and 1 ANR in the last 15 exits". */
    static String summary(Result result) {
        if (result.unavailable) return "";
        if (result.exits.isEmpty()) return "no crashes recorded";
        StringBuilder out = new StringBuilder();
        if (result.crashes > 0) {
            out.append(result.crashes).append(result.crashes == 1 ? " crash" : " crashes");
        }
        if (result.anrs > 0) {
            if (out.length() > 0) out.append(" · ");
            out.append(result.anrs).append(result.anrs == 1 ? " ANR" : " ANRs");
        }
        if (result.lmk > 0) {
            if (out.length() > 0) out.append(" · ");
            out.append(result.lmk).append(" memory kill").append(result.lmk == 1 ? "" : "s");
        }
        if (out.length() == 0) out.append(result.exits.size()).append(" clean exits");
        return out.toString();
    }

    /** Plain text for the shared report. */
    static String text(Result result) {
        StringBuilder out = new StringBuilder();
        out.append("RECENT EXITS\n");
        if (!result.note.isEmpty()) out.append("  ").append(result.note).append('\n');
        for (Exit exit : result.exits) {
            out.append("  ").append(exit.time).append("  ").append(exit.reason);
            if (!exit.process.isEmpty()) out.append("  [").append(exit.process).append(']');
            out.append('\n');
            if (!exit.detail.isEmpty()) {
                for (String line : exit.detail.split("\n")) {
                    out.append("      ").append(line).append('\n');
                }
            }
        }
        return out.toString();
    }
}
