package com.ukaab.tips

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.widget.Toast
import com.google.androidbrowserhelper.trusted.LauncherActivity

/**
 * The entry point of the app.
 *
 * It is the stock Trusted Web Activity launcher plus a safety net: a TWA needs
 * a Custom Tabs capable browser (Chrome, Samsung Internet, Brave, Edge...). On
 * a phone where that is missing or broken, the stock launcher crashes with
 * "UkAaB keeps stopping". Here we fall back to opening the site in whatever
 * browser exists, and only give up if there is none at all.
 */
class Launcher : LauncherActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        try {
            super.onCreate(savedInstanceState)
        } catch (e: Exception) {
            Log.e(TAG, "Trusted Web Activity failed, falling back to the browser", e)
            fallbackToBrowser()
        }
    }

    private fun fallbackToBrowser() {
        val candidates = listOf(
            Intent(Intent.ACTION_VIEW, Uri.parse(SITE_URL)),
            Intent(Intent.ACTION_VIEW, Uri.parse(SITE_URL))
                .setPackage("com.android.chrome"),
        )
        for (intent in candidates) {
            try {
                startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                finish()
                return
            } catch (e: ActivityNotFoundException) {
                Log.w(TAG, "No activity for $intent")
            }
        }
        Toast.makeText(this, R.string.no_browser, Toast.LENGTH_LONG).show()
        finish()
    }

    private companion object {
        const val TAG = "UkAaB"
        const val SITE_URL = "https://wisdom9116.github.io/UkAaB/"
    }
}
