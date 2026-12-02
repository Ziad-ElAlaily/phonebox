using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Server.Kestrel.Https;
using Microsoft.Extensions.Logging;
using PhoneBox.Agent;
using Xunit;

/// <summary>
/// The Wi-Fi listener's optional legacy TLS (PhoneBox Legacy, Android 4.4): the two suites a KitKat tablet can offer are
/// added after every modern one, so they are only ever picked by a client that offers nothing better. The handshake
/// tests run a real Kestrel listener on a free loopback port with the agent's own kind of certificate.
/// </summary>
public sealed class LanTlsTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "pb-lan-tls-" + Guid.NewGuid());
    private readonly X509Certificate2 _cert;

    public LanTlsTests()
    {
        Directory.CreateDirectory(_root);
        _cert = Lan.Certificate(_root);
    }

    public void Dispose()
    {
        _cert.Dispose();
        try { Directory.Delete(_root, true); } catch (IOException) { }
    }

    [Fact]
    public void LegacySuitesComeAfterEveryModernSuite()
    {
        var suites = LanTls.LegacyCompatibleSuites;
        Assert.Equal(LanTls.ModernSuites, suites[..LanTls.ModernSuites.Length]);
        Assert.Equal(LanTls.LegacyAndroidSuites, suites[LanTls.ModernSuites.Length..]);
    }

    [Fact]
    public void TheLegacySuitesAreOnlyForwardSecretAesWithTheAgentsEcdsaKey()
    {
        foreach (var suite in LanTls.LegacyAndroidSuites)
            Assert.StartsWith("TLS_ECDHE_ECDSA_WITH_AES_", suite.ToString());
        foreach (var weak in new[] { "RC4", "3DES", "DES_", "NULL", "EXPORT", "anon", "MD5", "TLS_RSA_" })
            Assert.DoesNotContain(LanTls.LegacyCompatibleSuites, s => s.ToString().Contains(weak, StringComparison.Ordinal));
    }

    [Fact]
    public void OffLeavesTheCipherSuitesToTheOperatingSystem()
    {
        var https = new HttpsConnectionAdapterOptions();
        var defaultProtocols = https.SslProtocols;
        LanTls.Configure(https, _cert, new LanConfig { LegacyTls = false });
        Assert.Equal(defaultProtocols, https.SslProtocols);
        Assert.Same(_cert, https.ServerCertificate);
        Assert.Null(https.OnAuthenticate);
    }

    [Fact]
    public void OnSetsProtocolsAndCipherPolicyOnlyOnLinux()
    {
        var https = new HttpsConnectionAdapterOptions();
        var defaultProtocols = https.SslProtocols;
        LanTls.Configure(https, _cert, new LanConfig { LegacyTls = true });
        Assert.Equal(OperatingSystem.IsLinux() ? SslProtocols.Tls12 | SslProtocols.Tls13 : defaultProtocols, https.SslProtocols);
        Assert.Same(_cert, https.ServerCertificate);
        Assert.Equal(OperatingSystem.IsLinux(), https.OnAuthenticate is not null);
    }

    [Fact]
    public async Task AKitKatClientHandshakesWhenLegacyTlsIsOn()
    {
        if (!OperatingSystem.IsLinux()) return; // the policy is Linux only; Windows and macOS allow these suites themselves
        var negotiated = await HandshakeAsync(SslProtocols.Tls12, new CipherSuitesPolicy(LanTls.LegacyAndroidSuites));
        Assert.Contains(negotiated.Suite, LanTls.LegacyAndroidSuites);
        Assert.Equal(SslProtocols.Tls12, negotiated.Protocol);
    }

    [Fact]
    public async Task AModernTls12ClientKeepsAnAeadSuiteWhenLegacyTlsIsOn()
    {
        if (!OperatingSystem.IsLinux()) return;
        var negotiated = await HandshakeAsync(SslProtocols.Tls12, policy: null);
        Assert.DoesNotContain(negotiated.Suite, LanTls.LegacyAndroidSuites);
        Assert.Matches("_GCM_|_CHACHA20_", negotiated.Suite.ToString());
    }

    [Fact]
    public async Task AModernClientKeepsTls13WhenLegacyTlsIsOn()
    {
        if (!OperatingSystem.IsLinux()) return;
        var negotiated = await HandshakeAsync(SslProtocols.Tls12 | SslProtocols.Tls13, policy: null);
        Assert.Equal(SslProtocols.Tls13, negotiated.Protocol);
    }

    /// <summary>Starts a Wi-Fi-style listener with legacy TLS on, set up by <see cref="LanTls.Configure"/>, and shakes hands with it once.</summary>
    private async Task<(TlsCipherSuite Suite, SslProtocols Protocol)> HandshakeAsync(SslProtocols protocols, CipherSuitesPolicy? policy)
    {
        var (app, port) = await StartAsync(new LanConfig { LegacyTls = true });
        try
        {
            using var tcp = new TcpClient();
            await tcp.ConnectAsync(IPAddress.Loopback, port);
            await using var tls = new SslStream(tcp.GetStream());
            var thumbprint = _cert.Thumbprint;
            await tls.AuthenticateAsClientAsync(new SslClientAuthenticationOptions
            {
                TargetHost = "phonebox-agent",
                EnabledSslProtocols = protocols,
                CipherSuitesPolicy = policy,
                // pinned, like the phone: only the agent's own certificate
                RemoteCertificateValidationCallback = (_, cert, _, _) => cert is not null && cert.GetCertHashString() == thumbprint,
            });
            return (tls.NegotiatedCipherSuite, tls.SslProtocol);
        }
        finally
        {
            await app.StopAsync();
            await app.DisposeAsync();
        }
    }

    private async Task<(WebApplication App, int Port)> StartAsync(LanConfig lan)
    {
        for (var attempt = 0; ; attempt++)
        {
            var port = UsbLink.FreeLoopbackPort();
            var builder = WebApplication.CreateSlimBuilder();
            builder.Logging.ClearProviders();
            builder.WebHost.UseKestrelHttpsConfiguration();
            builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, port, l => l.UseHttps(https => LanTls.Configure(https, _cert, lan))));
            var app = builder.Build();
            try { await app.StartAsync(); return (app, port); }
            catch (IOException) when (attempt < 5) { await app.DisposeAsync(); /* another process took the port meanwhile */ }
        }
    }
}
