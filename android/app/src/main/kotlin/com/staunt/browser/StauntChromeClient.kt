package com.staunt.browser

import android.app.AlertDialog
import android.content.Context
import android.net.Uri
import android.view.View
import android.webkit.*
import android.widget.Toast

class StauntChromeClient(
    private val context: Context,
    private val onProgressChanged: (Int) -> Unit,
    private val onTitleReceived: (String) -> Unit,
    private val onFileChooser: ((ValueCallback<Array<Uri>>?, WebChromeClient.FileChooserParams?) -> Boolean)? = null,
    private val onNewWindow: ((android.os.Message) -> Boolean)? = null
) : WebChromeClient() {

    override fun onProgressChanged(view: WebView, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        onProgressChanged(newProgress)
    }

    override fun onReceivedTitle(view: WebView, title: String) {
        super.onReceivedTitle(view, title)
        onTitleReceived(title)
    }

    override fun onCreateWindow(view: WebView?, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message?): Boolean {
        if (!isUserGesture || resultMsg == null) return false
        return onNewWindow?.invoke(resultMsg) ?: false
    }

    // Real File Upload Dialog
    override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?
    ): Boolean {
        if (onFileChooser != null) {
            return onFileChooser.invoke(filePathCallback, fileChooserParams)
        }
        return super.onShowFileChooser(webView, filePathCallback, fileChooserParams)
    }

    // Native Permission Handlers: Geolocation (Origin-Aware, HTTPS-Only)
    override fun onGeolocationPermissionsShowPrompt(
        origin: String?,
        callback: GeolocationPermissions.Callback?
    ) {
        if (origin.isNullOrBlank() || !origin.startsWith("https://")) {
            // Strict rejection of insecure HTTP origins
            callback?.invoke(origin, false, false)
            return
        }

        // Verify Android OS runtime location permission
        val fineLocation = androidx.core.content.ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.ACCESS_FINE_LOCATION
        )
        val coarseLocation = androidx.core.content.ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.ACCESS_COARSE_LOCATION
        )
        if (fineLocation != android.content.pm.PackageManager.PERMISSION_GRANTED &&
            coarseLocation != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            callback?.invoke(origin, false, false)
            return
        }

        AlertDialog.Builder(context)
            .setTitle("Location Permission")
            .setMessage("The secure website '$origin' would like to access your device location.")
            .setPositiveButton("Allow") { _, _ -> callback?.invoke(origin, true, true) }
            .setNegativeButton("Deny") { _, _ -> callback?.invoke(origin, false, false) }
            .setCancelable(false)
            .show()
    }

    // Native Permission Handlers: Camera / Microphone (Origin-Aware, HTTPS-Only)
    override fun onPermissionRequest(request: PermissionRequest?) {
        if (request == null) return

        // Verify origin is secure HTTPS
        val originScheme = request.origin?.scheme?.lowercase() ?: ""
        if (originScheme != "https") {
            // Strictly deny camera/mic access to non-secure origins
            request.deny()
            return
        }

        val requestedResources = request.resources
        val grantedResources = mutableListOf<String>()

        for (res in requestedResources) {
            when (res) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    if (androidx.core.content.ContextCompat.checkSelfPermission(
                            context,
                            android.Manifest.permission.CAMERA
                        ) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        grantedResources.add(res)
                    }
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    if (androidx.core.content.ContextCompat.checkSelfPermission(
                            context,
                            android.Manifest.permission.RECORD_AUDIO
                        ) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        grantedResources.add(res)
                    }
                }
                PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID -> {
                    grantedResources.add(res)
                }
            }
        }

        if (grantedResources.isEmpty()) {
            request.deny()
            return
        }

        val resNames = grantedResources.joinToString(", ") { res ->
            when (res) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> "Camera"
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> "Microphone"
                PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID -> "Protected Media"
                else -> res
            }
        }

        AlertDialog.Builder(context)
            .setTitle("Device Permission Request")
            .setMessage("The verified website '${request.origin}' is requesting access to: $resNames.")
            .setPositiveButton("Grant") { _, _ -> request.grant(grantedResources.toTypedArray()) }
            .setNegativeButton("Deny") { _, _ -> request.deny() }
            .setCancelable(false)
            .show()
    }

    // Native JS Dialog Interception
    override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
        AlertDialog.Builder(context)
            .setTitle("Alert")
            .setMessage(message ?: "")
            .setPositiveButton("OK") { _, _ -> result?.confirm() }
            .setOnCancelListener { result?.cancel() }
            .show()
        return true
    }

    override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
        AlertDialog.Builder(context)
            .setTitle("Confirm")
            .setMessage(message ?: "")
            .setPositiveButton("OK") { _, _ -> result?.confirm() }
            .setNegativeButton("Cancel") { _, _ -> result?.cancel() }
            .setOnCancelListener { result?.cancel() }
            .show()
        return true
    }
}
