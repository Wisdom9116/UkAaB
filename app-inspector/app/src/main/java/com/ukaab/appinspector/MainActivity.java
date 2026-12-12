package com.ukaab.appinspector;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.inputmethod.InputMethodManager;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * A single-activity app: a searchable list of installed apps and a details
 * screen. Everything is built in code with framework widgets, so the APK has no
 * dependencies and can be compiled by the SDK tools alone.
 */
public final class MainActivity extends Activity {
    static final int INK = 0xFF1B1E4B;
    static final int PAPER = 0xFFF6F5FF;
    static final int CARD = 0xFFFFFFFF;
    static final int TEAL = 0xFF10908F;
    static final int MUTED = 0xFF6A6C8C;
    static final int LINE = 0xFFE2E0F2;
    static final int AMBER = 0xFFB67300;

    /** A rounded fill used by chips, buttons and panels across both screens. */
    static GradientDrawable chip(android.content.Context context, int color, int radiusPx) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(radiusPx);
        return shape;
    }

    /**
     * Runs screen-building code and, if anything at all goes wrong, shows what
     * happened instead of letting the exception reach the main thread and kill
     * the app. A half-built screen is removed so the user is left where they were.
     */
    /**
     * Remembers, and later shows, the reason this app itself died last time.
     *
     * <p>An uncaught exception on the main thread is not something an app can
     * catch after the fact, but it can record it on the way out: the handler here
     * writes the stack trace, then hands back to Android, which closes the app as
     * usual. On the next launch the trace is shown once, with a button to copy it.
     * That is how a crash becomes a sentence instead of a shrug — for this app and
     * for the person reporting it.
     */
    private void installCrashHandler() {
        final Thread.UncaughtExceptionHandler previous =
                Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            String trace = "";
            try {
                java.io.StringWriter writer = new java.io.StringWriter();
                error.printStackTrace(new java.io.PrintWriter(writer));
                trace = "Thread " + thread.getName() + "\n" + writer;
                // Both stores: the app can always read its own files, and the file survives a
                // process that dies before apply() reaches disk.
                getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .putString("lastExit", trace)
                        .putLong("lastExitAt", System.currentTimeMillis())
                        .commit();
                java.io.File file = new java.io.File(getFilesDir(), "last-crash.txt");
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(file)) {
                    out.write((System.currentTimeMillis() + "\n" + trace)
                            .getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
            } catch (Throwable ignored) {
                // Recording the crash must never mask it.
            }
            // A bare, hard-coded screen that says what happened — no shared preferences, no
            // resources, no theme — so it works even when the rest of the app is what broke.
            if (isUiThread()) {
                try {
                    showBareCrash(error);
                } catch (Throwable ignored) {
                    // Then fall through to the system dialog.
                }
            }
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }

    /** The last-resort crash screen: one TextView, built without a single resource lookup. */
    private void showBareCrash(Throwable error) {
        TextView body = new TextView(this);
        body.setText("App Inspector hit an error: " + error.getClass().getSimpleName()
                + (error.getMessage() == null ? "" : "\n" + error.getMessage())
                + "\n\nThe full trace is saved. Open the app again and tap \"Copy the whole "
                + "trace\" at the top, then send it over.");
        body.setTextSize(centerTextSize());
        body.setTextColor(0xFFFFFFFF);
        body.setPadding(barePad(), barePad(), barePad(), barePad());
        body.setBackgroundColor(0xFF1B1E4B);
        setContentView(body);
    }

    /** Text size without depending on a resource that might be the thing that is broken. */
    private float centerTextSize() {
        try {
            return getResources().getDisplayMetrics().density * 15f;
        } catch (Throwable ignored) {
            return 42f;
        }
    }

    private int barePad() {
        try {
            return Math.round(getResources().getDisplayMetrics().density * 20f);
        } catch (Throwable ignored) {
            return 56;
        }
    }

    /** Shows the trace from the last crash once, then clears it. */
    /**
     * Shows the last crash as a card under the header: title, the exception, the first few frames
     * that belong to this app, and a Copy button. No dialog to dismiss, nothing to hunt for.
     */
    private void showCrashCard(String trace) {
        if (crashCard == null) return;
        crashTrace = trace;
        crashCard.removeAllViews();
        crashCard.setPadding(dp(16), dp(12), dp(16), dp(12));

        TextView heading = text("App Inspector closed last time", 14, 0xFF7A1B14, Typeface.BOLD);
        crashCard.addView(heading);

        String[] lines = trace.split("\n");
        StringBuilder summary = new StringBuilder();
        int frames = 0;
        for (String line : lines) {
            String trimmed = line.trim();
            if (summary.length() == 0 && (trimmed.contains("Exception")
                    || trimmed.contains("Error"))) {
                summary.append(trimmed);
            } else if (trimmed.startsWith("at ") && frames < 4) {
                if (summary.length() > 0) summary.append('\n');
                summary.append(trimmed);
                frames++;
            }
        }
        TextView detail = mono(summary.length() == 0 ? trace : summary.toString(), 11, 0xFF4A120C);
        detail.setTextIsSelectable(true);
        detail.setPadding(0, dp(6), 0, dp(8));
        crashCard.addView(detail);

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        TextView copyTrace = text("Copy the whole trace", 12, 0xFFFFFFFF, Typeface.BOLD);
        copyTrace.setGravity(Gravity.CENTER);
        copyTrace.setPadding(dp(14), dp(8), dp(14), dp(8));
        copyTrace.setBackground(chip(this, 0xFF7A1B14, dp(12)));
        copyTrace.setOnClickListener(v -> {
            copy(trace);
            Toast.makeText(this, "Trace copied — paste it in your message", Toast.LENGTH_LONG).show();
        });
        buttons.addView(copyTrace);
        TextView clear = text("Clear", 12, 0xFF7A1B14, Typeface.BOLD);
        clear.setGravity(Gravity.CENTER);
        clear.setPadding(dp(14), dp(8), dp(14), dp(8));
        clear.setBackground(chip(this, 0x00FFFFFF, dp(12)));
        clear.setOnClickListener(v -> {
            crashCard.setVisibility(View.GONE);
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .remove("lastExit").remove("lastExitAt").apply();
            crashTrace = null;
        });
        LinearLayout.LayoutParams clearParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clearParams.leftMargin = dp(8);
        buttons.addView(clear, clearParams);
        crashCard.addView(buttons);
        crashCard.setVisibility(View.VISIBLE);
    }

    private void reportOwnLastExit() {
        try {
            final String trace = getSharedPreferences(PREFS, MODE_PRIVATE)
                    .getString("lastExit", null);
            if (trace == null || trace.isEmpty()) return;
            // The card keeps showing it; the dialog is the short version for whoever is right here.
            try {
                showCrashCard(trace);
            } catch (Throwable ignored) {
                // A missing card is not worth a second crash; the dialog below still appears.
            }
            long when = getSharedPreferences(PREFS, MODE_PRIVATE).getLong("lastExitAt", 0);
            TextView body = mono(trace, 11, INK);
            body.setTextIsSelectable(true);
            body.setPadding(dp(14), dp(12), dp(14), dp(12));
            body.setBackground(round(0xFFF0EFFF, 12, 0));
            ScrollView scroll = new ScrollView(this);
            scroll.addView(body);
            new android.app.AlertDialog.Builder(this)
                    .setTitle("App Inspector closed last time")
                    .setMessage("On " + AppInfoLoader.date(when) + ". This is the trace; copy it "
                            + "if you are reporting the problem.")
                    .setView(scroll)
                    .setPositiveButton("Copy trace", (dialog, which) -> copy(trace))
                    .setNegativeButton("Close", null)
                    .show();
        } catch (Throwable ignored) {
            // A missing trace is not a problem worth a second crash.
        }
    }

    /** Keeps the reason startup failed, so the next launch can show it. */
    private void recordStartupFailure(Throwable broken) {
        try {
            java.io.StringWriter writer = new java.io.StringWriter();
            broken.printStackTrace(new java.io.PrintWriter(writer));
            String trace = "Thread main (startup)\n" + writer;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString("lastExit", trace).putLong("lastExitAt", System.currentTimeMillis())
                    .commit();
        } catch (Throwable ignored) {
            // Nothing more to do: the bare screen already explained it.
        }
    }

    void guard(String what, Runnable build) {
        int before = depth;
        try {
            build.run();
        } catch (Throwable error) {
            while (depth > before) {
                if (content.getChildCount() == 0) {
                    depth = 0;
                    break;
                }
                View last = content.getChildAt(content.getChildCount() - 1);
                Object tag = last.getTag();
                if (tag instanceof Runnable) ((Runnable) tag).run();
                content.removeViewAt(content.getChildCount() - 1);
                depth--;
            }
            if (depth < 0) depth = 0;
            showFault(what, error);
        }
    }

    /** A readable explanation of a failed screen, with the detail tucked away. */
    private void showFault(String what, Throwable error) {
        String detail = error.getClass().getSimpleName()
                + (error.getMessage() == null ? "" : ": " + error.getMessage());
        try {
            new android.app.AlertDialog.Builder(this)
                    .setTitle(what + " failed")
                    .setMessage("This screen could not be built, so the app stayed where it was. "
                            + "\n\n" + detail)
                    .setPositiveButton("OK", null)
                    .show();
        } catch (Throwable fallback) {
            try {
                Toast.makeText(this, what + " failed · " + detail, Toast.LENGTH_LONG).show();
            } catch (Throwable ignored) {
                // Nothing left to say it with; the app stays usable regardless.
            }
        }
    }

    /**
     * Stacks a full-screen view on top of the current screen. Building a view off the main
     * thread throws ({@code Looper.prepare()}); rather than ever failing that way, the call is
     * moved to the main thread and the screen still appears.
     */
    void overlay(View view, Runnable onRemoved) {
        if (!isUiThread()) {
            runOnUiThread(() -> overlay(view, onRemoved));
            return;
        }
        FrameLayout holder = new FrameLayout(this);
        holder.setBackgroundColor(PAPER);
        holder.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        holder.setTag(onRemoved);
        holder.setAlpha(0);
        content.addView(holder, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        holder.animate().alpha(1).setDuration(160).start();
        depth++;
    }

    private static final String PREFS = "inspector";
    private static final String KEY_SYSTEM = "system";
    /** Per-app diagnostics toggle: "com.example.app" keys in the same prefs. */
    private static final java.util.Map<String, Boolean> PREVIEW = new java.util.HashMap<>();

    private final List<AppInfoLoader.Item> all = new ArrayList<>();
    private final List<AppInfoLoader.Item> shown = new ArrayList<>();
    private boolean showSystem;
    private String query = "";
    private String sort = "Name";
    private int sortIndex;

    private EditText search;
    private TextView count;
    private ListView list;
    private Rows adapter;
    private FrameLayout content;
    private int depth;
    private String current;
    private Studio studio;
    private TextView licenceChip;
    private LinearLayout crashCard;
    private static final int HEADER_ID = 0x0F1E2D3C;
    /** The trace of our own last crash, kept so the card and the dialog share one copy. */
    private String crashTrace;

    @Override
    protected void onResume() {
        super.onResume();
        refreshLicence();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Installed before anything else: if startup itself is what fails, the next launch must
        // still have the trace to show.
        installCrashHandler();
        super.onCreate(savedInstanceState);
        showSystem = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_SYSTEM, false);
        try {
            getWindow().setStatusBarColor(INK);
            getWindow().setNavigationBarColor(PAPER);
        } catch (Throwable ignored) {
            // Cosmetic: a theme without these attributes must not stop the app from opening.
        }

        try {
            buildShell();
            refreshLicence();
            showList();
        } catch (Throwable broken) {
            // Startup must not be all-or-nothing: say what broke, keep the app open, and let the
            // person read the trace instead of watching it close.
            showBareCrash(broken);
            recordStartupFailure(broken);
            return;
        }
        reportOwnLastExit();
        loadApps();
        if (savedInstanceState != null) {
            search.setText(savedInstanceState.getString("query", ""));
            String pkg = savedInstanceState.getString("pkg");
            if (pkg != null) open(pkg);
        }
        if (getIntent().getAction() == Intent.ACTION_VIEW && getIntent().getData() != null) {
            analyse(getIntent());
        }
    }

    // ---------------------------------------------------------------- chrome

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value,
                getResources().getDisplayMetrics()));
    }

    private void buildShell() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(PAPER);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setBackgroundColor(INK);
        header.setPadding(dp(18), dp(16), dp(18), dp(14));
        header.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(dp(18), dp(16) + insets.getSystemWindowInsetTop(), dp(18), dp(14));
            return insets.consumeSystemWindowInsets();
        });

        // The name sits on its own line: a long chip in the same row used to squeeze it into a
        // one-character column.
        TextView title = text("App Inspector", 24, 0xFFFFFFFF, Typeface.BOLD);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        header.addView(title);

        // Chips share the next line: app count, plan, Studio.
        LinearLayout chipRow = new LinearLayout(this);
        chipRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams chipRowParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        chipRowParams.topMargin = dp(8);
        count = text("", 13, 0xFFB9BAE0, Typeface.NORMAL);
        count.setSingleLine(true);
        count.setPadding(0, 0, dp(10), 0);
        chipRow.addView(count);
        licenceChip = text("", 13, 0xFF0E2422, Typeface.BOLD);
        licenceChip.setPadding(dp(12), dp(7), dp(12), dp(7));
        licenceChip.setSingleLine(true);
        licenceChip.setBackground(chip(this, 0xFFFFF1D6, dp(18)));
        licenceChip.setOnClickListener(v -> showPaywall(null));
        chipRow.addView(licenceChip);

        TextView studio = text("Studio", 13, 0xFF0E2422, Typeface.BOLD);
        studio.setPadding(dp(14), dp(7), dp(14), dp(7));
        studio.setSingleLine(true);
        studio.setBackground(chip(this, 0xFF9BE7E2, dp(18)));
        LinearLayout.LayoutParams studioParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        studioParams.leftMargin = dp(12);
        studio.setContentDescription("Open the game Studio");
        studio.setOnClickListener(v -> openStudio());
        chipRow.addView(studio, studioParams);

        TextView install = text("Install", 13, 0xFF0E2422, Typeface.BOLD);
        install.setPadding(dp(14), dp(7), dp(14), dp(7));
        install.setSingleLine(true);
        install.setBackground(chip(this, 0xFFFFF1D6, dp(18)));
        LinearLayout.LayoutParams installParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        installParams.leftMargin = dp(8);
        install.setContentDescription("Install an APK from this phone");
        install.setOnClickListener(v -> showInstaller());
        chipRow.addView(install, installParams);
        header.addView(chipRow, chipRowParams);
        header.setId(HEADER_ID);

        // An unmissable, copyable trace of the last crash: the dialog can be dismissed (or never
        // appear, if the app never got that far), this card stays until it is cleared.
        crashCard = new LinearLayout(this);
        crashCard.setOrientation(LinearLayout.VERTICAL);
        crashCard.setVisibility(View.GONE);
        crashCard.setBackgroundColor(0xFFFFEDEA);

        search = new EditText(this);
        search.setHint("Search name or package");
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        search.setHintTextColor(0xFF8F91BD);
        search.setTextColor(0xFFFFFFFF);
        search.setTextSize(15);
        search.setSingleLine(true);
        search.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        search.setBackground(round(0x22FFFFFF, 24, 0));
        search.setPadding(dp(16), dp(10), dp(16), dp(10));
        search.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_UP) v.requestFocus();
            return false;
        });
        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int b, int c) {
            }

            public void onTextChanged(CharSequence s, int a, int b, int c) {
            }

            public void afterTextChanged(Editable s) {
                query = s.toString().trim().toLowerCase(Locale.ROOT);
                apply();
            }
        });
        LinearLayout.LayoutParams searchParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        searchParams.topMargin = dp(12);
        header.addView(search, searchParams);

        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.HORIZONTAL);
        controls.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams controlParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        controlParams.topMargin = dp(10);

        TextView system = text("My apps", 13, 0xFFE7E6FF, Typeface.NORMAL);
        system.setPadding(dp(14), dp(8), dp(14), dp(8));
        system.setOnClickListener(v -> {
            showSystem = !showSystem;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_SYSTEM, showSystem)
                    .apply();
            system.setBackground(round(showSystem ? TEAL : 0x22FFFFFF, 20, 0));
            system.setText(showSystem ? "All apps" : "My apps");
            apply();
        });
        system.setBackground(round(showSystem ? TEAL : 0x22FFFFFF, 20, 0));
        system.setText(showSystem ? "All apps" : "My apps");
        controls.addView(system);

        View gap = new View(this);
        controls.addView(gap, new LinearLayout.LayoutParams(0, 1, 1));

        String[] sorts = {"Name", "Recent", "Size", "SDK"};
        Spinner sortSpinner = new Spinner(this, Spinner.MODE_DROPDOWN);
        ArrayAdapter<String> sortAdapter = new ArrayAdapter<String>(this,
                android.R.layout.simple_spinner_dropdown_item, sorts) {
            @Override
            public View getView(int position, View convert, ViewGroup parent) {
                TextView view = text("Sort: " + sorts[position], 13, 0xFFE7E6FF, Typeface.NORMAL);
                view.setPadding(dp(10), dp(7), dp(10), dp(7));
                view.setBackground(round(0x22FFFFFF, 20, 0));
                return view;
            }
        };
        sortSpinner.setAdapter(sortAdapter);
        sortSpinner.setSelection(sortIndex);
        sortSpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                sortIndex = position;
                sort = sorts[position];
                apply();
            }

            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        controls.addView(sortSpinner);
        header.addView(controls, controlParams);
        root.addView(crashCard, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // A FrameLayout: the list is layer zero and detail/Studio screens sit
        // on top of it. A vertical LinearLayout would lay them out below the
        // (full-height) list, off screen.
        content = new FrameLayout(this);
        content.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(0, 0, 0, insets.getSystemWindowInsetBottom());
            return insets;
        });

        list = new ListView(this);
        list.setDivider(null);
        list.setDividerHeight(0);
        list.setPadding(0, dp(8), 0, dp(16));
        list.setClipToPadding(false);
        list.setBackgroundColor(PAPER);
        adapter = new Rows();
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, position, id) -> {
            AppInfoLoader.Item picked = shown.get(position);
            picked.icon = null; // icons never survive a save/restore; reload them
            guard("Opening " + picked.label, () -> open(picked));
        });
        content.addView(list, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.addView(content, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
    }

    private TextView text(String value, float size, int color, int weight) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setTypeface(Typeface.create("sans-serif-medium", weight));
        return view;
    }

    private TextView mono(String value, float size, int color) {
        TextView view = text(value, size, color, Typeface.NORMAL);
        view.setTypeface(Typeface.MONOSPACE);
        return view;
    }

    private GradientDrawable round(int color, int radiusDp, int strokeDp) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) shape.setStroke(dp(strokeDp), LINE);
        return shape;
    }

    // ------------------------------------------------------------------ list

    private static final java.util.concurrent.Executor ICONS =
            java.util.concurrent.Executors.newFixedThreadPool(2);

    /** Loads one app icon off the UI thread and keeps it on the item. */
    private void loadIcon(AppInfoLoader.Item app, ImageView target) {
        if (app.iconLoading) return;
        app.iconLoading = true;
        ICONS.execute(() -> {
            final android.graphics.drawable.Drawable icon =
                    AppInfoLoader.icon(this, app.packageName);
            app.iconLoading = false;
            if (icon == null) return;
            app.icon = icon;
            runOnUiThread(() -> {
                // The row may have been recycled onto another app by now.
                Object tag = target.getTag();
                if (tag == null || tag.equals(app.packageName)) target.setImageDrawable(icon);
            });
        });
    }

    private void loadApps() {
        new Thread(() -> {
            final List<AppInfoLoader.Item> apps = AppInfoLoader.loadAll(this);
            runOnUiThread(() -> {
                all.clear();
                all.addAll(apps);
                apply();
            });
        }, "app-scan").start();
    }

    private void apply() {
        shown.clear();
        for (AppInfoLoader.Item app : all) {
            if (!showSystem && app.system) continue;
            if (!query.isEmpty() && !app.label.toLowerCase(Locale.ROOT).contains(query) &&
                    !app.packageName.toLowerCase(Locale.ROOT).contains(query)) continue;
            shown.add(app);
        }
        switch (sort) {
            case "Recent":
                shown.sort((a, b) -> Long.compare(b.updated, a.updated));
                break;
            case "Size":
                shown.sort((a, b) -> Long.compare(b.bytes, a.bytes));
                break;
            case "SDK":
                shown.sort((a, b) -> b.targetSdk - a.targetSdk);
                break;
            default:
                shown.sort((a, b) -> a.label.compareToIgnoreCase(b.label));
        }
        adapter.notifyDataSetChanged();
        int visible = shown.size();
        count.setText(String.format(Locale.US, "%d %s%s", visible,
                visible == 1 ? "app" : "apps", query.isEmpty() ? "" : " found"));
    }

    private final class Rows extends BaseAdapter {
        public int getCount() {
            return shown.size();
        }

        public Object getItem(int position) {
            return shown.get(position);
        }

        public long getItemId(int position) {
            return shown.get(position).packageName.hashCode();
        }

        public View getView(int position, View convert, ViewGroup parent) {
            AppInfoLoader.Item app = shown.get(position);
            LinearLayout card = new LinearLayout(MainActivity.this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setPadding(dp(12), dp(10), dp(8), dp(10));
            card.setBackgroundColor(CARD);

            ImageView icon = new ImageView(MainActivity.this);
            icon.setTag(app.packageName);
            icon.setContentDescription(null);
            // Icons are the slowest thing here (a zip open per app), so the rows
            // draw first and the icon arrives on a shared background queue.
            if (app.icon == null) {
                icon.setImageDrawable(getPackageManager().getDefaultActivityIcon());
                loadIcon(app, icon);
            } else {
                icon.setImageDrawable(app.icon);
            }
            LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(44), dp(44));
            iconParams.rightMargin = dp(12);
            card.addView(icon, iconParams);

            LinearLayout labels = new LinearLayout(MainActivity.this);
            labels.setOrientation(LinearLayout.VERTICAL);
            TextView name = text(app.label, 16, INK, Typeface.BOLD);
            name.setSingleLine(true);
            name.setEllipsize(android.text.TextUtils.TruncateAt.END);
            labels.addView(name);
            TextView meta = text(app.packageName, 12, MUTED, Typeface.NORMAL);
            meta.setSingleLine(true);
            meta.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
            labels.addView(meta);
            TextView tags = text("v" + app.version + "  •  " + AppInfoLoader.size(app.bytes) +
                    "  •  " + Report.sdk(app.targetSdk) + "  •  "
                    + (previewOn(app.packageName) ? "preview on" : "preview strict"),
                    12, TEAL, Typeface.NORMAL);
            tags.setSingleLine(true);
            labels.addView(tags);
            card.addView(labels, new LinearLayout.LayoutParams(0,
                    ViewGroup.LayoutParams.WRAP_CONTENT, 1));

            TextView share = text("⋮", 22, MUTED, Typeface.BOLD);
            share.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams shareParams = new LinearLayout.LayoutParams(dp(40), dp(44));
            shareParams.leftMargin = dp(4);
            card.addView(share, shareParams);
            share.setOnClickListener(v -> shareText(Report.summary(app)));

            LinearLayout wrap = new LinearLayout(MainActivity.this);
            wrap.setPadding(dp(12), dp(4), dp(12), dp(4));
            wrap.addView(card, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            return wrap;
        }
    }

    // ---------------------------------------------------------------- detail

    private void open(String packageName) {
        new Thread(() -> {
            final AppInfoLoader.Item app = AppInfoLoader.loadOne(this, packageName);
            if (app != null) runOnUiThread(() -> open(app));
        }, "reload-app").start();
    }

    private void open(AppInfoLoader.Item app) {
        guard("Opening " + app.label, () -> detailScreen(app));
    }

    private void detailScreen(AppInfoLoader.Item app) {
        if (app.icon == null) app.icon = getPackageManager().getDefaultActivityIcon();
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(PAPER);
        overlay.setClickable(true);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(8), dp(10), dp(12), dp(10));
        bar.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(dp(8), dp(10) + insets.getSystemWindowInsetTop(), dp(12), dp(10));
            return insets.consumeSystemWindowInsets();
        });
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finishDetail(overlay));
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView heading = text(app.label, 17, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        bar.addView(heading, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView share = text("Share", 14, 0xFF9BE7E2, Typeface.BOLD);
        share.setPadding(dp(12), dp(10), dp(6), dp(10));
        share.setOnClickListener(v -> shareText(Report.of(app)));
        bar.addView(share);
        column.addView(bar);

        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(8), dp(16), dp(24));

        LinearLayout hero = new LinearLayout(this);
        hero.setGravity(Gravity.CENTER_VERTICAL);
        hero.setPadding(0, dp(12), 0, dp(16));
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(app.icon);
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(56), dp(56));
        iconParams.rightMargin = dp(12);
        hero.addView(icon, iconParams);
        LinearLayout heroLabels = new LinearLayout(this);
        heroLabels.setOrientation(LinearLayout.VERTICAL);
        heroLabels.addView(text(app.label, 22, INK, Typeface.BOLD));
        TextView chip = text(app.system ? "System app" : "User app", 12, 0xFF0B6E6D,
                Typeface.BOLD);
        chip.setPadding(dp(10), dp(3), dp(10), dp(3));
        chip.setBackground(round(0xFFDDF4F3, 12, 0));
        heroLabels.addView(chip, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        hero.addView(heroLabels);
        body.addView(hero);

        section(body, "This install");
        row(body, "Package", app.packageName);
        row(body, "Version", app.version + "  (" + app.versionCode + ")");
        row(body, "APK size", AppInfoLoader.size(app.bytes));
        row(body, "Installed", AppInfoLoader.date(app.installed));
        row(body, "Updated", AppInfoLoader.date(app.updated));
        String from = app.installer == null || app.installer.isEmpty()
                ? "unknown / sideloaded" : app.installer;
        row(body, "Installed by", from);

        TextView preview = text("Preview & fix problems", 15, 0xFFFFFFFF, Typeface.BOLD);
        preview.setGravity(Gravity.CENTER);
        preview.setPadding(0, dp(13), 0, dp(13));
        preview.setBackground(chip(this, 0xFF6C63FF, dp(16)));
        LinearLayout.LayoutParams previewParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        previewParams.topMargin = dp(12);
        preview.setContentDescription("Check what is wrong with " + app.label
                + " on this phone, with a compatibility toggle");
        preview.setOnClickListener(v -> showPreview(app));
        body.addView(preview, previewParams);

        TextView fixes = text("Fix a problem", 15, 0xFFFFFFFF, Typeface.BOLD);
        fixes.setGravity(Gravity.CENTER);
        fixes.setPadding(0, dp(13), 0, dp(13));
        fixes.setBackground(chip(this, TEAL, dp(16)));
        LinearLayout.LayoutParams fixesParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        fixesParams.topMargin = dp(8);
        fixes.setContentDescription("Open the repair bench for " + app.label);
        fixes.setOnClickListener(v -> showFixes(app));
        body.addView(fixes, fixesParams);

        TextView files = text("Files inside this app", 15, 0xFFFFFFFF, Typeface.BOLD);
        files.setGravity(Gravity.CENTER);
        files.setPadding(0, dp(13), 0, dp(13));
        files.setBackground(chip(this, INK, dp(16)));
        LinearLayout.LayoutParams filesParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        filesParams.topMargin = dp(12);
        files.setContentDescription("Browse and copy files inside " + app.label);
        files.setOnClickListener(v -> openFiles(app));
        body.addView(files, filesParams);

        TextView studio = text("Open this app in the Studio", 15, 0xFF0E2422, Typeface.BOLD);
        studio.setGravity(Gravity.CENTER);
        studio.setPadding(0, dp(13), 0, dp(13));
        studio.setBackground(chip(this, 0xFF9BE7E2, dp(16)));
        LinearLayout.LayoutParams studioParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        studioParams.topMargin = dp(8);
        studio.setOnClickListener(v -> openInStudio(app));
        body.addView(studio, studioParams);
        note(body, "Web apps (anything shipping an index.html) are imported so you can edit, " +
                "rename and export them. Native apps open in the Studio too — you can read " +
                "and copy their files, but compiled code cannot be rebuilt on the phone.");

        section(body, "Compatibility");
        row(body, "Target SDK", Report.sdk(app.targetSdk));
        row(body, "Minimum SDK", Report.sdk(app.minSdk));
        row(body, "Enabled", app.enabled ? "yes" : "no");

        section(body, "Signing certificate · SHA-256");
        if (app.certs.isEmpty()) {
            note(body, "The system did not report a signing certificate.");
        } else {
            for (String cert : app.certs) {
                TextView line = mono(cert, 12, INK);
                line.setTextIsSelectable(true);
                line.setPadding(dp(12), dp(10), dp(12), dp(10));
                line.setBackground(round(0xFFF0EFFF, 12, 0));
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                params.topMargin = dp(6);
                body.addView(line, params);
            }
            note(body, "Compare this with the value the developer publishes to be sure the " +
                    "APK was not swapped for a re-signed build.");
        }

        section(body, "Requested permissions · " + app.permissions.size());
        if (app.permissions.isEmpty()) {
            note(body, "This app asks for no permissions.");
        }
        for (String permission : app.permissions) {
            TextView line = text("•  " + permission, 13, INK, Typeface.NORMAL);
            line.setPadding(dp(4), dp(5), dp(4), dp(5));
            body.addView(line);
        }

        TextView report = text("Copy full report", 15, 0xFFFFFFFF, Typeface.BOLD);
        report.setGravity(Gravity.CENTER);
        report.setPadding(0, dp(14), 0, dp(14));
        report.setBackground(round(TEAL, 16, 0));
        LinearLayout.LayoutParams reportParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        reportParams.topMargin = dp(22);
        report.setOnClickListener(v -> {
            copy(Report.of(app));
            Toast.makeText(this, "Report copied", Toast.LENGTH_SHORT).show();
        });
        body.addView(report, reportParams);

        TextView settings = text("Open system app info", 15, AMBER, Typeface.BOLD);
        settings.setGravity(Gravity.CENTER);
        settings.setPadding(0, dp(14), 0, dp(14));
        settings.setBackground(round(0xFFFFF1D6, 16, 0));
        LinearLayout.LayoutParams settingsParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        settingsParams.topMargin = dp(10);
        settings.setOnClickListener(v -> {
            try {
                startActivity(AppInfoLoader.appDetails(app.packageName));
            } catch (RuntimeException ignored) {
                Toast.makeText(this, "This app has no settings page", Toast.LENGTH_SHORT).show();
            }
        });
        body.addView(settings, settingsParams);

        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        overlay.addView(column);
        current = app.packageName;
        content.addView(overlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        overlay.setAlpha(0);
        overlay.animate().alpha(1).setDuration(160).start();
        depth++;
    }

    private void section(LinearLayout body, String title) {
        TextView heading = text(title.toUpperCase(Locale.US), 12, MUTED, Typeface.BOLD);
        heading.setLetterSpacing(0.08f);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(18);
        params.bottomMargin = dp(6);
        body.addView(heading, params);
    }

    private void row(LinearLayout body, String label, String value) {
        LinearLayout line = new LinearLayout(this);
        line.setGravity(Gravity.CENTER_VERTICAL);
        line.setPadding(dp(12), dp(10), dp(12), dp(10));
        line.setBackground(round(CARD, 12, 0));
        TextView key = text(label, 13, MUTED, Typeface.NORMAL);
        line.addView(key, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView val = text(value, 13, INK, Typeface.BOLD);
        val.setGravity(Gravity.END);
        val.setTextIsSelectable(true);
        line.addView(val);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(4);
        body.addView(line, params);
    }

    private void note(LinearLayout body, String message) {
        TextView view = text(message, 13, MUTED, Typeface.NORMAL);
        view.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(4);
        body.addView(view, params);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("query", search.getText().toString());
        if (current != null) out.putString("pkg", current);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent.getAction() == Intent.ACTION_VIEW && intent.getData() != null) analyse(intent);
    }

    /** Accepts an .apk shared from a file manager through "Open with". */
    private void analyse(Intent intent) {
        final android.net.Uri uri = intent.getData();
        final String name = uri.getLastPathSegment() == null ? "shared file"
                : uri.getLastPathSegment();
        Toast.makeText(this, "Reading " + name + "…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final ApkFile.Result result = ApkFile.read(this, uri);
            runOnUiThread(() -> { if (result != null) showFile(result); });
        }, "apk-read").start();
    }

    private void finishDetail(FrameLayout overlay) {
        Object cleanup = overlay.getTag();
        if (cleanup instanceof Runnable) ((Runnable) cleanup).run();
        depth = Math.max(0, depth - 1);
        overlay.animate().alpha(0).setDuration(120).withEndAction(
                () -> content.removeView(overlay)).start();
    }

    /**
     * Runs work that touches the screen. Building a dialog, an overlay or any view off the main
     * thread throws "Can't create handler inside thread that has not called Looper.prepare()",
     * so everything on the UI path runs here on the main thread, with the same guard a screen
     * build gets: a failure is explained, never fatal.
     */
    void runSafely(String what, Runnable task) {
        if (!isUiThread()) {
            runOnUiThread(() -> {
                try {
                    task.run();
                } catch (Throwable error) {
                    showFault(what, error);
                }
            });
            return;
        }
        try {
            task.run();
        } catch (Throwable error) {
            showFault(what, error);
        }
    }

    private boolean isUiThread() {
        return android.os.Looper.myLooper() == android.os.Looper.getMainLooper();
    }

    /** Work that only reads files and bytes: safe on a background thread, results on the UI. */
    private void safely(String what, Runnable task) {
        new Thread(() -> {
            try {
                task.run();
            } catch (Throwable error) {
                final String message = what + " failed\n\n" + error;
                runOnUiThread(() -> {
                    try {
                        new android.app.AlertDialog.Builder(this)
                                .setTitle("Something went wrong")
                                .setMessage(message)
                                .setPositiveButton("OK", null)
                                .show();
                    } catch (Throwable ignored) {
                        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
                    }
                });
            }
        }, "apk-work").start();
    }

    /** Browses the files inside any installed app's APK. */
    private void openFiles(AppInfoLoader.Item app) {
        guard("Opening " + app.label + " files", () -> openFilesScreen(app));
    }

    private void openFilesScreen(AppInfoLoader.Item app) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView heading = text(app.label + " files", 17, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        bar.addView(heading, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(12), dp(16), dp(4));

        // Search: a big APK has thousands of entries, so the way to a file is typing part of
        // its name, not scrolling.
        EditText search = new EditText(this);
        search.setHint("Find a file — name, folder, or *.ext");
        search.setSingleLine(true);
        search.setTextSize(14);
        search.setTextColor(INK);
        search.setHintTextColor(0xFF9A9CBB);
        search.setBackground(round(CARD, 22, 0));
        search.setPadding(dp(16), dp(9), dp(16), dp(9));
        search.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        body.addView(search, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView status = text("Reading the APK…", 13, MUTED, Typeface.NORMAL);
        status.setPadding(0, dp(10), 0, dp(6));
        body.addView(status);

        // Quick filters: the buckets that hold most of the files.
        ScrollView rail = new ScrollView(this);
        rail.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(this);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        chips.setPadding(0, 0, 0, dp(2));
        rail.addView(chips);
        LinearLayout.LayoutParams railParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        body.addView(rail, railParams);

        column.addView(body);
        ListView files = new ListView(this);
        files.setDivider(null);
        files.setDividerHeight(0);
        files.setBackgroundColor(PAPER);
        column.addView(files, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());

        safely("Reading files", () -> {
            final PackageFiles.Result result = PackageFiles.list(this, app.packageName);
            runOnUiThread(() -> {
                if (!result.error.isEmpty()) {
                    status.setText(result.error);
                    return;
                }
                if (result.entries.isEmpty()) {
                    status.setText("This APK has no browsable assets or classes.");
                    return;
                }
                String total = result.entries.size() + " files · " +
                        AppInfoLoader.size(result.apkBytes) + " APK" +
                        (result.dexCount > 0 ? " · " + result.dexCount + " dex" : "");
                final String[] query = {""};
                final android.widget.BaseAdapter[] adapter = new android.widget.BaseAdapter[1];
                final Runnable[] refresh = new Runnable[1];

                refresh[0] = () -> {
                    java.util.List<PackageFiles.Entry> shown =
                            FileSearch.filter(result.entries, query[0]);
                    int count = shown.size();
                    boolean filtered = !query[0].trim().isEmpty();
                    status.setText(filtered
                            ? count + " of " + result.entries.size() + " files match"
                            : total);
                    if (filtered && count == 0) {
                        status.setText("No file matches \"" + query[0].trim()
                                + "\". Try part of a name, a folder, or *.png");
                    }
                    adapter[0] = new FilesAdapter(shown, filtered);
                    files.setAdapter(adapter[0]);
                    fillChips(chips, FileSearch.groups(shown), query[0], search, refresh[0]);
                    files.setOnItemClickListener((parent, view, position, id) ->
                            openFile(app, shown.get(position)));
                };

                search.addTextChangedListener(new TextWatcher() {
                    public void beforeTextChanged(CharSequence s, int a, int b, int c) {
                    }

                    public void onTextChanged(CharSequence s, int a, int b, int c) {
                    }

                    public void afterTextChanged(Editable s) {
                        query[0] = s.toString();
                        refresh[0].run();
                    }
                });
                search.setOnEditorActionListener((v, action, event) -> {
                    ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE))
                            .hideSoftInputFromWindow(v.getWindowToken(), 0);
                    v.clearFocus();
                    return true;
                });
                refresh[0].run();
            });
        });
    }

    /**
     * The quick filters under the search box: each top-level folder with how many files are in
     * it, plus a chip for the current filter so it can be removed.
     */
    private void fillChips(LinearLayout chips, java.util.Map<String, Integer> groups,
                           String query, EditText search, Runnable refresh) {
        chips.removeAllViews();
        if (!query.trim().isEmpty()) {
            TextView active = text("✕  " + query.trim(), 12, 0xFFFFFFFF, Typeface.BOLD);
            active.setPadding(dp(14), dp(7), dp(14), dp(7));
            active.setBackground(chip(this, TEAL, dp(18)));
            active.setOnClickListener(v -> {
                search.setText("");
                refresh.run();
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chips.addView(active, params);
        }
        for (java.util.Map.Entry<String, Integer> group : groups.entrySet()) {
            if (groups.size() > 1 && group.getKey().equals("(top level)")) continue;
            TextView chip = text(group.getKey() + "  " + group.getValue(), 12, INK,
                    Typeface.BOLD);
            chip.setSingleLine(true);
            chip.setPadding(dp(14), dp(7), dp(14), dp(7));
            chip.setBackground(chip(this, 0xFFEDEBFF, dp(18)));
            chip.setOnClickListener(v -> {
                search.setText(query.trim().isEmpty() ? group.getKey() : group.getKey() + "/");
                refresh.run();
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.rightMargin = dp(8);
            chips.addView(chip, params);
        }
    }

    private final class FilesAdapter extends BaseAdapter {
        private final java.util.List<PackageFiles.Entry> entries;
        private final boolean filtered;

        FilesAdapter(java.util.List<PackageFiles.Entry> entries) {
            this(entries, false);
        }

        FilesAdapter(java.util.List<PackageFiles.Entry> entries, boolean filtered) {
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
            LinearLayout row = new LinearLayout(MainActivity.this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(dp(16), dp(10), dp(16), dp(10));
            row.setBackgroundColor(CARD);
            TextView name;
            if (filtered) {
                // While searching, lead with the file name: that is what was typed. The folder
                // sits above it so two files with the same name are still tellable apart.
                String folder = FileSearch.folderOf(entry.path);
                if (!folder.isEmpty()) {
                    TextView where = text(folder, 10, MUTED, Typeface.NORMAL);
                    where.setSingleLine(true);
                    where.setEllipsize(android.text.TextUtils.TruncateAt.START);
                    row.addView(where);
                }
                name = text(FileSearch.nameOf(entry.path), 13, INK, Typeface.BOLD);
            } else {
                name = text(entry.path, 13, INK, Typeface.BOLD);
            }
            name.setSingleLine(true);
            name.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
            row.addView(name);
            String kind = entry.compiled ? "bytecode · edit names"
                    : PackageFiles.editable(entry.path) ? "text · can edit" : "binary";
            row.addView(text(AppInfoLoader.size(entry.size) + "  ·  " + kind,
                    11, MUTED, Typeface.NORMAL));
            LinearLayout wrap = new LinearLayout(MainActivity.this);
            wrap.setPadding(dp(8), dp(2), dp(8), dp(2));
            wrap.addView(row, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            return wrap;
        }
    }

    private void openFile(AppInfoLoader.Item app, PackageFiles.Entry entry) {
        guard("Opening " + entry.path, () -> openFileScreen(app, entry));
    }

    private void openFileScreen(AppInfoLoader.Item app, PackageFiles.Entry entry) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView heading = text(entry.path, 14, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(heading, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        TextView content = mono("Loading…", 11, INK);
        content.setTextIsSelectable(true);
        content.setPadding(dp(12), dp(12), dp(12), dp(24));
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(content);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout actions = new LinearLayout(this);
        actions.setPadding(dp(12), dp(8), dp(12), dp(12));
        TextView edit = text("Edit file", 14, INK, Typeface.BOLD);
        edit.setGravity(Gravity.CENTER);
        edit.setPadding(0, dp(12), 0, dp(12));
        edit.setBackground(chip(this, 0xFFFFF1D6, dp(14)));
        edit.setVisibility(View.GONE);
        LinearLayout.LayoutParams editParams = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        editParams.leftMargin = dp(8);
        actions.addView(edit, editParams);

        TextView copy = text("Copy text", 14, 0xFFFFFFFF, Typeface.BOLD);
        copy.setGravity(Gravity.CENTER);
        copy.setPadding(0, dp(12), 0, dp(12));
        copy.setBackground(chip(this, TEAL, dp(14)));
        copy.setOnClickListener(v -> {
            copy(content.getText().toString());
            Toast.makeText(this, "Copied", Toast.LENGTH_SHORT).show();
        });
        actions.addView(copy, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView share = text("Share", 14, INK, Typeface.BOLD);
        share.setGravity(Gravity.CENTER);
        share.setPadding(0, dp(12), 0, dp(12));
        share.setBackground(chip(this, 0xFFEDEBFF, dp(14)));
        share.setOnClickListener(v -> shareText(content.getText().toString()));
        LinearLayout.LayoutParams shareParams = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        shareParams.leftMargin = dp(8);
        actions.addView(share, shareParams);
        column.addView(actions);

        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());

        safely("Reading " + entry.path, () -> {
            final PackageFiles.Content result = PackageFiles.read(this, app.packageName, entry.path);
            runOnUiThread(() -> {
                content.setText(result.note.isEmpty() ? result.text
                        : result.note + "\n\n" + result.text);
                if (PackageFiles.editable(entry.path)) {
                    copy.setVisibility(View.GONE);
                    edit.setVisibility(View.VISIBLE);
                    boolean paid = Licence.unlocked(this);
                    edit.setText((entry.compiled ? "Edit dex" : "Edit file")
                            + (paid ? "" : " · GH₵20"));
                    edit.setOnClickListener(v -> {
                        String what = (entry.compiled ? "Editing a dex" : "Editing a file")
                                + " in " + app.label;
                        requireLicence(what, () -> {
                            if (entry.compiled) editDex(app.packageName, entry);
                            else editInApk(app, entry, result.text);
                        });
                    });
                } else if (result.binary) {
                    copy.setVisibility(View.GONE);
                    edit.setVisibility(View.GONE);
                }
            });
        });
    }

    /** Edits a text file inside an installed app, then repacks the APK. */
    private void editInApk(AppInfoLoader.Item app, PackageFiles.Entry entry, String text) {
        guard("Editing " + entry.path, () -> editFileScreen(app, entry, text));
    }

    private void editFileScreen(AppInfoLoader.Item app, PackageFiles.Entry entry, String text) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView title = text("Edit " + entry.path.substring(entry.path.lastIndexOf('/') + 1),
                15, 0xFFFFFFFF, Typeface.BOLD);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(title, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView save = text("Save", 14, 0xFF9BE7E2, Typeface.BOLD);
        save.setPadding(dp(12), dp(10), dp(6), dp(10));
        bar.addView(save);
        column.addView(bar);

        EditText editor = new EditText(this);
        editor.setText(text);
        editor.setTextSize(13);
        editor.setTypeface(Typeface.MONOSPACE);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setBackgroundColor(0xFFFCFBFF);
        editor.setPadding(dp(12), dp(12), dp(12), dp(12));
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(editor, new android.widget.ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        TextView warning = text("Saving repacks the APK with your change into " +
                "exports/" + app.packageName + "-patched.apk. It is unsigned, so Android will not " +
                "install it over the original — it is for study, sharing or re-signing elsewhere.",
                11, MUTED, Typeface.NORMAL);
        warning.setPadding(dp(14), dp(8), dp(14), dp(4));
        column.addView(warning);

        LinearLayout actions = new LinearLayout(this);
        actions.setPadding(dp(12), dp(6), dp(12), dp(12));
        TextView repack = text("Save & repack APK", 14, 0xFFFFFFFF, Typeface.BOLD);
        repack.setGravity(Gravity.CENTER);
        repack.setPadding(0, dp(12), 0, dp(12));
        repack.setBackground(chip(this, TEAL, dp(14)));
        actions.addView(repack, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView nothing = text("Cancel", 14, INK, Typeface.BOLD);
        nothing.setGravity(Gravity.CENTER);
        nothing.setPadding(0, dp(12), 0, dp(12));
        nothing.setBackground(chip(this, 0xFFEDEBFF, dp(14)));
        LinearLayout.LayoutParams nothingParams = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        nothingParams.leftMargin = dp(8);
        actions.addView(nothing, nothingParams);
        column.addView(actions);

        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());
        nothing.setOnClickListener(v -> onBackPressed());
        repack.setOnClickListener(v -> {
            String edited = editor.getText().toString();
            Toast.makeText(this, "Repacking…", Toast.LENGTH_SHORT).show();
            safely("Repacking", () -> {
                try {
                    final java.io.File apk = PackageFiles.repack(this, app.packageName,
                            entry.path, edited);
                    runOnUiThread(() -> {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType("application/vnd.android.package-archive");
                        send.putExtra(Intent.EXTRA_STREAM, Zips.shareApk(this, apk));
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(send, "Share patched APK"));
                    });
                } catch (java.io.IOException error) {
                    runOnUiThread(() -> Toast.makeText(this, "Repack failed: "
                            + error.getMessage(), Toast.LENGTH_LONG).show());
                }
            });
        });
    }

    /**
     * Edits the string table of a classes*.dex and repacks the APK around it.
     *
     * <p>This is the closest a phone can get to "editing the compiled code"
     * without a compiler: every class name, method name and string constant is
     * in one table, and the table is text. The screen says exactly that, and says
     * what is out of reach (the instruction stream), rather than pretending.
     */
    void editDex(String packageName, PackageFiles.Entry entry) {
        guard("Editing " + entry.path, () -> editDexScreen(packageName, entry));
    }

    private void editDexScreen(String packageName, PackageFiles.Entry entry) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView title = text("Edit " + entry.path, 15, 0xFFFFFFFF, Typeface.BOLD);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(title, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView save = text("Repack", 14, 0xFF9BE7E2, Typeface.BOLD);
        save.setPadding(dp(12), dp(10), dp(6), dp(10));
        bar.addView(save);
        column.addView(bar);

        TextView help = text("One line per string: index, a tab, then the text. Class names "
                + "(Lcom/example/Foo;), method names, type descriptors and message strings all "
                + "live here, so renaming a line renames it everywhere in the compiled code. "
                + "\\nDo not delete or renumber lines, and leave the count alone: clear a line's "
                + "text instead. \\nWhat this cannot do: change the instructions inside a method "
                + "— that needs a compiler, which a phone does not have.",
                11, MUTED, Typeface.NORMAL);
        help.setPadding(dp(14), dp(10), dp(14), dp(8));
        column.addView(help);

        EditText editor = new EditText(this);
        editor.setText("Reading the dex…");
        editor.setTextSize(11);
        editor.setTypeface(Typeface.MONOSPACE);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setBackgroundColor(0xFFFCFBFF);
        editor.setPadding(dp(10), dp(10), dp(10), dp(10));
        holder(editor);
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(editor, new android.widget.ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout actions = new LinearLayout(this);
        actions.setPadding(dp(12), dp(6), dp(12), dp(12));
        TextView repack = text("Save & repack APK", 14, 0xFFFFFFFF, Typeface.BOLD);
        repack.setGravity(Gravity.CENTER);
        repack.setPadding(0, dp(12), 0, dp(12));
        repack.setBackground(chip(this, TEAL, dp(14)));
        actions.addView(repack, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView find = text("Find", 14, INK, Typeface.BOLD);
        find.setGravity(Gravity.CENTER);
        find.setPadding(0, dp(12), 0, dp(12));
        find.setBackground(chip(this, 0xFFEDEBFF, dp(14)));
        LinearLayout.LayoutParams findParams = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        findParams.leftMargin = dp(8);
        actions.addView(find, findParams);
        column.addView(actions);

        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());

        final PackageFiles.DexEdit[] open = new PackageFiles.DexEdit[1];
        final String[] shown = new String[1];
        safely("Opening " + entry.path, () -> {
            final PackageFiles.Content content = PackageFiles.read(this, packageName,
                    entry.path);
            final PackageFiles.DexEdit edit = PackageFiles.DexEdit.open(content.bytes);
            runOnUiThread(() -> {
                open[0] = edit;
                if (!edit.error.isEmpty()) {
                    editor.setText("");
                    editor.setHint(edit.error);
                    repack.setVisibility(View.GONE);
                    return;
                }
                editor.setText(edit.text);
                shown[0] = edit.text;
                help.setText(help.getText() + "\n" + edit.count + " strings in this file."
                        + (edit.text.startsWith("# ") ? " Only the head is listed; the rest keep "
                        + "their original text when you repack." : ""));
            });
        });

        find.setOnClickListener(v -> {
            if (open[0] == null || shown[0] == null) return;
            final EditText query = new EditText(this);
            query.setHint("Text to find, e.g. MainActivity");
            query.setSingleLine(true);
            holder(query);
            new android.app.AlertDialog.Builder(this)
                    .setTitle("Find in " + entry.path)
                    .setView(query)
                    .setPositiveButton("Find", (dialog, which) -> {
                        String needle = query.getText().toString();
                        if (needle.isEmpty()) return;
                        int at = shown[0].indexOf(needle.toUpperCase(java.util.Locale.ROOT));
                        if (at < 0) at = shown[0].indexOf(needle);
                        if (at < 0) {
                            Toast.makeText(this, "Not in this dex", Toast.LENGTH_SHORT).show();
                            return;
                        }
                        int lineStart = shown[0].lastIndexOf('\n', at) + 1;
                        int line = 1;
                        for (int i = 0; i < lineStart; i++) if (shown[0].charAt(i) == '\n') line++;
                        editor.setSelection(Math.min(at, editor.getText().length()));
                        editor.requestFocus();
                        Toast.makeText(this, "Match on line " + line, Toast.LENGTH_SHORT).show();
                    })
                    .setNegativeButton("Cancel", null)
                    .show();
        });

        repack.setOnClickListener(v -> {
            if (open[0] == null || !open[0].error.isEmpty()) return;
            String edited = editor.getText().toString();
            Toast.makeText(this, "Repacking with your dex change…", Toast.LENGTH_SHORT).show();
            safely("Repacking", () -> {
                try {
                    byte[] patched = open[0].apply(edited);
                    final java.io.File apk = PackageFiles.repack(this, packageName,
                            entry.path, patched);
                    runOnUiThread(() -> {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType("application/vnd.android.package-archive");
                        send.putExtra(Intent.EXTRA_STREAM, Zips.shareApk(this, apk));
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(send, "Share patched APK"));
                    });
                } catch (java.io.IOException error) {
                    final String message = error.getMessage();
                    runOnUiThread(() -> new android.app.AlertDialog.Builder(this)
                            .setTitle("Not repacked")
                            .setMessage(message == null ? "The dex could not be written."
                                    : message)
                            .setPositiveButton("OK", null)
                            .show());
                }
            });
        });
    }

    /** Keeps long text out of the way of autofill and suggestions. */
    private void holder(EditText field) {
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
    }

    /** Refreshes the header chip: "Unlock" when free, the end date when paid. */
    private void refreshLicence() {
        if (licenceChip == null) return;
        if (Licence.unlocked(this)) {
            licenceChip.setText("Paid · " + Licence.untilText(this));
            licenceChip.setBackground(chip(this, 0xFF9BE7E2, dp(18)));
        } else {
            licenceChip.setText("Unlock GH₵20");
            licenceChip.setBackground(chip(this, 0xFFFFF1D6, dp(18)));
        }
    }

    /**
     * Runs a paid action, or shows the paywall when the month is not active.
     * Viewing an app, its files and its dex is free; changing them is not.
     */
    private void requireLicence(String what, Runnable action) {
        if (Licence.unlocked(this)) {
            action.run();
            return;
        }
        showPaywall(what);
    }

    /**
     * The paywall: what is free, what is paid, the Telecel number, this phone's
     * device code, and the box for the unlock code. No internet permission means
     * payment happens in the mobile money app and the code arrives from the
     * owner, which is stated plainly instead of pretending it is automatic.
     */
    /** True when the diagnostics preview is switched on for this app. */
    boolean previewOn(String packageName) {
        Boolean cached = PREVIEW.get(packageName);
        if (cached != null) return cached;
        boolean on = getSharedPreferences(PREFS, MODE_PRIVATE)
                .getBoolean("preview:" + packageName, true);
        PREVIEW.put(packageName, on);
        return on;
    }

    void setPreview(String packageName, boolean on) {
        PREVIEW.put(packageName, on);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putBoolean("preview:" + packageName, on).apply();
    }

    /**
     * The preview: what is wrong with an app on this phone, what to do about it,
     * and the processing pass over its APK. The toggle at the top decides whether
     * the app is treated as prepared for this Android version, which is the
     * per-app compatibility switch.
     */
    void showPreview(AppInfoLoader.Item app) {
        guard("Previewing " + app.label, () -> previewScreen(app));
    }

    private void previewScreen(AppInfoLoader.Item app) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView heading = text("Preview · " + app.label, 16, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        bar.addView(heading, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(12), dp(16), dp(28));

        // The compatibility toggle.
        final boolean[] on = {previewOn(app.packageName)};
        LinearLayout toggleRow = new LinearLayout(this);
        toggleRow.setGravity(Gravity.CENTER_VERTICAL);
        toggleRow.setPadding(dp(14), dp(12), dp(8), dp(12));
        toggleRow.setBackground(round(0xFFF0EFFF, 14, 0));
        LinearLayout toggleLabels = new LinearLayout(this);
        toggleLabels.setOrientation(LinearLayout.VERTICAL);
        toggleLabels.addView(text("Compatibility for this app", 14, INK, Typeface.BOLD));
        TextView modeText = text("", 12, MUTED, Typeface.NORMAL);
        toggleLabels.addView(modeText);
        toggleRow.addView(toggleLabels, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        final android.widget.Switch toggle = new android.widget.Switch(this);
        toggle.setChecked(on[0]);
        toggleRow.addView(toggle);
        body.addView(toggleRow);

        TextView status = text("Running the checks…", 13, MUTED, Typeface.NORMAL);
        status.setPadding(0, dp(12), 0, dp(4));
        body.addView(status);

        TextView share = text("Share this report", 14, 0xFFFFFFFF, Typeface.BOLD);
        share.setGravity(Gravity.CENTER);
        share.setPadding(0, dp(12), 0, dp(12));
        share.setBackground(chip(this, TEAL, dp(14)));
        share.setVisibility(View.GONE);
        LinearLayout.LayoutParams shareParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        shareParams.topMargin = dp(14);
        body.addView(share, shareParams);

        TextView fixButton = text("Open Android's app info", 14, AMBER, Typeface.BOLD);
        fixButton.setGravity(Gravity.CENTER);
        fixButton.setPadding(0, dp(12), 0, dp(12));
        fixButton.setBackground(chip(this, 0xFFFFF1D6, dp(14)));
        LinearLayout.LayoutParams fixParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        fixParams.topMargin = dp(8);
        fixButton.setOnClickListener(v -> {
            try {
                startActivity(AppInfoLoader.appDetails(app.packageName));
            } catch (RuntimeException missing) {
                Toast.makeText(this, "This app has no settings page", Toast.LENGTH_SHORT).show();
            }
        });
        body.addView(fixButton, fixParams);

        // Everything below the buttons is filled in when the scan finishes.
        final LinearLayout results = new LinearLayout(this);
        results.setOrientation(LinearLayout.VERTICAL);
        body.addView(results);

        final android.graphics.drawable.Drawable[] none = new android.graphics.drawable.Drawable[1];
        fixButton.setVisibility(View.GONE);
        toggle.setOnCheckedChangeListener((button, checked) -> {
            on[0] = checked;
            setPreview(app.packageName, checked);
            modeText.setText(checked
                    ? "Treated as prepared for this Android · checks relaxed"
                    : "Strict: every version mismatch counts as a problem");
            rescan(app, results, status, share, fixButton);
        });

        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());

        modeText.setText(on[0] ? "Treated as prepared for this Android · checks relaxed"
                : "Strict: every version mismatch counts as a problem");
        tieShare(share, app, results);
        rescan(app, results, status, share, fixButton);
    }

    /** Holds the latest report so the share button has something to send. */
    private final java.util.Map<View, Diagnostics.Result> REPORTS =
            new java.util.IdentityHashMap<>();

    private void tieShare(TextView share, AppInfoLoader.Item app, View results) {
        share.setOnClickListener(v -> {
            Diagnostics.Result report = REPORTS.get(results);
            if (report == null) {
                Toast.makeText(this, "Still checking", Toast.LENGTH_SHORT).show();
                return;
            }
            shareText(Diagnostics.text(report, app));
        });
    }

    // ------------------------------------------------------------- fix sheet

    /** The fix bench for one app: every action this app is allowed to take, grouped. */
    void showFixes(AppInfoLoader.Item app) {
        guard("Fixing " + app.label, () -> {
            FrameLayout screen = new FrameLayout(this);
            screen.setBackgroundColor(PAPER);
            LinearLayout column = new LinearLayout(this);
            column.setOrientation(LinearLayout.VERTICAL);

            LinearLayout bar = new LinearLayout(this);
            bar.setGravity(Gravity.CENTER_VERTICAL);
            bar.setBackgroundColor(INK);
            bar.setPadding(dp(6), dp(10), dp(12), dp(10));
            TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
            back.setGravity(Gravity.CENTER);
            back.setContentDescription("Back");
            bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
            TextView heading = text("Fixes · " + app.label, 16, 0xFFFFFFFF, Typeface.BOLD);
            heading.setSingleLine(true);
            heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
            bar.addView(heading, new LinearLayout.LayoutParams(0,
                    ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            column.addView(bar);

            ScrollView scroll = new ScrollView(this);
            LinearLayout body = new LinearLayout(this);
            body.setOrientation(LinearLayout.VERTICAL);
            body.setPadding(dp(16), dp(12), dp(16), dp(28));

            note(body, "Android lets one app open another app's own screens and rewrite its files. "
                    + "It does not let one app press Force stop, clear another app's data, or "
                    + "change another app's switches. Where that is the only real fix, the button "
                    + "takes you to the exact screen that does it.");

            // 1. The app's own screens.
            section(body, "Open the screen that fixes it");
            body.addView(fixCard(new Fixes.Action("App info",
                    "Force stop, uninstall, notifications, permissions and storage for "
                            + app.label + " all live here.",
                    "Open", false,
                    () -> openOrSay(Fixes.appInfo(app.packageName), "this app's settings"))));
            body.addView(fixCard(new Fixes.Action("Storage & cache",
                    "Clear cache is safe and often fixes a crash on start. Clear data signs "
                            + "you out, so try cache first.",
                    "Open", false,
                    () -> openOrSay(Fixes.storage(app.packageName), "storage settings"))));
            body.addView(fixCard(new Fixes.Action("Battery & background",
                    "If the app is killed in the background or 'optimised' away, this is where "
                            + "the phone decides that.",
                    "Open", false,
                    () -> openOrSay(Fixes.battery(app.packageName), "battery settings"))));
            body.addView(fixCard(new Fixes.Action("Store listing",
                    "The current build, made for this Android, is usually one tap away.",
                    "Open", false,
                    () -> openOrSay(Fixes.store(app.packageName), "the Play Store"))));

            // 2. Real repairs on the files.
            section(body, "Repair the APK");
            body.addView(fixCard(new Fixes.Action("Repair a copy",
                    "Rebuilds the zip and drops native libraries built for a CPU this phone "
                            + "does not have — the usual cause of 'won't start' after sideloading.",
                    "Repair", false, () -> repairNow(app))));
            body.addView(fixCard(new Fixes.Action("Back up the APK",
                    "Saves the installed file to the app's exports, so you still have it after "
                            + "an uninstall or a bad update.",
                    "Back up", false, () -> backupNow(app))));
            body.addView(fixCard(new Fixes.Action("Check the signature",
                    "Says whether the installed copy is signed, and with what, without touching "
                            + "the file.",
                    "Check", false, () -> signatureNow(app))));

            // 3. The compiler.
            section(body, "Write your own code");
            body.addView(fixCard(new Fixes.Action("Open the compiler",
                    "Compiles dalvik assembly into a real classes2.dex on this phone, and writes "
                            + "it into a copy of this app.",
                    "Compile", false, () -> openCompilerFor(app))));

            // 4. Send it to someone who can fix it.
            section(body, "Send the problem to its developer");
            body.addView(fixCard(new Fixes.Action("Copy the report",
                    "App, Android version, phone model and the failed checks — the four things a "
                            + "developer asks for first.",
                    "Copy", false, () -> {
                        Diagnostics.Result last = lastReports.get(app.packageName);
                        Fixes.copy(this, "App report",
                                Fixes.report(app.packageName, app.label, last));
                    })));

            scroll.addView(body);
            column.addView(scroll, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            screen.addView(column);
            overlay(screen, null);
            back.setOnClickListener(v -> onBackPressed());
        });
    }

    private LinearLayout fixCard(Fixes.Action action) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.setBackground(round(CARD, 14, 0));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.bottomMargin = dp(8);
        card.setLayoutParams(params);

        card.addView(text(action.title, 14, INK, Typeface.BOLD));
        TextView detail = text(action.detail, 12, MUTED, Typeface.NORMAL);
        detail.setPadding(0, dp(3), 0, dp(10));
        card.addView(detail);

        TextView run = text(action.button, 13, 0xFFFFFFFF, Typeface.BOLD);
        run.setGravity(Gravity.CENTER);
        run.setPadding(0, dp(10), 0, dp(10));
        run.setBackground(chip(this, action.destructive ? 0xFFB3261E : TEAL, dp(12)));
        run.setOnClickListener(v -> {
            if (action.destructive) {
                new AlertDialog.Builder(this)
                        .setTitle(action.title)
                        .setMessage(action.detail + "\n\nThis cannot be undone.")
                        .setNegativeButton("Cancel", null)
                        .setPositiveButton("Do it", (dialog, which)
                                -> runSafely(action.title, action.run))
                        .show();
            } else {
                runSafely(action.title, action.run);
            }
        });
        card.addView(run, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return card;
    }

    /**
     * Runs the repair a finding points at. Every key here does real work; an unknown key is a
     * quiet no-op rather than a crash.
     */
    void runFix(String key, AppInfoLoader.Item app) {
        if (key == null || key.isEmpty() || app == null) return;
        switch (key) {
            case "store":
                storeThenSearch(app.packageName);
                break;
            case "appinfo":
                openOrSay(Fixes.appInfo(app.packageName), "this app's settings");
                break;
            case "signature":
                signatureNow(app);
                break;
            case "repair":
                repairNow(app);
                break;
            default:
                break;
        }
    }

    private void storeThenSearch(String packageName) {
        Intent shop = Fixes.store(packageName);
        if (!Fixes.open(this, shop, "the Play Store").isEmpty()) {
            if (!Fixes.open(this, Fixes.storeSearch(packageName), "the Play Store").isEmpty()) {
                Fixes.copy(this, "Package", packageName);
            }
        }
    }

    private void openOrSay(Intent intent, String what) {
        String problem = Fixes.open(this, intent, what);
        if (!problem.isEmpty()) Toast.makeText(this, problem, Toast.LENGTH_LONG).show();
    }

    private void repairNow(AppInfoLoader.Item app) {
        Toast.makeText(this, "Repairing a copy…", Toast.LENGTH_SHORT).show();
        safely("Repairing " + app.label, () -> {
            // Only the byte work runs off the main thread; the dialog is built on the UI thread.
            final Fixes.Repair repair = Fixes.repair(this, app.packageName);
            runOnUiThread(() -> {
                if (repair.error != null && !repair.error.isEmpty()) {
                    new AlertDialog.Builder(this).setTitle("Not repaired")
                            .setMessage(repair.error).setPositiveButton("Close", null).show();
                    return;
                }
                StringBuilder message = new StringBuilder();
                for (String line : repair.notes) message.append(line).append('\n');
                message.append('\n').append(AppInfoLoader.size(repair.bytesBefore)).append(" → ")
                        .append(AppInfoLoader.size(repair.bytesAfter));
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Repaired copy ready")
                        .setMessage(message.toString().trim())
                        .setNegativeButton("Close", null)
                        .setNeutralButton("Install", (dialog, which) ->
                                openOrSay(Fixes.install(this, repair.apk), "the installer"))
                        .setPositiveButton("Share", (dialog, which) -> shareApk(repair.apk))
                        .show();
            });
        });
    }

    private void backupNow(AppInfoLoader.Item app) {
        safely("Backing up " + app.label, () -> {
            final File saved = Fixes.backup(this, app.packageName);
            runOnUiThread(() -> {
                if (saved == null) {
                    Toast.makeText(this, "The APK cannot be read on this phone", Toast.LENGTH_LONG)
                            .show();
                    return;
                }
                new AlertDialog.Builder(this).setTitle("Backed up")
                        .setMessage(saved.getName() + " · " + AppInfoLoader.size(saved.length()))
                        .setNegativeButton("Close", null)
                        .setPositiveButton("Share", (dialog, which) -> shareApk(saved))
                        .show();
            });
        });
    }

    private void signatureNow(AppInfoLoader.Item app) {
        String state = Fixes.signatureState(this, app.packageName);
        runSafely("Signature", () -> new AlertDialog.Builder(this)
                .setTitle("Signature")
                .setMessage(state.isEmpty()
                        ? "This phone will not report the signature for " + app.label + "."
                        : app.label + " is " + state + ".")
                .setPositiveButton("Close", null)
                .show());
    }

    private void shareApk(File apk) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/vnd.android.package-archive");
            send.putExtra(Intent.EXTRA_STREAM, Zips.share(this, apk));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(send, "Share " + apk.getName()));
        } catch (RuntimeException noApp) {
            Toast.makeText(this, "No app to share with — the file is in exports",
                    Toast.LENGTH_LONG).show();
        }
    }

    /** The app whose report is on screen, so a row's button knows what to fix. */
    private AppInfoLoader.Item fixApp;

    /** The most recent preview result per package, so other screens can report on it. */
    private final java.util.Map<String, Diagnostics.Result> lastReports =
            new java.util.HashMap<>();

    private void openCompilerFor(AppInfoLoader.Item app) {
        try {
            studio = new Studio(this);
            studio.open(app.packageName, app.label);
            studio.openCompiler();
        } catch (Throwable error) {
            showError(error);
        }
    }

    private void rescan(AppInfoLoader.Item app, LinearLayout results, TextView status,
                        TextView share, TextView fixButton) {
        status.setText("Running the checks…");
        results.removeAllViews();
        share.setVisibility(View.GONE);
        final String mode = previewOn(app.packageName) ? "compatible" : "strict";
        safely("Checking " + app.label, () -> {
            final Diagnostics.Result report = Diagnostics.scan(this, app, mode);
            REPORTS.put(results, report);
            lastReports.put(app.packageName, report);
            runOnUiThread(() -> {
                status.setText(report.headline + "  ·  " + report.processingSummary);
                fixApp = app;
                drawReport(results, report);
                share.setVisibility(View.VISIBLE);
                if (report.problems > 0) fixButton.setVisibility(View.VISIBLE);
            });
        });
    }

    private void drawReport(LinearLayout body, Diagnostics.Result report) {
        body.removeAllViews();
        TextView bench = text("Open the repair bench", 14, 0xFFFFFFFF, Typeface.BOLD);
        bench.setGravity(Gravity.CENTER);
        bench.setPadding(0, dp(12), 0, dp(12));
        bench.setBackground(chip(this, INK, dp(14)));
        LinearLayout.LayoutParams benchParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        benchParams.bottomMargin = dp(10);
        bench.setOnClickListener(v -> {
            if (fixApp != null) showFixes(fixApp);
        });
        body.addView(bench, benchParams);
        section(body, "Checks");
        for (Diagnostics.Check check : report.checks) {
            body.addView(checkRow(check));
        }
        section(body, "What to do");
        for (Diagnostics.Check fix : report.fixes) {
            body.addView(checkRow(fix));
        }
        section(body, "Why it closed");
        if (report.exits == null) {
            note(body, "The exit history could not be read.");
        } else if (report.exits.exits.isEmpty()) {
            note(body, report.exits.note.isEmpty()
                    ? "No crashes or force-stops recorded for this app." : report.exits.note);
        } else {
            for (CrashLog.Exit exit : report.exits.exits) {
                body.addView(crashRow(exit));
            }
        }

        section(body, "Processing the APK");
        if (report.processing.isEmpty()) {
            note(body, "No APK output. The file checks could not run on this phone.");
        }
        StringBuilder out = new StringBuilder();
        for (String line : report.processing) out.append(line).append('\n');
        TextView log = mono(out.toString().trim(), 11, INK);
        log.setTextIsSelectable(true);
        log.setPadding(dp(12), dp(10), dp(12), dp(10));
        log.setBackground(round(0xFFF0EFFF, 12, 0));
        body.addView(log);
        note(body, "This tool reads another app's files; it does not run its code. "
                + "Running someone else's app inside this one would need a virtual machine "
                + "and would be a way to be attacked, so the preview works from the APK "
                + "itself: its manifest, its dex, its libraries and the error text its "
                + "developer left in it.");
    }

    private View crashRow(CrashLog.Exit exit) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        card.setBackground(round(CARD, 12, 0));
        int colour = exit.crash ? 0xFFB3261E : MUTED;
        TextView when = text(exit.time, 11, colour, Typeface.BOLD);
        when.setPadding(0, dp(2), dp(10), 0);
        card.addView(when);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.addView(text(exit.reason, 14, INK, Typeface.BOLD));
        texts.addView(text(exit.plain, 12, MUTED, Typeface.NORMAL));
        TextView bench = text("Fix", 11, 0xFFFFFFFF, Typeface.BOLD);
        bench.setPadding(dp(10), dp(5), dp(10), dp(5));
        bench.setBackground(chip(this, TEAL, dp(9)));
        bench.setOnClickListener(v -> {
            if (fixApp != null) showFixes(fixApp);
        });
        LinearLayout.LayoutParams benchParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        benchParams.topMargin = dp(6);
        texts.addView(bench, benchParams);
        if (!exit.detail.isEmpty()) {
            TextView detail = mono(exit.detail, 11, INK);
            detail.setTextIsSelectable(true);
            detail.setPadding(dp(8), dp(6), dp(8), dp(6));
            detail.setBackground(round(0xFFF0EFFF, 10, 0));
            LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            detailParams.topMargin = dp(6);
            texts.addView(detail, detailParams);
        }
        card.addView(texts, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(6);
        card.setLayoutParams(params);
        return card;
    }

    private View checkRow(Diagnostics.Check check) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        card.setBackground(round(CARD, 12, 0));
        int colour = check.level == Diagnostics.Check.PROBLEM ? 0xFFB3261E
                : check.level == Diagnostics.Check.WARN ? 0xFF8A5A00
                : check.level == Diagnostics.Check.INFO ? TEAL : 0xFF0B6E6D;
        TextView mark = text(Diagnostics.level(check.level), 12, colour, Typeface.BOLD);
        mark.setPadding(0, dp(2), dp(10), 0);
        card.addView(mark);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.addView(text(check.title, 14, INK, Typeface.BOLD));
        texts.addView(text(check.detail, 12, MUTED, Typeface.NORMAL));
        TextView fix = null;
        if (!check.fix.isEmpty()) {
            fix = text("Fix · " + check.fix, 12, 0xFF0B6E6D, Typeface.NORMAL);
            fix.setPadding(0, dp(4), 0, 0);
            texts.addView(fix);
        }
        if (!check.key.isEmpty()) {
            TextView doIt = text("Fix it now", 12, 0xFFFFFFFF, Typeface.BOLD);
            doIt.setPadding(dp(12), dp(7), dp(12), dp(7));
            doIt.setBackground(chip(this, TEAL, dp(10)));
            doIt.setOnClickListener(v -> {
                if (fixApp == null) return;
                runSafely("Fixing " + fixApp.label, () -> runFix(check.key, fixApp));
            });
            LinearLayout.LayoutParams doParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            doParams.topMargin = dp(8);
            if (fix != null) fix.setLayoutParams(new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            texts.addView(doIt, doParams);
        }
        card.addView(texts, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(6);
        card.setLayoutParams(params);
        return card;
    }

    void showPaywall(String what) {
        guard("Opening the unlock screen", () -> paywallScreen(what));
    }

    private void paywallScreen(String what) {
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        bar.addView(text("Editing · " + Licence.PRICE + " / month", 16, 0xFFFFFFFF, Typeface.BOLD),
                new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(18), dp(16), dp(18), dp(28));

        if (what != null) {
            TextView why = text(what + " is part of the paid tools.", 15, INK, Typeface.BOLD);
            why.setPadding(0, 0, 0, dp(12));
            body.addView(why);
        }

        body.addView(text(Licence.PRICE + " a month", 30, INK, Typeface.BOLD));
        body.addView(text("Unlocks editing inside any APK on this phone: assets, "
                + "configuration files and dex string tables. Viewing, searching, "
                + "the signature report and the Studio's game preview stay free.",
                13, MUTED, Typeface.NORMAL));

        section(body, "How to pay");
        body.addView(text("1.  Send " + Licence.PRICE + " by " + Licence.MOMO_NETWORK
                + " to " + Licence.MOMO_NUMBER + ".\n"
                + "2.  Message that number on WhatsApp with the payment confirmation.\n"
                + "3.  You get the unlock code back and type it below.",
                14, INK, Typeface.NORMAL));

        TextView momo = text("Send " + Licence.PRICE + " to " + Licence.MOMO_NUMBER,
                15, 0xFFFFFFFF, Typeface.BOLD);
        momo.setGravity(Gravity.CENTER);
        momo.setPadding(dp(14), dp(14), dp(14), dp(14));
        momo.setBackground(chip(this, TEAL, dp(14)));
        LinearLayout.LayoutParams momoParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        momoParams.topMargin = dp(14);
        momo.setOnClickListener(v -> {
            copy(Licence.MOMO_NUMBER);
            Toast.makeText(this, "Number copied · " + Licence.MOMO_NETWORK,
                    Toast.LENGTH_SHORT).show();
        });
        body.addView(momo, momoParams);

        TextView whatsapp = text("Ask for the code on WhatsApp", 15, 0xFFFFFFFF, Typeface.BOLD);
        whatsapp.setGravity(Gravity.CENTER);
        whatsapp.setPadding(dp(14), dp(14), dp(14), dp(14));
        whatsapp.setBackground(chip(this, 0xFF1FA855, dp(14)));
        whatsapp.setOnClickListener(v -> openWhatsApp());
        LinearLayout.LayoutParams waParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        waParams.topMargin = dp(8);
        body.addView(whatsapp, waParams);

        TextView paste = text("Copy the WhatsApp line", 13, AMBER, Typeface.BOLD);
        paste.setGravity(Gravity.CENTER);
        paste.setPadding(dp(14), dp(12), dp(14), dp(12));
        paste.setBackground(chip(this, 0xFFFFF1D6, dp(14)));
        LinearLayout.LayoutParams pasteParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        pasteParams.topMargin = dp(8);
        paste.setOnClickListener(v -> {
            copy(Licence.WHATSAPP_DISPLAY);
            Toast.makeText(this, "WhatsApp number copied", Toast.LENGTH_SHORT).show();
        });
        body.addView(paste, pasteParams);

        body.addView(text("The code is sent after the payment is confirmed, and it changes "
                + "each month. One code unlocks this phone for " + Licence.DAYS + " days.",
                12, MUTED, Typeface.NORMAL));

        section(body, "Unlock code");
        final EditText entry = new EditText(this);
        entry.setHint("Enter the code");
        entry.setSingleLine(true);
        entry.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        entry.setBackground(round(0xFFF0EFFF, 12, 0));
        entry.setPadding(dp(14), dp(12), dp(14), dp(12));
        holder(entry);
        body.addView(entry);
        TextView redeem = text("Unlock this phone", 15, 0xFFFFFFFF, Typeface.BOLD);
        redeem.setGravity(Gravity.CENTER);
        redeem.setPadding(0, dp(14), 0, dp(14));
        redeem.setBackground(chip(this, INK, dp(16)));
        LinearLayout.LayoutParams redeemParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        redeemParams.topMargin = dp(10);
        redeem.setOnClickListener(v -> {
            redeem.setEnabled(false);
            String problem = Licence.redeem(this, entry.getText().toString());
            redeem.setEnabled(true);
            refreshLicence();
            if (problem.isEmpty()) {
                entry.setText("");
                Toast.makeText(this, "Unlocked until " + Licence.untilText(this),
                        Toast.LENGTH_LONG).show();
                onBackPressed();
                return;
            }
            new android.app.AlertDialog.Builder(this)
                    .setTitle("Not unlocked")
                    .setMessage(problem)
                    .setPositiveButton("OK", null)
                    .show();
        });
        body.addView(redeem, redeemParams);

        if (Licence.unlocked(this)) {
            TextView status = text("Active until " + Licence.untilText(this)
                    + ". Editing is unlocked on this phone.", 13, 0xFF0B6E6D, Typeface.BOLD);
            status.setPadding(0, dp(14), 0, dp(6));
            body.addView(status);
        }

        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        screen.addView(column);
        overlay(screen, this::refreshLicence);
        back.setOnClickListener(v -> onBackPressed());
        refreshLicence();
    }

    /** Opens WhatsApp on the owner's line, falling back to the dialer. */
    private void openWhatsApp() {
        String message = "Hi, I want the App Inspector unlock code. I have sent "
                + Licence.PRICE + " by " + Licence.MOMO_NETWORK + ".";
        try {
            Intent chat = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(
                    "https://wa.me/" + Licence.WHATSAPP + "?text="
                            + android.net.Uri.encode(message)));
            chat.setPackage("com.whatsapp");
            startActivity(chat);
            return;
        } catch (RuntimeException notInstalled) {
            // Try the other common WhatsApp package, then plain https.
        }
        try {
            Intent chat = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(
                    "https://wa.me/" + Licence.WHATSAPP + "?text="
                            + android.net.Uri.encode(message)));
            startActivity(chat);
        } catch (RuntimeException noBrowser) {
            try {
                startActivity(new Intent(Intent.ACTION_DIAL,
                        android.net.Uri.parse("tel:+" + Licence.WHATSAPP)));
            } catch (RuntimeException noDialer) {
                copy(Licence.WHATSAPP_DISPLAY);
                Toast.makeText(this, "WhatsApp line copied: " + Licence.WHATSAPP_DISPLAY,
                        Toast.LENGTH_LONG).show();
            }
        }
    }

    private void openStudio() {
        Toast.makeText(this, "Opening Studio…", Toast.LENGTH_SHORT).show();
        try {
            studio = new Studio(this);
            studio.open();
        } catch (Throwable error) {
            showError(error);
        }
    }

    /** Imports another app's web assets into the Studio and opens it. */
    private void openInStudio(AppInfoLoader.Item app) {
        Toast.makeText(this, "Opening " + app.label + " in the Studio…", Toast.LENGTH_SHORT).show();
        try {
            studio = new Studio(this);
            // Always opens: web apps are imported for editing, native apps show
            // the files inside their APK.
            studio.open(app.packageName, app.label);
        } catch (Throwable error) {
            showError(error);
        }
    }

    private void showError(Throwable error) {
        new android.app.AlertDialog.Builder(this)
                .setTitle("Studio could not open")
                .setMessage(error.toString())
                .setPositiveButton("OK", null)
                .show();
    }

    // ------------------------------------------------------------- behaviour

    private void showList() {
        depth = 0;
        content.removeAllViews();
        content.addView(list, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void showFile(ApkFile.Result file) {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(PAPER);
        overlay.setClickable(true);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(8), dp(10), dp(12), dp(10));
        bar.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(dp(8), dp(10) + insets.getSystemWindowInsetTop(), dp(12), dp(10));
            return insets.consumeSystemWindowInsets();
        });
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finishDetail(overlay));
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView heading = text(file.name, 17, 0xFFFFFFFF, Typeface.BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(heading, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(8), dp(16), dp(24));
        section(body, "APK file");
        row(body, "File", file.name);
        row(body, "Size", AppInfoLoader.size(file.bytes));
        row(body, "Package", file.packageName);
        row(body, "Version", file.versionName + "  (" + file.versionCode + ")");
        row(body, "Target SDK", Report.sdk(file.targetSdk));
        row(body, "Minimum SDK", Report.sdk(file.minSdk));
        row(body, "Source", file.installer.isEmpty() ? "unknown" : file.installer);
        if (file.installedPackage != null) {
            section(body, "On this device");
            row(body, "Installed version", file.installedVersion);
            row(body, "Same signature", file.sameSignature ? "yes" : "no — not a normal update");
        } else {
            note(body, "This package is not installed, so there is nothing to compare it with.");
        }
        section(body, "Signing certificate · SHA-256");
        for (String cert : file.certs) {
            TextView line = mono(cert, 12, INK);
            line.setTextIsSelectable(true);
            line.setPadding(dp(12), dp(10), dp(12), dp(10));
            line.setBackground(round(0xFFF0EFFF, 12, 0));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.topMargin = dp(6);
            body.addView(line, params);
        }
        if (file.certs.isEmpty()) note(body, "The file is unsigned or unreadable.");
        section(body, "Requested permissions · " + file.permissions.size());
        for (String permission : file.permissions) {
            TextView line = text("•  " + permission, 13, INK, Typeface.NORMAL);
            line.setPadding(dp(4), dp(5), dp(4), dp(5));
            body.addView(line);
        }
        TextView report = text("Copy summary", 15, 0xFFFFFFFF, Typeface.BOLD);
        report.setGravity(Gravity.CENTER);
        report.setPadding(0, dp(14), 0, dp(14));
        report.setBackground(round(TEAL, 16, 0));
        LinearLayout.LayoutParams reportParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        reportParams.topMargin = dp(22);
        report.setOnClickListener(v -> {
            copy(file.summary());
            Toast.makeText(this, "Summary copied", Toast.LENGTH_SHORT).show();
        });
        body.addView(report, reportParams);

        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        overlay.addView(column);
        content.addView(overlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        depth++;
    }

    // ------------------------------------------------------------- installer

    private static final int PICK_APK = 41;
    /** The last checked APK, kept so the install step can reuse it without copying again. */
    private Installer.Plan pendingBuild;
    private File pendingApk;

    /** The installer screen: pick any APK, have it checked, then hand it to Android. */
    void showInstaller() {
        guard("Opening the installer", () -> {
            FrameLayout screen = new FrameLayout(this);
            screen.setBackgroundColor(PAPER);
            LinearLayout column = new LinearLayout(this);
            column.setOrientation(LinearLayout.VERTICAL);

            LinearLayout bar = new LinearLayout(this);
            bar.setGravity(Gravity.CENTER_VERTICAL);
            bar.setBackgroundColor(INK);
            bar.setPadding(dp(6), dp(10), dp(12), dp(10));
            TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
            back.setGravity(Gravity.CENTER);
            back.setContentDescription("Back");
            bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
            bar.addView(text("Install an app", 17, 0xFFFFFFFF, Typeface.BOLD),
                    new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            column.addView(bar);

            ScrollView scroll = new ScrollView(this);
            LinearLayout body = new LinearLayout(this);
            body.setOrientation(LinearLayout.VERTICAL);
            body.setPadding(dp(16), dp(12), dp(16), dp(28));

            TextView check = text("Check an APK before installing", 15, 0xFFFFFFFF, Typeface.BOLD);
            check.setGravity(Gravity.CENTER);
            check.setPadding(0, dp(14), 0, dp(14));
            check.setBackground(chip(this, TEAL, dp(16)));
            body.addView(check);
            note(body, "Pick any APK on this phone — a download, a backup, or one this app built. "
                    + "It is copied into the app's own cache, read, and only then offered to "
                    + "Android's installer. Android still shows its own confirmation screen; no "
                    + "app can skip that, by design.");

            TextView start = text("Choose an APK", 15, 0xFFFFFFFF, Typeface.BOLD);
            start.setGravity(Gravity.CENTER);
            start.setPadding(0, dp(14), 0, dp(14));
            start.setBackground(chip(this, INK, dp(16)));
            LinearLayout.LayoutParams startParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            startParams.topMargin = dp(10);
            body.addView(start, startParams);

            TextView known = text("Install from this app's exports", 13, MUTED, Typeface.BOLD);
            known.setPadding(0, dp(14), 0, dp(6));
            body.addView(known);
            LinearLayout exported = new LinearLayout(this);
            exported.setOrientation(LinearLayout.VERTICAL);
            body.addView(exported);

            scroll.addView(body);
            column.addView(scroll, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            screen.addView(column);
            overlay(screen, null);
            back.setOnClickListener(v -> onBackPressed());
            start.setOnClickListener(v -> pickApk());

            showExported(exported);
        });
    }

    /** Every APK this app has already written out, so it can be re-installed in one tap. */
    private void showExported(LinearLayout exported) {
        exported.removeAllViews();
        File dir = Zips.exportsDir(this);
        File[] files = dir.listFiles((folder, name) -> name.endsWith(".apk"));
        if (files == null || files.length == 0) {
            TextView empty = text("Nothing yet. APKs you repair, back up or compile appear here.",
                    12, MUTED, Typeface.NORMAL);
            empty.setPadding(dp(2), 0, 0, dp(6));
            exported.addView(empty);
            return;
        }
        java.util.Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (File file : files) {
            TextView chip = text(file.getName() + "  ·  " + AppInfoLoader.size(file.length()), 12,
                    INK, Typeface.BOLD);
            chip.setSingleLine(true);
            chip.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
            chip.setPadding(dp(12), dp(9), dp(12), dp(9));
            chip.setBackground(chip(this, 0xFFEDEBFF, dp(12)));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.bottomMargin = dp(6);
            chip.setOnClickListener(v -> checkFile(file));
            exported.addView(chip, params);
        }
    }

    private void pickApk() {
        try {
            startActivityForResult(Installer.pick(), PICK_APK);
        } catch (RuntimeException noPicker) {
            Toast.makeText(this, "This phone has no file picker — use the exports list",
                    Toast.LENGTH_LONG).show();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int request, int outcome, Intent data) {
        super.onActivityResult(request, outcome, data);
        if (request != PICK_APK) return;
        if (outcome != RESULT_OK || data == null || data.getData() == null) return;
        final android.net.Uri uri = data.getData();
        Toast.makeText(this, "Reading and checking the APK…", Toast.LENGTH_SHORT).show();
        safely("Checking the APK", () -> {
            final Installer.Plan build = Installer.inspect(this, uri);
            runOnUiThread(() -> showVerdict(build, Installer.stagedCopy()));
        });
    }

    private void checkFile(File apk) {
        Toast.makeText(this, "Checking " + apk.getName() + "…", Toast.LENGTH_SHORT).show();
        safely("Checking " + apk.getName(), () -> {
            final Installer.Plan build = Installer.inspect(this, android.net.Uri.fromFile(apk));
            runOnUiThread(() -> showVerdict(build, Installer.stagedCopy()));
        });
    }

    /** Shows what the check found, and only then offers the button that hands it to Android. */
    private void showVerdict(Installer.Plan build, File apk) {
        pendingBuild = build;
        pendingApk = apk;
        FrameLayout screen = new FrameLayout(this);
        screen.setBackgroundColor(PAPER);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(INK);
        bar.setPadding(dp(6), dp(10), dp(12), dp(10));
        TextView back = text("‹", 30, 0xFFFFFFFF, Typeface.NORMAL);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("Back");
        bar.addView(back, new LinearLayout.LayoutParams(dp(44), dp(44)));
        TextView title = text(build.name.isEmpty() ? "APK check" : build.name, 16, 0xFFFFFFFF,
                Typeface.BOLD);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        bar.addView(title, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        column.addView(bar);

        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(12), dp(16), dp(28));

        boolean ready = build.error.isEmpty() && build.hasManifest && build.hasDex
                && build.signed && build.minSdk <= Build.VERSION.SDK_INT
                && !(build.installed && !build.sameSigner) && !build.phoneCannotRunAbis();
        TextView verdict = text(build.verdict(), 14, ready ? 0xFF0B6E6D : 0xFF7A1B14,
                Typeface.BOLD);
        verdict.setPadding(dp(14), dp(12), dp(14), dp(12));
        verdict.setBackground(round(ready ? 0xFFE7F7F4 : 0xFFFFEDEA, 14, 0));
        body.addView(verdict);

        section(body, "The build");
        row(body, "File", build.name);
        row(body, "Size", AppInfoLoader.size(build.bytes));
        row(body, "Package", build.packageName.isEmpty() ? "unreadable" : build.packageName);
        row(body, "Version", build.versionName + "  (" + build.versionCode + ")");
        row(body, "Minimum Android", build.minSdk > 0 ? Report.sdk(build.minSdk) : "unknown");
        row(body, "Built for", build.targetSdk > 0 ? Report.sdk(build.targetSdk) : "unknown");
        row(body, "Code", build.dexCount + " dex file" + (build.dexCount == 1 ? "" : "s"));
        row(body, "Native code", build.abis.isEmpty() ? "none" : Installer.Plan.join(build.abis));
        row(body, "Signed", build.signed ? "yes" : "no");

        section(body, "On this phone");
        if (build.installed) {
            row(body, "Installed", build.installedVersion + "  (" + build.installedVersionCode
                    + ")");
            row(body, "Same signing key", build.sameSigner ? "yes — this is an update"
                    : "no — a different app with the same name");
        } else if (!build.packageName.isEmpty()) {
            note(body, "Not installed yet. This would be a fresh install.");
        } else {
            note(body, "The package name could not be read, so this cannot be checked against "
                    + "anything on the phone.");
        }
        if (build.debugBuild) {
            note(body, "This is a debug build: slower, and the easiest kind to modify.");
        }

        if (apk != null && apk.isFile()) {
            TextView install = text(ready ? "Install with Android" : "Install anyway",
                    15f, 0xFFFFFFFF, Typeface.BOLD);
            install.setGravity(Gravity.CENTER);
            install.setPadding(0, dp(14), 0, dp(14));
            install.setBackground(chip(this, ready ? TEAL : 0xFF8C8FA6, dp(16)));
            LinearLayout.LayoutParams installParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            installParams.topMargin = dp(14);
            install.setOnClickListener(v -> installNow(build, apk));
            body.addView(install, installParams);
            note(body, "Android's installer opens next and shows its own confirmation. If it "
                    + "refuses, its message names the reason — most often a signature change or "
                    + "a downgrade.");
        } else {
            note(body, "The file is no longer readable, so there is nothing to hand over. "
                    + "Pick it again.");
        }

        scroll.addView(body);
        column.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        screen.addView(column);
        overlay(screen, null);
        back.setOnClickListener(v -> onBackPressed());
    }

    private void installNow(Installer.Plan build, File apk) {
        if (build.installed && !build.sameSigner) {
            new AlertDialog.Builder(this)
                    .setTitle("Different signing key")
                    .setMessage("The copy on this phone was signed by someone else, so Android "
                            + "will reject this as an update. To install this build you would "
                            + "have to uninstall the installed app first — which erases its "
                            + "data, accounts and settings.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Open App info", (dialog, which) ->
                            openOrSay(Fixes.appInfo(build.packageName), "this app's settings"))
                    .show();
            return;
        }
        String problem = Fixes.open(this, Installer.launch(this, apk), "the installer");
        if (!problem.isEmpty()) {
            new AlertDialog.Builder(this)
                    .setTitle("The installer did not open")
                    .setMessage(problem + "\n\nSome phones ship without a package installer a "
                            + "third-party app can call. In that case, share the APK to Files and "
                            + "open it from there.")
                    .setPositiveButton("Close", null)
                    .setNeutralButton("Share the APK", (dialog, which) -> shareApk(apk))
                    .show();
        }
    }

    private void shareText(String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, "App Inspector report");
        send.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(send, "Share report"));
    }

    private void copy(String text) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("App report", text));
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        View top = content.getChildAt(content.getChildCount() - 1);
        if (depth > 0 && top instanceof FrameLayout) {
            if (studio != null && studio.beforeBack()) return;
            finishDetail((FrameLayout) top);
            return;
        }
        if (search.hasFocus()) {
            search.clearFocus();
        }
        super.onBackPressed();
    }
}
