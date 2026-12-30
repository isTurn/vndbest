using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.RegularExpressions;

internal static class Program
{
    private const string Host = "vndbest.localhost";

    private static readonly HttpClient Api = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        Timeout = TimeSpan.FromSeconds(30), MaxResponseContentBufferSize = 32 * 1024 * 1024
    };

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        using var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        using var window = new Form { Text = "VNDBest", Icon = icon, Width = 1240, Height = 850,
            MinimumSize = new Size(400, 450), StartPosition = FormStartPosition.CenterScreen };
        using var browser = new WebView2 { Dock = DockStyle.Fill };
        window.Controls.Add(browser);
        window.Shown += async (_, _) =>
        {
            try
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VNDBest", "Profile");
                var env = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                await browser.EnsureCoreWebView2Async(env);
                var web = browser.CoreWebView2;
                var root = Path.Combine(AppContext.BaseDirectory, "app");
                var files = Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories)
                    .ToDictionary(file => "/" + Path.GetRelativePath(root, file).Replace(Path.DirectorySeparatorChar, '/'));
                web.AddWebResourceRequestedFilter($"https://{Host}/*", CoreWebView2WebResourceContext.All,
                    CoreWebView2WebResourceRequestSourceKinds.Document);
                web.WebResourceRequested += (_, request) =>
                {
                    if (!IsLocal(request.Request.Uri)) return;
                    var path = new Uri(request.Request.Uri).AbsolutePath;
                    if (path.StartsWith("/api/", StringComparison.Ordinal))
                    {
                        ForwardApiRequest(web, request);
                        return;
                    }
                    if (files.TryGetValue(Uri.UnescapeDataString(path), out var file) && File.Exists(file))
                    {
                        var mime = Path.GetExtension(file) switch
                        {
                            ".html" => "text/html; charset=utf-8", ".js" => "text/javascript; charset=utf-8",
                            ".css" => "text/css; charset=utf-8", ".json" => "application/json", ".woff2" => "font/woff2",
                            ".png" => "image/png", ".svg" => "image/svg+xml", ".webp" => "image/webp",
                            _ => "application/octet-stream"
                        };
                        request.Response = env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(file)), 200, "OK", $"Content-Type: {mime}");
                    }
                    else request.Response = env.CreateWebResourceResponse(null, 404, "Not found", "");
                };
                web.Settings.AreHostObjectsAllowed = false;
                web.Settings.IsWebMessageEnabled = false;
                web.NavigationStarting += (_, args) =>
                {
                    if (IsLocal(args.Uri)) return;
                    args.Cancel = true;
                    if (args.IsUserInitiated) OpenExternal(args.Uri);
                };
                web.NewWindowRequested += (_, args) =>
                {
                    args.Handled = true;
                    if (!args.IsUserInitiated) return;
                    if (IsLocal(args.Uri)) web.Navigate(args.Uri);
                    else OpenExternal(args.Uri);
                };
                web.Navigate($"https://{Host}/index.html");
            }
            catch (Exception error)
            {
                MessageBox.Show(window, error.Message, "VNDBest · WebView2", MessageBoxButtons.OK, MessageBoxIcon.Error);
                window.Close();
            }
        };
        Application.Run(window);
    }

    // Only Kana can receive account credentials. Translation requests use fixed destinations.
    private static async void ForwardApiRequest(CoreWebView2 web, CoreWebView2WebResourceRequestedEventArgs args)
    {
        if (!IsLocal(web.Source)) return;
        var input = args.Request;
        var url = new Uri(input.Uri);
        var endpoint = url.AbsolutePath.StartsWith("/api/vndb/", StringComparison.Ordinal) ? "https://api.vndb.org/kana/" :
            url.AbsolutePath.StartsWith("/api/vndb-sandbox/", StringComparison.Ordinal) ? "https://beta.vndb.org/api/kana/" : null;
        bool kana = endpoint != null;
        var translation = input.Method == "POST" ? url.PathAndQuery switch
        {
            "/api/translate" => "https://api-translate.zvo.cn/translate.json",
            "/api/translate-backup" => "https://america.api.translate.zvo.cn/translate.json",
            _ => null
        } : null;
        if (translation != null) endpoint = translation;
        var cover = input.Method == "GET" && Regex.IsMatch(url.AbsolutePath, @"^/api/cover/[a-z]{2,4}(?:\.t)?/[0-9]{2}/[0-9]+\.(?:jpg|png|webp|avif)$");
        if (cover) endpoint = "https://t.vndb.org/";
        if (input.Method == "GET" && Regex.IsMatch(url.AbsolutePath, "^/api/bangumi/[1-9][0-9]*$")) endpoint = "https://api.bgm.tv/v0/subjects/";
        if (input.Method == "GET" && Regex.IsMatch(url.AbsolutePath, "^/api/steam/[1-9][0-9]*$")) endpoint = "https://store.steampowered.com/api/appdetails?appids=";
        var dlsite = Regex.Match(url.AbsolutePath, "^/api/dlsite/(maniax|pro|home|girls|soft|bl)/((?:RJ|VJ|BJ)[0-9]+)$");
        if (input.Method == "GET" && dlsite.Success) endpoint = $"https://www.dlsite.com/{dlsite.Groups[1].Value}/product/info/ajax?product_id=";
        if (endpoint is null || input.Method is not ("GET" or "POST" or "PATCH" or "DELETE")) return;
        var env = web.Environment;
        var deferral = args.GetDeferral();
        try
        {
            var relative = translation != null ? "" : dlsite.Success ? dlsite.Groups[2].Value : (kana ? url.PathAndQuery : url.AbsolutePath).Split('/', 4)[3];
            using var request = new HttpRequestMessage(new HttpMethod(input.Method), endpoint + relative);
            request.Headers.UserAgent.ParseAdd("VNDBest (https://github.com/isTurn/vndbest)");
            if (kana && input.Headers.Contains("Authorization"))
                request.Headers.Authorization = AuthenticationHeaderValue.Parse(input.Headers.GetHeader("Authorization"));
            if (input.Content is Stream body)
            {
                using var copy = new MemoryStream();
                body.CopyTo(copy);
                request.Content = new ByteArrayContent(copy.ToArray());
                request.Content.Headers.ContentType = new MediaTypeHeaderValue(translation == null ? "application/json" : "application/x-www-form-urlencoded");
            }
            using var response = await Api.SendAsync(request);
            var buffer = new MemoryStream(await response.Content.ReadAsByteArrayAsync());
            var mime = cover ? response.Content.Headers.ContentType?.MediaType : translation != null ? "text/plain; charset=utf-8" : "application/json";
            if (cover && mime is not ("image/jpeg" or "image/png" or "image/webp" or "image/avif")) mime = "application/octet-stream";
            var headers = $"Content-Type: {mime}\r\nCache-Control: no-store\r\n";
            if (response.Headers.RetryAfter is { } delay) headers += $"Retry-After: {delay}\r\n";
            args.Response = env.CreateWebResourceResponse(buffer, (int)response.StatusCode, response.ReasonPhrase ?? "Response", headers);
        }
        catch (Exception) when (!Application.MessageLoop) { }
        catch (Exception)
        {
            args.Response = env.CreateWebResourceResponse(null, 502, "Service unavailable", "Cache-Control: no-store");
        }
        finally { deferral.Complete(); }
    }

    private static bool IsLocal(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
        uri.Scheme == "https" && uri.Host == Host && uri.IsDefaultPort;

    private static void OpenExternal(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http")
        {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception error)
            {
                MessageBox.Show(error.Message, "VNDBest", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
    }
}
