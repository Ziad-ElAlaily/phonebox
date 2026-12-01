package net.oxog.phonebox.deskpanel

import android.content.SharedPreferences

/**
 * What an edition's panel wiring ([PanelWeb]: one in src/modern, one in src/legacy) needs from the activity that owns
 * the WebView. The wiring decides how the panel's files and agent calls reach the page; the activity keeps everything
 * the two editions share.
 */
internal interface PanelHost {
    val agent: AgentLink
    val panelPreferences: SharedPreferences

    /** True once the activity is being destroyed: callbacks that arrive later must leave the WebView alone. */
    val isGone: Boolean

    /** The key every bridge call must carry; only the panel's top frame receives it (see [panelBootstrap]). */
    val bridgeKey: String

    /** The script that hands the bridge key and the phone's languages to the panel's top frame. */
    fun panelBootstrap(): String

    /** The agent answered: proof that the computer is there (power standby). */
    fun onAgentAnswer()
}
