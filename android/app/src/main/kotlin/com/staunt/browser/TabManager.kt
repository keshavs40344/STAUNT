package com.staunt.browser

import android.content.Context
import android.view.ViewGroup
import android.webkit.WebView

class TabManager(private val context: Context, private val container: ViewGroup) {
    val tabs = ArrayList<TabData>()
    var activeTabId: String? = null
    private var privateProfileName: String? = null

    private fun cleanupPrivateProfileIfUnused() {
        if (tabs.any { it.isIncognito }) return
        val name = privateProfileName ?: return
        if (IncognitoSession.deleteAfterDestroy(name)) privateProfileName = null
    }

    fun createTab(url: String = "", isIncognito: Boolean = false, desktop: Boolean = false): TabData {
        if (isIncognito) {
            check(IncognitoSession.supportsSeparateProfiles())
            cleanupPrivateProfileIfUnused()
            check(tabs.any { it.isIncognito } || privateProfileName == null) {
                "Previous private profile cleanup failed"
            }
        }
        return TabData(
            id = java.util.UUID.randomUUID().toString(),
            url = url,
            title = if (url.startsWith("http")) "" else "New tab",
            isIncognito = isIncognito,
            isDesktopSite = desktop
        ).also(tabs::add)
    }

    fun prepareWebView(tab: TabData, configure: (WebView) -> Unit): WebView {
        tab.webView?.let { return it }
        val webView = WebView(context)
        try {
            if (tab.isIncognito) {
                val name = privateProfileName ?: IncognitoSession.newProfileName().also { privateProfileName = it }
                IncognitoSession.attach(webView, name)
            }
            webView.layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            )
            configure(webView)
            tab.webView = webView
            return webView
        } catch (error: RuntimeException) {
            webView.destroy()
            throw error
        }
    }

    fun switchTab(id: String) {
        val tab = tabs.find { it.id == id } ?: return
        if (activeTabId != id) getActiveTab()?.webView?.onPause()
        activeTabId = id
        val webView = tab.webView
        if (webView?.parent === container) return
        container.removeAllViews()
        if (webView == null) return
        (webView.parent as? ViewGroup)?.removeView(webView)
        container.addView(webView)
        webView.onResume()
    }

    fun discardWebView(tab: TabData, rendererGone: Boolean = false) {
        val webView = tab.webView ?: return
        tab.webView = null
        (webView.parent as? ViewGroup)?.removeView(webView)
        if (!rendererGone) webView.stopLoading()
        webView.destroy()
    }

    fun closeTab(id: String) {
        val index = tabs.indexOfFirst { it.id == id }
        if (index == -1) return
        discardWebView(tabs.removeAt(index))
        cleanupPrivateProfileIfUnused()
        if (activeTabId == id) {
            activeTabId = tabs.getOrNull((index - 1).coerceAtLeast(0))?.id
        }
    }

    fun closeAllTabs() {
        container.removeAllViews()
        for (tab in tabs) discardWebView(tab)
        tabs.clear()
        cleanupPrivateProfileIfUnused()
        activeTabId = null
    }

    fun getActiveTab(): TabData? {
        return tabs.find { it.id == activeTabId }
    }
}
