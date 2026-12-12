package com.ukaab.voicelocal

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.ModelDownloadListener
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executor

class MainActivity : Activity() {
    private lateinit var body: LinearLayout
    private lateinit var accessibilityStatus: TextView
    private lateinit var speechStatus: TextView
    private lateinit var speechButton: Button
    private lateinit var listenButton: Button
    private var modelRecognizer: SpeechRecognizer? = null
    private val green = Color.rgb(96, 224, 155)
    private val white = Color.rgb(244, 248, 245)
    private val muted = Color.rgb(160, 180, 168)
    private val bg = Color.rgb(8, 17, 14)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        buildScreen()
    }

    override fun onResume() {
        super.onResume()
        if (::accessibilityStatus.isInitialized) refreshStatuses()
    }

    override fun onDestroy() {
        modelRecognizer?.destroy()
        modelRecognizer = null
        super.onDestroy()
    }

    private fun buildScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(bg)
            isFillViewport = true
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(20), dp(22), dp(28))
        }
        scroll.addView(body)
        setContentView(scroll)

        val brandRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val mark = label("V", 20f, Color.rgb(5, 31, 19), true).apply {
            gravity = Gravity.CENTER
            background = rounded(green, 16f)
            layoutParams = LinearLayout.LayoutParams(dp(46), dp(46)).apply { marginEnd = dp(13) }
        }
        brandRow.addView(mark)
        brandRow.addView(label("VOICE LOCAL", 13f, muted, true))
        body.addView(brandRow)

        body.addView(label("Control your phone\nwith your voice", 34f, white, true).apply {
            setLineSpacing(dp(2).toFloat(), 1f)
            setPadding(0, dp(29), 0, dp(8))
        })
        body.addView(label("Offline-first hands-free shortcuts. Your speech is processed on this device.", 14f, muted, false).apply {
            setLineSpacing(dp(4).toFloat(), 1f)
            setPadding(0, 0, 0, dp(23))
        })

        val setupCard = card()
        setupCard.addView(label("GET STARTED", 10f, green, true))
        accessibilityStatus = label("Checking accessibility service…", 15f, white, true).apply { setPadding(0, dp(12), 0, dp(10)) }
        setupCard.addView(accessibilityStatus)
        setupCard.addView(label("Enable Voice Local in Android Accessibility settings so it can act on spoken commands.", 12f, muted, false).apply { setLineSpacing(dp(3).toFloat(), 1f) })
        setupCard.addView(actionButton("Enable accessibility service") {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }.apply { setMargins(top = 14) })
        body.addView(setupCard)

        val speechCard = card().apply { setMargins(top = 13) }
        speechCard.addView(label("OFFLINE SPEECH", 10f, green, true))
        speechStatus = label("Checking this device’s on-device speech engine…", 14f, white, true).apply { setPadding(0, dp(12), 0, dp(10)) }
        speechCard.addView(speechStatus)
        speechCard.addView(label("Voice recognition needs an Android on-device speech service and an English model. Install the speech service once, then download English while online.", 12f, muted, false).apply { setLineSpacing(dp(3).toFloat(), 1f) })
        speechButton = actionButton("Prepare offline English") { prepareOfflineSpeech() }.apply { setMargins(top = 14) }
        speechCard.addView(speechButton)
        body.addView(speechCard)

        val controlsTitle = label("YOUR VOICE SHORTCUTS", 10f, green, true).apply { setPadding(0, dp(26), 0, dp(12)) }
        body.addView(controlsTitle)
        val controls = card()
        controls.addView(label("“Go back” · “Go home”\n“Scroll down” · “Tap Settings”\n“Show numbers” · “Tap 3”\n“Turn volume up” · “Turn flashlight on”\n“Open Wi-Fi settings” · “Set a timer for 2 minutes”", 13f, white, false).apply {
            setLineSpacing(dp(6).toFloat(), 1f)
        })
        body.addView(controls)

        listenButton = actionButton("Start listening") { beginListening() }.apply {
            textSize = 16f
            setMargins(top = 18)
        }
        body.addView(listenButton)
        body.addView(actionButton("Allow camera for flashlight") { requestCameraPermission() }.apply {
            setTextColor(white)
            background = rounded(Color.rgb(27, 42, 34), 14f)
            setMargins(top = 10)
        })
        body.addView(label("Listening stays in the foreground and is shown in an Android notification. Turn it off with the Stop action in that notification.", 11f, muted, false).apply {
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(2, dp(14), 2, 0)
        })
        refreshStatuses()
    }

    private fun beginListening() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MIC)
            return
        }
        startListening()
    }

    private fun startListening() {
        if (!isAccessibilityEnabled()) {
            Toast.makeText(this, "Enable Voice Local phone controls in Accessibility settings first.", Toast.LENGTH_LONG).show()
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            return
        }
        if (Build.VERSION.SDK_INT < 33 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            Toast.makeText(this, "This Android device does not provide an on-device speech recognizer. No online fallback will be used.", Toast.LENGTH_LONG).show()
            return
        }
        val intent = Intent(this, OfflineListeningService::class.java).setAction(OfflineListeningService.ACTION_START)
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
        Toast.makeText(this, "Voice Local is listening on-device.", Toast.LENGTH_SHORT).show()
    }

    private fun prepareOfflineSpeech() {
        if (Build.VERSION.SDK_INT < 33 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            speechStatus.text = "No on-device speech service found. Install or update Speech Recognition & Synthesis from Google, then return here."
            speechButton.text = "Install speech service"
            Toast.makeText(this, "Opening Play Store for the on-device speech service.", Toast.LENGTH_LONG).show()
            openSpeechServiceListing()
            return
        }
        try {
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            modelRecognizer?.destroy()
            modelRecognizer = recognizer
            val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            }
            if (Build.VERSION.SDK_INT >= 34) {
                recognizer.triggerModelDownload(request, Executor { task -> runOnUiThread(task) }, object : ModelDownloadListener {
                    override fun onProgress(completedPercent: Int) {
                        speechStatus.text = "Downloading offline English speech model… $completedPercent%"
                    }
                    override fun onSuccess() {
                        speechStatus.text = "Offline English speech model is ready on this device."
                        modelRecognizer?.destroy()
                        modelRecognizer = null
                    }
                    override fun onScheduled() {
                        speechStatus.text = "English speech model download scheduled by Android. Keep internet on until it completes."
                    }
                    override fun onError(error: Int) {
                        speechStatus.text = "Android could not download the speech model (error $error). Check speech service settings."
                        modelRecognizer?.destroy()
                        modelRecognizer = null
                    }
                })
            } else {
                recognizer.triggerModelDownload(request)
                speechStatus.text = "Requested Android’s on-device English speech model. Check back in a moment; availability depends on your phone’s speech provider."
            }
            Toast.makeText(this, "English offline speech model download requested.", Toast.LENGTH_LONG).show()
        } catch (error: Exception) {
            speechStatus.text = "Could not request the model. Install English offline speech data in your Android speech service settings."
            Toast.makeText(this, error.localizedMessage ?: "Speech model unavailable", Toast.LENGTH_LONG).show()
        }
    }

    private fun openSpeechServiceListing() {
        val market = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.tts"))
        try {
            startActivity(market)
        } catch (_: Exception) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.tts")))
        }
    }

    private fun requestCameraPermission() {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            Toast.makeText(this, "Camera permission is already allowed.", Toast.LENGTH_SHORT).show()
        } else requestPermissions(arrayOf(Manifest.permission.CAMERA), REQUEST_CAMERA)
    }

    @Deprecated("Use system permission prompt")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            REQUEST_MIC -> if (granted) startListening() else Toast.makeText(this, "Microphone permission is needed for voice commands.", Toast.LENGTH_LONG).show()
            REQUEST_CAMERA -> Toast.makeText(this, if (granted) "Flashlight control is ready." else "Camera permission is needed for flashlight control.", Toast.LENGTH_LONG).show()
        }
    }

    private fun isAccessibilityEnabled(): Boolean =
        Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
            ?.contains(packageName, ignoreCase = true) == true

    private fun refreshStatuses() {
        val enabled = isAccessibilityEnabled()
        accessibilityStatus.text = if (enabled) "Accessibility service enabled ✓" else "Accessibility service not enabled"
        accessibilityStatus.setTextColor(if (enabled) green else white)
        if (Build.VERSION.SDK_INT >= 33) {
            val available = SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
            speechStatus.text = if (available) "On-device speech service found. Prepare the English model below." else "No on-device speech service found. Install Google Speech Recognition & Synthesis."
            speechStatus.setTextColor(if (available) green else white)
            speechButton.text = if (available) "Prepare offline English" else "Install speech service"
        }
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = rounded(Color.rgb(17, 34, 25), 18f, Color.rgb(37, 65, 46))
    }

    private fun label(textValue: String, size: Float, color: Int, bold: Boolean): TextView = TextView(this).apply {
        text = textValue
        textSize = size
        setTextColor(color)
        typeface = if (bold) Typeface.create("sans-serif", Typeface.BOLD) else Typeface.create("sans-serif", Typeface.NORMAL)
    }

    private fun actionButton(textValue: String, action: () -> Unit): Button = Button(this).apply {
        text = textValue
        textSize = 14f
        isAllCaps = false
        setTextColor(Color.rgb(5, 31, 19))
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        background = rounded(green, 14f)
        minHeight = dp(50)
        setOnClickListener { action() }
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun rounded(color: Int, radius: Float, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius.toInt()).toFloat()
        if (stroke != null) setStroke(dp(1), stroke)
    }

    private fun View.setMargins(top: Int = 0) {
        (layoutParams as? LinearLayout.LayoutParams)?.let {
            it.topMargin = dp(top)
            layoutParams = it
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private companion object {
        const val REQUEST_MIC = 41
        const val REQUEST_CAMERA = 42
    }
}
