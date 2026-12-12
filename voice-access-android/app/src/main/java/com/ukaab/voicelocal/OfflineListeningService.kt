package com.ukaab.voicelocal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.widget.Toast

class OfflineListeningService : Service() {
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var stopping = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> stopListening()
            ACTION_START -> begin()
        }
        return START_NOT_STICKY
    }

    private fun begin() {
        if (recognizer != null) return
        if (Build.VERSION.SDK_INT < 33 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            Toast.makeText(this, "On-device speech recognition is not available.", Toast.LENGTH_LONG).show()
            stopSelf()
            return
        }
        stopping = false
        createChannel()
        startForeground(NOTIFICATION_ID, makeNotification())
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this).also { speech ->
                speech.setRecognitionListener(listener)
            }
            listenOnce()
        } catch (error: Exception) {
            Toast.makeText(this, "Could not start offline speech recognition.", Toast.LENGTH_LONG).show()
            stopListening()
        }
    }

    private fun listenOnce() {
        if (stopping || recognizer == null) return
        val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        try {
            recognizer?.startListening(request)
        } catch (_: Exception) {
            main.postDelayed({ listenOnce() }, RETRY_DELAY_MS)
        }
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: android.os.Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: android.os.Bundle?) = Unit

        override fun onError(error: Int) {
            if (stopping) return
            if (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) {
                Toast.makeText(this@OfflineListeningService, "Install an English offline speech model in Android speech settings.", Toast.LENGTH_LONG).show()
                stopListening()
                return
            }
            main.postDelayed({ listenOnce() }, RETRY_DELAY_MS)
        }

        override fun onResults(results: android.os.Bundle?) {
            val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
            if (phrase.isNotBlank()) {
                PhoneControlAccessibilityService.active?.runVoiceCommand(phrase)
                    ?: Toast.makeText(this@OfflineListeningService, "Enable Voice Local accessibility service to control your screen.", Toast.LENGTH_LONG).show()
            }
            if (!stopping) main.postDelayed({ listenOnce() }, 450)
        }

        override fun onPartialResults(partialResults: android.os.Bundle?) = Unit
    }

    private fun stopListening() {
        stopping = true
        main.removeCallbacksAndMessages(null)
        try { recognizer?.cancel() } catch (_: Exception) { }
        try { recognizer?.destroy() } catch (_: Exception) { }
        recognizer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Voice Local listening", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shows when on-device voice controls are listening."
                }
            )
        }
    }

    private fun makeNotification(): Notification {
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, OfflineListeningService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
        builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Voice Local is listening")
            .setContentText("Speech is processed on this device · tap Stop to end")
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopIntent)
        return builder.build()
    }

    override fun onDestroy() {
        stopping = true
        main.removeCallbacksAndMessages(null)
        try { recognizer?.cancel() } catch (_: Exception) { }
        try { recognizer?.destroy() } catch (_: Exception) { }
        recognizer = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.ukaab.voicelocal.START"
        const val ACTION_STOP = "com.ukaab.voicelocal.STOP"
        private const val CHANNEL_ID = "voice_local_listening"
        private const val NOTIFICATION_ID = 3201
        private const val RETRY_DELAY_MS = 900L
    }
}
