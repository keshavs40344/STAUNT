package com.staunt.browser

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.webkit.URLUtil
import android.widget.Toast

class DownloadHandler(private val context: Context) {
    fun downloadFile(url: String, userAgent: String, contentDisposition: String, mimeType: String) {
        // Issue 3 fix: DownloadManager only supports HTTP/HTTPS — reject other schemes
        val valid = runCatching {
            val parsed = java.net.URI(url)
            parsed.scheme?.lowercase() in setOf("http", "https") &&
                !parsed.host.isNullOrBlank() && parsed.userInfo == null
        }.getOrDefault(false)
        if (!valid) {
            Toast.makeText(
                context,
                "Cannot download: unsupported URL type",
                Toast.LENGTH_SHORT
            ).show()
            return
        }
        try {
            val guessed = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val safeName = guessed.replace(Regex("[^\\p{L}\\p{N} ._()-]"), "_")
                .trim(' ', '.').take(120).ifBlank { "download" }
            val dot = safeName.lastIndexOf('.')
            val suffix = if (dot > 0) safeName.substring(dot) else ""
            val stem = if (dot > 0) safeName.substring(0, dot) else safeName
            val filename = stem + "-" + java.util.UUID.randomUUID().toString().take(8) + suffix
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                if (mimeType.isNotBlank()) setMimeType(mimeType)
                addRequestHeader("User-Agent", userAgent)
                setDescription("Downloading file...")
                setTitle(filename)
                @Suppress("DEPRECATION")
                allowScanningByMediaScanner()
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
            }
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(context, "Download queued", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(
                context,
                "Could not queue download. Check storage and connection.",
                Toast.LENGTH_SHORT
            ).show()
        }
    }
}