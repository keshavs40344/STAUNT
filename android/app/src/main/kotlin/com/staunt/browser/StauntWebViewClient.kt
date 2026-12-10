package com.staunt.browser

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.*
import java.io.ByteArrayInputStream

class StauntWebViewClient(
    private val context: Context,
    private val adBlockEngine: AdBlockEngine,
    private val historyDb: HistoryDb,
    private val isIncognito: () -> Boolean = { false },
    private val onPageStarted: (String) -> Unit,
    private val onPageFinished: (String, String?) -> Unit,
    private val onRendererGone: ((WebView) -> Unit)? = null
) : WebViewClient() {

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val url = request.url.toString()
        val scheme = request.url.scheme?.lowercase() ?: ""

        // Block dangerous schemes
        if (scheme == "javascript" || scheme == "data" || scheme == "content") {
            return true
        }

        // Allow standard web and internal asset pages
        if (scheme == "http" || scheme == "https" || scheme == "about") return false

        // Only allow access to bundled assets; block all other file:// paths
        if (scheme == "file") {
            return !url.startsWith("file:///android_asset/")
        }

        // External applications must be opened by an explicit top-level user gesture.
        if (!request.isForMainFrame || !request.hasGesture()) return true

        // Handle Android intent:// deep links securely
        if (scheme == "intent") {
            return try {
                val intent = android.content.Intent.parseUri(url, android.content.Intent.URI_INTENT_SCHEME)
                // Strip component/selector to prevent open redirect and privilege escalation
                intent.action = Intent.ACTION_VIEW
                intent.component = null
                intent.selector = null
                intent.addCategory(android.content.Intent.CATEGORY_BROWSABLE)
                intent.flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
                context.startActivity(intent)
                true
            } catch (e: android.content.ActivityNotFoundException) {
                // Load fallback URL if the target app is not installed
                val fallback = try {
                    android.content.Intent.parseUri(url, android.content.Intent.URI_INTENT_SCHEME)
                        .getStringExtra("browser_fallback_url")
                } catch (_: Exception) { null }
                if (!fallback.isNullOrEmpty() && (fallback.startsWith("http://") || fallback.startsWith("https://"))) {
                    view.loadUrl(fallback)
                }
                true
            } catch (_: Exception) {
                true
            }
        }

        // Custom schemes (e.g. mailto:, tel:) — launch safely via system browsable dispatcher
        return try {
            val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, request.url)
            intent.addCategory(android.content.Intent.CATEGORY_BROWSABLE)
            intent.flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            true
        }
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        if (!request.isForMainFrame && adBlockEngine.shouldBlock(request.url.toString())) {
            return WebResourceResponse("text/plain", "UTF-8", ByteArrayInputStream("".toByteArray()))
        }
        return super.shouldInterceptRequest(view, request)
    }

    override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: SslError?) {
        // HARDENED: Never proceed on invalid/expired/untrusted TLS certificates
        handler?.cancel()

        val primaryError = when (error?.primaryError) {
            SslError.SSL_EXPIRED -> "The security certificate has expired."
            SslError.SSL_IDMISMATCH -> "The security certificate hostname does not match."
            SslError.SSL_UNTRUSTED -> "The security certificate authority is untrusted."
            SslError.SSL_NOTYETVALID -> "The security certificate is not yet valid."
            else -> "A secure TLS connection could not be established."
        }

        AlertDialog.Builder(context)
            .setTitle("🔒 Connection Halted: SSL Security Error")
            .setMessage("$primaryError\n\nTo protect your privacy and sensitive data, STAUNT strictly blocks invalid certificates. The connection was cancelled.")
            .setPositiveButton("Go Back") { _, _ ->
                if (view?.canGoBack() == true) view.goBack()
            }
            .setCancelable(false)
            .show()
    }

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        onPageStarted(url)
    }

    override fun onPageFinished(view: WebView, url: String) {
        super.onPageFinished(view, url)
        onPageFinished(url, view.title)
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
        super.doUpdateVisitedHistory(view, url, isReload)
        // Skip internal asset/blank pages and incognito private sessions from persisted history
        if (!isReload && url.isNotBlank()
            && !isIncognito()
            && (url.startsWith("https://") || url.startsWith("http://"))) {
            historyDb.addEntry(url, view.title ?: "")
        }
    }

    private fun safeHtml(text: String): String {
        return android.text.TextUtils.htmlEncode(text)
    }

    private fun safeJs(text: String): String {
        return text.replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
            .replace("<", "\\x3C")
            .replace(">", "\\x3E")
    }

    override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: android.webkit.WebResourceError
    ) {
        super.onReceivedError(view, request, error)
        if (request.isForMainFrame) {
            val failedUrl = request.url.toString()
            val searchQuery = NativeSearchClient.extractSearchQuery(failedUrl)
            val isSearchFailure = searchQuery != null
            val rawTitle = if (isSearchFailure) "Search Service Unavailable" else "Site Cannot Be Reached"
            val rawDesc = if (isSearchFailure) 
                "Unable to connect to STAUNT Search. Please check your network connection." 
                else "Connection timed out or network offline."

            val safeTitle = safeHtml(rawTitle)
            val safeDesc = safeHtml(rawDesc)
            val safeFailedUrlForJs = safeJs(failedUrl)
            val safeQueryBadge = if (searchQuery != null) 
                """<div style="margin-bottom:12px;font-size:14px;color:#d4a359;background:rgba(212,163,89,0.12);border:1px solid rgba(212,163,89,0.25);padding:6px 12px;border-radius:6px;display:inline-block;">Query: &ldquo;${safeHtml(searchQuery)}&rdquo;</div>""" 
                else ""

            val errorHtml = """
                <!DOCTYPE html>
                <html>
                <head>
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <style>
                        body { margin: 0; background: #0e1017; color: #e6e8ec; font-family: -apple-system, Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; text-align: center; }
                        .box { padding: 24px; max-width: 400px; }
                        h2 { font-size: 18px; margin: 12px 0 6px; font-weight: 700; color: #f0f2f5; }
                        p { font-size: 13px; color: #9ca3af; line-height: 1.5; margin: 0 0 20px; }
                        button { background: #d4a359; color: #fff; border: none; padding: 10px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; cursor: pointer; }
                    </style>
                </head>
                <body>
                    <div class="box">
                        <div style="font-size: 40px;">${if (isSearchFailure) "🔍" else "🌐"}</div>
                        <h2>$safeTitle</h2>
                        $safeQueryBadge
                        <p>$safeDesc</p>
                        <button onclick="window.location.replace('$safeFailedUrlForJs')">Retry</button>
                    </div>
                </body>
                </html>
            """.trimIndent()
            // Issue 2 fix: pass failedUrl as baseUrl so document origin is correct and Retry works
            view.loadDataWithBaseURL(failedUrl, errorHtml, "text/html", "UTF-8", null)
        }
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        if (onRendererGone != null) {
            onRendererGone.invoke(view)
            return true
        }
        try {
            (view.parent as? android.view.ViewGroup)?.removeView(view)
            view.destroy()
        } catch (_: Exception) {}
        return true
    }
}
