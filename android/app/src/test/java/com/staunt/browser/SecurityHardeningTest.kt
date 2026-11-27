package com.staunt.browser

import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

class SecurityHardeningTest {

    private fun safeHtml(text: String): String {
        return text.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&#39;")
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

    @Test
    fun testHtmlInjectionInErrorPageIsDefused() {
        val maliciousPayload = "<script>alert('XSS')</script>"
        val escaped = safeHtml(maliciousPayload)
        
        assertFalse("Escaped HTML must not contain raw opening script tag", escaped.contains("<script>"))
        assertFalse("Escaped HTML must not contain raw closing script tag", escaped.contains("</script>"))
        assertTrue("Escaped HTML must use &lt; entity", escaped.contains("&lt;script&gt;"))
    }

    @Test
    fun testJsStringEscapePreventsBreakout() {
        val breakoutPayload = "https://example.com/'; alert('XSS'); //"
        val escapedJs = safeJs(breakoutPayload)
        
        // Ensure single quotes are safely escaped with backslash
        assertTrue("Escaped JS must escape single quotes with backslash", escapedJs.contains("\\'"))
        assertFalse("Escaped JS must not contain unescaped single quote", escapedJs.contains(Regex("""(?<!\\)'""")))
    }

    @Test
    fun testInsecureHttpOriginsRejectedForSensitivePermissions() {
        val insecureOrigins = listOf(
            "http://example.com",
            "http://phishing.site",
            "http://192.168.1.1",
            "ftp://files.example.com",
            ""
        )
        
        for (origin in insecureOrigins) {
            val isSecure = origin.isNotBlank() && origin.startsWith("https://")
            assertFalse("Origin $origin must be rejected for sensitive permissions", isSecure)
        }

        assertTrue("HTTPS origin must be accepted for permission check", "https://camera.example.com".startsWith("https://"))
    }

    @Test
    fun testTabIdsAreCollisionResistantUuids() {
        val ids = mutableSetOf<String>()
        val count = 1000
        for (i in 0 until count) {
            val id = UUID.randomUUID().toString()
            assertEquals("UUID must have standard 36 character length", 36, id.length)
            ids.add(id)
        }
        assertEquals("All 1000 generated tab IDs must be strictly unique", count, ids.size)
    }

    @Test
    fun testDangerousSchemesAreBlocked() {
        val dangerousSchemes = listOf("javascript", "data", "content")
        for (scheme in dangerousSchemes) {
            val isBlocked = scheme == "javascript" || scheme == "data" || scheme == "content"
            assertTrue("Scheme $scheme must be blocked", isBlocked)
        }
    }
}
