package com.ukaab.tips

import android.content.Intent
import android.net.Uri
import com.google.androidbrowserhelper.trusted.LauncherActivity

/**
 * Opens https://wisdom9116.github.io/UkAaB/ inside a Trusted Web Activity:
 * the web app in fullscreen, no browser UI, using the same code base as the site.
 */
class LauncherActivity : LauncherActivity() {
    override fun getLaunchUrl(): Uri? =
        Uri.parse("https://wisdom9116.github.io/UkAaB/")
}
