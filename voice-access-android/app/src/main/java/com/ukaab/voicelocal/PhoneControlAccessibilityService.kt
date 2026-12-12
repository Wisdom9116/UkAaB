package com.ukaab.voicelocal

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.TextView
import android.widget.Toast
import java.util.Locale

class PhoneControlAccessibilityService : AccessibilityService() {
    private var torchOn = false
    private var numberingVisible = false
    private val targets = mutableMapOf<Int, AccessibilityNodeInfo>()
    private val overlays = mutableListOf<View>()
    private val redraw = Handler(Looper.getMainLooper())
    private val redrawTask = Runnable { if (numberingVisible) showTargets() }

    override fun onServiceConnected() {
        super.onServiceConnected()
        active = this
    }

    override fun onDestroy() {
        clearTargets()
        if (active === this) active = null
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: android.view.accessibility.AccessibilityEvent?) {
        if (numberingVisible && event?.packageName?.toString() != packageName && event?.eventType == android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            redraw.removeCallbacks(redrawTask)
            redraw.postDelayed(redrawTask, 250)
        }
    }
    override fun onInterrupt() = Unit

    @Suppress("DEPRECATION")
    fun runVoiceCommand(raw: String) {
        val command = raw.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()
        when {
            command.matches(Regex("(go )?back|navigate back")) -> performGlobalAction(GLOBAL_ACTION_BACK)
            command.contains("go home") || command == "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            command.contains("recent apps") || command.contains("show recents") -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            command == "show numbers" || command == "show labels" || command == "number items" -> showTargets()
            command == "hide numbers" || command == "hide labels" -> clearTargets()
            command.contains("scroll down") || command.contains("swipe up") -> scrollActiveWindow(forward = true)
            command.contains("scroll up") || command.contains("swipe down") -> scrollActiveWindow(forward = false)
            command.contains("volume up") || command.contains("turn volume up") -> adjustVolume(AudioManager.ADJUST_RAISE)
            command.contains("volume down") || command.contains("turn volume down") -> adjustVolume(AudioManager.ADJUST_LOWER)
            command.contains("unmute") -> adjustVolume(AudioManager.ADJUST_UNMUTE)
            command.contains("mute") -> adjustVolume(AudioManager.ADJUST_MUTE)
            command.contains("flashlight") || command.contains("flash light") || command.contains("torch") -> {
                val off = command.contains("off") || command.contains("disable")
                val on = command.contains("on") || command.contains("enable")
                setTorch(if (off) false else if (on) true else !torchOn)
            }
            command.contains("vibrate") || command.contains("buzz") -> {
                val vibrator = getSystemService(VIBRATOR_SERVICE) as android.os.Vibrator
                if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(android.os.VibrationEffect.createOneShot(140, android.os.VibrationEffect.DEFAULT_AMPLITUDE))
                else vibrator.vibrate(140)
            }
            command.contains("timer") || command.contains("countdown") -> setTimer(command)
            command.contains("dialer") || command.contains("phone app") || command == "open phone" -> launch(Intent(Intent.ACTION_DIAL))
            command.contains("wifi") || command.contains("wi fi") -> launch(Intent(Settings.ACTION_WIFI_SETTINGS))
            command.contains("bluetooth") -> launch(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
            command.contains("open settings") || command == "settings" -> launch(Intent(Settings.ACTION_SETTINGS))
            command.startsWith("tap ") || command.startsWith("click ") || command.startsWith("select ") -> tapText(command.substringAfter(' '))
            command.startsWith("open ") || command.startsWith("launch ") -> openSettingOrApp(command.substringAfter(' '))
            else -> Toast.makeText(this, "Try back, home, scroll, volume, flashlight, timer, settings, or tap followed by a visible label.", Toast.LENGTH_LONG).show()
        }
    }

    private fun adjustVolume(direction: Int) {
        (getSystemService(AUDIO_SERVICE) as AudioManager).adjustStreamVolume(
            AudioManager.STREAM_MUSIC,
            direction,
            AudioManager.FLAG_SHOW_UI
        )
    }

    private fun scrollActiveWindow(forward: Boolean) {
        val root = rootInActiveWindow
        if (root != null) {
            val action = if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            val handled = scrollNode(root, action)
            root.recycle()
            if (handled) return
        }
        val metrics = resources.displayMetrics
        val centerX = metrics.widthPixels / 2f
        val fromY = if (forward) metrics.heightPixels * .76f else metrics.heightPixels * .30f
        val toY = if (forward) metrics.heightPixels * .30f else metrics.heightPixels * .76f
        val path = Path().apply { moveTo(centerX, fromY); lineTo(centerX, toY) }
        val gesture = GestureDescription.Builder()
            .addStroke(GestureDescription.StrokeDescription(path, 0, 360))
            .build()
        if (!dispatchGesture(gesture, null, null)) Toast.makeText(this, "Could not scroll this screen.", Toast.LENGTH_SHORT).show()
    }

    private fun scrollNode(node: AccessibilityNodeInfo, action: Int): Boolean {
        if (node.isScrollable && node.performAction(action)) return true
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val handled = scrollNode(child, action)
            child.recycle()
            if (handled) return true
        }
        return false
    }

