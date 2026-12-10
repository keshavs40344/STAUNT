package com.staunt.browser

import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class PrivateProfileTest {
    @Test
    fun cookiesAreIsolatedAndPrivateProfileIsDeleted() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        assumeTrue(IncognitoSession.supportsSeparateProfiles())
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val normal = WebView(context)
            val privateView = WebView(context)
            val name = IncognitoSession.newProfileName()
            val url = "https://${UUID.randomUUID()}.example.invalid/"
            try {
                IncognitoSession.attach(privateView, name)
                val normalCookies = WebViewCompat.getProfile(normal).cookieManager
                val privateCookies = WebViewCompat.getProfile(privateView).cookieManager
                normalCookies.setCookie(url, "normal=1")
                privateCookies.setCookie(url, "private=1")
                assertTrue(normalCookies.getCookie(url).orEmpty().contains("normal=1"))
                assertFalse(normalCookies.getCookie(url).orEmpty().contains("private=1"))
                assertTrue(privateCookies.getCookie(url).orEmpty().contains("private=1"))
                assertFalse(privateCookies.getCookie(url).orEmpty().contains("normal=1"))
                normalCookies.setCookie(url, "normal=; Max-Age=0")
            } finally {
                privateView.destroy()
                normal.destroy()
                assertTrue(IncognitoSession.deleteAfterDestroy(name))
                assertFalse(ProfileStore.getInstance().getAllProfileNames().contains(name))
            }
        }
    }
}
