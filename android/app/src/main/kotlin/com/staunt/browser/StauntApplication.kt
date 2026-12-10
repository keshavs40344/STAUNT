package com.staunt.browser

import android.app.Application
import androidx.appcompat.app.AppCompatDelegate

class StauntApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        applyAppearance(getSharedPreferences("staunt_settings", MODE_PRIVATE).getString("appearance", "system"))
    }

    companion object {
        fun applyAppearance(value: String?) {
            AppCompatDelegate.setDefaultNightMode(when (value) {
                "light" -> AppCompatDelegate.MODE_NIGHT_NO
                "dark" -> AppCompatDelegate.MODE_NIGHT_YES
                else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
            })
        }
    }
}
