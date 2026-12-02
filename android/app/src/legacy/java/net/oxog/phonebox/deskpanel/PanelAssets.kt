package net.oxog.phonebox.deskpanel

import android.content.res.AssetManager
import java.io.IOException
import java.io.InputStream

/**
 * The legacy edition's stand-in for WebViewAssetLoader (which needs API 21): opens the panel's own files from
 * assets/www for a path of the panel's origin. Nothing outside assets/www is ever served.
 */
internal class PanelAssets(private val assets: AssetManager) {

    class File(val mimeType: String, val encoding: String?, val data: InputStream)

    /** The file for [path] ("/assets/www/..."), or null when there is none or the path leaves assets/www. */
    fun open(path: String): File? {
        val name = assetName(path) ?: return null
        val stream = try { assets.open(name) } catch (_: IOException) { return null }
        val type = mimeType(name)
        return File(type, if (type.startsWith("text/") || type.endsWith("javascript") || type.endsWith("json")) "utf-8" else null, stream)
    }

    companion object {
        const val ROOT = "/assets/www/"

        /** The asset for a path of the panel's origin ("/assets/www/main.js" -> "www/main.js"), or null outside assets/www. */
        fun assetName(path: String): String? {
            if (!path.startsWith(ROOT)) return null
            val name = path.removePrefix("/assets/")
            return name.takeUnless { n -> '\\' in n || n.split('/').any { it.isEmpty() || it == "." || it == ".." } }
        }

        private val TYPES = mapOf(
            "html" to "text/html", "htm" to "text/html", "js" to "application/javascript", "css" to "text/css",
            "json" to "application/json", "txt" to "text/plain", "svg" to "image/svg+xml", "png" to "image/png",
            "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif", "webp" to "image/webp",
            "ico" to "image/x-icon", "woff" to "font/woff", "woff2" to "font/woff2", "ttf" to "font/ttf",
        )

        fun mimeType(name: String): String =
            TYPES[name.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"
    }
}
