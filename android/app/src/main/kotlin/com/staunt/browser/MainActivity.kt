package com.staunt.browser

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.webkit.DownloadListener
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {
    private lateinit var tabManager: TabManager
    private lateinit var adBlockEngine: AdBlockEngine
    private lateinit var historyDb: HistoryDb
    private lateinit var bookmarkDb: BookmarkDb
    private lateinit var downloadHandler: DownloadHandler
    
    private lateinit var etUrl: EditText
    private lateinit var progressBar: ProgressBar
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var btnTabCount: Button
    private lateinit var ivSecurity: ImageView
    private lateinit var recovery: View

    // Tab Switcher Overlay Elements
    private lateinit var tabSwitcherContainer: View
    private lateinit var rvTabs: RecyclerView
    private lateinit var btnCloseSwitcher: ImageButton
    private lateinit var btnNewTab: Button
    private lateinit var tabAdapter: TabAdapter

    // Find In Page Bar Elements
    private lateinit var findInPageContainer: View
    private lateinit var etFind: EditText
    private lateinit var tvMatchCount: TextView
    private lateinit var btnFindPrev: ImageButton
    private lateinit var btnFindNext: ImageButton
    private lateinit var btnFindClose: ImageButton

    // Real File Upload Request Callback
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    private val desktopUserAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    private var defaultUserAgent: String = ""

    fun applyDesktopSite(webView: WebView, isDesktop: Boolean) {
        if (defaultUserAgent.isEmpty()) {
            defaultUserAgent = WebSettings.getDefaultUserAgent(this)
        }
        webView.settings.apply {
            userAgentString = if (isDesktop) desktopUserAgent else defaultUserAgent
            useWideViewPort = true
            loadWithOverviewMode = isDesktop
        }
    }

    fun toggleDesktopSite() {
        val activeTab = tabManager.getActiveTab() ?: return
        val webView = activeTab.webView ?: return
        activeTab.isDesktopSite = !activeTab.isDesktopSite
        applyDesktopSite(webView, activeTab.isDesktopSite)
        val msg = if (activeTab.isDesktopSite) "Desktop site enabled" else "Mobile site enabled"
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
        webView.reload()
    }
    private val FILE_CHOOSER_REQUEST_CODE = 1001

    private val openUrlLauncher = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val openUrl = result.data?.getStringExtra("open_url")
            if (openUrl != null && isRestorableWebUrl(openUrl)) navigateActiveTab(openUrl)
        }
    }

    companion object {
        const val NEW_TAB_URL = "file:///android_asset/newtab.html"
        // Configuration-driven STAUNT Search endpoint:
        // Reads "staunt.search.url" system property or defaults to production Vercel frontend
        val STAUNT_SEARCH_BASE: String
            get() {
                val prop = System.getProperty("staunt.search.url")
                if (!prop.isNullOrBlank()) {
                    return if (prop.endsWith("?q=")) prop else "$prop/?q="
                }
                return "https://staunt.vercel.app/?q="
            }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        adBlockEngine = AdBlockEngine(this).apply { init() }
        NativeSearchClient.initFromPreferences(this)
        historyDb = HistoryDb(this)
        bookmarkDb = BookmarkDb(this)
        downloadHandler = DownloadHandler(this)
        
        val container = findViewById<FrameLayout>(R.id.webviewContainer)
        tabManager = TabManager(this, container)
        
        etUrl = findViewById(R.id.etUrl)
        progressBar = findViewById(R.id.progressBar)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        btnTabCount = findViewById(R.id.btnTabCount)
        ivSecurity = findViewById(R.id.ivSecurity)
        recovery = findViewById(R.id.browserRecovery)
        findViewById<Button>(R.id.btnRetryWeb).setOnClickListener {
            tabManager.getActiveTab()?.let(::selectTab)
        }

        setupTabSwitcher()
        setupFindInPage()
        setupButtons()
        
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            tabManager.getActiveTab()?.webView?.canScrollVertically(-1) == true
        }
        swipeRefresh.setOnRefreshListener {
            val webView = tabManager.getActiveTab()?.webView
            if (webView == null) swipeRefresh.isRefreshing = false else webView.reload()
        }

        etUrl.setSelectAllOnFocus(true)
        etUrl.setOnFocusChangeListener { _, hasFocus ->
            tabManager.getActiveTab()?.let { tab ->
                updateAddressText(tab.url)
                if (hasFocus) etUrl.selectAll()
            }
        }
        etUrl.setOnEditorActionListener { _, actionId, event ->
            if (actionId == EditorInfo.IME_ACTION_GO || (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)) {
                val input = etUrl.text.toString().trim()
                if (input.isNotEmpty()) {
                    // Smart routing: NativeSearchClient.classifyInput handles
                    // isLocalhost, isDomain, IPv4, math expressions, and search queries
                    val classification = NativeSearchClient.classifyInput(input)
                    if (classification.url.isNotBlank()) {
                        dismissAddressEditor()
                        navigateActiveTab(classification.url)
                    }
                }
                true
            } else false
        }

        ivSecurity.setOnClickListener {
            val currentUrl = tabManager.getActiveTab()?.url.orEmpty()
            if (isRestorableWebUrl(currentUrl)) {
                showSecurityDialog()
            } else {
                etUrl.requestFocus()
                getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                    ?.showSoftInput(etUrl, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
            }
        }

        IncognitoSession.initializeOnce()
        val launchUrl = if (savedInstanceState == null) externalWebUrl(intent) else null
        if (!restoreNormalSession(launchUrl)) createNewTab(url = launchUrl ?: newTabUrl())
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        externalWebUrl(intent)?.let { createNewTab(url = it) }
    }

    private fun externalWebUrl(intent: Intent): String? =
        intent.dataString?.takeIf { intent.action == Intent.ACTION_VIEW && isRestorableWebUrl(it) }

    private data class ClosedTab(val url: String, val desktop: Boolean)
    private val recentlyClosed = java.util.ArrayDeque<ClosedTab>()

    private fun reopenClosedTab(entry: ClosedTab) {
        if (!recentlyClosed.removeFirstOccurrence(entry)) return
        val tab = tabManager.createTab(entry.url, desktop = entry.desktop)
        hideTabSwitcher()
        selectTab(tab)
    }

    private fun closeTabWithUndo(tab: TabData) {
        if (tabManager.tabs.none { it.id == tab.id }) return
        val url = tab.webView?.url ?: tab.url
        val entry = if (!tab.isIncognito && isRestorableWebUrl(url)) ClosedTab(url, tab.isDesktopSite) else null
        if (entry != null) {
            recentlyClosed.addFirst(entry)
            while (recentlyClosed.size > 10) recentlyClosed.removeLast()
        }
        val wasActive = tab.id == tabManager.activeTabId
        tabManager.closeTab(tab.id)
        val active = tabManager.getActiveTab()
        if (active == null) createNewTab() else if (wasActive) selectTab(active) else updateTabCount()
        if (entry != null) {
            com.google.android.material.snackbar.Snackbar.make(tabSwitcherContainer, "Tab closed", com.google.android.material.snackbar.Snackbar.LENGTH_LONG)
                .setAction("Undo") { reopenClosedTab(entry) }.show()
        }
    }

    private fun setupTabSwitcher() {
        tabSwitcherContainer = findViewById(R.id.tabSwitcherContainer)
        rvTabs = findViewById(R.id.rvTabs)
        btnCloseSwitcher = findViewById(R.id.btnCloseSwitcher)
        btnNewTab = findViewById(R.id.btnNewTab)

        val btnCloseAllTabs = tabSwitcherContainer.findViewById<Button>(R.id.btnCloseAllTabs)
        val btnNewIncognitoTab = tabSwitcherContainer.findViewById<Button>(R.id.btnNewIncognitoTab)

        rvTabs.layoutManager = GridLayoutManager(this, 2)
        tabAdapter = TabAdapter(
            tabs = tabManager.tabs,
            activeTabId = { tabManager.activeTabId },
            onTabSelected = { tab ->
                dismissAddressEditor()
                hideTabSwitcher()
                selectTab(tab)
            },
            onTabClosed = { tab -> closeTabWithUndo(tab) }
        )
        rvTabs.adapter = tabAdapter
        tabAdapter.registerAdapterDataObserver(object : RecyclerView.AdapterDataObserver() {
            override fun onChanged() { updateTabSearchSummary() }
            override fun onItemRangeMoved(fromPosition: Int, toPosition: Int, itemCount: Int) { updateTabSearchSummary() }
        })
        updateTabSearchSummary()
        findViewById<EditText>(R.id.etTabSearch).addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                tabAdapter.setQuery(s?.toString().orEmpty())
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        val gestures = object : androidx.recyclerview.widget.ItemTouchHelper.SimpleCallback(
            androidx.recyclerview.widget.ItemTouchHelper.UP or androidx.recyclerview.widget.ItemTouchHelper.DOWN or
                androidx.recyclerview.widget.ItemTouchHelper.LEFT or androidx.recyclerview.widget.ItemTouchHelper.RIGHT,
            androidx.recyclerview.widget.ItemTouchHelper.START or androidx.recyclerview.widget.ItemTouchHelper.END
        ) {
            override fun getMovementFlags(recyclerView: RecyclerView, viewHolder: RecyclerView.ViewHolder): Int =
                if (tabAdapter.isFiltering) 0 else super.getMovementFlags(recyclerView, viewHolder)

            override fun onMove(recyclerView: RecyclerView, source: RecyclerView.ViewHolder, target: RecyclerView.ViewHolder): Boolean {
                val from = source.bindingAdapterPosition
                val to = target.bindingAdapterPosition
                if (from !in tabManager.tabs.indices || to !in tabManager.tabs.indices) return false
                val moved = tabManager.tabs.removeAt(from)
                tabManager.tabs.add(to, moved)
                tabAdapter.notifyItemMoved(from, to)
                return true
            }

            override fun onSwiped(holder: RecyclerView.ViewHolder, direction: Int) {
                val position = holder.bindingAdapterPosition
                val tab = tabManager.tabs.getOrNull(position)
                if (tab == null) {
                    tabAdapter.notifyDataSetChanged()
                    return
                }
                closeTabWithUndo(tab)
            }

            override fun getSwipeThreshold(viewHolder: RecyclerView.ViewHolder): Float = 0.65f
        }
        androidx.recyclerview.widget.ItemTouchHelper(gestures).attachToRecyclerView(rvTabs)

        btnCloseSwitcher.setOnClickListener {
            hideTabSwitcher()
        }

        btnNewTab.setOnClickListener {
            createNewTab(isIncognito = false)
            hideTabSwitcher()
        }

        btnNewIncognitoTab?.setOnClickListener {
            createNewTab(isIncognito = true)
            hideTabSwitcher()
        }

        btnCloseAllTabs?.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("Close all tabs?")
                .setMessage("All active tabs and private sessions will be closed.")
                .setPositiveButton("Close all") { _, _ ->
                    tabManager.closeAllTabs()
                    createNewTab(isIncognito = false)
                    hideTabSwitcher()
                }
                .setNegativeButton("Cancel", null)
                .show()
        }
    }

    private fun updateTabSearchSummary() {
        val count = tabAdapter.itemCount
        val total = tabManager.tabs.size
        findViewById<TextView>(R.id.tvTabTitle).text =
            if (tabAdapter.isFiltering) "$count of $total tabs" else "Tabs ($total)"
        findViewById<View>(R.id.tvTabSearchEmpty).visibility =
            if (tabAdapter.isFiltering && count == 0) View.VISIBLE else View.GONE
    }

    fun showTabSwitcher() {
        findViewById<EditText>(R.id.etTabSearch).setText("")
        tabAdapter.notifyDataSetChanged()
        tabSwitcherContainer.visibility = View.VISIBLE
    }

    private fun hideTabSwitcher() {
        val search = findViewById<EditText>(R.id.etTabSearch)
        (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager).hideSoftInputFromWindow(search.windowToken, 0)
        search.clearFocus()
        tabSwitcherContainer.visibility = View.GONE
    }

    private fun setupFindInPage() {
        findInPageContainer = findViewById(R.id.findInPageContainer)
        etFind = findViewById(R.id.etFind)
        tvMatchCount = findViewById(R.id.tvMatchCount)
        btnFindPrev = findViewById(R.id.btnFindPrev)
        btnFindNext = findViewById(R.id.btnFindNext)
        btnFindClose = findViewById(R.id.btnFindClose)

        etFind.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                val query = s?.toString() ?: ""
                val activeWv = tabManager.getActiveTab()?.webView
                if (query.isNotEmpty()) {
                    activeWv?.setFindListener { activeIndex, totalMatches, _ ->
                        tvMatchCount.text = if (totalMatches > 0) "${activeIndex + 1}/$totalMatches" else "0/0"
                    }
                    activeWv?.findAllAsync(query)
                } else {
                    activeWv?.clearMatches()
                    tvMatchCount.text = "0/0"
                }
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        btnFindPrev.setOnClickListener {
            tabManager.getActiveTab()?.webView?.findNext(false)
        }

        btnFindNext.setOnClickListener {
            tabManager.getActiveTab()?.webView?.findNext(true)
        }

        btnFindClose.setOnClickListener {
            hideFindInPage()
        }
    }

    private fun showFindInPage() {
        setBrowsingChromeVisible(true)
        findInPageContainer.visibility = View.VISIBLE
        etFind.requestFocus()
    }

    private fun hideFindInPage() {
        findInPageContainer.visibility = View.GONE
        val activeWv = tabManager.getActiveTab()?.webView
        activeWv?.clearMatches()
        etFind.setText("")
    }

    private fun showSecurityDialog() {
        val view = tabManager.getActiveTab()?.webView
        val url = view?.url.orEmpty()
        val scheme = Uri.parse(url).scheme?.lowercase()
        val cert = view?.certificate
        val internal = url.substringBefore("?") == NEW_TAB_URL
        val title = when {
            internal -> "Browser page"
            scheme == "https" && cert != null -> "HTTPS connection"
            scheme == "https" -> "Connection status unavailable"
            scheme == "http" -> "Unencrypted connection"
            else -> "Page information"
        }
        val message = when {
            internal -> "This page is provided locally by STAUNT."
            scheme == "https" && cert != null -> buildString {
                append("Host: ").append(Uri.parse(url).host.orEmpty()).append("\n\n")
                append("Certificate issued to: ").append(cert.issuedTo?.cName ?: "Unavailable").append("\n")
                append("Issued by: ").append(cert.issuedBy?.cName ?: "Unavailable").append("\n")
                append("Expires: ").append(cert.validNotAfterDate?.toString() ?: "Unavailable")
                append("\n\nHTTPS does not guarantee that a website is trustworthy.")
            }
            scheme == "https" -> "Certificate information is unavailable. Connection security cannot be confirmed here."
            scheme == "http" -> "HTTP does not encrypt your connection. Avoid submitting passwords or sensitive information."
            else -> "No website connection security information is available."
        }
        AlertDialog.Builder(this).setTitle(title).setMessage(message)
            .setPositiveButton("OK", null).show()
    }

    private fun updateSecurityIcon(url: String) {
        val view = tabManager.getActiveTab()?.webView
        val scheme = Uri.parse(url).scheme?.lowercase()
        val internal = url.substringBefore("?") == NEW_TAB_URL
        val https = scheme == "https" && view?.url == url && view.certificate != null && view.progress == 100
        ivSecurity.setImageResource(when {
            https -> R.drawable.ic_lock
            isRestorableWebUrl(url) -> R.drawable.ic_shield
            else -> R.drawable.ic_search
        })
        ivSecurity.setColorFilter(getColor(when {
            https -> R.color.staunt_success
            scheme == "http" -> R.color.staunt_error
            else -> R.color.staunt_text_dim
        }))
        ivSecurity.contentDescription = when {
            internal || !isRestorableWebUrl(url) -> getString(R.string.search_or_enter_url)
            https -> "HTTPS certificate information"
            scheme == "http" -> "Unencrypted connection information"
            else -> "Page connection information"
        }
        etUrl.hint = getString(R.string.search_or_enter_url)
    }

    private fun setupButtons() {
        findViewById<ImageButton>(R.id.btnMenu).setOnClickListener {
            dismissAddressEditor()
            showOverflowMenu()
        }
        btnTabCount.setOnClickListener {
            dismissAddressEditor()
            showTabSwitcher()
        }
        findViewById<ImageButton>(R.id.btnNavHome).setOnClickListener {
            dismissAddressEditor()
            navigateActiveTab(newTabUrl())
        }
    }

    private fun showOverflowMenu() {
        val activeTab = tabManager.getActiveTab()
        val sheet = com.google.android.material.bottomsheet.BottomSheetDialog(this)
        val density = resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(20))
            setBackgroundColor(getColor(R.color.staunt_bg_surface))
        }
        fun section(label: String) {
            content.addView(TextView(this).apply {
                text = label
                textSize = 12f
                setTextColor(getColor(R.color.staunt_text_dim))
                setPadding(dp(12), dp(12), dp(12), dp(4))
            })
        }
        fun action(id: Int, label: String, enabled: Boolean = true) {
            content.addView(TextView(this).apply {
                text = label
                textSize = 16f
                gravity = android.view.Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                setPadding(dp(12), dp(8), dp(12), dp(8))
                setTextColor(getColor(R.color.staunt_text_white))
                val ripple = android.util.TypedValue()
                if (theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)) setBackgroundResource(ripple.resourceId)
                isEnabled = enabled
                alpha = if (enabled) 1f else 0.45f
                if (enabled) setOnClickListener {
                    sheet.dismiss()
                    handleBrowserMenuAction(id)
                }
            })
        }
        content.addView(View(this).apply {
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(getColor(R.color.staunt_text_muted))
                cornerRadius = dp(2).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(dp(32), dp(4)).apply {
                gravity = android.view.Gravity.CENTER_HORIZONTAL
                bottomMargin = dp(16)
            }
        })
        val quickActions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        fun quickAction(id: Int, label: String, icon: Int) {
            val button = TextView(this).apply {
                text = label
                textSize = 12f
                gravity = android.view.Gravity.CENTER
                minHeight = dp(72)
                setTextColor(getColor(R.color.staunt_text_white))
                val drawable = androidx.core.content.ContextCompat.getDrawable(this@MainActivity, icon)?.mutate()
                drawable?.setTint(getColor(R.color.staunt_text_white))
                drawable?.setBounds(0, 0, dp(24), dp(24))
                setCompoundDrawables(null, drawable, null, null)
                compoundDrawablePadding = dp(8)
                val ripple = android.util.TypedValue()
                if (theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)) setBackgroundResource(ripple.resourceId)
                setOnClickListener { sheet.dismiss(); handleBrowserMenuAction(id) }
                isFocusable = true
            }
            quickActions.addView(button, LinearLayout.LayoutParams(0, dp(80), 1f))
        }
        quickAction(1, "New tab", R.drawable.ic_tabs)
        quickAction(3, "Bookmarks", R.drawable.ic_bookmark)
        quickAction(5, "Downloads", R.drawable.ic_download)
        quickAction(8, "Settings", R.drawable.ic_settings)
        content.addView(quickActions)
        section("Browsing")
        action(14, "Reopen closed tab", recentlyClosed.isNotEmpty())
        action(13, "Forward", activeTab?.webView?.canGoForward() == true)
        action(6, getString(R.string.find_in_page))
        action(10, getString(R.string.desktop_site) + if (activeTab?.isDesktopSite == true) " · On" else " · Off")
        action(7, getString(R.string.share))
        action(12, "Print / Save as PDF")
        section("Library")
        action(2, "Bookmark page")
        action(4, getString(R.string.history))
        section("Browser")
        action(9, getString(R.string.account_sync))
        action(11, getString(R.string.incognito_mode) + " · Unavailable", false)
        val scroll = ScrollView(this).apply { addView(content) }
        sheet.setContentView(scroll)
        sheet.show()
    }

    private fun handleBrowserMenuAction(id: Int): Boolean {
        return when (id) {
                14 -> {
                    recentlyClosed.peekFirst()?.let { reopenClosedTab(it) }
                    true
                }
                13 -> {
                    tabManager.getActiveTab()?.webView?.let { if (it.canGoForward()) it.goForward() }
                    true
                }
                1 -> {
                    createNewTab(isIncognito = false)
                    true
                }
                11 -> {
                    createNewTab(isIncognito = true)
                    true
                }
                12 -> {
                    printCurrentPage()
                    true
                }
                2 -> {
                    val currentTab = tabManager.getActiveTab()
                    val url = currentTab?.webView?.url ?: ""
                    val title = currentTab?.webView?.title ?: url
                    if (url.startsWith("https://") || url.startsWith("http://")) {
                        bookmarkDb.addBookmark(url, title)
                        Toast.makeText(this, "Bookmark saved", Toast.LENGTH_SHORT).show()
                    } else {
                        Toast.makeText(this, "Cannot bookmark start page", Toast.LENGTH_SHORT).show()
                    }
                    true
                }
                3 -> {
                    openUrlLauncher.launch(Intent(this, BookmarksActivity::class.java))
                    true
                }
                4 -> {
                    openUrlLauncher.launch(Intent(this, HistoryActivity::class.java))
                    true
                }
                5 -> {
                    startActivity(Intent(this, DownloadsActivity::class.java))
                    true
                }
                6 -> {
                    showFindInPage()
                    true
                }
                10 -> {
                    toggleDesktopSite()
                    true
                }
                7 -> {
                    val url = tabManager.getActiveTab()?.webView?.url ?: ""
                    if (url.isNotBlank()) {
                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, url)
                        }
                        startActivity(Intent.createChooser(shareIntent, "Share URL"))
                    }
                    true
                }
                8 -> {
                    startActivity(Intent(this, SettingsActivity::class.java))
                    true
                }
                9 -> {
                    tabManager.getActiveTab()?.webView?.loadUrl("https://staunt.vercel.app/auth")
                    true
                }
                else -> false
        }
    }

    private fun printCurrentPage() {
        val webView = tabManager.getActiveTab()?.webView ?: return
        val printManager = getSystemService(android.content.Context.PRINT_SERVICE) as? android.print.PrintManager
        if (printManager == null) {
            Toast.makeText(this, "Print service is unavailable", Toast.LENGTH_SHORT).show()
            return
        }
        val jobName = "STAUNT - " + (webView.title ?: "Page")
        val printAdapter = webView.createPrintDocumentAdapter(jobName)
        printManager.print(jobName, printAdapter, android.print.PrintAttributes.Builder().build())
    }

    private fun newTabUrl(): String = Uri.parse(NEW_TAB_URL).buildUpon()
        .appendQueryParameter("engine", NativeSearchClient.activeEngine)
        .appendQueryParameter("customUrl", NativeSearchClient.customSearchUrl)
        .appendQueryParameter("theme", if ((resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES) "dark" else "light")
        .build().toString()

    override fun onResume() {
        super.onResume()
        if (::tabManager.isInitialized) tabManager.getActiveTab()?.webView?.onResume()
        AndroidUpdates.check(this)
        NativeSearchClient.initFromPreferences(this)
        if (::tabManager.isInitialized) {
            val view = tabManager.getActiveTab()?.webView
            if (view?.url?.substringBefore("?") == NEW_TAB_URL && view.url != newTabUrl()) {
                view.loadUrl(newTabUrl())
            }
        }
    }

    private fun createNewTab(isIncognito: Boolean = false, url: String = newTabUrl()) {
        if (isIncognito) {
            Toast.makeText(this, "Private browsing is unavailable until isolated storage is supported.", Toast.LENGTH_LONG).show()
            return
        }
        selectTab(tabManager.createTab(url))
    }

    private fun prepareWebView(tab: TabData): WebView? {
        return try {
            tabManager.prepareWebView(tab) { view ->
                setupWebView(view, tab.isIncognito)
                applyDesktopSite(view, tab.isDesktopSite)
            }
        } catch (error: RuntimeException) {
            android.util.Log.w("StauntBrowser", "WebView setup failed (${error.javaClass.simpleName})")
            null
        }
    }

    private fun limitInactiveRenderers(next: TabData) {
        val manager = getSystemService(android.app.ActivityManager::class.java)
        val memory = android.app.ActivityManager.MemoryInfo()
        manager?.getMemoryInfo(memory)
        val thermal = if (android.os.Build.VERSION.SDK_INT >= 29) {
            getSystemService(android.os.PowerManager::class.java)?.currentThermalStatus ?: 0
        } else 0
        val powerSaver = getSystemService(android.os.PowerManager::class.java)?.isPowerSaveMode == true
        val keep = when {
            powerSaver -> 0
            manager == null || manager.isLowRamDevice || memory.lowMemory ||
                manager.memoryClass <= 128 || thermal >= 3 -> 0
            manager.memoryClass <= 256 || thermal >= 2 -> 1
            else -> 2
        }
        val inactive = tabManager.tabs.filter { it.id != next.id && !it.isIncognito && it.webView != null }
        // Keep the outgoing active tab preferentially on devices with sufficient memory.
        val ordered = inactive.sortedByDescending { it.id == tabManager.activeTabId }
        ordered.drop(keep).forEach { tab ->
            val url = tab.webView?.url.orEmpty()
            if (isRestorableWebUrl(url)) tab.url = url
            tabManager.discardWebView(tab)
        }
    }

    private fun selectTab(tab: TabData) {
        limitInactiveRenderers(tab)
        val needsLoad = tab.webView == null
        val webView = prepareWebView(tab)
        tabManager.switchTab(tab.id)
        updateTabCount()
        if (webView == null) {
            showBrowserRecovery(R.string.webview_unavailable, R.string.webview_unavailable_message)
            return
        }
        recovery.visibility = View.GONE
        if (needsLoad) {
            val url = tab.url
            webView.loadUrl(if (url.isBlank() || url.substringBefore("?") == NEW_TAB_URL) newTabUrl() else url)
        }
        syncActiveTabChrome()
    }

    private fun navigateActiveTab(url: String) {
        val tab = tabManager.getActiveTab()
        if (tab == null) {
            createNewTab(url = url)
            return
        }
        tab.url = url
        val webView = tab.webView
        if (webView == null) selectTab(tab) else webView.loadUrl(url)
    }

    private fun showBrowserRecovery(title: Int, message: Int) {
        findViewById<TextView>(R.id.recoveryTitle).setText(title)
        findViewById<TextView>(R.id.recoveryMessage).setText(message)
        recovery.visibility = View.VISIBLE
        progressBar.visibility = View.GONE
        swipeRefresh.isRefreshing = false
        setBrowsingChromeVisible(true)
        val url = tabManager.getActiveTab()?.url.orEmpty()
        if (!etUrl.hasFocus()) updateAddressText(url)
        updateSecurityIcon(url)
    }

    private fun setBrowsingChromeVisible(visible: Boolean) {
        val visibility = if (visible) View.VISIBLE else View.GONE
        findViewById<View>(R.id.toolbar).visibility = visibility
    }

    private fun setupWebView(webView: WebView, isIncognito: Boolean = false) {
        var scrollDistance = 0
        webView.setOnScrollChangeListener { _, _, y, _, oldY ->
            if (tabManager.getActiveTab()?.webView !== webView) return@setOnScrollChangeListener
            val accessibility = getSystemService(android.content.Context.ACCESSIBILITY_SERVICE) as android.view.accessibility.AccessibilityManager
            val url = webView.url.orEmpty()
            if (accessibility.isTouchExplorationEnabled || etUrl.hasFocus() ||
                findInPageContainer.visibility == View.VISIBLE || tabSwitcherContainer.visibility == View.VISIBLE ||
                !isRestorableWebUrl(url) || y <= 0) {
                scrollDistance = 0
                setBrowsingChromeVisible(true)
                return@setOnScrollChangeListener
            }
            val delta = y - oldY
            if (delta == 0) return@setOnScrollChangeListener
            if ((delta > 0 && scrollDistance < 0) || (delta < 0 && scrollDistance > 0)) scrollDistance = 0
            scrollDistance += delta
            val threshold = (72 * resources.displayMetrics.density).toInt()
            if (scrollDistance >= threshold) {
                setBrowsingChromeVisible(false)
                scrollDistance = 0
            } else if (scrollDistance <= -threshold) {
                setBrowsingChromeVisible(true)
                scrollDistance = 0
            }
        }
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = !isIncognito
            databaseEnabled = !isIncognito
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            allowFileAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(true)
            cacheMode = if (isIncognito) WebSettings.LOAD_NO_CACHE else WebSettings.LOAD_DEFAULT
        }
        if (isIncognito) {
            webView.clearFormData()
            webView.clearHistory()
        }
        // Native controls remain in the activity; remote web content receives no native bridge.
        webView.removeJavascriptInterface("StauntAndroid")

        webView.webViewClient = StauntWebViewClient(
            this,
            adBlockEngine,
            historyDb,
            isIncognito = { tabManager.tabs.find { it.webView == webView }?.isIncognito == true },
            onPageStarted = { url ->
                val tab = tabManager.tabs.find { it.webView == webView }
                if (tab != null && (isRestorableWebUrl(url) || url.substringBefore("?") == NEW_TAB_URL)) {
                    tab.url = url
                }
                if (tabManager.getActiveTab()?.webView == webView) {
                    setBrowsingChromeVisible(true)
                    val address = tab?.url.orEmpty()
                    if (!etUrl.hasFocus()) updateAddressText(address)
                    updateSecurityIcon(address)
                    progressBar.visibility = View.VISIBLE
                }
            },
            onPageFinished = { url, title ->
                val tab = tabManager.tabs.find { it.webView == webView }
                if (tabManager.getActiveTab()?.webView == webView) {
                    progressBar.visibility = View.GONE
                    swipeRefresh.isRefreshing = false
                    if (!etUrl.hasFocus()) updateAddressText(tab?.url.orEmpty())
                    updateSecurityIcon(tab?.url.orEmpty())
                }
                if (tab != null) {
                    if (isRestorableWebUrl(url) || url.substringBefore("?") == NEW_TAB_URL) tab.url = url
                    if (!title.isNullOrBlank()) tab.title = title
                }
            },
            onRendererGone = { crashed ->
                val failed = tabManager.tabs.find { it.webView == crashed }
                if (failed != null) {
                    tabManager.discardWebView(failed, rendererGone = true)
                    // Recover to a local page rather than automatically retrying a failed renderer URL.
                    failed.url = newTabUrl()
                    failed.title = "New tab"
                    failed.favicon = null

                    if (failed.id == tabManager.activeTabId) {
                        showBrowserRecovery(R.string.tab_interrupted, R.string.tab_interrupted_message)
                    }
                    tabAdapter.notifyDataSetChanged()
                }
            }
        )

        webView.webChromeClient = StauntChromeClient(
            this,
            onProgressChanged = { progress ->
                if (tabManager.getActiveTab()?.webView == webView) {
                progressBar.progress = progress
                if (progress == 100) {
                    progressBar.visibility = View.GONE
                    updateSecurityIcon(webView.url.orEmpty())
                }
                else progressBar.visibility = View.VISIBLE
                }
            },
            onTitleReceived = { title ->
                val tab = tabManager.tabs.find { it.webView == webView }
                if (tab != null && title.isNotBlank()) {
                    tab.title = title
                }
            },
            onNewWindow = { message ->
                val transport = message.obj as? WebView.WebViewTransport
                if (transport == null || tabManager.getActiveTab()?.webView != webView) false
                else {
                    val tab = tabManager.createTab(isIncognito = isIncognito)
                    val popup = prepareWebView(tab)
                    if (popup == null) {
                        tabManager.closeTab(tab.id)
                        false
                    } else {
                        selectTab(tab)
                        transport.webView = popup
                        message.sendToTarget()
                        true
                    }
                }
            },
            onFileChooser = { callback, params ->
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = callback
                val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "*/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE)
                    true
                } catch (e: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        )

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            downloadHandler.downloadFile(url, userAgent, contentDisposition, mimetype)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            if (fileUploadCallback == null) return
            val results: Array<Uri>? = if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.dataString != null) {
                    arrayOf(Uri.parse(data.dataString))
                } else if (data.clipData != null) {
                    val count = data.clipData!!.itemCount
                    val uris = ArrayList<Uri>()
                    for (i in 0 until count) {
                        uris.add(data.clipData!!.getItemAt(i).uri)
                    }
                    uris.toTypedArray()
                } else null
            } else null
            fileUploadCallback?.onReceiveValue(results)
            fileUploadCallback = null
        }
    }

    private fun dismissAddressEditor() {
        val keyboard = getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager
        keyboard.hideSoftInputFromWindow(etUrl.windowToken, 0)
        etUrl.clearFocus()
        tabManager.getActiveTab()?.webView?.requestFocus()
    }

    private fun updateAddressText(url: String) {
        val display = NativeSearchClient.extractSearchQuery(url)
            ?: when {
                url.substringBefore("?") == NEW_TAB_URL -> ""
                etUrl.hasFocus() -> url
                else -> Uri.parse(url).host ?: url
            }
        if (etUrl.text.toString() != display) etUrl.setText(display)
    }

    private fun syncActiveTabChrome() {
        setBrowsingChromeVisible(true)
        val tab = tabManager.getActiveTab() ?: return
        val webView = tab.webView ?: return
        val url = tab.url
        if (!etUrl.hasFocus()) updateAddressText(url)
        updateSecurityIcon(url)
        progressBar.progress = webView.progress
        progressBar.visibility = if (webView.progress < 100) View.VISIBLE else View.GONE
        swipeRefresh.isRefreshing = false
    }

    private fun restoreNormalSession(launchUrl: String?): Boolean {
        val prefs = getSharedPreferences("staunt_session", MODE_PRIVATE)
        val saved = prefs.all
        val raw = saved["urls"] as? String ?: return false
        if (raw.length > 262144) return false
        val urls = try { org.json.JSONArray(raw) } catch (_: Exception) { return false }
        val restored = mutableListOf<Pair<Int, TabData>>()
        val savedActive = saved["active"] as? Int ?: 0
        for (i in 0 until minOf(urls.length(), 20)) {
            val rawUrl = urls.optString(i)
            if (rawUrl.length > 8192) continue
            val url = when {
                rawUrl.substringBefore("?") == NEW_TAB_URL -> newTabUrl()
                isRestorableWebUrl(rawUrl) -> rawUrl
                else -> continue
            }
            restored.add(i to tabManager.createTab(url))
        }
        if (restored.isEmpty()) return false
        val selected = if (launchUrl != null) tabManager.createTab(launchUrl)
            else restored.minByOrNull { kotlin.math.abs(it.first.toLong() - savedActive.toLong()) }!!.second
        selectTab(selected)
        return true
    }

    private fun isRestorableWebUrl(url: String): Boolean = runCatching {
        val uri = java.net.URI(url)
        uri.scheme?.lowercase() in setOf("http", "https") &&
            !uri.host.isNullOrBlank() && uri.userInfo == null
    }.getOrDefault(false)

    override fun onStop() {
        super.onStop()
        if (!::tabManager.isInitialized) return
        tabManager.getActiveTab()?.webView?.onPause()
        val allNormal = tabManager.tabs.filter { !it.isIncognito }
        val activeNormal = allNormal.find { it.id == tabManager.activeTabId }
        val normal = if (activeNormal != null && allNormal.indexOf(activeNormal) >= 20) allNormal.take(19) + activeNormal else allNormal.take(20)
        val urls = org.json.JSONArray()
        var active = 0
        for (tab in normal) {
            val url = tab.url
            val safe = if (url.length <= 8192 && isRestorableWebUrl(url)) url else NEW_TAB_URL
            if (tab.id == tabManager.activeTabId) active = urls.length()
            urls.put(safe)
        }
        getSharedPreferences("staunt_session", MODE_PRIVATE).edit()
            .putString("urls", urls.toString()).putInt("active", active).apply()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (!::tabManager.isInitialized) return
        if (level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
            level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
            val activeId = tabManager.activeTabId
            // Preserve active browsing and private sessions; release inactive normal renderers.
            tabManager.tabs.toList().filter { it.id != activeId && !it.isIncognito }.forEach { tab ->
                tab.webView?.let { view ->
                    val url = view.url.orEmpty()
                    if (isRestorableWebUrl(url)) tab.url = url
                    tabManager.discardWebView(tab)
                }
            }
        }
    }

    override fun onDestroy() {
        try {
            fileUploadCallback?.onReceiveValue(null)
            fileUploadCallback = null
            if (::tabManager.isInitialized) tabManager.closeAllTabs()
        } finally {
            super.onDestroy()
        }
    }

    private fun updateTabCount() {
        val count = tabManager.tabs.size
        btnTabCount.text = if (count > 99) "99+" else count.toString()
        btnTabCount.contentDescription = resources.getQuantityString(R.plurals.open_browser_tabs, count, count)
        tabAdapter.notifyDataSetChanged()
    }

    override fun onBackPressed() {
        if (findViewById<View>(R.id.toolbar).visibility == View.GONE) {
            setBrowsingChromeVisible(true)
            return
        }
        if (tabSwitcherContainer.visibility == View.VISIBLE) {
            hideTabSwitcher()
            return
        }
        if (findInPageContainer.visibility == View.VISIBLE) {
            hideFindInPage()
            return
        }
        val webView = tabManager.getActiveTab()?.webView
        if (webView?.canGoBack() == true) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
