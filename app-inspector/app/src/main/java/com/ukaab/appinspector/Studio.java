package com.ukaab.appinspector;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Studio: browse, edit and run the game that ships inside this app, then save a
 * renamed copy and export it as a zip.
 *
 * <p>The editor is plain framework widgets; the preview is a WebView that serves
 * the working directory from disk under a synthetic HTTPS origin, exactly like
 * an offline app would. A tiny JavaScript bridge reports console errors back to
 * the editor so a broken edit is easy to find.
 */
final class Studio {
    private static final String ORIGIN = "https://studio.local/";
    private static final String SETTING_TITLE = "title";
    private static final String SETTING_NAME = "name";

    private static final String[] EDITABLE = {
            "index.html", "style.css", "engine.js", "game.js", "scene.js",
            "marbles.js", "sound.js", "README.txt",
    };

    private final Activity activity;
    private File root;
    private File settings;
    private String packageName = "com.ukaab.bubbleskies";
    /** Which app the APK file browser reads; null means the bundled game. */
    private String currentPackage;
    private String appLabel = "Bubble Skies";

    Studio(Activity activity) {
        this.activity = activity;
        this.root = new File(activity.getCacheDir(), "studio");
        this.settings = new File(activity.getCacheDir(), "studio-settings");
    }

    // ------------------------------------------------------------ file access

    /** Copies the bundled game into a writable working folder on first run. */
    @SuppressWarnings("ResultOfMethodCallIgnored")
    void hydrate() {
        File stamp = new File(root, ".version");
        String version = buildStamp();
        if (stamp.exists() && version.equals(read(stamp))) return;
        deleteTree(root);
        root.mkdirs();
        hydrateFolder(activity.getAssets(), "studio", root);
        write(stamp, version);
    }

