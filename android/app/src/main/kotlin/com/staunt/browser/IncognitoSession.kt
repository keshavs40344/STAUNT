package com.staunt.browser

import android.webkit.WebView
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.UUID

/**
 * Call on the UI thread. Attach before any navigation or other WebView use.
 * Destroy every attached WebView before deleting its profile.
 * Private mode remains disabled until lifecycle and cleanup are verified.
 */
object IncognitoSession {
    private const val PREFIX = "staunt-private-"
    private var startupCleanupResult: Boolean? = null

    // UI thread only; activity recreation must not delete live profiles.
    fun initializeOnce(): Boolean {
        startupCleanupResult?.let { return it }
        return cleanupAbandonedProfiles().also { startupCleanupResult = it }
    }

    fun supportsSeparateProfiles(): Boolean =
        WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

    fun newProfileName(): String = PREFIX + UUID.randomUUID().toString()

    private fun isPrivateProfile(name: String): Boolean =
        name.startsWith(PREFIX) && runCatching {
            UUID.fromString(name.removePrefix(PREFIX)).toString() == name.removePrefix(PREFIX)
        }.getOrDefault(false)

    // Only call before creating any browser WebViews in a fresh process.
    private fun cleanupAbandonedProfiles(): Boolean {
        return runCatching {
            if (!supportsSeparateProfiles()) return false
            val names = ProfileStore.getInstance().getAllProfileNames().filter(::isPrivateProfile)
            names.map { deleteAfterDestroy(it) }.all { it }
        }.getOrDefault(false)
    }

    fun attach(webView: WebView, name: String) {
        require(isPrivateProfile(name))
        check(supportsSeparateProfiles())
        WebViewCompat.setProfile(webView, name)
    }

    fun deleteAfterDestroy(name: String): Boolean {
        require(isPrivateProfile(name))
        if (!supportsSeparateProfiles()) return false
        return runCatching {
            val store = ProfileStore.getInstance()
            !store.getAllProfileNames().contains(name) || store.deleteProfile(name)
        }.getOrDefault(false)
    }
}
