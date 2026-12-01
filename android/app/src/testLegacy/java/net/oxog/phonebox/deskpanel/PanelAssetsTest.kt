package net.oxog.phonebox.deskpanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The legacy edition serves the panel's own files and nothing else from the APK. */
class PanelAssetsTest {
    @Test
    fun panelFilesMapToAssetsWww() {
        assertEquals("www/index.html", PanelAssets.assetName("/assets/www/index.html"))
        assertEquals("www/widgets/clock.js", PanelAssets.assetName("/assets/www/widgets/clock.js"))
    }

    @Test
    fun nothingOutsideAssetsWww() {
        assertNull(PanelAssets.assetName("/assets/other.txt"))
        assertNull(PanelAssets.assetName("/assets/www/../other.txt"))
        assertNull(PanelAssets.assetName("/assets/www//index.html"))
        assertNull(PanelAssets.assetName("/assets/www/./index.html"))
        assertNull(PanelAssets.assetName("/assets/www/..\\other.txt"))
        assertNull(PanelAssets.assetName("/agent/api/state"))
    }

    @Test
    fun typesForThePanelsFiles() {
        assertEquals("application/javascript", PanelAssets.mimeType("www/main.js"))
        assertEquals("text/css", PanelAssets.mimeType("www/style.css"))
        assertEquals("application/octet-stream", PanelAssets.mimeType("www/blob"))
    }
}
