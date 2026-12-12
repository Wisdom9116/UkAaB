package com.ukaab.appinspector;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Reads the files inside another app's APK: what it ships in assets/, res/ and
 * the compiled dex classes, plus its native libraries.
 *
 * <p>Android exposes the APK path through {@link ApplicationInfo#sourceDir}; the
 * file itself may or may not be readable depending on the OEM, so every call is
 * written to fail softly and the UI is told what happened.
 */
final class PackageFiles {
    private PackageFiles() {
    }

    static final class Entry {
        final String path;
        final long size;
        final boolean compiled;

        Entry(String path, long size, boolean compiled) {
            this.path = path;
            this.size = size;
            this.compiled = compiled;
        }
    }

    static final class Result {
        String error = "";
        String apkPath = "";
        final List<Entry> entries = new ArrayList<>();
        int dexCount;
        long apkBytes;
        boolean splitApks;
    }

    static Result list(Context context, String packageName) {
        Result result = new Result();
        result.apkPath = apkPath(context, packageName);
        if (result.apkPath.isEmpty()) {
            result.error = "Android did not report an APK path for this package.";
            return result;
        }
        File apk = new File(result.apkPath);
        result.apkBytes = apk.length();
        if (!apk.canRead()) {
            result.error = "This phone does not let other apps read this APK. " +
                    "You can still open it from Android's own app info screen.";
            return result;
        }
        try (ZipFile zip = new ZipFile(apk)) {
            Map<String, Boolean> dex = new LinkedHashMap<>();
            java.util.Enumeration<? extends ZipEntry> names = zip.entries();
            while (names.hasMoreElements()) {
                ZipEntry entry = names.nextElement();
                String name = entry.getName();
                if (name.endsWith("/")) continue;
                if (name.endsWith(".dex") && !name.contains("/")) {
                    dex.put(name, false);
                    continue;
                }
                if (name.startsWith("assets/") || name.startsWith("res/")
                        || name.startsWith("lib/") || name.equals("AndroidManifest.xml")
                        || name.equals("resources.arsc")) {
                    result.entries.add(new Entry(name, entry.getSize(), false));
                }
            }
            for (String name : dex.keySet()) {
                result.entries.add(0, new Entry(name, zip.getEntry(name).getSize(), true));
            }
            result.dexCount = dex.size();
        } catch (IOException error) {
            result.error = "Could not open the APK: " + error.getMessage();
        }
        return result;
    }

    /** The base APK for a package, or "" when the system hides it. */
    static String apkPath(Context context, String packageName) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(packageName, 0);
            ApplicationInfo app = info.applicationInfo;
            if (app == null || app.sourceDir == null) return "";
            File file = new File(app.sourceDir);
            return file.exists() ? file.getAbsolutePath() : "";
        } catch (PackageManager.NameNotFoundException | RuntimeException missing) {
            return "";
        }
    }

    static final class Content {
        String text = "";
        byte[] bytes;
        boolean binary;
        String note = "";
    }

    /** Extracts one entry. Resources are compiled, so they are described, not decoded. */
    static Content read(Context context, String packageName, String path) {
        Content content = new Content();
        String[] parts = path.split(":");
        String entryName = parts.length > 1 ? parts[parts.length - 1] : path;
        String apk = apkPath(context, packageName);
        if (apk.isEmpty()) {
            content.note = "The APK is not readable on this device.";
            return content;
        }
        try (ZipFile zip = new ZipFile(new File(apk))) {
            ZipEntry entry = zip.getEntry(entryName);
            if (entry == null) {
                content.note = "That file is no longer in the APK.";
                return content;
            }
            try (InputStream in = zip.getInputStream(entry)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[16 * 1024];
                int read;
                long total = 0;
                while ((read = in.read(buffer)) > 0) {
                    total += read;
                    if (total > 512 * 1024) {
                        content.note = "This file is larger than 512 KB, so only the start is shown.";
                        out.write(buffer, 0, Math.min(read, 64 * 1024));
                        break;
                    }
                    out.write(buffer, 0, read);
                }
                content.bytes = out.toByteArray();
            }
            if (entryName.endsWith(".dex")) {
                content.text = Dex.dump(content.bytes);
                content.note = "Dex is bytecode. Java sources are not inside the APK — " +
                        "this is the class structure, methods and string constants.";
            } else if (entryName.equals("AndroidManifest.xml") || entryName.equals("resources.arsc")
                    || entryName.startsWith("res/")) {
                content.binary = true;
                content.text = describe(entryName, content.bytes);
                content.note = "Compiled Android resource (binary XML/ARSC). The values can be " +
                        "read with aapt2 on a computer; the app's own manifest is shown decoded " +
                        "on the detail screen.";
            } else if (looksText(content.bytes)) {
                content.text = new String(content.bytes, StandardCharsets.UTF_8);
            } else {
                content.binary = true;
                content.text = Strings.extract(content.bytes);
                content.note = "Binary file. Showing the readable strings inside it.";
            }
        } catch (IOException error) {
            content.note = "Could not read the file: " + error.getMessage();
        }
        return content;
    }

    private static String describe(String name, byte[] bytes) {
        StringBuilder out = new StringBuilder();
        out.append(name).append('\n');
        out.append(bytes.length).append(" bytes of compiled data.\n\n");
        out.append(Strings.extract(bytes));
        return out.toString();
    }

    private static boolean looksText(byte[] bytes) {
        int limit = Math.min(bytes.length, 2048);
        if (limit == 0) return true;
        int odd = 0;
        for (int i = 0; i < limit; i++) {
            int b = bytes[i] & 0xFF;
            if (b == 0) return false;
            if (b < 9) odd++;
        }
        return odd < limit / 100 + 1;
    }

    /** A very small dex reader: header, strings, class names and method names. */
    static final class Dex {
        static String dump(byte[] dex) {
            if (dex.length < 112) return "Not a dex file.";
            ByteBuffer buffer = ByteBuffer.wrap(dex).order(ByteOrder.LITTLE_ENDIAN);
            int stringIds = buffer.getInt(56);
            int stringOff = buffer.getInt(60);
            int typeIds = buffer.getInt(64);
            int typeOff = buffer.getInt(68);
            // Header: string, type, proto, field, method and class-def ids each
            // occupy a (count, offset) pair from byte 56 onwards.
            int methodIds = buffer.getInt(88);
            int methodOff = buffer.getInt(92);
            int classDefsSize = buffer.getInt(96);
            int classDefs = buffer.getInt(100);

            String[] strings = new String[Math.min(stringIds, 100000)];
            for (int i = 0; i < strings.length; i++) {
                strings[i] = string(buffer, buffer.getInt(stringOff + i * 4));
            }
            List<String> types = new ArrayList<>();
            for (int i = 0; i < Math.min(typeIds, 20000); i++) {
                int index = buffer.getInt(typeOff + i * 4);
                types.add(index >= 0 && index < strings.length ? strings[index] : "?");
            }
            StringBuilder out = new StringBuilder();
            out.append("classes ").append(classDefsSize)
                    .append(" · methods ").append(methodIds)
                    .append(" · strings ").append(stringIds).append("\n\n");

            out.append("CLASSES\n");
            int shown = 0;
            for (int i = 0; i < Math.min(classDefsSize, 300); i++) {
                int classIndex = buffer.getInt(classDefs + i * 32);
                if (classIndex < 0 || classIndex >= types.size()) continue;
                out.append("  ").append(types.get(classIndex)).append('\n');
                shown++;
            }
            if (classDefsSize > shown) out.append("  … ").append(classDefsSize - shown).append(" more\n");

            out.append("\nMETHODS (first 200)\n");
            for (int i = 0; i < Math.min(methodIds, 200); i++) {
                int classIndex = buffer.getShort(methodOff + i * 8) & 0xFFFF;
                int nameIndex = buffer.getInt(methodOff + i * 8 + 4);
                String owner = classIndex < types.size() ? types.get(classIndex) : "?";
                String name = nameIndex < strings.length ? strings[nameIndex] : "?";
                out.append("  ").append(owner).append("->").append(name).append('\n');
            }
            return out.toString();
        }

        private static String string(ByteBuffer buffer, int offset) {
            try {
                int at = offset;
                // uleb128 length, then modified UTF-8 bytes ending in NUL
                int length = 0, shift = 0, value;
                do {
                    value = buffer.get(at++) & 0xFF;
                    length |= (value & 0x7F) << shift;
                    shift += 7;
                } while ((value & 0x80) != 0 && shift < 35);
                int limit = Math.min(length, 512);
                byte[] bytes = new byte[limit];
                for (int i = 0; i < limit; i++) bytes[i] = buffer.get(at + i);
                return new String(bytes, StandardCharsets.UTF_8);
            } catch (RuntimeException error) {
                return "?";
            }
        }
    }

    /** Printable runs of ASCII from any binary blob. */
    static final class Strings {
        static String extract(byte[] bytes) {
            StringBuilder out = new StringBuilder();
            StringBuilder run = new StringBuilder();
            int lines = 0;
            for (byte value : bytes) {
                int b = value & 0xFF;
                if (b >= 32 && b < 127) {
                    run.append((char) b);
                } else {
                    if (run.length() >= 4) {
                        out.append(run).append('\n');
                        if (++lines > 400) {
                            out.append("… (truncated)\n");
                            return out.toString();
                        }
                    }
                    run.setLength(0);
                }
            }
            if (run.length() >= 4) out.append(run).append('\n');
            return out.toString();
        }
    }

    static String[] entryNames(Result result) {
        String[] names = new String[result.entries.size()];
        for (int i = 0; i < names.length; i++) names[i] = result.entries.get(i).path;
        return names;
    }
}
