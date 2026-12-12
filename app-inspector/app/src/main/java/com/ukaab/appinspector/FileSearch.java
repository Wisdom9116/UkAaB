package com.ukaab.appinspector;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Search and grouping for the file lists inside an APK.
 *
 * <p>A big APK has thousands of entries, and scrolling to one of them is the slowest part of
 * the whole app. This turns a list into something you can find a file in: free-text matching
 * with a few shorthands, plus grouping by folder with the count in each.
 *
 * <p>Matching rules, cheapest to most clever:
 * <ul>
 *   <li>Plain text matches the path anywhere, case-insensitively.</li>
 *   <li>Several words all have to match, in any order ({@code lib arm64} finds
 *       {@code lib/arm64-v8a/libgame.so}).</li>
 *   <li>{@code *.png} or {@code .png} matches names ending in that extension.</li>
 *   <li>{@code classes} matches the file name exactly before anything else, so the exact name
 *       sorts to the top rather than being buried.</li>
 * </ul>
 */
final class FileSearch {

    private FileSearch() {
    }

    /** The folder an entry lives in: "assets/img/hero.png" → "assets/img", top level → "". */
    static String folderOf(String path) {
        int slash = path.lastIndexOf('/');
        return slash < 0 ? "" : path.substring(0, slash);
    }

    /** Just the file name: "assets/img/hero.png" → "hero.png". */
    static String nameOf(String path) {
        int slash = path.lastIndexOf('/');
        return slash < 0 ? path : path.substring(slash + 1);
    }

    /** The top-level bucket an entry belongs to: "assets/img/x.png" → "assets". */
    static String groupOf(String path) {
        int slash = path.indexOf('/');
        return slash < 0 ? "(top level)" : path.substring(0, slash);
    }

    /**
     * True when the entry should be shown for this query. An empty query matches everything.
     */
    static boolean matches(String path, String query) {
        String text = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        if (text.isEmpty()) return true;
        String lower = path.toLowerCase(Locale.ROOT);
        String name = nameOf(lower);

        // "*.png", "png" written as an extension, or ".dex"
        if (text.startsWith("*.")) {
            return name.endsWith(text.substring(1));
        }
        if (text.startsWith(".") && text.indexOf(' ') < 0 && text.indexOf('/') < 0) {
            return name.endsWith(text);
        }
        // "ext:png" is the same thing spelled out.
        if (text.startsWith("ext:")) {
            String ext = text.substring(4).trim();
            if (ext.isEmpty()) return true;
            String dotted = ext.startsWith(".") ? ext : "." + ext;
            return name.endsWith(dotted);
        }

        // Every word has to appear somewhere in the path, in any order.
        boolean all = true;
        for (String word : text.split("\\s+")) {
            if (word.isEmpty()) continue;
            if (!lower.contains(word)) {
                all = false;
                break;
            }
        }
        return all;
    }

    /** Sorts a filtered list so the closest match is first: exact name, then name, then path. */
    static List<PackageFiles.Entry> rank(List<PackageFiles.Entry> entries, String query) {
        List<PackageFiles.Entry> out = new ArrayList<>(entries);
        String text = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        if (text.isEmpty()) {
            out.sort((a, b) -> a.path.compareToIgnoreCase(b.path));
            return out;
        }
        final String wanted = text.startsWith("*.") ? "" : text;
        out.sort((a, b) -> {
            String nameA = nameOf(a.path).toLowerCase(Locale.ROOT);
            String nameB = nameOf(b.path).toLowerCase(Locale.ROOT);
            int scoreA = score(a.path, nameA, wanted);
            int scoreB = score(b.path, nameB, wanted);
            if (scoreA != scoreB) return Integer.compare(scoreA, scoreB);
            int byName = Integer.compare(nameA.length(), nameB.length());
            if (byName != 0) return byName;
            return a.path.compareToIgnoreCase(b.path);
        });
        return out;
    }

    private static int score(String path, String name, String query) {
        if (query.isEmpty()) return 1;
        if (name.equals(query)) return 0;
        if (name.startsWith(query)) return 1;
        if (name.contains(query)) return 2;
        int slash = path.lastIndexOf('/');
        if (slash >= 0 && path.substring(0, slash).toLowerCase(Locale.ROOT).contains(query)) return 3;
        return 4;
    }

    /** Filters with {@link #matches} and orders the result with {@link #rank}. */
    static List<PackageFiles.Entry> filter(List<PackageFiles.Entry> entries, String query) {
        List<PackageFiles.Entry> kept = new ArrayList<>();
        for (PackageFiles.Entry entry : entries) {
            if (matches(entry.path, query)) kept.add(entry);
        }
        return rank(kept, query);
    }

    /** Group name → how many entries are in that group, in a stable order. */
    static Map<String, Integer> groups(List<PackageFiles.Entry> entries) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (PackageFiles.Entry entry : entries) {
            String group = groupOf(entry.path);
            Integer seen = counts.get(group);
            counts.put(group, seen == null ? 1 : seen + 1);
        }
        return counts;
    }
}
