package com.staunt.browser

import android.content.Context
import android.view.View
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class BrowserStartupTest {
    private val session = InstrumentationRegistry.getInstrumentation().targetContext
        .getSharedPreferences("staunt_session", Context.MODE_PRIVATE)

    @Test
    fun updateManifestOnlyOffersNewerStableVersions() {
        val stable = """{"applicationId":"com.staunt.browser","versionCode":5,"versionName":"2.0.5"}"""
        assertNull(AndroidUpdates.parseRelease(stable, 5))
        assertNull(AndroidUpdates.parseRelease(stable, 6))
        assertEquals(
            "https://github.com/keshavs40344/STAUNT/releases/download/android-stable/STAUNT-Android-5.apk",
            AndroidUpdates.parseRelease(stable, 4)?.apkUrl
        )
        assertTrue(runCatching {
            AndroidUpdates.parseRelease(stable.replace("com.staunt.browser", "com.staunt.browser.preview"), 4)
        }.isFailure)
    }

    @Test
    fun malformedLegacySessionStillLaunches() {
        session.edit().putInt("urls", 27).putString("active", "broken").commit()
        ActivityScenario.launch(MainActivity::class.java).use(::assertStartPageLoaded)
    }

    @Test
    fun coldLaunchOpensStartPageAndTabSwitcher() {
        session.edit().clear().commit()
        ActivityScenario.launch(MainActivity::class.java).use { activity ->
            assertStartPageLoaded(activity)
            activity.onActivity {
                assertEquals(View.GONE, it.findViewById<View>(R.id.findInPageContainer).visibility)
                assertEquals(View.GONE, it.findViewById<View>(R.id.browserRecovery).visibility)
                it.findViewById<View>(R.id.btnTabCount).performClick()
                assertEquals(View.VISIBLE, it.findViewById<View>(R.id.tabSwitcherContainer).visibility)
                it.findViewById<View>(R.id.btnNewTab).performClick()
                assertEquals("2", it.findViewById<TextView>(R.id.btnTabCount).text.toString())
                assertEquals(View.GONE, it.findViewById<View>(R.id.tabSwitcherContainer).visibility)
            }
            assertStartPageLoaded(activity)
        }
    }

    @Test
    fun restoresSavedTabsAndOpensSelectedPage() {
        val urls = JSONArray()
        repeat(19) { urls.put("https://restored-$it.example.invalid/") }
        urls.put(MainActivity.NEW_TAB_URL)
        session.edit().putString("urls", urls.toString()).putInt("active", 19).commit()
        ActivityScenario.launch(MainActivity::class.java).use { activity ->
            assertStartPageLoaded(activity)
            activity.onActivity {
                assertEquals("20", it.findViewById<TextView>(R.id.btnTabCount).text.toString())
                assertEquals(1, it.findViewById<FrameLayout>(R.id.webviewContainer).childCount)
            }
            activity.recreate()
            assertStartPageLoaded(activity)
        }
    }

    @Test
    @SdkSuppress(minSdkVersion = 29)
    fun rendererExitShowsRetryAndKeepsTab() {
        session.edit().clear().commit()
        ActivityScenario.launch(MainActivity::class.java).use { activity ->
            assertStartPageLoaded(activity)
            activity.onActivity {
                assertTrue(activeView(it).webViewRenderProcess?.terminate() == true)
            }
            val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
            var recoveryVisible = false
            while (!recoveryVisible && System.nanoTime() < until) {
                activity.onActivity {
                    recoveryVisible = it.findViewById<View>(R.id.browserRecovery).visibility == View.VISIBLE
                }
                if (!recoveryVisible) Thread.sleep(100)
            }
            assertTrue("Retry screen should appear after the renderer exits", recoveryVisible)
            activity.onActivity {
                assertEquals("1", it.findViewById<TextView>(R.id.btnTabCount).text.toString())
                it.findViewById<View>(R.id.btnRetryWeb).performClick()
            }
            assertStartPageLoaded(activity)
        }
    }

    private fun activeView(activity: MainActivity): WebView =
        activity.findViewById<FrameLayout>(R.id.webviewContainer).getChildAt(0) as WebView

    private fun assertStartPageLoaded(activity: ActivityScenario<MainActivity>) {
        val loaded = CountDownLatch(1)
        val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(12)
        while (System.nanoTime() < until) {
            activity.onActivity {
                activeView(it).evaluateJavascript("!!document.getElementById('newtabSearchForm')") { result ->
                    if (result == "true") loaded.countDown()
                }
            }
            if (loaded.await(250, TimeUnit.MILLISECONDS)) return
        }
        fail("Start page did not load")
    }
}
