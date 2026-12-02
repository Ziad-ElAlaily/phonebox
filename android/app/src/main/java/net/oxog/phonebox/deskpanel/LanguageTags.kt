package net.oxog.phonebox.deskpanel

import android.os.Build
import java.util.Locale

/**
 * BCP 47 language tags ("pt-BR", "zh-TW") to and from [Locale]. Locale.forLanguageTag and toLanguageTag exist from
 * API 21; below that (the legacy edition on Android 4.4) the tags the panel uses are read and written by hand.
 */
internal object LanguageTags {
    fun toLocale(tag: String): Locale =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) Locale.forLanguageTag(tag) else parse(tag)

    fun of(locale: Locale): String =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) locale.toLanguageTag() else format(locale)

    /** Language and region only ("zh-Hant" keeps its language): enough for the app's own strings. */
    fun parse(tag: String): Locale {
        val parts = tag.split('-', '_')
        val region = parts.drop(1).firstOrNull { it.length == 2 || (it.length == 3 && it.all(Char::isDigit)) }
        return Locale(parts[0].lowercase(), region?.uppercase() ?: "")
    }

    fun format(locale: Locale): String =
        listOf(locale.language, locale.country).filter { it.isNotEmpty() }.joinToString("-").ifEmpty { "und" }
}
