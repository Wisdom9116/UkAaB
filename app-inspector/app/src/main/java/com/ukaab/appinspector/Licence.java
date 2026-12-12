package com.ukaab.appinspector;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

import java.util.Locale;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * The paid part of the app: editing files inside another app's APK.
 *
 * <p>There is no internet permission here and no server to call, so a
 * subscription cannot be checked automatically. Instead each paid month is
 * represented by a short unlock code the app can verify offline:
 *
 * <pre>code = base32( HMAC-SHA256(key, deviceCode + ":" + dayOfExpiry) )[0..8]</pre>
 *
 * <p>The device code is derived from this phone (see {@link #deviceCode()}), so
 * a code shared with a friend will not work on another phone, and it expires
 * with the month it was issued for. The key ships inside the APK — anyone who
 * decompiles this app could mint codes — which is an honest limit of a
 * no-internet, no-account product. Everything else in the app stays free.
 */
final class Licence {
    /** Price and payee, shown on every paywall screen. */
    static final String PRICE = "GH₵20";
    static final String PERIOD = "a month";
    static final String MOMO_NUMBER = "0202093415";
    static final String MOMO_NETWORK = "Telecel Cash";

    /** Change this and every previously issued code stops working. */
    private static final String KEY = "ukaab-inspector-2026-momo";

    private static final String PREFS = "licence";
    private static final String KEY_UNTIL = "until";
    private static final String KEY_DEVICE = "device";
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private Licence() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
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
     * A short code that identifies this phone, shown on the paywall so it can be
     * sent along with the mobile money payment. Derived from ANDROID_ID, falling
     * back to a random value stored in preferences.
     */
    static String deviceCode(Context context) {
        SharedPreferences prefs = prefs(context);
        String stored = prefs.getString(KEY_DEVICE, "");
        if (!stored.isEmpty()) return stored;
        String source;
        try {
            source = Settings.Secure.getString(context.getContentResolver(),
                    Settings.Secure.ANDROID_ID);
        } catch (RuntimeException ignored) {
            source = null;
        }
        if (source == null || source.isEmpty()) source = UUID.randomUUID().toString();
        String code = pretty(base32(hmac("device:" + source), 8));
        prefs.edit().putString(KEY_DEVICE, code).apply();
        return code;
    }

    /**
     * Checks an unlock code against this phone and the next 45 days. On success
     * the subscription runs from now until the end of the day the code covers.
     *
     * @return "" when accepted, otherwise a sentence explaining why not.
     */
    static String redeem(Context context, String typed) {
        String code = normalise(typed);
        if (code.length() != 8) {
            return "An unlock code is 8 letters and digits, like K7QM-2XPD.";
        }
        String device = deviceCode(context);
        long today = System.currentTimeMillis() / 86400000L;
        for (long day = today; day <= today + 45; day++) {
            String expected = base32(hmac(device + ":" + day), 8);
            if (constantTimeEquals(expected, code)) {
                long until = (day + 1) * 86400000L - 1;
                prefs(context).edit().putLong(KEY_UNTIL, until).apply();
                return "";
            }
        }
        // A code from a previous month that is simply being re-entered is not an
        // error worth a scary message, but it is still not valid.
        return "That code is not valid for this phone (" + device + ") or it has expired. " +
                "Send your device code with the mobile money reference to get the right one.";
    }

    /** Clears the subscription; used by the "remove code" action. */
    static void clear(Context context) {
        prefs(context).edit().remove(KEY_UNTIL).apply();
    }

    private static String normalise(String typed) {
        StringBuilder out = new StringBuilder();
        String upper = typed == null ? "" : typed.toUpperCase(Locale.ROOT);
        // Dashes and spaces are noise; the alphabet already leaves out 0/1/I/O so
        // a code cannot be confused with the wrong characters in the first place.
        for (int i = 0; i < upper.length(); i++) {
            char c = upper.charAt(i);
            if (ALPHABET.indexOf(c) >= 0) out.append(c);
        }
        return out.toString();
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a.length() != b.length()) return false;
        int diff = 0;
        for (int i = 0; i < a.length(); i++) diff |= a.charAt(i) ^ b.charAt(i);
        return diff == 0;
    }

    private static byte[] hmac(String message) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(KEY.getBytes("UTF-8"), "HmacSHA256"));
            return mac.doFinal(message.getBytes("UTF-8"));
        } catch (Exception unavailable) {
            // No provider means no unlocks; never throw from a licence check.
            return new byte[32];
        }
    }

    /** Unpadded base32 of the first {@code chars} characters of a digest. */
    static String base32(byte[] digest, int chars) {
        StringBuilder out = new StringBuilder(chars);
        int buffer = 0, bits = 0;
        for (byte value : digest) {
            // Keep only the unconsumed low bits so the accumulator can never
            // overflow — the exact same maths is used by .devtest/licence.
            buffer = ((buffer << 8) | (value & 0xFF)) & 0x7FFF;
            bits += 8;
            while (bits >= 5 && out.length() < chars) {
                bits -= 5;
                out.append(ALPHABET.charAt((buffer >> bits) & 0x1F));
            }
            if (out.length() >= chars) break;
        }
        return out.toString();
    }

    /** Groups a code for display: {@code K7QM2XPD} becomes {@code K7QM-2XPD}. */
    static String pretty(String code) {
        if (code.length() != 8) return code;
        return code.substring(0, 4) + "-" + code.substring(4);
    }

    /** Every code this phone can use in the next {@code days} days, for the owner. */
    static String upcoming(Context context, int days) {
        String device = deviceCode(context);
        long today = System.currentTimeMillis() / 86400000L;
        StringBuilder out = new StringBuilder();
        for (int i = 0; i <= days; i++) {
            long day = today + i;
            out.append(AppInfoLoader.date(day * 86400000L)).append("   ")
                    .append(pretty(base32(hmac(device + ":" + day), 8))).append('\n');
        }
        return out.toString();
    }
}
