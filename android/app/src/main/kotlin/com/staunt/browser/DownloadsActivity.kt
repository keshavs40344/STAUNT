package com.staunt.browser

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageButton
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.Toolbar
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView

data class DownloadItem(
    val id: Long,
    val title: String,
    val status: Int,
    val totalBytes: Long,
    val downloadedBytes: Long,
    val localUri: String?,
    val reason: Int = 0,
    val sourceUrl: String? = null
)

class DownloadsActivity : AppCompatActivity() {

    private lateinit var downloadManager: DownloadManager
    private lateinit var rvDownloads: RecyclerView
    private lateinit var tvEmptyDownloads: TextView
    private lateinit var adapter: DownloadsAdapter
    private val downloadList = mutableListOf<DownloadItem>()
    private var searchText = ""
    private var statusFilter = 0

    private fun setupFilters() {
        val root = rvDownloads.parent.parent as android.widget.LinearLayout
        val search = android.widget.EditText(this).apply {
            hint = "Search downloads"
            setSingleLine(true)
            textSize = 14f
            setTextColor(getColor(R.color.staunt_text_white))
            setHintTextColor(getColor(R.color.staunt_text_dim))
        }
        val filters = android.widget.Spinner(this)
        filters.adapter = android.widget.ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item,
            listOf("All downloads", "Active", "Completed", "Failed"))
        root.addView(search, 1)
        root.addView(filters, 2)
        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchText = s?.toString().orEmpty()
                loadDownloads()
            }
            override fun afterTextChanged(s: android.text.Editable?) {}
        })
        filters.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                statusFilter = position
                loadDownloads()
            }
        }
    }

    private val refreshHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val refreshTask = object : Runnable {
        override fun run() {
            loadDownloads()
            refreshHandler.postDelayed(this, 1500)
        }
    }

    override fun onStart() {
        super.onStart()
        refreshHandler.removeCallbacks(refreshTask)
        refreshHandler.post(refreshTask)
    }

    override fun onStop() {
        refreshHandler.removeCallbacks(refreshTask)
        super.onStop()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_downloads)

        val toolbar = findViewById<Toolbar>(R.id.downloadsToolbar)
        setSupportActionBar(toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        toolbar.setNavigationOnClickListener { finish() }

        val btnSystemDownloads = findViewById<Button>(R.id.btnSystemDownloads)
        btnSystemDownloads.setOnClickListener {
            try {
                startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
            } catch (_: Exception) {
                Toast.makeText(this, "System files unavailable", Toast.LENGTH_SHORT).show()
            }
        }

        downloadManager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        rvDownloads = findViewById(R.id.rvDownloads)
        tvEmptyDownloads = findViewById(R.id.tvEmptyDownloads)

        adapter = DownloadsAdapter(
            items = downloadList,
            onItemClick = { item ->
                if (item.status == DownloadManager.STATUS_FAILED) offerRetry(item) else openDownloadedFile(item)
            },
            onDeleteClick = { item, _ ->
                val completed = item.status == DownloadManager.STATUS_SUCCESSFUL
                androidx.appcompat.app.AlertDialog.Builder(this)
                    .setTitle(if (completed) "Delete downloaded file?" else "Remove download?")
                    .setMessage(if (completed) "This removes the download and its file." else "This cancels or removes the download and any partial file.")
                    .setNegativeButton("Keep", null)
                    .setPositiveButton(if (completed) "Delete" else "Remove") { _, _ ->
                        try {
                            if (downloadManager.remove(item.id) == 0) {
                                Toast.makeText(this, "Download no longer available", Toast.LENGTH_SHORT).show()
                            }
                            loadDownloads()
                        } catch (_: Exception) {
                            Toast.makeText(this, "Could not remove download", Toast.LENGTH_SHORT).show()
                        }
                    }.show()
            }
        )

        rvDownloads.layoutManager = LinearLayoutManager(this)
        rvDownloads.adapter = adapter
        setupFilters()

        loadDownloads()
    }

    private fun loadDownloads() {
        val previous = downloadList.toList()
        downloadList.clear()
        try {
            val query = DownloadManager.Query()
            val cursor = downloadManager.query(query)
            cursor?.use { c ->
                val idCol = c.getColumnIndex(DownloadManager.COLUMN_ID)
                val titleCol = c.getColumnIndex(DownloadManager.COLUMN_TITLE)
                val statusCol = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                val totalCol = c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                val bytesCol = c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                val reasonCol = c.getColumnIndex(DownloadManager.COLUMN_REASON)
                val sourceCol = c.getColumnIndex(DownloadManager.COLUMN_URI)
                val uriCol = c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)

                while (c.moveToNext()) {
                    val id = if (idCol >= 0) c.getLong(idCol) else 0L
                    val title = if (titleCol >= 0) c.getString(titleCol) ?: "Download" else "Download"
                    val status = if (statusCol >= 0) c.getInt(statusCol) else 0
                    val total = if (totalCol >= 0) c.getLong(totalCol) else 0L
                    val downloaded = if (bytesCol >= 0) c.getLong(bytesCol) else 0L
                    val localUri = if (uriCol >= 0) c.getString(uriCol) else null

                    downloadList.add(
                        DownloadItem(
                            id = id,
                            title = title,
                            status = status,
                            totalBytes = total,
                            downloadedBytes = downloaded,
                            localUri = localUri,
                            reason = if (reasonCol >= 0) c.getInt(reasonCol) else 0,
                            sourceUrl = if (sourceCol >= 0) c.getString(sourceCol) else null
                        )
                    )
                }
            }
        } catch (e: Exception) {
            downloadList.clear()
            downloadList.addAll(previous)
            updateEmptyState()
            return
        }

        downloadList.removeAll { item ->
            !item.title.contains(searchText.trim(), ignoreCase = true) || when (statusFilter) {
                1 -> item.status !in setOf(DownloadManager.STATUS_RUNNING, DownloadManager.STATUS_PENDING, DownloadManager.STATUS_PAUSED)
                2 -> item.status != DownloadManager.STATUS_SUCCESSFUL
                3 -> item.status != DownloadManager.STATUS_FAILED
                else -> false
            }
        }
        downloadList.sortByDescending { it.id }
        val current = downloadList.toList()
        if (previous != current) {
            androidx.recyclerview.widget.DiffUtil.calculateDiff(object : androidx.recyclerview.widget.DiffUtil.Callback() {
                override fun getOldListSize() = previous.size
                override fun getNewListSize() = current.size
                override fun areItemsTheSame(oldItemPosition: Int, newItemPosition: Int) =
                    previous[oldItemPosition].id == current[newItemPosition].id
                override fun areContentsTheSame(oldItemPosition: Int, newItemPosition: Int) =
                    previous[oldItemPosition] == current[newItemPosition]
            }).dispatchUpdatesTo(adapter)
        }
        updateEmptyState()
    }

    private fun offerRetry(item: DownloadItem) {
        val url = item.sourceUrl
        if (url.isNullOrBlank()) {
            Toast.makeText(this, "Original download address unavailable", Toast.LENGTH_SHORT).show()
            return
        }
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("Retry download?")
            .setMessage("A new download will start from the original address. Files requiring sign-in may need to be downloaded again from the website.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Retry") { _, _ ->
                DownloadHandler(this).downloadFile(url, android.webkit.WebSettings.getDefaultUserAgent(this), "", "")
                loadDownloads()
            }.show()
    }

    private fun openDownloadedFile(item: DownloadItem) {
        if (item.status != DownloadManager.STATUS_SUCCESSFUL) {
            Toast.makeText(this, "File not yet ready", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            val fileUri = downloadManager.getUriForDownloadedFile(item.id) ?: throw IllegalStateException("File unavailable")
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(fileUri, downloadManager.getMimeTypeForDownloadedFile(item.id) ?: "*/*")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            try {
                startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
            } catch (_: Exception) {
                Toast.makeText(this, "No app available to open this file", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun updateEmptyState() {
        val isEmpty = downloadList.isEmpty()
        tvEmptyDownloads.text = if (searchText.isNotBlank() || statusFilter != 0) "No matching downloads" else "No downloads yet"
        tvEmptyDownloads.visibility = if (isEmpty) View.VISIBLE else View.GONE
        rvDownloads.visibility = if (isEmpty) View.GONE else View.VISIBLE
    }

    private class DownloadsAdapter(
        private val items: List<DownloadItem>,
        private val onItemClick: (DownloadItem) -> Unit,
        private val onDeleteClick: (DownloadItem, Int) -> Unit
    ) : RecyclerView.Adapter<DownloadsAdapter.ViewHolder>() {

        class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
            val progress: android.widget.ProgressBar = view.findViewById(R.id.downloadProgress)
            val tvTitle: TextView = view.findViewById(R.id.tvDownloadTitle)
            val tvStatus: TextView = view.findViewById(R.id.tvDownloadStatus)
            val tvSize: TextView = view.findViewById(R.id.tvDownloadSize)
            val btnRetry: Button = view.findViewById(R.id.btnRetryDownload)
            val btnDelete: ImageButton = view.findViewById(R.id.btnDeleteDownload)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
            val view = LayoutInflater.from(parent.context).inflate(R.layout.item_download, parent, false)
            return ViewHolder(view)
        }

        override fun onBindViewHolder(holder: ViewHolder, position: Int) {
            val item = items[position]
            holder.tvTitle.text = item.title
            val active = item.status == DownloadManager.STATUS_RUNNING || item.status == DownloadManager.STATUS_PAUSED || item.status == DownloadManager.STATUS_PENDING
            holder.progress.visibility = if (active) View.VISIBLE else View.GONE
            holder.progress.isIndeterminate = active && item.totalBytes <= 0 && item.status == DownloadManager.STATUS_RUNNING
            holder.progress.progress = if (item.totalBytes > 0) (100.0 * item.downloadedBytes / item.totalBytes).toInt().coerceIn(0, 100) else 0

            when (item.status) {
                DownloadManager.STATUS_SUCCESSFUL -> {
                    holder.tvStatus.text = "Completed"
                    holder.tvStatus.setTextColor(holder.itemView.context.getColor(R.color.staunt_success))
                }
                DownloadManager.STATUS_RUNNING -> {
                    holder.tvStatus.text = if (item.totalBytes > 0) "Downloading · ${(100.0 * item.downloadedBytes / item.totalBytes).toInt().coerceIn(0, 100)}%" else "Downloading"
                    holder.tvStatus.setTextColor(holder.itemView.context.getColor(R.color.staunt_accent))
                }
                DownloadManager.STATUS_FAILED -> {
                    holder.tvStatus.text = when (item.reason) {
                        DownloadManager.ERROR_INSUFFICIENT_SPACE -> "Failed · Insufficient storage"
                        DownloadManager.ERROR_FILE_ALREADY_EXISTS -> "Failed · File already exists"
                        DownloadManager.ERROR_CANNOT_RESUME -> "Failed · Cannot resume"
                        DownloadManager.ERROR_DEVICE_NOT_FOUND -> "Failed · Storage unavailable"
                        else -> "Failed"
                    }
                    holder.tvStatus.setTextColor(holder.itemView.context.getColor(R.color.staunt_error))
                }
                DownloadManager.STATUS_PAUSED -> {
                    holder.tvStatus.text = "Paused"
                    holder.tvStatus.setTextColor(holder.itemView.context.getColor(R.color.staunt_text_dim))
                }
                else -> {
                    holder.tvStatus.text = if (item.status == DownloadManager.STATUS_PENDING) "Pending" else "Unknown"
                    holder.tvStatus.setTextColor(holder.itemView.context.getColor(R.color.staunt_text_dim))
                }
            }

            holder.tvSize.text = if (item.status == DownloadManager.STATUS_SUCCESSFUL) formatFileSize(item.totalBytes) else if (item.totalBytes > 0) "${formatFileSize(item.downloadedBytes)} / ${formatFileSize(item.totalBytes)}" else formatFileSize(item.downloadedBytes)

            holder.btnRetry.visibility = if (item.status == DownloadManager.STATUS_FAILED && !item.sourceUrl.isNullOrBlank()) View.VISIBLE else View.GONE
            holder.btnRetry.setOnClickListener { onItemClick(item) }
            holder.btnDelete.contentDescription = if (item.status == DownloadManager.STATUS_SUCCESSFUL) "Delete downloaded file" else "Remove download"
            holder.itemView.setOnClickListener { onItemClick(item) }
            holder.btnDelete.setOnClickListener { onDeleteClick(item, holder.bindingAdapterPosition) }
        }

        private fun formatFileSize(bytes: Long): String {
            if (bytes <= 0) return ""
            val kb = bytes / 1024.0
            val mb = kb / 1024.0
            return if (mb >= 1.0) {
                String.format(java.util.Locale.US, "%.1f MB", mb)
            } else {
                String.format(java.util.Locale.US, "%.0f KB", kb)
            }
        }

        override fun getItemCount(): Int = items.size
    }
}
