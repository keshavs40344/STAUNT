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
            useWideViewPort = isDesktop
            loadWithOverviewMode = isDesktop
        }
    }

    fun toggleDesktopSite() {
        val activeTab = tabManager.getActiveTab() ?: return
        activeTab.isDesktopSite = !activeTab.isDesktopSite
        applyDesktopSite(activeTab.webView, activeTab.isDesktopSite)
        val msg = if (activeTab.isDesktopSite) "Desktop site enabled" else "Mobile site enabled"
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
        activeTab.webView.reload()
    }
    private val FILE_CHOOSER_REQUEST_CODE = 1001

    private val openUrlLauncher = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val openUrl = result.data?.getStringExtra("open_url")
            if (!openUrl.isNullOrBlank()) {
                val activeTab = tabManager.getActiveTab()
                if (activeTab != null) {
                    activeTab.webView.loadUrl(openUrl)
                } else {
                    val tab = tabManager.createTab()
                    setupWebView(tab.webView)
                    tabManager.switchTab(tab.id)
                    updateTabCount()
                    tab.webView.loadUrl(openUrl)
                }
            }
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
        IncognitoSession.initializeOnce()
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

        setupTabSwitcher()
        setupFindInPage()
        setupButtons()
        
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            tabManager.getActiveTab()?.webView?.canScrollVertically(-1) == true
        }
        swipeRefresh.setOnRefreshListener {
            tabManager.getActiveTab()?.webView?.reload()
        }

        etUrl.setSelectAllOnFocus(true)
        etUrl.setOnEditorActionListener { _, actionId, event ->
            if (actionId == EditorInfo.IME_ACTION_GO || (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)) {
                val input = etUrl.text.toString().trim()
                if (input.isNotEmpty()) {
                    // Smart routing: NativeSearchClient.classifyInput handles
                    // isLocalhost, isDomain, IPv4, math expressions, and search queries
                    val classification = NativeSearchClient.classifyInput(input)
                    val view = tabManager.getActiveTab()?.webView
                    if (view != null && classification.url.isNotBlank()) {
                        dismissAddressEditor()
                        view.loadUrl(classification.url)
                    }
                }
                true
            } else false
        }

        ivSecurity.setOnClickListener {
            showSecurityDialog()
        }

        if (!restoreNormalSession()) createNewTab()
    }

    private data class ClosedTab(val url: String, val desktop: Boolean)
    private val recentlyClosed = java.util.ArrayDeque<ClosedTab>()

    private fun reopenClosedTab(entry: ClosedTab) {
        if (!recentlyClosed.removeFirstOccurrence(entry)) return
        val tab = tabManager.createTab(false)
        setupWebView(tab.webView, false)
        tab.isDesktopSite = entry.desktop
        applyDesktopSite(tab.webView, entry.desktop)
        tabManager.switchTab(tab.id)
        updateTabCount()
        hideTabSwitcher()
        syncActiveTabChrome()
        tab.webView.loadUrl(entry.url)
    }

    private fun closeTabWithUndo(tab: TabData) {
        if (tabManager.tabs.none { it.id == tab.id }) return
        val url = tab.webView.url.orEmpty()
        val entry = if (!tab.isIncognito && isRestorableWebUrl(url)) ClosedTab(url, tab.isDesktopSite) else null
        if (entry != null) {
            recentlyClosed.addFirst(entry)
            while (recentlyClosed.size > 10) recentlyClosed.removeLast()
        }
        tabManager.closeTab(tab.id)
        if (tabManager.tabs.isEmpty()) createNewTab()
        updateTabCount()
        syncActiveTabChrome()
        tabAdapter.notifyDataSetChanged()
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
                tabManager.switchTab(tab.id)
                applyDesktopSite(tab.webView, tab.isDesktopSite)
                val u = tab.webView.url ?: ""
                val searchQ = NativeSearchClient.extractSearchQuery(u)
                if (searchQ != null) {
                    etUrl.setText(searchQ)
                } else if (u.substringBefore("?") == NEW_TAB_URL) {
                    etUrl.setText("")
                } else {
                    etUrl.setText(u)
                }
                updateSecurityIcon(u)
                updateNavigationButtons()
                hideTabSwitcher()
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
        ivSecurity.setImageResource(if (https) R.drawable.ic_lock else R.drawable.ic_shield)
        ivSecurity.setColorFilter(getColor(when {
            https -> R.color.staunt_success
            scheme == "http" -> R.color.staunt_error
            else -> R.color.staunt_text_dim
        }))
        ivSecurity.contentDescription = when {
            internal -> "Browser page information"
            https -> "HTTPS certificate information"
            scheme == "http" -> "Unencrypted connection information"
            else -> "Page connection information"
        }
        etUrl.hint = getString(R.string.search_or_enter_url)
    }

    private fun updateNavigationButtons() {
        val view = tabManager.getActiveTab()?.webView
        findViewById<ImageButton>(R.id.btnBack).apply {
            isEnabled = view?.canGoBack() == true
            alpha = if (isEnabled) 1f else 0.38f
        }
        findViewById<ImageButton>(R.id.btnForward).apply {
            isEnabled = view?.canGoForward() == true
            alpha = if (isEnabled) 1f else 0.38f
        }
    }

    private fun setupButtons() {
        updateNavigationButtons()
        findViewById<ImageButton>(R.id.btnBack).setOnClickListener {
            tabManager.getActiveTab()?.webView?.let { if (it.canGoBack()) it.goBack() }
        }
        findViewById<ImageButton>(R.id.btnForward).setOnClickListener {
            tabManager.getActiveTab()?.webView?.let { if (it.canGoForward()) it.goForward() }
        }
        findViewById<ImageButton>(R.id.btnMenu).setOnClickListener {
            showOverflowMenu(it)
        }
        btnTabCount.setOnClickListener {
            showTabSwitcher()
        }
        findViewById<ImageButton>(R.id.btnNavHome)?.setOnClickListener {
            tabManager.getActiveTab()?.webView?.loadUrl(newTabUrl())
        }
        findViewById<ImageButton>(R.id.btnNavTabs)?.setOnClickListener {
            showTabSwitcher()
        }
        findViewById<ImageButton>(R.id.btnNavDownload)?.setOnClickListener {
            startActivity(Intent(this, DownloadsActivity::class.java))
        }
        findViewById<ImageButton>(R.id.btnNavSettings)?.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
    }

    private fun showOverflowMenu(anchor: View) {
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
        NativeSearchClient.initFromPreferences(this)
        if (::tabManager.isInitialized) {
            val view = tabManager.getActiveTab()?.webView
            if (view?.url?.substringBefore("?") == NEW_TAB_URL && view.url != newTabUrl()) {
                view.loadUrl(newTabUrl())
            }
        }
    }

    private fun createNewTab(isIncognito: Boolean = false) {
        if (isIncognito) {
            Toast.makeText(this, "Private browsing is unavailable until isolated storage is supported.", Toast.LENGTH_LONG).show()
            return
        }
        val tab = tabManager.createTab(isIncognito)
        setupWebView(tab.webView, isIncognito)
        applyDesktopSite(tab.webView, tab.isDesktopSite)
        tabManager.switchTab(tab.id)
        updateTabCount()
        updateNavigationButtons()
        tab.webView.loadUrl(newTabUrl())
    }

    private fun setBrowsingChromeVisible(visible: Boolean) {
        val visibility = if (visible) View.VISIBLE else View.GONE
        findViewById<View>(R.id.toolbar).visibility = visibility
        findViewById<View>(R.id.bottomNav).visibility = visibility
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
                if (tabManager.getActiveTab()?.webView == webView) {
                setBrowsingChromeVisible(true)
                if (!etUrl.hasFocus()) updateAddressText(url)
                updateSecurityIcon(url)
                progressBar.visibility = View.VISIBLE
                }
            },
            onPageFinished = { url, title ->
                if (tabManager.getActiveTab()?.webView == webView) {
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                if (!etUrl.hasFocus()) updateAddressText(url)
                updateSecurityIcon(url)
                updateNavigationButtons()
                }
                val tab = tabManager.tabs.find { it.webView == webView }
                if (tab != null) {
                    tab.url = url
                    if (!title.isNullOrBlank()) tab.title = title
                }
            }
            , onRendererGone = { crashed ->
                val failed = tabManager.tabs.find { it.webView == crashed }
                if (failed != null) {
                    tabManager.closeTab(failed.id, rendererGone = true)
                    if (tabManager.tabs.isEmpty()) createNewTab(failed.isIncognito)
                    updateTabCount()
                    syncActiveTabChrome()
                    tabAdapter.notifyDataSetChanged()
                    Toast.makeText(this, "A tab stopped responding and was closed.", Toast.LENGTH_SHORT).show()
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
                if (transport == null || tabManager.getActiveTab()?.webView != webView) {
                    false
                } else {
                    val tab = tabManager.createTab(isIncognito)
                    setupWebView(tab.webView, isIncognito)
                    tabManager.switchTab(tab.id)
                    updateTabCount()
                    updateNavigationButtons()
                    transport.webView = tab.webView
                    message.sendToTarget()
                    true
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
            ?: if (url.substringBefore("?") == NEW_TAB_URL) "" else url
        if (etUrl.text.toString() != display) etUrl.setText(display)
    }

    private fun syncActiveTabChrome() {
        setBrowsingChromeVisible(true)
        val webView = tabManager.getActiveTab()?.webView ?: return
        val url = webView.url ?: ""
        if (!etUrl.hasFocus()) updateAddressText(url)
        updateSecurityIcon(url)
        updateNavigationButtons()
        progressBar.progress = webView.progress
        progressBar.visibility = if (webView.progress < 100) View.VISIBLE else View.GONE
        swipeRefresh.isRefreshing = false
    }

    private fun restoreNormalSession(): Boolean {
        val prefs = getSharedPreferences("staunt_session", MODE_PRIVATE)
        val raw = prefs.getString("urls", null) ?: return false
        val urls = try { org.json.JSONArray(raw) } catch (_: Exception) { return false }
        val restored = mutableListOf<Pair<Int, TabData>>()
        val savedActive = prefs.getInt("active", 0)
        for (i in 0 until minOf(urls.length(), 20)) {
            val rawUrl = urls.optString(i)
            val url = when {
                rawUrl.substringBefore("?") == NEW_TAB_URL -> newTabUrl()
                isRestorableWebUrl(rawUrl) -> rawUrl
                else -> continue
            }
            val tab = tabManager.createTab(false)
            setupWebView(tab.webView, false)
            restored.add(i to tab)
            tab.webView.loadUrl(url)
        }
        if (restored.isEmpty()) return false
        val selected = restored.minByOrNull { kotlin.math.abs(it.first.toLong() - savedActive.toLong()) }!!.second
        tabManager.switchTab(selected.id)
        updateTabCount()
        syncActiveTabChrome()
        return true
    }

    private fun isRestorableWebUrl(url: String): Boolean = runCatching {
        val uri = java.net.URI(url)
        uri.scheme?.lowercase() in setOf("http", "https") &&
            !uri.host.isNullOrBlank() && uri.userInfo == null
    }.getOrDefault(false)

    override fun onStop() {
        super.onStop()
        val allNormal = tabManager.tabs.filter { !it.isIncognito }
        val activeNormal = allNormal.find { it.id == tabManager.activeTabId }
        val normal = if (activeNormal != null && allNormal.indexOf(activeNormal) >= 20) allNormal.take(19) + activeNormal else allNormal.take(20)
        val urls = org.json.JSONArray()
        var active = 0
        for (tab in normal) {
            val url = tab.webView.url ?: tab.url
            val safe = if (isRestorableWebUrl(url)) url else NEW_TAB_URL
            if (tab.id == tabManager.activeTabId) active = urls.length()
            urls.put(safe)
        }
        getSharedPreferences("staunt_session", MODE_PRIVATE).edit()
            .putString("urls", urls.toString()).putInt("active", active).apply()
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
        btnTabCount.text = tabManager.tabs.size.toString()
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
