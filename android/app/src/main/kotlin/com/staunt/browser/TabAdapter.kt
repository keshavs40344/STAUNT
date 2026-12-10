package com.staunt.browser

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView

class TabAdapter(
    private val tabs: List<TabData>,
    private val activeTabId: () -> String?,
    private val onTabSelected: (TabData) -> Unit,
    private val onTabClosed: (TabData) -> Unit
) : RecyclerView.Adapter<TabAdapter.TabViewHolder>() {

    private var query = ""
    val isFiltering: Boolean get() = query.isNotBlank()
    private fun visibleTabs(): List<TabData> = if (!isFiltering) tabs else tabs.filter {
        it.title.contains(query, ignoreCase = true) || it.url.contains(query, ignoreCase = true)
    }
    fun setQuery(value: String) {
        query = value.trim()
        notifyDataSetChanged()
    }

    class TabViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvTitle: TextView = view.findViewById(R.id.tvTitle)
        val ivFavicon: ImageView = view.findViewById(R.id.ivFavicon)
        val ivThumbnail: ImageView = view.findViewById(R.id.ivThumbnail)
        val btnClose: ImageButton = view.findViewById(R.id.btnClose)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): TabViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_tab, parent, false)
        return TabViewHolder(view)
    }

    override fun onBindViewHolder(holder: TabViewHolder, position: Int) {
        val tab = visibleTabs()[position]
        val prefix = if (tab.isIncognito) "Private · " else ""
        val baseTitle = if (tab.title.isNotBlank()) tab.title else (if (tab.url.isNotBlank()) tab.url else (if (tab.isIncognito) "Incognito Tab" else "New Tab"))
        holder.tvTitle.text = "$prefix$baseTitle"
        
        if (tab.isIncognito) {
            holder.ivFavicon.setImageResource(R.drawable.ic_shield)
        } else if (tab.favicon != null) {
            holder.ivFavicon.setImageBitmap(tab.favicon)
        } else {
            holder.ivFavicon.setImageResource(R.drawable.ic_staunt_globe)
        }

        val active = tab.id == activeTabId()
        holder.itemView.alpha = 1f
        holder.itemView.isSelected = active
        holder.tvTitle.setTypeface(null, if (active) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL)
        holder.itemView.contentDescription = (if (active) "Active tab: " else "Tab: ") + baseTitle
        holder.btnClose.contentDescription = "Close tab: " + baseTitle
        holder.ivThumbnail.setImageDrawable(null)
        val web = tab.webView
        if (!tab.isIncognito && web != null && web.width > 0 && web.height > 0) {
            runCatching {
                val scale = minOf(1f, 320f / web.width, 400f / web.height)
                val bitmap = android.graphics.Bitmap.createBitmap(
                    (web.width * scale).toInt().coerceAtLeast(1),
                    (web.height * scale).toInt().coerceAtLeast(1),
                    android.graphics.Bitmap.Config.ARGB_8888
                )
                val canvas = android.graphics.Canvas(bitmap)
                canvas.scale(scale, scale)
                web.draw(canvas)
                holder.ivThumbnail.setImageBitmap(bitmap)
            }
        }

        holder.itemView.setOnClickListener {
            onTabSelected(tab)
        }

        holder.btnClose.setOnClickListener {
            onTabClosed(tab)
        }
    }

    override fun getItemCount(): Int = visibleTabs().size
}