    private fun setTorch(turnOn: Boolean) = turnOnTorch(turnOn)

    private fun turnOnTorch(enable: Boolean) {
        try {
            val cameraManager = getSystemService(CAMERA_SERVICE) as CameraManager
            val cameraId = cameraManager.cameraIdList.firstOrNull { id ->
                cameraManager.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: run { Toast.makeText(this, "No flashlight is available.", Toast.LENGTH_SHORT).show(); return }
            cameraManager.setTorchMode(cameraId, enable)
            torchOn = enable
        } catch (_: SecurityException) {
            Toast.makeText(this, "Allow camera permission in Voice Local to control the flashlight.", Toast.LENGTH_LONG).show()
            launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        } catch (_: Exception) {
            Toast.makeText(this, "Could not control the flashlight.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun setTimer(command: String) {
        val number = Regex("(\\d+)").find(command)?.value?.toIntOrNull() ?: numberWord(command)
        val seconds = when {
            command.contains("hour") -> (number ?: 1) * 3600
            command.contains("second") -> number ?: 30
            else -> (number ?: 1) * 60
        }.coerceIn(1, 86_400)
        val intent = Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
            .putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        launch(intent)
    }

    private fun numberWord(command: String): Int? = when {
        command.contains("one") || command.contains("a minute") -> 1
        command.contains("two") -> 2
        command.contains("three") -> 3
        command.contains("four") -> 4
        command.contains("five") -> 5
        command.contains("ten") -> 10
        command.contains("fifteen") -> 15
        command.contains("twenty") -> 20
        command.contains("thirty") -> 30
        else -> null
    }

    private fun tapText(label: String) {
        Regex("(?:number )?(\\d+)").matchEntire(label.trim())?.groupValues?.get(1)?.toIntOrNull()?.let { clickNumber(it); return }
        val root = rootInActiveWindow ?: return
        val node = findNode(root, label)
        root.recycle()
        if (node == null) {
            Toast.makeText(this, "I couldn't find “$label” on the screen.", Toast.LENGTH_SHORT).show()
            return
        }
        var target: AccessibilityNodeInfo? = node
        while (target != null && !target.isClickable) target = target.parent
        (target ?: node).performAction(AccessibilityNodeInfo.ACTION_CLICK)
        node.recycle()
    }

    private fun showTargets() {
        numberingVisible = true
        clearTargetViews()
        val root = rootInActiveWindow
        if (root == null) {
            Toast.makeText(this, "No accessible controls found on this screen.", Toast.LENGTH_SHORT).show()
            return
        }
        collectTargets(root, mutableSetOf())
        root.recycle()
        if (targets.isEmpty()) Toast.makeText(this, "No accessible controls found on this screen.", Toast.LENGTH_SHORT).show()
        else Toast.makeText(this, "Say “tap number” to choose a control, or “hide numbers”.", Toast.LENGTH_SHORT).show()
    }

    private fun collectTargets(node: AccessibilityNodeInfo, seenBounds: MutableSet<String>) {
        if (node.isVisibleToUser && node.isClickable) {
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            if (bounds.width() >= dp(20) && bounds.height() >= dp(20) && seenBounds.add(bounds.toShortString())) {
                val index = targets.size + 1
                val saved = AccessibilityNodeInfo.obtain(node)
                targets[index] = saved
                addNumberChip(index, bounds)
            }
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collectTargets(child, seenBounds)
            child.recycle()
        }
    }

    private fun addNumberChip(number: Int, bounds: Rect) {
        val chip = TextView(this).apply {
            text = number.toString()
            textSize = 13f
            setTextColor(android.graphics.Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(android.graphics.Color.rgb(36, 105, 230))
                setStroke(dp(2), android.graphics.Color.WHITE)
            }
            elevation = dp(5).toFloat()
            setOnClickListener { clickNumber(number) }
        }
        val params = WindowManager.LayoutParams(
            dp(36), dp(36),
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = (bounds.centerX() - dp(18)).coerceAtLeast(0)
            y = (bounds.centerY() - dp(18)).coerceAtLeast(0)
        }
        try {
            (getSystemService(WINDOW_SERVICE) as WindowManager).addView(chip, params)
            overlays.add(chip)
        } catch (_: Exception) {
            targets.remove(number)?.recycle()
        }
    }

    private fun clickNumber(number: Int) {
        val node = targets[number]?.let { AccessibilityNodeInfo.obtain(it) }
        clearTargets()
        if (node == null) {
            Toast.makeText(this, "That number is no longer on screen.", Toast.LENGTH_SHORT).show()
            return
        }
        node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        node.recycle()
    }

    private fun clearTargetViews() {
        val manager = getSystemService(WINDOW_SERVICE) as WindowManager
        overlays.forEach { view -> try { manager.removeView(view) } catch (_: Exception) { } }
        overlays.clear()
        targets.values.forEach { it.recycle() }
        targets.clear()
    }

    private fun clearTargets() {
        numberingVisible = false
        redraw.removeCallbacks(redrawTask)
        clearTargetViews()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun findNode(node: AccessibilityNodeInfo, query: String): AccessibilityNodeInfo? {
        val q = query.trim().lowercase(Locale.ROOT)
        val text = node.text?.toString()?.lowercase(Locale.ROOT).orEmpty()
        val description = node.contentDescription?.toString()?.lowercase(Locale.ROOT).orEmpty()
        if (q.isNotEmpty() && (text == q || description == q || text.contains(q) || description.contains(q))) return AccessibilityNodeInfo.obtain(node)
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findNode(child, query)
            child.recycle()
            if (match != null) return match
        }
        return null
    }

    private fun openSettingOrApp(target: String) {
        val intent = when {
            target.contains("wifi") || target.contains("wi fi") -> Intent(Settings.ACTION_WIFI_SETTINGS)
            target.contains("bluetooth") -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            target.contains("display") -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
            target.contains("sound") || target.contains("audio") -> Intent(Settings.ACTION_SOUND_SETTINGS)
            target.contains("accessibility") -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            target.contains("camera") -> Intent("android.media.action.IMAGE_CAPTURE")
            target.contains("phone") || target.contains("dialer") -> Intent(Intent.ACTION_DIAL)
            else -> Intent(Settings.ACTION_SETTINGS)
        }
        launch(intent)
    }

    private fun launch(intent: Intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "That action is not available on this device.", Toast.LENGTH_SHORT).show()
        }
    }

    companion object {
        @Volatile var active: PhoneControlAccessibilityService? = null
    }
}
