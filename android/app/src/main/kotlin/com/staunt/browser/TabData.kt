package com.staunt.browser

import android.graphics.Bitmap
import android.webkit.WebView

data class TabData(
    val id: String,
    var webView: WebView? = null,
    var url: String = "",
    var title: String = "New Tab",
    var favicon: Bitmap? = null,
    val isIncognito: Boolean = false,
    var isDesktopSite: Boolean = false,
    val timestamp: Long = System.currentTimeMillis()
)
