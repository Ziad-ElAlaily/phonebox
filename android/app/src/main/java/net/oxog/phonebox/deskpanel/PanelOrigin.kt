package net.oxog.phonebox.deskpanel

/**
 * Where the panel lives inside the WebView, for both editions. The host is never on the network: the app answers every
 * request for it (see each edition's PanelWeb), so nobody on the network can serve a page in the panel's origin.
 */
internal object PanelOrigin {
    const val HOST = "appassets.androidplatform.net"
    const val ORIGIN = "http://$HOST"
    const val PANEL_URL = "$ORIGIN/assets/www/index.html"

    /** Agent calls from the panel: "/agent" + the agent's own path. */
    const val AGENT_PREFIX = "/agent/"

    /**
     * Agent routes the page shows as images (album art, shortcut icons...): plain read-only GETs, which an <img> makes
     * without the panel's header.
     */
    val READ_ONLY_IMAGES = setOf("/agent/api/art", "/agent/api/controls/radio-logo", "/agent/api/apps/icon", "/agent/api/discord/img",
        "/agent/api/shortcuts/icon", "/agent/api/steam/cover", "/agent/api/wallpaper")
}
