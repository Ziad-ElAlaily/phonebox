package net.oxog.phonebox.deskpanel

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Locale

/** The hand-made tag reading the legacy edition uses on Android 4.4, where Locale.forLanguageTag does not exist. */
class LanguageTagsTest {
    @Test
    fun readsLanguageAndRegion() {
        assertEquals(Locale("pt", "BR"), LanguageTags.parse("pt-BR"))
        assertEquals(Locale("zh", "TW"), LanguageTags.parse("zh-TW"))
        assertEquals(Locale("tr", ""), LanguageTags.parse("tr"))
    }

    @Test
    fun aScriptIsNotTakenForARegion() {
        assertEquals(Locale("zh", ""), LanguageTags.parse("zh-Hant"))
    }

    @Test
    fun writesTheTagsThePanelExpects() {
        assertEquals("pt-BR", LanguageTags.format(Locale("pt", "BR")))
        assertEquals("de", LanguageTags.format(Locale("de")))
        assertEquals("und", LanguageTags.format(Locale("")))
    }
}
