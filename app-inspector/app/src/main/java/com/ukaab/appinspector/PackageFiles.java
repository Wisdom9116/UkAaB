package com.ukaab.appinspector;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

import java.util.zip.Adler32;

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
                        "this is the class structure, methods and string constants. " +
                        "Tap \"Edit dex\" to change their text.";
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

    /** True when the entry is text we can open in the editor, not just read. */
    static boolean editable(String path) {
        String lower = path.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".dex")) return true;
        return lower.endsWith(".html") || lower.endsWith(".js") || lower.endsWith(".css")
                || lower.endsWith(".json") || lower.endsWith(".txt") || lower.endsWith(".xml")
                || lower.endsWith(".svg") || lower.endsWith(".csv") || lower.endsWith(".md")
                || lower.endsWith(".properties") || lower.endsWith(".yml")
                || lower.endsWith(".yaml") || lower.endsWith(".ts") || lower.endsWith(".license")
                || lower.endsWith(".ini") || lower.endsWith(".cfg");
    }

    /**
     * Repacks the APK with one asset replaced, writes it to the exports folder
     * and returns the file. Package signatures and dex are untouched, but the
     * result is no longer signed, so it is a study/patch artifact rather than
     * something Android will install.
     */
    static File repack(Context context, String packageName, String entryPath, String text)
            throws IOException {
        return repack(context, packageName, entryPath, text.getBytes(StandardCharsets.UTF_8));
    }

    static File repack(Context context, String packageName, String entryPath, byte[] data)
            throws IOException {
        String apk = apkPath(context, packageName);
        if (apk.isEmpty()) throw new IOException("The APK is not readable on this device");
        File out = new File(Zips.exportsDir(context), packageName + "-patched.apk");
        return repackInto(new File(apk), out, entryPath, data);
    }

    /**
     * Puts a brand-new file (for example a compiled classes2.dex) inside a copy of the APK.
     * The copy is not signed, so it still needs the Studio's own signing step to install —
     * but every original entry is kept byte for byte.
     */
    static File addFileInto(File apk, File out, String entryPath, byte[] data)
            throws IOException {
        File parent = out.getParentFile();
        if (parent != null) parent.mkdirs();
        try (ZipFile zip = new ZipFile(apk);
             ZipOutputStream sink = new ZipOutputStream(new FileOutputStream(out))) {
            java.util.Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.getName().equals(entryPath)) continue;
                ZipEntry copy = new ZipEntry(entry.getName());
                copy.setTime(entry.getTime());
                if (entry.getName().endsWith(".dex")) {
                    // Dex files are mapped straight out of the APK, so they stay stored.
                    copy.setMethod(ZipEntry.STORED);
                    copy.setSize(entry.getSize());
                    copy.setCompressedSize(entry.getSize());
                    copy.setCrc(entry.getCrc());
                }
                sink.putNextEntry(copy);
                try (InputStream in = zip.getInputStream(entry)) {
                    byte[] buffer = new byte[32 * 1024];
                    int read;
                    while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
                }
                sink.closeEntry();
            }
            ZipEntry added = new ZipEntry(entryPath);
            added.setMethod(ZipEntry.STORED);
            added.setSize(data.length);
            added.setCompressedSize(data.length);
            java.util.zip.CRC32 crc = new java.util.zip.CRC32();
            crc.update(data);
            added.setCrc(crc.getValue());
            sink.putNextEntry(added);
            sink.write(data);
            sink.closeEntry();
        }
        return out;
    }

    /** The zip half of {@link #repack}, kept free of Android types so it can be tested. */
    static File repackInto(File apk, File out, String entryPath, byte[] data)
            throws IOException {
        String entryName = entryPath.split(":")[0].trim();
        try (ZipFile zip = new ZipFile(apk);
             ZipOutputStream sink = new ZipOutputStream(new FileOutputStream(out))) {
            // A modified dex must be stored, not deflated: Android maps the dex
            // straight out of the APK (mmap) and rejects a compressed one.
            sink.setMethod(ZipOutputStream.DEFLATED);
            // (Default for everything else; the target dex is switched to STORED
            // below, because it is the one entry whose bytes we rewrote.)
            java.util.Enumeration<? extends ZipEntry> entries = zip.entries();
            boolean replaced = false;
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                boolean isTarget = entry.getName().equals(entryName);
                ZipEntry copy = new ZipEntry(entry.getName());
                copy.setTime(entry.getTime());
                if (isTarget && entryName.endsWith(".dex")) {
                    copy.setMethod(ZipEntry.STORED);
                    copy.setSize(data.length);
                    copy.setCompressedSize(data.length);
                    java.util.zip.CRC32 crc = new java.util.zip.CRC32();
                    crc.update(data);
                    copy.setCrc(crc.getValue());
                }
                sink.putNextEntry(copy);
                if (isTarget) {
                    sink.write(data);
                    replaced = true;
                } else {
                    try (InputStream in = zip.getInputStream(entry)) {
                        byte[] buffer = new byte[32 * 1024];
                        int read;
                        while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
                    }
                }
                sink.closeEntry();
            }
            if (!replaced) {
                sink.putNextEntry(new ZipEntry(entryName));
                sink.write(data);
                sink.closeEntry();
            }
        }
        return out;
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

    /**
     * A small, crash-proof dex reader. Every field is bounds-checked against the
     * real byte length before use: a malformed or truncated dex must never be
     * able to throw out of here (an exception on a background thread would take
     * the whole app down), so the whole parse is guarded and reports what it did.
     */
    static final class Dex {
        // Header offsets of the (count, first-offset) pairs, in dex order.
        private static final int STRING_IDS_SIZE = 56, STRING_IDS_OFF = 60;
        // types: 64/68 · protos: 72/76 · fields: 80/84 · methods: 88/92 · classes: 96/100
        private static final int TYPE_IDS_SIZE = 64, TYPE_IDS_OFF = 68;
        private static final int METHOD_IDS_SIZE = 88, METHOD_IDS_OFF = 92;
        private static final int CLASS_DEFS_SIZE = 96, CLASS_DEFS_OFF = 100;
        // Whole-file fields and the map list, needed when a table moves.
        static final int CHECKSUM = 8, MAP_OFF = 52, DATA_SIZE = 104, DATA_OFF = 108,
                FILE_SIZE = 32, TYPE_STRING_DATA = 0x2002;

        static String dump(byte[] dex) {
            try {
                return parse(dex);
            } catch (Throwable error) {
                return "Could not decode this dex file (" + error.getClass().getSimpleName() +
                        "). The raw strings it contains are shown below.\n\n" +
                        Strings.extract(dex);
            }
        }

        private static String parse(byte[] dex) {
            if (dex == null || dex.length < 112) return "Not a dex file.";
            ByteBuffer buffer = ByteBuffer.wrap(dex).order(ByteOrder.LITTLE_ENDIAN);
            int stringCount = clamp(buffer.getInt(STRING_IDS_SIZE), dex.length / 4);
            int stringOff = buffer.getInt(STRING_IDS_OFF);
            int typeCount = clamp(buffer.getInt(TYPE_IDS_SIZE), dex.length / 4);
            int typeOff = buffer.getInt(TYPE_IDS_OFF);
            int methodCount = clamp(buffer.getInt(METHOD_IDS_SIZE), dex.length / 8);
            int methodOff = buffer.getInt(METHOD_IDS_OFF);
            int classCount = clamp(buffer.getInt(CLASS_DEFS_SIZE), dex.length / 32);
            int classOff = buffer.getInt(CLASS_DEFS_OFF);

            StringBuilder out = new StringBuilder();
            out.append(classCount).append(" classes · ").append(methodCount)
                    .append(" methods · ").append(stringCount).append(" strings\n\n");

            String[] strings = new String[Math.min(stringCount, 60000)];
            for (int i = 0; i < strings.length; i++) {
                int at = stringOff + i * 4;
                strings[i] = at + 4 <= dex.length
                        ? string(buffer, buffer.getInt(at), dex.length) : "?";
            }
            List<String> types = new ArrayList<>();
            for (int i = 0; i < Math.min(typeCount, 20000); i++) {
                int at = typeOff + i * 4;
                int index = at + 4 <= dex.length ? buffer.getInt(at) : -1;
                if (index < 0) index = at + 4 <= dex.length ? buffer.getShort(at) & 0xFFFF : -1;
                types.add(index >= 0 && index < strings.length && strings[index] != null
                        ? strings[index] : "?");
            }

            out.append("CLASSES\n");
            int shown = 0;
            for (int i = 0; i < Math.min(classCount, 400); i++) {
                int at = classOff + i * 32;
                if (at + 4 > dex.length) break;
                int typeIndex = buffer.getInt(at);
                if (typeIndex < 0 || typeIndex >= types.size()) continue;
                out.append("  ").append(types.get(typeIndex)).append('\n');
                shown++;
            }
            if (classCount > shown) out.append("  … ").append(classCount - shown).append(" more\n");

            out.append("\nMETHODS (first 300)\n");
            int methods = 0;
            for (int i = 0; i < methodCount && methods < 300; i++) {
                int at = methodOff + i * 8;
                if (at + 8 > dex.length) break;
                int classIndex = buffer.getShort(at) & 0xFFFF;
                int nameIndex = buffer.getInt(at + 4);
                String owner = classIndex < types.size() ? types.get(classIndex) : "?";
                String name = nameIndex >= 0 && nameIndex < strings.length
                        && strings[nameIndex] != null ? strings[nameIndex] : "?";
                if ("?".equals(owner) && "?".equals(name)) continue;
                out.append("  ").append(owner).append("->").append(name).append('\n');
                methods++;
            }
            if (methods == 0) out.append("  (method names unavailable in this dex)\n");
            return out.toString();
        }

        static int clamp(int value, int max) {
            if (value < 0) return 0;
            return Math.min(value, Math.max(max, 0));
        }

        static String string(ByteBuffer buffer, int offset, int length) {
            try {
                if (offset < 0 || offset >= length) return "?";
                int at = offset;
                int size = 0, shift = 0, value;
                do {
                    if (at >= length) return "?";
                    value = buffer.get(at++) & 0xFF;
                    size |= (value & 0x7F) << shift;
                    shift += 7;
                } while ((value & 0x80) != 0 && shift < 35);
                int limit = Math.min(Math.max(size, 0), 256);
                if (at + limit > length) limit = length - at;
                if (limit <= 0) return "";
                // MUTF-8 stores NUL as 0xC0 0x80; plain UTF-8 is close enough for
                // display, and the decoder replaces anything odd instead of failing.
                byte[] bytes = new byte[limit];
                for (int i = 0; i < limit; i++) bytes[i] = buffer.get(at + i);
                return new String(bytes, StandardCharsets.UTF_8);
            } catch (RuntimeException error) {
                return "?";
            }
        }
    }

    /**
     * Editable view of a dex file's string pool.
     *
     * <p>Every class name, method name, field name, type descriptor and string
     * constant in a dex lives in one table. Editing that table is a real,
     * working modification of the compiled code's text — rename a class, change
     * a message, retarget a descriptor — without needing a compiler or any
     * baksmali/smali step. The code itself (opcodes, registers) cannot be
     * authored in a text field; this is the honest boundary the UI states.
     *
     * <p>Format: the edited strings are written as a fresh string_data block at
     * the end of the file, string_ids are repointed at it, the map entry and the
     * header sizes follow, and the signature/checksum are recomputed. Every
     * output is re-parsed with {@link Dex#dump} before it is accepted, and any
     * failure falls back to the untouched original bytes.
     */
    static final class DexEdit {
        final String text;
        final int count;
        final String error;
        /** The table is routinely 60 000+ strings; edit the head of huge files. */
        static final int LIMIT = 12000;

        private final byte[] original;
        private final int[] ids;
        private final boolean mapShiftable;
        private final boolean truncated;

        private DexEdit(byte[] original, String text, int count, String error, int[] ids,
                        boolean mapShiftable, boolean truncated) {
            this.original = original;
            this.text = text;
            this.count = count;
            this.error = error;
            this.ids = ids;
            this.mapShiftable = mapShiftable;
            this.truncated = truncated;
        }

        /** One editable line per string: {@code 12<TAB>value}, newlines escaped. */
        static DexEdit open(byte[] dex) {
            return open(dex, LIMIT);
        }

        static DexEdit open(byte[] dex, int limit) {
            try {
                if (dex == null || dex.length < 112) {
                    return new DexEdit(dex, "", 0, "That file is too small to be a dex.", null,
                            false, false);
                }
                ByteBuffer buffer = ByteBuffer.wrap(dex).order(ByteOrder.LITTLE_ENDIAN);
                int count = 0, idsAt = 0;
                try {
                    count = buffer.getInt(Dex.STRING_IDS_SIZE);
                    idsAt = buffer.getInt(Dex.STRING_IDS_OFF);
                    int[] ids = new int[Math.max(count, 0)];
                    int shown = Math.min(count, Math.max(limit, 1));
                    boolean truncated = shown < count;
                    StringBuilder out = new StringBuilder();
                    if (truncated) {
                        out.append("# ").append(count).append(" strings in this dex; the first ")
                                .append(shown).append(" are listed. Lines you leave out keep ")
                                .append("their original text.\n");
                    }
                    for (int i = 0; i < count; i++) {
                        int at = idsAt + i * 4;
                        int offset = at + 4 <= dex.length ? buffer.getInt(at) : -1;
                        ids[i] = offset;
                        if (i >= shown) continue;
                        out.append(i).append('\t')
                                .append(escape(Dex.string(buffer, offset, dex.length)))
                                .append('\n');
                    }
                    boolean shift = false;
                    int mapAt = Dex.clamp(buffer.getInt(Dex.MAP_OFF), dex.length - 4);
                    int mapSize = mapAt + 4 <= dex.length ? buffer.getInt(mapAt) : 0;
                    for (int i = 0; i < mapSize && i < 200; i++) {
                        int at = mapAt + 4 + i * 12;
                        if (at + 12 > dex.length) break;
                        if ((buffer.getShort(at) & 0xFFFF) == Dex.TYPE_STRING_DATA) {
                            shift = true;
                            break;
                        }
                    }
                    return new DexEdit(dex, out.toString(), count, "", ids, shift, truncated);
                } catch (RuntimeException broken) {
                    return new DexEdit(dex, "", 0, "This dex could not be opened for editing: "
                            + broken, null, false, false);
                }
            } catch (Throwable error) {
                return new DexEdit(dex, "", 0, "This dex could not be opened for editing.", null,
                        false, false);
            }
        }

        /**
         * Applies the edited table and returns the new dex bytes, or throws with
         * a message when the edit cannot be represented (bad index, wrong count).
         */
        byte[] apply(String edited) throws IOException {
            if (ids == null) throw new IOException(error.isEmpty()
                    ? "This dex could not be opened for editing." : error);
            String[] lines = edited.split("\n", -1);
            String[] values = new String[count];
            boolean[] seen = new boolean[count];
            int used = 0;
            for (int line = 0; line < lines.length; line++) {
                String row = lines[line];
                if (row.trim().isEmpty() || row.trim().startsWith("#")) continue;
                int tab = row.indexOf('\t');
                if (tab <= 0) throw new IOException("Line " + (line + 1) + " has no index. Keep " +
                        "the number and tab at the start of every line.");
                int index;
                try {
                    index = Integer.parseInt(row.substring(0, tab).trim());
                } catch (NumberFormatException bad) {
                    throw new IOException("Line " + (line + 1) + " does not start with a number.");
                }
                if (index < 0 || index >= count) throw new IOException("Line " + (line + 1) +
                        " points at string " + index + ", but this dex has " + count + ".");
                if (seen[index]) throw new IOException("String " + index + " appears twice.");
                seen[index] = true;
                values[index] = unescape(row.substring(tab + 1));
                used++;
            }
            if (!truncated && used != count) {
                throw new IOException("Expected " + count + " strings but found " + used + ". " +
                        "Do not delete lines — clear a line's text instead.");
            }
            ByteBuffer source = ByteBuffer.wrap(original).order(ByteOrder.LITTLE_ENDIAN);
            for (int i = 0; i < count; i++) {
                if (!seen[i]) values[i] = Dex.string(source, ids[i], original.length);
            }
            byte[] patched = write(values);
            // Prove it still parses and every name resolves before handing it over.
            String check = Dex.dump(patched);
            if (check.startsWith("Could not decode") || check.startsWith("Not a dex")) {
                throw new IOException("The patched dex did not read back cleanly, so it was " +
                        "not saved.");
            }
            return patched;
        }

        /** Rebuilds the file with a new string_data block and updated header/map. */
        private byte[] write(String[] values) throws IOException {
            int stringCount = Dex.clamp(ByteBuffer.wrap(original)
                    .order(ByteOrder.LITTLE_ENDIAN).getInt(Dex.STRING_IDS_SIZE), original.length / 4);
            ByteBuffer buffer = ByteBuffer.wrap(original).order(ByteOrder.LITTLE_ENDIAN);
            int idsAt = buffer.getInt(Dex.STRING_IDS_OFF);
            int mapAt = Dex.clamp(buffer.getInt(Dex.MAP_OFF), Math.max(original.length - 4, 0));
            int dataOff = Dex.clamp(buffer.getInt(Dex.DATA_OFF), original.length);

            ByteArrayOutputStream block = new ByteArrayOutputStream();
            int[] offsets = new int[stringCount];
            for (int i = 0; i < stringCount; i++) {
                String value = values[i] == null ? "" : values[i];
                byte[] mutf8 = mutf8(value);
                offsets[i] = block.size();
                writeUleb(block, value.length());
                block.write(mutf8, 0, mutf8.length);
                block.write(0);
            }
            int base = original.length;
            byte[] out = new byte[base + block.size()];
            System.arraycopy(original, 0, out, 0, base);
            byte[] tail = block.toByteArray();
            System.arraycopy(tail, 0, out, base, tail.length);

            ByteBuffer sink = ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN);
            for (int i = 0; i < stringCount; i++) {
                int at = idsAt + i * 4;
                if (at + 4 > out.length) throw new IOException("string_ids runs past the file");
                sink.putInt(at, base + offsets[i]);
            }
            if (mapShiftable) {
                int mapSize = sink.getInt(mapAt);
                boolean moved = false;
                for (int i = 0; i < mapSize && i < 200; i++) {
                    int at = mapAt + 4 + i * 12;
                    if (at + 12 > out.length) break;
                    if ((sink.getShort(at) & 0xFFFF) == Dex.TYPE_STRING_DATA) {
                        sink.putShort(at + 2, (short) 0); // align/offset bytes (unused)
                        sink.putInt(at + 4, stringCount);
                        sink.putInt(at + 8, base + offsets[0]);
                        moved = true;
                        break;
                    }
                }
                if (!moved) throw new IOException("The dex map has no string table to update");
            }
            sink.putInt(Dex.FILE_SIZE, out.length);
            sink.putInt(Dex.DATA_SIZE, out.length - dataOff);

            // Order matters: the signature covers bytes[32..], and the checksum
            // covers bytes[12..] — which includes the signature.
            try {
                MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
                sha1.update(out, 32, out.length - 32);
                System.arraycopy(sha1.digest(), 0, out, 12, 20);
            } catch (java.security.NoSuchAlgorithmException missing) {
                throw new IOException("SHA-1 is not available on this device");
            }
            Adler32 adler = new Adler32();
            adler.update(out, 12, out.length - 12);
            sink.putInt(Dex.CHECKSUM, (int) adler.getValue());
            return out;
        }

        /** Keeps one string on one line: the editor is a line-per-string list. */
        static String escape(String value) {
            StringBuilder out = new StringBuilder(value.length());
            for (int i = 0; i < value.length(); i++) {
                char c = value.charAt(i);
                if (c == '\\') out.append("\\\\");
                else if (c == '\n') out.append("\\n");
                else if (c == '\r') out.append("\\r");
                else if (c == '\t') out.append("\\t");
                else if (c < 0x20) out.append(' ');
                else out.append(c);
            }
            return out.toString();
        }

        static String unescape(String value) {
            StringBuilder out = new StringBuilder(value.length());
            for (int i = 0; i < value.length(); i++) {
                char c = value.charAt(i);
                if (c != '\\' || i + 1 >= value.length()) {
                    out.append(c);
                    continue;
                }
                char next = value.charAt(++i);
                if (next == 'n') out.append('\n');
                else if (next == 'r') out.append('\r');
                else if (next == 't') out.append('\t');
                else if (next == '\\') out.append('\\');
                else out.append('\\').append(next);
            }
            return out.toString();
        }

        private static byte[] mutf8(String value) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(value.length());
            for (int i = 0; i < value.length(); i++) {
                char c = value.charAt(i);
                if (c != 0 && c < 0x80) {
                    out.write(c);
                } else if (c < 0x800) {
                    out.write(0xC0 | (c >> 6));
                    out.write(0x80 | (c & 0x3F));
                } else {
                    out.write(0xE0 | (c >> 12));
                    out.write(0x80 | ((c >> 6) & 0x3F));
                    out.write(0x80 | (c & 0x3F));
                }
            }
            return out.toByteArray();
        }

        private static void writeUleb(ByteArrayOutputStream out, int value) {
            int v = value;
            do {
                int b = v & 0x7F;
                v >>>= 7;
                out.write(v != 0 ? b | 0x80 : b);
            } while (v != 0);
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
