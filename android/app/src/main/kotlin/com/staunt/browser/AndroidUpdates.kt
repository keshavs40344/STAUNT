package com.staunt.browser

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

internal object AndroidUpdates {
    const val APP_ID = "com.staunt.browser"
    private const val RELEASE = "https://github.com/keshavs40344/STAUNT/releases/download/android-stable"
    private const val CHECK_INTERVAL = 24 * 60 * 60 * 1000L
    private const val RETRY_INTERVAL = 60 * 60 * 1000L
    private val checking = AtomicBoolean()
    private val worker = Executors.newSingleThreadExecutor()

    data class Release(val versionCode: Long, val versionName: String) {
        val apkUrl: String get() = "$RELEASE/STAUNT-Android-$versionCode.apk"
    }

    fun check(activity: AppCompatActivity, manual: Boolean = false) {
        if (activity.packageName != APP_ID) {
            if (manual) toast(activity, "Updates are available for the stable app. This is a preview build.")
            return
        }
        val prefs = activity.applicationContext.getSharedPreferences("staunt_updates", 0)
        val now = System.currentTimeMillis()
        val lastCheck = prefs.getLong("last_check", 0)
        val interval = if (prefs.getBoolean("last_failed", false)) RETRY_INTERVAL else CHECK_INTERVAL
        if (!manual && now - lastCheck in 0 until interval) return
        if (!checking.compareAndSet(false, true)) {
            if (manual) toast(activity, "Already checking for updates.")
            return
        }

        @Suppress("DEPRECATION")
        val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
        @Suppress("DEPRECATION")
        val installed = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
        val skipped = prefs.getLong("skipped_version", 0)
        if (manual) toast(activity, "Checking for updates…")
        worker.execute {
            val result = runCatching { fetchRelease(installed) }
            activity.runOnUiThread {
                checking.set(false)
                val release = result.getOrNull()
                val resumed = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
                if (release == null || resumed) {
                    prefs.edit().putLong("last_check", now).putBoolean("last_failed", result.isFailure).apply()
                }
                if (!resumed) return@runOnUiThread
                if (release != null && (manual || release.versionCode > skipped)) {
                    AlertDialog.Builder(activity)
                        .setTitle("STAUNT ${release.versionName} is available")
                        .setMessage("Download the update, then follow Android’s install prompt.")
                        .setPositiveButton("Download update") { _, _ ->
                            try {
                                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(release.apkUrl)))
                            } catch (_: ActivityNotFoundException) {
                                toast(activity, "No app is available to open the download.")
                            }
                        }
                        .setNegativeButton("Later", null)
                        .setNeutralButton("Skip this version") { _, _ ->
                            prefs.edit().putLong("skipped_version", release.versionCode).apply()
                        }
                        .show()
                } else if (manual) {
                    toast(activity, if (result.isFailure) "Could not check for updates." else "No update available.")
                }
            }
        }
    }

    private fun toast(activity: AppCompatActivity, message: String) {
        Toast.makeText(activity, message, Toast.LENGTH_SHORT).show()
    }

    private fun fetchRelease(installed: Long): Release? {
        var url = URL("$RELEASE/update.json")
        repeat(5) {
            check(url.protocol == "https" && url.userInfo == null &&
                (url.host == "github.com" || url.host == "release-assets.githubusercontent.com" ||
                    url.host == "objects.githubusercontent.com"))
            val connection = url.openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 8_000
                connection.readTimeout = 8_000
                val status = connection.responseCode
                if (status == 404) return null
                if (status in setOf(301, 302, 303, 307, 308)) {
                    url = URL(url, requireNotNull(connection.getHeaderField("Location")))
                    return@repeat
                }
                check(status == 200)
                val bytes = connection.inputStream.use { input ->
                    val data = ByteArray(4097)
                    var size = 0
                    while (size < data.size) {
                        val count = input.read(data, size, data.size - size)
                        if (count < 0) break
                        size += count
                    }
                    check(size <= 4096)
                    data.copyOf(size)
                }
                return parseRelease(bytes.toString(Charsets.UTF_8), installed)
            } finally {
                connection.disconnect()
            }
        }
        error("Too many release redirects")
    }

    internal fun parseRelease(json: String, installed: Long): Release? {
        val data = JSONObject(json)
        require(data.getString("applicationId") == APP_ID)
        val rawCode = data.get("versionCode")
        require(rawCode is Int || rawCode is Long)
        val code = (rawCode as Number).toLong()
        val name = data.getString("versionName")
        require(code in 1..2_100_000_000L && name.length <= 30 && name.matches(Regex("[0-9]+\\.[0-9]+\\.[0-9]+")))
        return if (code > installed) Release(code, name) else null
    }
}
