package net.oxog.phonebox.deskpanel

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket

/** Android 4.4 sockets get TLS 1.2 and the agent's ECDHE-ECDSA suites only, never anything older or weaker. */
class Tls12SocketFactoryTest {
    private val factory = Tls12SocketFactory(SSLContext.getDefault().socketFactory)

    @Test
    fun aNewSocketSpeaksOnlyTls12WithTheAgentsSuites() {
        (factory.createSocket() as SSLSocket).use { socket ->
            assertArrayEquals(arrayOf("TLSv1.2"), socket.enabledProtocols)
            assertTrue(socket.enabledCipherSuites.isNotEmpty())
            assertTrue(socket.enabledCipherSuites.all { it in Tls12SocketFactory.CIPHER_SUITES })
        }
    }

    @Test
    fun aLayeredSocketIsConfiguredToo() {
        val loopback = java.net.InetAddress.getByName("127.0.0.1")
        java.net.ServerSocket(0, 1, loopback).use { server ->
            java.net.Socket(loopback, server.localPort).use { raw ->
                (factory.createSocket(raw, loopback.hostAddress, server.localPort, false) as SSLSocket).use { socket ->
                    assertArrayEquals(arrayOf("TLSv1.2"), socket.enabledProtocols)
                }
            }
        }
    }
}
