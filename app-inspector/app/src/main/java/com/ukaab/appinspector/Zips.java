package com.ukaab.appinspector;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Packs the Studio's working folder into a zip and shares it without AndroidX. */
final class Zips {
    static final String AUTHORITY = "com.ukaab.appinspector.exports";

    interface IndexTransform {
        String apply(String html);
    }

    private Zips() {
    }

    static File exportsDir(Context context) {
        File dir = new File(context.getCacheDir(), "exports");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    static void write(File folder, File zip, IndexTransform transform) throws IOException {
        File parent = zip.getParentFile();
        if (parent != null) parent.mkdirs();
        try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(zip))) {
            add(folder, "", out, transform);
        }
    }

    private static void add(File folder, String prefix, ZipOutputStream out,
                            IndexTransform transform) throws IOException {
        File[] children = folder.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child.getName().startsWith(".version")) continue;
            String entry = prefix + child.getName();
            if (child.isDirectory()) {
                // A .studio folder only holds local settings; keep the zip clean.
                if (child.getName().equals(".studio")) continue;
                out.putNextEntry(new ZipEntry(entry + "/"));
                out.closeEntry();
                add(child, entry + "/", out, transform);
                continue;
            }
            out.putNextEntry(new ZipEntry(entry));
            if (entry.equals("index.html") && transform != null) {
                out.write(transform.apply(read(child)).getBytes("UTF-8"));
            } else {
                try (FileInputStream in = new FileInputStream(child)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) > 0) out.write(buffer, 0, read);
                }
            }
            out.closeEntry();
        }
    }

    private static String read(File file) throws IOException {
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] bytes = in.readAllBytes();
            return new String(bytes, "UTF-8");
        }
    }

    /** A content:// URI backed by {@link ExportsProvider}. */
    /** A uri for a staged install, served by {@link ExportsProvider} under /installs/. */
    static Uri install(Context context, File file) {
        return new Uri.Builder().scheme("content").authority(AUTHORITY)
                .appendPath("installs").appendPath(file.getName()).build();
    }

    static Uri share(Context context, File file) {
        return new Uri.Builder()
                .scheme("content")
                .authority(AUTHORITY)
                .appendPath(file.getName())
                .build();
    }

    /** Same provider, for a repacked APK. */
    static Uri shareApk(Context context, File file) {
        return share(context, file);
    }
}