    private String buildStamp() {
        try {
            return String.valueOf(activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0).lastUpdateTime);
        } catch (Exception ignored) {
            return "1";
        }
    }

    private void hydrateFolder(AssetManager assets, String path, File target) {
        try {
            String[] names = assets.list(path);
            if (names == null || names.length == 0) {
                // A name with no children is a file.
                copy(assets.open(path), target);
                return;
            }
            target.mkdirs();
            for (String name : names) hydrateFolder(assets, path + "/" + name, new File(target, name));
        } catch (IOException ignored) {
            // A partial copy still opens; the user can reset the project.
        }
    }

    private static void copy(InputStream in, File out) throws IOException {
        out.getParentFile().mkdirs();
        try (InputStream source = in; FileOutputStream sink = new FileOutputStream(out)) {
            byte[] buffer = new byte[16 * 1024];
            int read;
            while ((read = source.read(buffer)) > 0) sink.write(buffer, 0, read);
        }
    }

    private static void deleteTree(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteTree(child);
        file.delete();
    }

    private static String read(File file) {
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] bytes = new byte[(int) file.length()];
            int offset = 0;
            int count;
            while (offset < bytes.length && (count = in.read(bytes, offset, bytes.length - offset)) > 0) {
                offset += count;
            }
            return new String(bytes, 0, offset, StandardCharsets.UTF_8);
        } catch (IOException missing) {
            return "";
        }
    }

    private static void write(File file, String text) {
        file.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
            // Editing is best effort; the editor shows what could be saved.
        }
    }

    private File file(String name) {
        return new File(root, name);
    }

    private String title() {
        if (packageName != null) {
            String custom = read(new File(settings, SETTING_TITLE + "-" + packageName)).trim();
            return custom.isEmpty() ? appLabel : custom;
        }
        String custom = read(new File(settings, SETTING_TITLE)).trim();
        return custom.isEmpty() ? "Bubble Skies" : custom;
    }

    private String cloneName() {
        String name = title().toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        return name.isEmpty() ? "my-bubble-game" : name;
    }

    /** How the working copy differs from the bundled original. */
    private int changedFiles() {
        int changed = 0;
        for (String name : EDITABLE) {
            String current = read(file(name));
            String original = asset(name);
            if (!current.equals(original)) changed++;
        }
        return changed;
    }

    private String asset(String name) {
        try (InputStream in = activity.getAssets().open("studio/" + name)) {
            byte[] bytes = in.readAllBytes();
            return new String(bytes, StandardCharsets.UTF_8);
        } catch (IOException missing) {
            return "";
        }
    }

    // ------------------------------------------------------------------- UI

    void open() {
        if (packageName == null) hydrate();
        boolean isWeb = new File(root, "index.html").isFile();
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);

        // Top bar
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        back.setOnClickListener(v -> activity.onBackPressed());
        bar.addView(back, size(dp(44), dp(44)));
        TextView heading = label(packageName == null ? "Game Studio" : "Studio · " + appLabel,
                17, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        bar.addView(heading, weight(1));
        TextView export = label("Export", 14, 0xFF9BE7E2, Typeface.BOLD);
        export.setPadding(dp(12), dp(10), dp(6), dp(10));
        export.setOnClickListener(v -> export());
        bar.addView(export);
        column.addView(bar);

        // Rename box
        LinearLayout rename = new LinearLayout(activity);
        rename.setGravity(Gravity.CENTER_VERTICAL);
        rename.setBackgroundColor(0xFFEDEBFF);
        rename.setPadding(dp(16), dp(10), dp(10), dp(10));
        TextView caption = label("Your clone's name", 12, MainActivity.MUTED, Typeface.NORMAL);
        rename.addView(caption, weight(1));
        EditText input = new EditText(activity);
        input.setText(title());
        input.setTextSize(15);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT);
        input.setBackgroundColor(0xFFFFFFFF);
        input.setPadding(dp(12), dp(8), dp(12), dp(8));
        rename.addView(input, new LinearLayout.LayoutParams(dp(190),
                ViewGroup.LayoutParams.WRAP_CONTENT));
        TextView apply = label("Set", 14, 0xFFFFFFFF, Typeface.BOLD);
        apply.setGravity(Gravity.CENTER);
        apply.setPadding(dp(12), dp(8), dp(12), dp(8));
        apply.setBackground(MainActivity.chip(activity, MainActivity.TEAL, dp(14)));
        LinearLayout.LayoutParams applyParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        applyParams.leftMargin = dp(8);
        rename.addView(apply, applyParams);
        rename.setVisibility(isWeb ? View.VISIBLE : View.GONE);
        column.addView(rename);

        // Web preview
        FrameLayout previewBox = new FrameLayout(activity);
        previewBox.setBackgroundColor(0xFF0E1A33);
        WebView web = new WebView(activity);
        web.setBackgroundColor(0xFF0E1A33);
        WebSettings webSettings = web.getSettings();
        webSettings.setJavaScriptEnabled(true);
        webSettings.setDomStorageEnabled(true);
        webSettings.setAllowFileAccess(false);
        webSettings.setAllowContentAccess(false);
        webSettings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        webSettings.setSupportZoom(false);
        web.setWebViewClient(new Preview());
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage message) {
                BridgeSink sink = bridge;
                boolean problem = message.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR;
                if (sink != null && problem) {
                    int line = message.lineNumber();
                    sink.post("⚠ " + message.message() + (line > 0 ? "  (line " + line + ")" : ""));
                }
                return true;
            }
        });
        View files = nativeFiles();
        previewBox.addView(isWeb ? web : files);
        previewBox.setClipChildren(true);
        column.addView(previewBox, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Console strip
        TextView console = label("", 11, 0xFFFFD7D7, Typeface.NORMAL);
        console.setTypeface(Typeface.MONOSPACE);
        console.setBackgroundColor(0xFF1D1A3A);
        console.setPadding(dp(12), dp(6), dp(12), dp(6));
        console.setSingleLine(true);
        console.setVisibility(View.GONE);
        column.addView(console);

        // Hint strip
        TextView hint = label(isWeb
                        ? "Tap a file to read or edit · Save restarts the preview"
                        : "No web assets in this app · browse its APK files below",
                11, 0xFF6A6C8C, Typeface.NORMAL);
        hint.setPadding(dp(16), dp(8), dp(16), dp(2));
        column.addView(hint);

        // File chips
        ScrollView rail = new ScrollView(activity);
        rail.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(activity);
        chips.setPadding(dp(12), dp(6), dp(12), dp(10));
        final String[] editable = isWeb ? (packageName == null ? EDITABLE : webFiles()) : new String[0];
        for (String name : (editable.length == 0 ? new String[]{"Files inside " + appLabel} : editable)) {
            TextView chip = label(name, 13, MainActivity.INK, Typeface.BOLD);
            chip.setPadding(dp(14), dp(9), dp(14), dp(9));
            chip.setBackground(MainActivity.chip(activity, 0xFFEDEBFF, dp(18)));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chip.setOnClickListener(v -> {
                if (editable.length == 0) openApkFiles();
                else edit(name, () -> reload(web));
            });
            chips.addView(chip, params);
        }
        rail.addView(chips);
        column.addView(rail);

        // Bottom actions
        LinearLayout actions = new LinearLayout(activity);
        actions.setPadding(dp(12), 0, dp(12), dp(12));
        if (isWeb) {
            actions.addView(action("Run", MainActivity.TEAL, () -> reload(web)), weight(1));
            actions.addView(action("Save copy", MainActivity.INK, this::saveCopy),
                    withMargin(weight(1), 8));
            actions.addView(action("Export", 0xFFEDEBFF, this::export, MainActivity.INK),
                    withMargin(weight(1), 8));
        } else {
            actions.addView(action("APK files", MainActivity.INK, this::openApkFiles),
                    withMargin(weight(1), 8));
            actions.addView(action("Compile", 0xFFEDEBFF, this::openCompiler, MainActivity.INK),
                    withMargin(weight(1), 8));
            actions.addView(action("Reset", 0xFFEDEBFF, this::confirmReset, MainActivity.INK),
                    withMargin(weight(1), 8));
        }
        column.addView(actions);

        screen.addView(column);
        MainActivity host = (MainActivity) activity;
        host.overlay(screen, () -> {
            bridge = null;
            web.stopLoading();
            web.loadUrl("about:blank");
            web.destroy();
        });

        final Runnable applyName = () -> {
            String value = input.getText().toString().trim();
            write(new File(settings, SETTING_TITLE), value);
            ((InputMethodManager) activity.getSystemService(Activity.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(input.getWindowToken(), 0);
            input.clearFocus();
            reload(web);
            Toast.makeText(activity, value.isEmpty() ? "Using the original name"
                    : "Your clone is called " + value, Toast.LENGTH_SHORT).show();
        };
        apply.setOnClickListener(v -> applyName.run());
        input.setOnEditorActionListener((v, action, event) -> {
            applyName.run();
            return true;
        });
        bridge = message -> activity.runOnUiThread(() -> {
            console.setText(message);
            console.setVisibility(View.VISIBLE);
        });
        reload(web);
    }

    interface BridgeSink {
        void post(String message);
    }

    private static volatile BridgeSink bridge;

    /** The editor on screen, so the hardware back key can warn about edits. */
    private TextEditor currentEditor;
    private boolean leaving;

    /**
     * Opens an installed app in the Studio. Its web assets (if any) are copied
     * into a per-package working folder; native apps simply show the files
     * inside their APK, which can be read and copied. Never refuses to open.
     */
    void open(String packageName, String label) {
        this.packageName = "com.ukaab.bubbleskies".equals(packageName) ? null : packageName;
        currentPackage = this.packageName;
        this.appLabel = this.packageName == null ? "Bubble Skies" : label;
        if (this.packageName != null) {
            File copy = new File(activity.getCacheDir(), "studio-" + packageName);
            if (!new File(copy, ".done").exists()) {
                deleteTree(copy);
                importWebAssets(this.packageName, copy);
                write(new File(copy, ".done"), "1");
            }
            this.root = copy;
            this.settings = new File(activity.getCacheDir(), "studio-settings");
        }
        open();
    }

    private void importWebAssets(String packageName, File target) {
        String apk = PackageFiles.apkPath(activity, packageName);
        if (apk.isEmpty()) return;
        target.mkdirs();
        try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(new java.io.File(apk))) {
            java.util.Enumeration<? extends java.util.zip.ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                java.util.zip.ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (entry.isDirectory() || !name.startsWith("assets/")) continue;
                String relative = name.substring("assets/".length());
                if (!safe(relative) || !isWebAsset(relative)) continue;
                File out = new File(target, relative);
                File parent = out.getParentFile();
                if (parent != null) parent.mkdirs();
                try (InputStream in = zip.getInputStream(entry);
                     FileOutputStream sink = new FileOutputStream(out)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) > 0) sink.write(buffer, 0, read);
                }
            }
        } catch (IOException | RuntimeException ignored) {
            // A locked APK still opens, just with no imported web files.
        }
    }

    private static boolean safe(String path) {
        return !path.contains("..") && !path.startsWith("/");
    }

    /** Files a web page would load: HTML, scripts, styles, fonts and images. */
    private static boolean isWebAsset(String name) {
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        return lower.endsWith(".html") || lower.endsWith(".js") || lower.endsWith(".css")
                || lower.endsWith(".json") || lower.endsWith(".svg") || lower.endsWith(".txt")
                || lower.endsWith(".webp") || lower.endsWith(".png") || lower.endsWith(".jpg")
                || lower.endsWith(".jpeg") || lower.endsWith(".gif") || lower.endsWith(".woff")
                || lower.endsWith(".woff2") || lower.endsWith(".ttf");
    }

    /** Names of the imported web files, largest first so index.html leads. */
    private String[] webFiles() {
        java.util.List<String> names = new java.util.ArrayList<>();
        collect(root, "", names);
        names.sort((a, b) -> a.indexOf('/') - b.indexOf('/'));
        return names.toArray(new String[0]);
    }

    private void collect(File dir, String prefix, java.util.List<String> out) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.getName().startsWith(".")) continue;
            String path = prefix + file.getName();
            if (file.isDirectory()) collect(file, path + "/", out);
            else out.add(path);
        }
    }

    /** What a native app shows instead of a preview: its files, as a list. */
    private View nativeFiles() {
        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(MainActivity.PAPER);
        TextView title = label("Files inside " + appLabel, 16, MainActivity.INK, Typeface.BOLD);
        title.setPadding(dp(16), dp(14), dp(16), dp(4));
        box.addView(title);
        TextView sub = label("Tap a file to read it. Native apps ship compiled code, so " +
                "these are read-only.", 12, MainActivity.MUTED, Typeface.NORMAL);
        sub.setPadding(dp(16), 0, dp(16), dp(8));
        box.addView(sub);
        ListView list = new ListView(activity);
        list.setDivider(null);
        list.setDividerHeight(0);
        box.addView(list, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        TextView empty = label(currentPackage == null ? "" : "Reading the APK…",
                13, MainActivity.MUTED, Typeface.NORMAL);
        empty.setPadding(dp(16), dp(12), dp(16), dp(12));
        box.addView(empty);
        if (currentPackage == null) return box;
        new Thread(() -> {
            final PackageFiles.Result result = PackageFiles.list(activity, currentPackage);
            activity.runOnUiThread(() -> {
                if (!result.error.isEmpty()) {
                    empty.setText(result.error);
                    return;
                }
                if (result.entries.isEmpty()) {
                empty.setText("This APK has no browsable assets, resources or classes.");
            } else {
                empty.setText(result.entries.size() + " files · "
                        + AppInfoLoader.size(result.apkBytes) + " APK");
            }
                list.setAdapter(new FileRows(result.entries));
                list.setOnItemClickListener((parent, view, position, id) ->
                        viewFile(result.entries.get(position)));
            });
        }, "studio-files").start();
        return box;
    }

    private final class FileRows extends android.widget.BaseAdapter {
        private final java.util.List<PackageFiles.Entry> entries;
        private final boolean filtered;

        FileRows(java.util.List<PackageFiles.Entry> entries) {
            this(entries, false);
        }

        FileRows(java.util.List<PackageFiles.Entry> entries, boolean filtered) {
            this.entries = entries;
            this.filtered = filtered;
        }

        public int getCount() {
            return entries.size();
        }

        public Object getItem(int position) {
            return entries.get(position);
        }

        public long getItemId(int position) {
            return position;
        }

        public View getView(int position, View convert, ViewGroup parent) {
            PackageFiles.Entry entry = entries.get(position);
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(dp(16), dp(9), dp(16), dp(9));
            row.setBackgroundColor(MainActivity.CARD);
            TextView name;
            if (filtered) {
                String folder = FileSearch.folderOf(entry.path);
                if (!folder.isEmpty()) {
                    TextView where = label(folder, 10, MainActivity.MUTED, Typeface.NORMAL);
                    where.setSingleLine(true);
                    where.setEllipsize(android.text.TextUtils.TruncateAt.START);
                    row.addView(where);
                }
                name = label(FileSearch.nameOf(entry.path), 13, MainActivity.INK, Typeface.BOLD);
            } else {
                name = label(entry.path, 13, MainActivity.INK, Typeface.BOLD);
            }
            name.setSingleLine(true);
            name.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
            row.addView(name);
            row.addView(label(AppInfoLoader.size(entry.size) + (entry.compiled
                    ? "  ·  bytecode · edit names" : PackageFiles.editable(entry.path)
                    ? "  ·  text · can edit" : "  ·  binary"), 11, MainActivity.MUTED,
                    Typeface.NORMAL));
            LinearLayout wrap = new LinearLayout(activity);
            wrap.setPadding(dp(8), dp(2), dp(8), dp(2));
            wrap.addView(row, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            return wrap;
        }
    }

    private void openApkFiles() {
        // Always available: the app's APK, or the bundled game's own files.
        if (currentPackage == null) {
            toast("Bundled game files are the chips below");
            return;
        }
        viewFileList();
    }

    private void viewFileList() {
        if (currentPackage == null) {
            toast("This is the bundled game; edit its files with the chips below.");
            return;
        }
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, size(dp(44), dp(44)));
        bar.addView(label("Files inside " + appLabel, 16, 0xFFFFFFFF, Typeface.BOLD), weight(1));
        column.addView(bar);
        LinearLayout body = new LinearLayout(activity);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(14), dp(10), dp(14), dp(4));

        EditText find = new EditText(activity);
        find.setHint("Find a file — name, folder, or *.ext");
        find.setSingleLine(true);
        find.setTextSize(14);
        find.setTextColor(MainActivity.INK);
        find.setHintTextColor(0xFF9A9CBB);
        find.setBackground(MainActivity.chip(activity, 0xFFFFFFFF, dp(22)));
        find.setPadding(dp(16), dp(9), dp(16), dp(9));
        find.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        find.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        body.addView(find, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView status = label("Reading the APK…", 12, MainActivity.MUTED, Typeface.NORMAL);
        status.setPadding(0, dp(8), 0, dp(6));
        body.addView(status);

        ScrollView rail = new ScrollView(activity);
        rail.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(activity);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        rail.addView(chips);
        body.addView(rail);
        column.addView(body);

        ListView list = new ListView(activity);
        list.setDivider(null);
        column.addView(list, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        screen.addView(column);
        ((MainActivity) activity).overlay(screen, null);
        back.setOnClickListener(v -> activity.onBackPressed());
        new Thread(() -> {
            final PackageFiles.Result result = PackageFiles.list(activity, currentPackage);
            activity.runOnUiThread(() -> {
                if (!result.error.isEmpty()) {
                    status.setText(result.error);
                    return;
                }
                status.setText(result.entries.size() + " files · "
                        + AppInfoLoader.size(result.apkBytes) + " APK");
                final String[] query = {""};
                final Runnable[] refresh = new Runnable[1];
                refresh[0] = () -> {
                    java.util.List<PackageFiles.Entry> shown =
                            FileSearch.filter(result.entries, query[0]);
                    boolean filtered = !query[0].trim().isEmpty();
                    if (filtered) {
                        status.setText(shown.isEmpty()
                                ? "No file matches \"" + query[0].trim() + "\""
                                : shown.size() + " of " + result.entries.size() + " files match");
                    }
                    list.setAdapter(new FileRows(shown, filtered));
                    fillFindChips(chips, FileSearch.groups(shown), query[0], find, refresh[0]);
                    list.setOnItemClickListener((parent, view, position, id) ->
                            viewFile(shown.get(position)));
                };
                find.addTextChangedListener(new android.text.TextWatcher() {
                    public void beforeTextChanged(CharSequence s, int a, int b, int c) {
                    }

                    public void onTextChanged(CharSequence s, int a, int b, int c) {
                    }

                    public void afterTextChanged(android.text.Editable s) {
                        query[0] = s.toString();
                        refresh[0].run();
                    }
                });
                refresh[0].run();
            });
        }, "studio-apk").start();
    }

    /** The quick filters under the Studio's search box: one per top-level folder. */
    private void fillFindChips(LinearLayout chips, java.util.Map<String, Integer> groups,
                               String query, EditText find, Runnable refresh) {
        chips.removeAllViews();
        if (!query.trim().isEmpty()) {
            TextView active = label("✕  " + query.trim(), 12, 0xFFFFFFFF, Typeface.BOLD);
            active.setPadding(dp(14), dp(7), dp(14), dp(7));
            active.setBackground(MainActivity.chip(activity, MainActivity.TEAL, dp(18)));
            active.setOnClickListener(v -> {
                find.setText("");
                refresh.run();
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chips.addView(active, params);
        }
        for (java.util.Map.Entry<String, Integer> group : groups.entrySet()) {
            if (groups.size() > 1 && group.getKey().equals("(top level)")) continue;
            TextView chip = label(group.getKey() + "  " + group.getValue(), 12,
                    MainActivity.INK, Typeface.BOLD);
            chip.setSingleLine(true);
            chip.setPadding(dp(14), dp(7), dp(14), dp(7));
            chip.setBackground(MainActivity.chip(activity, 0xFFEDEBFF, dp(18)));
            chip.setOnClickListener(v -> {
                find.setText(query.trim().isEmpty() ? group.getKey() : group.getKey() + "/");
                refresh.run();
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chips.addView(chip, params);
        }
    }

    private void viewFile(PackageFiles.Entry entry) {
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, size(dp(44), dp(44)));
        TextView title = label(entry.path, 14, 0xFFFFFFFF, Typeface.BOLD);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(title, weight(1));
        column.addView(bar);
        TextView body = label("Reading…", 11, MainActivity.INK, Typeface.NORMAL);
        body.setTypeface(Typeface.MONOSPACE);
        body.setTextIsSelectable(true);
        body.setPadding(dp(12), dp(12), dp(12), dp(24));
        ScrollView scroll = new ScrollView(activity);
        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        TextView copy = action("Copy text", MainActivity.TEAL, () -> {
            android.content.ClipboardManager clipboard =
                    (android.content.ClipboardManager) activity
                            .getSystemService(Activity.CLIPBOARD_SERVICE);
            if (clipboard != null) clipboard.setPrimaryClip(
                    android.content.ClipData.newPlainText(entry.path, body.getText()));
            toast("Copied");
        });
        LinearLayout actions = new LinearLayout(activity);
        actions.setPadding(dp(12), 8, dp(12), 12);
        boolean paid = Licence.unlocked(activity);
        String unlock = paid ? "" : " · " + Licence.PRICE;
        if (entry.compiled) {
            TextView edit = action("Edit dex" + unlock, 0xFFFFF1D6, () -> {
                MainActivity owner = (MainActivity) activity;
                if (Licence.unlocked(activity)) owner.editDex(currentPackage, entry);
                else owner.showPaywall("Editing a dex in " + appLabel);
            }, MainActivity.INK);
            LinearLayout.LayoutParams params = weight(1);
            params.rightMargin = dp(8);
            actions.addView(edit, params);
        } else if (PackageFiles.editable(entry.path)) {
            TextView edit = action("Edit" + unlock, 0xFFFFF1D6, () -> {
                MainActivity owner = (MainActivity) activity;
                if (Licence.unlocked(activity)) editApkFile(entry);
                else owner.showPaywall("Editing a file in " + appLabel);
            }, MainActivity.INK);
            LinearLayout.LayoutParams params = weight(1);
            params.rightMargin = dp(8);
            actions.addView(edit, params);
        }
        actions.addView(copy, weight(1));
        column.addView(actions);
        screen.addView(column);
        ((MainActivity) activity).overlay(screen, null);
        back.setOnClickListener(v -> activity.onBackPressed());
        new Thread(() -> {
            final PackageFiles.Content content = PackageFiles.read(activity, currentPackage, entry.path);
            activity.runOnUiThread(() -> body.setText(content.note.isEmpty()
                    ? content.text : content.note + "\n\n" + content.text));
        }, "studio-file").start();
    }

    /** Edits a text file inside the app's APK and exports a repacked copy. */
    private void editApkFile(PackageFiles.Entry entry) {
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, size(dp(44), dp(44)));
        bar.addView(label("Edit · " + entry.path, 14, 0xFFFFFFFF, Typeface.BOLD), weight(1));
        column.addView(bar);
        EditText editor = new EditText(activity);
        editor.setTextSize(13);
        editor.setTypeface(Typeface.MONOSPACE);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setBackgroundColor(0xFFFCFBFF);
        editor.setPadding(dp(12), dp(12), dp(12), dp(12));
        editor.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        ScrollView scroll = new ScrollView(activity);
        scroll.addView(editor);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        LinearLayout actions = new LinearLayout(activity);
        actions.setPadding(dp(12), 8, dp(12), 12);
        TextView save = action("Save & export repacked APK", MainActivity.TEAL, () -> {
            try {
                File patched = PackageFiles.repack(activity, currentPackage, entry.path,
                        editor.getText().toString());
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("application/vnd.android.package-archive");
                send.putExtra(Intent.EXTRA_STREAM, Zips.share(activity, patched));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                activity.startActivity(Intent.createChooser(send, "Share patched APK"));
            } catch (Exception error) {
                toast("Repack failed: " + error.getMessage());
            }
        });
        actions.addView(save, weight(1));
        column.addView(actions);
        screen.addView(column);
        ((MainActivity) activity).overlay(screen, null);
        back.setOnClickListener(v -> activity.onBackPressed());
        new Thread(() -> {
            final PackageFiles.Content content = PackageFiles.read(activity, currentPackage,
                    entry.path);
            activity.runOnUiThread(() -> {
                editor.setText(content.text);
                if (!content.note.isEmpty()) toast(content.note);
            });
        }, "studio-edit").start();
    }

    // --------------------------------------------------------------- compiling

    /**
     * The compiler screen: write a class in the compiler's own language, assemble it into a
     * real dex and read that dex straight back so the result is proven, not assumed.
     */
    void openCompiler() {
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, size(dp(44), dp(44)));
        bar.addView(label("Compiler", 16, 0xFFFFFFFF, Typeface.BOLD), weight(1));
        TextView guide = label("Guide", 13, 0xFFB9BAE0, Typeface.BOLD);
        guide.setPadding(dp(10), dp(10), dp(6), dp(10));
        bar.addView(guide);
        column.addView(bar);

        TextView intro = label("Write dalvik assembly, get a loadable classes.dex. "
                + "Nothing here is guessed: the file is read back before it is offered to you.",
                12, MainActivity.MUTED, Typeface.NORMAL);
        intro.setPadding(dp(16), dp(8), dp(16), dp(4));
        column.addView(intro);

        EditText editor = new EditText(activity);
        editor.setText(source());
        editor.setTextSize(12.5f);
        editor.setTypeface(Typeface.MONOSPACE);
        editor.setTextColor(MainActivity.INK);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setSingleLine(false);
        editor.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setBackgroundColor(0xFFFCFBFF);
        editor.setPadding(dp(12), dp(12), dp(12), dp(12));
        ScrollView scroll = new ScrollView(activity);
        scroll.addView(editor);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        TextView report = label("", 11, MainActivity.MUTED, Typeface.NORMAL);
        report.setTypeface(Typeface.MONOSPACE);
        report.setBackgroundColor(0xFFEDEBFF);
        report.setPadding(dp(12), dp(8), dp(12), dp(8));
        report.setText("Ready · tap Compile");
        column.addView(report);

        LinearLayout actions = new LinearLayout(activity);
        actions.setPadding(dp(12), dp(8), dp(12), dp(12));
        TextView compile = action("Compile", MainActivity.TEAL, () -> { });
        actions.addView(compile, weight(1));
        TextView put = action("Put in APK", 0xFFEDEBFF, () -> { }, MainActivity.INK);
        actions.addView(put, withMargin(weight(1), 8));
        column.addView(actions);

        screen.addView(column);
        ((MainActivity) activity).overlay(screen, null);
        back.setOnClickListener(v -> activity.onBackPressed());
        guide.setOnClickListener(v -> showGuide());

        final DexForge.Result[] last = new DexForge.Result[1];
        Runnable run = () -> {
            final String text = editor.getText().toString();
            saveSource(text);
            report.setText("Compiling…");
            // A long file takes real work: assemble off the UI thread, show the answer on it.
            new Thread(() -> {
                final DexForge.Result result = DexForge.compile(text);
                last[0] = result;
                activity.runOnUiThread(() -> showCompiled(result, report));
            }, "compiler").start();
        };
        compile.setOnClickListener(v -> run.run());
        put.setOnClickListener(v -> {
            if (last[0] == null || last[0].dex == null) {
                toast("Compile first — the compiler will say what is missing");
                return;
            }
            putDex(last[0]);
        });
    }

    /** Puts the compiler's verdict on screen, in a form that fits the strip. */
    private void showCompiled(DexForge.Result result, TextView report) {
        StringBuilder out = new StringBuilder();
        if (!result.error.isEmpty()) {
            out.append("✗ ").append(result.error);
        } else {
            out.append("✓ ").append(result.classes).append(" class");
            if (result.classes != 1) out.append("es");
            out.append(" · ").append(result.methods).append(" method");
            if (result.methods != 1) out.append("s");
            out.append(" · ").append(result.bytes).append(" bytes\n");
            out.append("Read back: ").append(result.dump.replace('\n', ' ').trim());
        }
        for (DexForge.Note note : result.notes) {
            out.append('\n').append(note.error ? "! " : "· ").append(note.text);
        }
        report.setText(out.toString());
        toast(result.error.isEmpty() ? "Compiled — " + result.bytes + " bytes"
            : "Not compiled: see the line below");
    }

    private String source() {
        File saved = new File(activity.getCacheDir(), "studio-settings/compiler.smali");
        String text = read(saved);
        return text.trim().isEmpty() ? DexForge.SAMPLE : text;
    }

    private void saveSource(String text) {
        File dir = new File(activity.getCacheDir(), "studio-settings");
        dir.mkdirs();
        write(new File(dir, "compiler.smali"), text);
    }

    /** Puts the compiled dex beside the app's own code, in a copy of its APK. */
    private void putDex(DexForge.Result result) {
        if (currentPackage == null) {
            toast("The bundled game has no APK to write into. Compile, then use Export.");
            return;
        }
        String apk = PackageFiles.apkPath(activity, currentPackage);
        if (apk.isEmpty()) {
            toast("This app's APK cannot be read on this device");
            return;
        }
        final String name = nextDexName(apk);
        toast("Writing " + name + "…");
        // Copying a whole APK is disk work: keep it off the UI thread, talk to the UI from it.
        new Thread(() -> {
            try {
                final File out = new File(Zips.exportsDir(activity), currentPackage + "-compiled.apk");
                PackageFiles.addFileInto(new File(apk), out, name, result.dex);
                final String message = name + " added · " + result.bytes + " bytes.";
                activity.runOnUiThread(() -> new AlertDialog.Builder(activity)
                        .setTitle("Written into a copy")
                        .setMessage(message + "\n\nThe copy is unsigned, so sign it in the Studio "
                                + "before installing — or share it as a backup.")
                        .setNegativeButton("Close", null)
                        .setNeutralButton("Share APK", (d, w) -> share(out))
                        .show());
            } catch (Exception failed) {
                final String reason = failed.getClass().getSimpleName()
                        + (failed.getMessage() == null ? "" : " · " + failed.getMessage());
                activity.runOnUiThread(() -> toast("Could not write the dex: " + reason));
            }
        }, "compiler-write").start();
    }

    /** classes.dex, classes2.dex … whichever number is free, so nothing is overwritten. */
    private static String nextDexName(String apkPath) {
        int highest = 0;
        try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(new File(apkPath))) {
            java.util.Enumeration<? extends java.util.zip.ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                String name = entries.nextElement().getName();
                if (!name.matches("classes[0-9]*\\.dex")) continue;
                String digits = name.substring("classes".length(), name.length() - 4);
                highest = Math.max(highest, digits.isEmpty() ? 1 : Integer.parseInt(digits));
            }
        } catch (Exception ignored) {
            // A locked APK still gets classes2.dex, the safe default.
        }
        return highest <= 1 ? "classes2.dex" : "classes" + (highest + 1) + ".dex";
    }

    private void share(File file) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/vnd.android.package-archive");
            send.putExtra(Intent.EXTRA_STREAM, Zips.share(activity, file));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(Intent.createChooser(send, "Share the APK"));
        } catch (Exception noApp) {
            toast("No app to share with — the copy is in the app's exports folder");
        }
    }

    private void showGuide() {
        FrameLayout layer = new FrameLayout(activity);
        layer.setBackgroundColor(0xFFF7F6FF);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, size(dp(44), dp(44)));
        bar.addView(label("Compiler guide", 16, 0xFFFFFFFF, Typeface.BOLD), weight(1));
        column.addView(bar);
        TextView body = label(DexForge.GUIDE, 12.5f, MainActivity.INK, Typeface.NORMAL);
        body.setTypeface(Typeface.MONOSPACE);
        body.setPadding(dp(16), dp(14), dp(16), dp(20));
        ScrollView scroll = new ScrollView(activity);
        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        layer.addView(column);
        ((MainActivity) activity).overlay(layer, null);
        back.setOnClickListener(v -> activity.onBackPressed());
    }

    private void reload(WebView web) {
        web.loadUrl(ORIGIN + "index.html?run=" + System.currentTimeMillis());
    }

    // --------------------------------------------------------------- editing

    private void edit(String name, Runnable afterSave) {
        File target = file(name);
        FrameLayout screen = new FrameLayout(activity);
        screen.setBackgroundColor(MainActivity.PAPER);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(MainActivity.INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = label("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back without saving");
        bar.addView(back, size(dp(44), dp(44)));
        TextView heading = label(name, 16, 0xFFFFFFFF, Typeface.BOLD);
        bar.addView(heading, weight(1));
        TextView revert = label("Revert", 13, 0xFFB9BAE0, Typeface.BOLD);
        revert.setPadding(dp(10), dp(10), dp(6), dp(10));
        TextEditor editor = new TextEditor(target, name, afterSave);
        currentEditor = editor;
        revert.setOnClickListener(v -> editor.confirmRevert());
        bar.addView(revert);
        TextView save = label("Save", 14, 0xFF9BE7E2, Typeface.BOLD);
        save.setPadding(dp(12), dp(10), dp(6), dp(10));
        save.setOnClickListener(v -> editor.save());
        bar.addView(save);
        column.addView(bar);

        column.addView(editor.view(), new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        screen.addView(column);
        ((MainActivity) activity).overlay(screen, () -> currentEditor = null);
        back.setOnClickListener(v -> activity.onBackPressed());
    }

    /** A scrollable text editor with line numbers kept simple and readable. */
    private final class TextEditor {
        private final File target;
        private final String name;
        private final Runnable afterSave;
        private final EditText text;
        private String saved;

        TextEditor(File target, String name, Runnable afterSave) {
            this.target = target;
            this.name = name;
            this.afterSave = afterSave;
            this.saved = read(target);
            text = new EditText(activity);
            text.setText(saved);
            text.setTextSize(13);
            text.setTypeface(Typeface.MONOSPACE);
            text.setTextColor(MainActivity.INK);
            text.setGravity(Gravity.TOP | Gravity.START);
            text.setHorizontallyScrolling(false);
            text.setSingleLine(false);
            text.setInputType(InputType.TYPE_CLASS_TEXT
                    | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                    | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            text.setBackgroundColor(0xFFFCFBFF);
            text.setPadding(dp(12), dp(12), dp(12), dp(12));
            text.setLineSpacing(dp(3), 1f);
        }

        View view() {
            ScrollView scroll = new ScrollView(activity);
            scroll.setFillViewport(true);
            scroll.addView(text, new ScrollView.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            return scroll;
        }

        void save() {
            write(target, text.getText().toString());
            saved = text.getText().toString();
            currentEditor = null;
            Toast.makeText(activity, name + " saved", Toast.LENGTH_SHORT).show();
            if (afterSave != null) afterSave.run();
            activity.onBackPressed();
        }

        void confirmRevert() {
            new AlertDialog.Builder(activity)
                    .setTitle("Revert " + name + "?")
                    .setMessage("Restore the version that came with the app. Your edits in " +
                            "this file are lost.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Revert", (d, w) -> {
                        text.setText(asset(name));
                        toast("Original restored — tap Save to keep it");
                    }).show();
        }

        boolean dirty() {
            return !text.getText().toString().equals(saved);
        }
    }

    /**
     * Called before the Studio screen or an editor is removed. Returns true when
     * a confirmation dialog took over, so the caller should not close anything.
     */
    boolean beforeBack() {
        TextEditor editor = currentEditor;
        if (editor == null || !editor.dirty() || leaving) {
            leaving = false;
            return false;
        }
        new AlertDialog.Builder(activity)
                .setTitle("Discard changes?")
                .setMessage(editor.name + " has unsaved edits.")
                .setNegativeButton("Keep editing", null)
                .setPositiveButton("Discard", (d, w) -> {
                    leaving = true;
                    activity.onBackPressed();
                }).show();
        return true;
    }

    // ------------------------------------------------------- save and export

    private void saveCopy() {
        try {
            File copy = new File(activity.getExternalFilesDir(null), "clones");
            if (copy.exists()) deleteTree(copy);
            copy.mkdirs();
            copyInto(root, copy);
            bakeName(copy);
            toast("Saved a copy in " + copy.getAbsolutePath());
        } catch (RuntimeException error) {
            toast("Could not save the copy: " + error.getMessage());
        }
    }

    private void copyInto(File from, File to) {
        File[] files = from.listFiles();
        if (files == null) return;
        for (File file : files) {
            File target = new File(to, file.getName());
            if (file.isDirectory()) {
                target.mkdirs();
                copyInto(file, target);
            } else {
                try {
                    copy(new FileInputStream(file), target);
                } catch (IOException ignored) {
                    // Files that vanish mid-copy are skipped.
                }
            }
        }
    }

    /** Writes the chosen name into a copied tree so it opens renamed offline. */
    private void bakeName(File folder) {
        for (String name : new String[]{"index.html", "www/index.html"}) {
            File page = new File(folder, name);
            if (page.isFile()) write(page, renamedIndex(read(page)));
        }
        write(new File(folder, "README.txt"),
                "Exported from App Inspector Studio.\n\nName: " + title() + "\nSource: "
                        + appLabel + (packageName == null ? "" : " (" + packageName + ")")
                        + "\n\nServe this folder over HTTP (python3 -m http.server) and open "
                        + "index.html — browsers block ES modules from file:// URLs.\n");
    }

    /** Injects the chosen name so an exported copy opens with it even offline. */
    private String renamedIndex(String html) {
        String name = quote(title());
        String line = "  <script>window.BUBBLE_SKIES_TITLE=" + name +
                ";document.title=" + name + ";</script>\n";
        return html.contains("</head>")
                ? html.replace("</head>", line + "</head>")
                : html.replaceFirst("<script src=\"game\\.js\"", line + "<script src=\"game.js\"");
    }

    private static String quote(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("<", "\\u003c") + "\"";
    }

    private void export() {
        try {
            File zip = new File(activity.getCacheDir(), cloneName() + ".zip");
            Zips.write(root, zip, this::renamedIndex);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/zip");
            Uri uri = Zips.share(activity, zip);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, title());
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(Intent.createChooser(send, "Export clone"));
        } catch (ActivityNotFoundException none) {
            toast("No app here can receive the zip");
        } catch (Exception error) {
            toast("Export failed: " + error.getMessage());
        }
    }

    private void confirmReset() {
        new AlertDialog.Builder(activity)
                .setTitle("Reset the working copy?")
                .setMessage("Restore every file to the original and clear your clone name. " +
                        "Exported copies are not affected.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Reset", (d, w) -> {
                    deleteTree(root);
                    deleteTree(settings);
                    toast("Working copy reset — reopen the Studio");
                    activity.onBackPressed();
                }).show();
    }

    // ---------------------------------------------------------------- preview

    private final class Preview extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true; // The preview never navigates away from the local files.
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (!url.startsWith(ORIGIN) || url.contains("..")) return missing();
            String path = url.substring(ORIGIN.length()).replaceAll("[?#].*$", "");
            if (path.isEmpty()) path = "index.html";
            File target = new File(root, path);
            try {
                if (path.equals("index.html")) {
                    String body = renamedIndex(read(target));
                    return new WebResourceResponse("text/html", "UTF-8",
                            new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
                }
                try (InputStream in = new FileInputStream(target)) {
                    return new WebResourceResponse(typeOf(path), null,
                            new ByteArrayInputStream(in.readAllBytes()));
                }
            } catch (IOException missingFile) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, null);
        }
    }

    private static String typeOf(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".webp") || path.endsWith(".png")) return "image/webp";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    // ----------------------------------------------------------------- helpers

    private int dp(float value) {
        return Math.round(android.util.TypedValue.applyDimension(
                android.util.TypedValue.COMPLEX_UNIT_DIP, value,
                activity.getResources().getDisplayMetrics()));
    }

    private TextView label(String value, float size, int color, int weight) {
        TextView view = new TextView(activity);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setTypeface(Typeface.create("sans-serif-medium", weight));
        view.setIncludeFontPadding(false);
        return view;
    }

    private TextView action(String text, int background, Runnable click) {
        return action(text, background, click, 0xFFFFFFFF);
    }

    private TextView action(String text, int background, Runnable click, int color) {
        TextView view = label(text, 14, color, Typeface.BOLD);
        view.setGravity(Gravity.CENTER);
        view.setPadding(0, dp(13), 0, dp(13));
        view.setBackground(MainActivity.chip(activity, background, dp(14)));
        view.setOnClickListener(v -> click.run());
        return view;
    }

    private LinearLayout.LayoutParams size(int width, int height) {
        return new LinearLayout.LayoutParams(width, height);
    }

    private LinearLayout.LayoutParams weight(float value) {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, value);
    }

    private LinearLayout.LayoutParams withMargin(LinearLayout.LayoutParams params, int dp) {
        params.leftMargin = dp(dp);
        return params;
    }

    /** A toast needs a looper thread; called from a worker it is moved to the main thread. */
    private void toast(String message) {
        if (android.os.Looper.myLooper() == null) {
            activity.runOnUiThread(() -> toast(message));
            return;
        }
        Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
    }
}
