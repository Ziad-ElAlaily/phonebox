package net.oxog.phonebox.deskpanel

import android.os.Build
import androidx.annotation.ChecksSdkIntAtLeast

/**
 * Whether this app has the phone bridge (clipboard, notifications and the phone's music shared with the computer). The
 * legacy edition is built without it (its components are not in its manifest), and it needs API 21's media sessions.
 */
internal object PhoneBridge {
    @ChecksSdkIntAtLeast(api = Build.VERSION_CODES.LOLLIPOP)
    fun available(): Boolean = BuildConfig.PHONE_BRIDGE && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP
}
