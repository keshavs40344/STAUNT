package com.staunt.browser

import android.app.Application
import androidx.appcompat.app.AppCompatDelegate

class StauntApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        applyAppearance(getSharedPreferences("staunt_settings", MODE_PRIVATE).getString("appearance", "dark"))
    }

    companion object {
        fun applyAppearance(value: String?) {
            AppCompatDelegate.setDefaultNightMode(when (value) {
                "light" -> AppCompatDelegate.MODE_NIGHT_NO
                "system" -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                else -> AppCompatDelegate.MODE_NIGHT_YES
            })
        }
    }
}
