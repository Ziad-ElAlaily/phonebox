package net.oxog.phonebox.deskpanel

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream

/** What the legacy panel may ask the agent for through window.AndroidAgent, and how answers come back. */
class AgentBridgeTest {
    @Test
    fun onlyReadOnlyMonitoringPathsAreForwarded() {
        assertTrue(AgentBridge.allowsRequest("GET", "/api/state"))
        assertTrue(AgentBridge.allowsRequest("GET", "/api/state?ev=3&x=%20"))
        assertFalse(AgentBridge.allowsRequest("GET", "/agent/api/state"))
        assertFalse(AgentBridge.allowsRequest("GET", "/pair"))
        assertFalse(AgentBridge.allowsRequest("GET", "/api/run/example"))
        assertFalse(AgentBridge.allowsRequest("POST", "/api/state"))
        assertFalse(AgentBridge.allowsRequest("GET", "/api/../pair"))
        assertFalse(AgentBridge.allowsRequest("GET", "/api/x\r\nHost: evil"))
        assertFalse(AgentBridge.allowsRequest("GET", "/api/a b"))
        assertFalse(AgentBridge.allowsRequest("GET", "/api\\x"))
        assertFalse(AgentBridge.allowsRequest("GET", "//evil.example/api/"))
    }

    @Test
    fun textAnswersStayTextAndTheRestIsBase64() {
        assertTrue(AgentBridge.isText("application/json; charset=utf-8"))
        assertTrue(AgentBridge.isText("text/plain"))
        assertTrue(AgentBridge.isText(""))
        assertTrue(AgentBridge.isText("image/svg+xml"))
        assertFalse(AgentBridge.isText("image/png"))
        assertFalse(AgentBridge.isText("application/octet-stream"))
    }

    @Test
    fun anAnswerOverTheLimitIsRefused() {
        val small = ByteArray(1000) { 7 }
        assertArrayEquals(small, AgentBridge.readCapped(ByteArrayInputStream(small)))
        assertNull(AgentBridge.readCapped(ByteArrayInputStream(ByteArray(AgentBridge.MAX_BODY_BYTES + 1))))
    }
}
