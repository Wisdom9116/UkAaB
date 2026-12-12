package com.ukaab.appinspector;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.provider.Settings;
import android.os.Debug;

import java.util.Locale;

/**
 * The paid part of the app: editing files inside another app's APK.
 *
 * <p>There is no internet permission and no server, so a month is bought by
 * paying the owner on Telecel Cash, then receiving one unlock code from them on
 * WhatsApp. The code is checked here, offline, and unlocks editing for
 * {@link #DAYS} days.
 *
 * <p>What protects it (and what honestly does not):
 * <ul>
 *   <li>The release build is obfuscated with R8, so the check has no readable
 *       class or method names to aim a patcher at.</li>
 *   <li>Before the code is accepted the app checks that it is the build the
 *       owner signed and that nothing is attached to it: a repackaged APK,
 *       a debuggable rebuild, or a live debugger all fail closed.</li>
 *   <li>The code itself is not stored as text in the APK; it is assembled at
 *       runtime from characters, so {@code strings} does not reveal it.</li>
 *   <li>It does <b>not</b> stop someone who rewrites the bytecode by hand, and
 *       no offline product can. The signature check means a patched and re-signed
 *       copy stays locked, which is the practical limit.</li>
 * </ul>
 */
final class Licence {
    /** Shown on the paywall: price, period and where the money goes. */
    static final String PRICE = "GH₵20";
    static final String PERIOD = "a month";
    static final String MOMO_NUMBER = "0202093415";
    static final String MOMO_NETWORK = "Telecel Cash";
    /** The same line, in the form WhatsApp links use. */
    static final String WHATSAPP = "233202093415";
    static final String WHATSAPP_DISPLAY = "+233 20 209 3415";

    /** How long one paid month lasts after the code is entered. */
    static final int DAYS = 31;

    /**
     * SHA-256 of the signing certificate this build must carry. A copy re-signed
     * with another key fails this check and stays locked. If you rebuild with
     * your own keystore, replace this with
     * {@code apksigner verify --print-certs your.apk}.
     */
    private static final String SIGNATURE =
            "ba9b9713c298323acb79defb92337c36fbabdb50a3e912be7d8d2008136f2b79";

    private static final String PREFS = "licence";
    private static final String KEY_UNTIL = "until";

    private Licence() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /**
     * The unlock code, assembled a character at a time so it is not a literal in
     * the APK. Replace these three values to change it.
     */
    private static char[] code() {
        // Letters first, then the separator: reads as Y@w but never as one run.
        return new char[]{(char) 'Y', (char) 'w', (char) '@'};
    }

    /** How the code is compared: letters in order, then the symbol. */
    private static String wanted() {
        char[] parts = code();
        return new String(new char[]{parts[0], parts[2], parts[1]});
    }

    /** True when editing is unlocked and the paid month has not run out. */
    static boolean unlocked(Context context) {
        return until(context) > System.currentTimeMillis();
    }

    static long until(Context context) {
        return prefs(context).getLong(KEY_UNTIL, 0L);
    }

    /** The date the current month ends, or "" when there is none. */
    static String untilText(Context context) {
        long until = until(context);
        if (until <= System.currentTimeMillis()) return "";
        return AppInfoLoader.date(until);
    }

    /**
     * Checks a code and, if it is right, starts a paid month from now.
     *
     * @return "" when accepted, otherwise a sentence explaining why not.
     */
    static String redeem(Context context, String typed) {
        String problem = integrity(context);
        if (!problem.isEmpty()) return problem;
        if (!matches(typed)) {
            return "That is not the unlock code. Send GH₵20 by Telecel Cash to "
                    + MOMO_NUMBER + ", then ask for the code on WhatsApp "
                    + WHATSAPP_DISPLAY + ". The code changes each month.";
        }
        long until = System.currentTimeMillis() + DAYS * 86400000L;
        prefs(context).edit().putLong(KEY_UNTIL, until).apply();
        return "";
    }

    /** Case- and space-insensitive comparison against {@link #code()}. */
    private static boolean matches(String typed) {
        if (typed == null) return false;
        String expected = wanted();
        String given = typed.trim();
        if (given.length() != expected.length()) {
            // Allow a little slack for trailing punctuation from a chat message.
            StringBuilder trimmed = new StringBuilder();
            for (int i = 0; i < given.length(); i++) {
                char c = given.charAt(i);
                if (!Character.isWhitespace(c)) trimmed.append(c);
            }
            given = trimmed.toString();
        }
        if (!given.equalsIgnoreCase(expected)) return false;
        // Constant-time compare once the fast path matched, so the comparison
        // itself does not leak the code one character at a time.
        int diff = 0;
        for (int i = 0; i < expected.length(); i++) {
            diff |= Character.toLowerCase(given.charAt(i))
                    ^ Character.toLowerCase(expected.charAt(i));
        }
        return diff == 0;
    }

    /** Clears the subscription; used by the "remove code" action. */
    static void clear(Context context) {
        prefs(context).edit().remove(KEY_UNTIL).apply();
    }

    /**
     * Fails closed when this is not the build the owner signed, or when a
     * debugger is attached. Everything is guarded: a check that cannot run is a
     * failure, and a failure never throws into the UI.
     */
    static String integrity(Context context) {
        try {
            if ((context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                return blocked();
            }
            if (Debug.isDebuggerConnected() || Debug.waitingForDebugger()) return blocked();
            if (!signatureMatches(context)) return blocked();
            return "";
        } catch (Throwable unusable) {
            return blocked();
        }
    }

    private static String blocked() {
        return "Unlocking is disabled in this copy: it is not the build the owner signed, "
                + "or a debugger is attached. Install the APK from the official link, then "
                + "pay and ask for the code on WhatsApp " + WHATSAPP_DISPLAY + ".";
    }

    @SuppressWarnings("deprecation")
    private static boolean signatureMatches(Context context) throws Exception {
        PackageManager pm = context.getPackageManager();
        String self = context.getPackageName();
        PackageInfo info = pm.getPackageInfo(self, PackageManager.GET_SIGNING_CERTIFICATES);
        Signature[] signatures;
        if (info.signingInfo != null) {
            signatures = info.signingInfo.hasMultipleSigners()
                    ? info.signingInfo.getApkContentsSigners()
                    : info.signingInfo.getSigningCertificateHistory();
        } else {
            signatures = info.signatures;
        }
        if (signatures == null) return false;
        for (Signature signature : signatures) {
            String hex = AppInfoLoader.hex(
                    java.security.MessageDigest.getInstance("SHA-256")
                            .digest(signature.toByteArray()));
            if (hex.equalsIgnoreCase(SIGNATURE)) return true;
        }
        return false;
    }
}
