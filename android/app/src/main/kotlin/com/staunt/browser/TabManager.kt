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

    fun createTab(isIncognito: Boolean = false): TabData {
        if (isIncognito) {
            check(IncognitoSession.supportsSeparateProfiles())
            cleanupPrivateProfileIfUnused()
            check(tabs.any { it.isIncognito } || privateProfileName == null) {
                "Previous private profile cleanup failed"
            }
        }
        val webView = WebView(context)
        if (isIncognito) {
            val name = privateProfileName ?: IncognitoSession.newProfileName().also { privateProfileName = it }
            try {
                IncognitoSession.attach(webView, name)
            } catch (e: Exception) {
                webView.destroy()
                cleanupPrivateProfileIfUnused()
                throw e
            }
        }
        webView.apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        val tab = TabData(
            id = java.util.UUID.randomUUID().toString(),
            webView = webView,
            isIncognito = isIncognito
        )
        tabs.add(tab)
        webView.onPause()
        return tab
    }

    fun switchTab(id: String) {
        val tab = tabs.find { it.id == id } ?: return
        if (activeTabId != id) getActiveTab()?.webView?.onPause()
        container.removeAllViews()
        if (tab.webView.parent != null) {
            (tab.webView.parent as ViewGroup).removeView(tab.webView)
        }
        container.addView(tab.webView)
        activeTabId = id
        tab.webView.onResume()
    }

    fun closeTab(id: String, rendererGone: Boolean = false) {
        val index = tabs.indexOfFirst { it.id == id }
        if (index == -1) return
        val tab = tabs[index]
        (tab.webView.parent as? ViewGroup)?.removeView(tab.webView)
        if (!rendererGone) tab.webView.stopLoading()
        tab.webView.destroy()
        tabs.removeAt(index)
        cleanupPrivateProfileIfUnused()
        if (activeTabId == id) {
            if (tabs.isNotEmpty()) {
                val newIndex = if (index > 0) index - 1 else 0
                switchTab(tabs[newIndex].id)
            } else {
                activeTabId = null
                container.removeAllViews()
            }
        }
    }

    fun closeAllTabs() {
        container.removeAllViews()
        for (tab in tabs) {
            tab.webView.stopLoading()
            tab.webView.destroy()
        }
        tabs.clear()
        cleanupPrivateProfileIfUnused()
        activeTabId = null
        container.removeAllViews()
    }

    fun getActiveTab(): TabData? {
        return tabs.find { it.id == activeTabId }
    }
}