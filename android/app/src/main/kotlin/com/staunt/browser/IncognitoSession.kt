package com.staunt.browser

import androidx.webkit.WebViewFeature

/**
 * Multi-profile capability alone does not guarantee ephemeral private storage.
 * Private browsing remains disabled until profile lifecycle and cleanup are verified.
 */
object IncognitoSession {
    fun supportsSeparateProfiles(): Boolean =
        WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
}
