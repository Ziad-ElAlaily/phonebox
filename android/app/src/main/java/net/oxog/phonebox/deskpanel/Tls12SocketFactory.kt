package net.oxog.phonebox.deskpanel

import java.net.InetAddress
import java.net.Socket
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Android 4.4 supports TLS 1.2 but enables only SSLv3 and TLS 1.0 on client sockets, which the agent does not accept.
 * Every socket made here speaks TLS 1.2 only, with the ECDHE-ECDSA suites the agent's certificate (ECDSA P-256) can use
 * on that system (it has no GCM or SHA-256 suites). Nothing about trust changes: the wrapped factory keeps its pinned
 * trust manager. Used below API 20 only (see [AgentLink]); later systems enable TLS 1.2 themselves.
 */
internal class Tls12SocketFactory(private val delegate: SSLSocketFactory) : SSLSocketFactory() {

    override fun getDefaultCipherSuites(): Array<String> = delegate.defaultCipherSuites
    override fun getSupportedCipherSuites(): Array<String> = delegate.supportedCipherSuites

    override fun createSocket(): Socket = tls12(delegate.createSocket())
    override fun createSocket(s: Socket, host: String, port: Int, autoClose: Boolean): Socket =
        tls12(delegate.createSocket(s, host, port, autoClose))
    override fun createSocket(host: String, port: Int): Socket = tls12(delegate.createSocket(host, port))
    override fun createSocket(host: String, port: Int, localHost: InetAddress, localPort: Int): Socket =
        tls12(delegate.createSocket(host, port, localHost, localPort))
    override fun createSocket(host: InetAddress, port: Int): Socket = tls12(delegate.createSocket(host, port))
    override fun createSocket(address: InetAddress, port: Int, localAddress: InetAddress, localPort: Int): Socket =
        tls12(delegate.createSocket(address, port, localAddress, localPort))

    private fun tls12(socket: Socket): Socket {
        try {
            if (socket !is SSLSocket) throw SSLException("Pinned factory did not return a TLS socket")
            val suites = CIPHER_SUITES.filter { it in socket.supportedCipherSuites }
            if (suites.isEmpty()) throw SSLException("No supported TLS cipher suite for the agent")
            socket.enabledProtocols = arrayOf(PROTOCOL)
            socket.enabledCipherSuites = suites.toTypedArray()
            return socket
        } catch (e: Exception) {
            runCatching { socket.close() }
            throw e
        }
    }

    companion object {
        const val PROTOCOL = "TLSv1.2"
        val CIPHER_SUITES = listOf("TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA", "TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA")
    }
}
