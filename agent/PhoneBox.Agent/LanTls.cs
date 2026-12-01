using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Server.Kestrel.Https;

namespace PhoneBox.Agent;

/// <summary>
/// TLS settings of the Wi-Fi listener. By default the operating system's TLS stack decides the cipher suites, as for
/// every other listener. <see cref="LanConfig.LegacyTls"/> makes sure the suites an Android 4.4 tablet (PhoneBox
/// Legacy) can offer are among them; see docs/legacy/SECURITY.md.
/// </summary>
public static class LanTls
{
    /// <summary>
    /// The only suites Android 4.4 can offer that fit the agent's ECDSA certificate (AOSP android-4.4.2_r1,
    /// NativeCrypto.java: it knows no AES-GCM and no SHA-2 record MAC). Windows (Schannel) enables both by default; on
    /// Linux .NET's own default list, used when openssl.cnf sets no CipherString, leaves them out.
    /// </summary>
    internal static readonly TlsCipherSuite[] LegacyAndroidSuites =
    [
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA,
    ];

    /// <summary>
    /// TLS 1.3, then .NET's default TLS 1.2 list on Linux (DOTNET_DEFAULT_CIPHERSTRING in the runtime's pal_ssl.c), in
    /// preference order. The policy has to name the TLS 1.3 suites too, or OpenSSL turns TLS 1.3 off.
    /// </summary>
    internal static readonly TlsCipherSuite[] ModernSuites =
    [
        TlsCipherSuite.TLS_AES_256_GCM_SHA384,
        TlsCipherSuite.TLS_AES_128_GCM_SHA256,
        TlsCipherSuite.TLS_CHACHA20_POLY1305_SHA256,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256,
        TlsCipherSuite.TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384,
        TlsCipherSuite.TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256,
        TlsCipherSuite.TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA384,
        TlsCipherSuite.TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA256,
        TlsCipherSuite.TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA384,
        TlsCipherSuite.TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA256,
    ];

    /// <summary>
    /// The modern suites first and the legacy ones last: the server's preference order decides (.NET sets
    /// SSL_OP_CIPHER_SERVER_PREFERENCE), so a client that offers anything modern never ends up on a legacy suite.
    /// </summary>
    internal static readonly TlsCipherSuite[] LegacyCompatibleSuites = [.. ModernSuites, .. LegacyAndroidSuites];

    /// <summary>
    /// Sets up the Wi-Fi listener's HTTPS: the pinned <paramref name="certificate"/> and, when legacy TLS is on, a cipher
    /// policy with the legacy suites. Linux only: Windows takes no per-listener policy (and Schannel already allows the
    /// legacy suites), and macOS's TLS stack allows them by default too, so the agent leaves both alone.
    /// </summary>
    public static void Configure(HttpsConnectionAdapterOptions https, X509Certificate2 certificate, LanConfig lan)
    {
        https.ServerCertificate = certificate;
        if (!lan.LegacyTls || !OperatingSystem.IsLinux()) return;
        var policy = new CipherSuitesPolicy(LegacyCompatibleSuites);
        https.SslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13;
        https.OnAuthenticate = (_, ssl) => ssl.CipherSuitesPolicy = policy;
    }
}
