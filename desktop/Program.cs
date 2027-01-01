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
        new DesktopApplication().Run(Environment.GetCommandLineArgs().Skip(1).ToArray());
    }

    internal static Form CreateWindow()
    {
        var lifetime = new CancellationTokenSource();
        var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var window = new Form { Text = "VNDBest", Icon = icon, Width = 1240, Height = 850,
            MinimumSize = new Size(400, 450), StartPosition = FormStartPosition.CenterScreen };
        var placementPath = Path.Combine(DesktopState.DirectoryPath, "window.json");
        DesktopState.Restore(window, placementPath);
        var maximized = window.WindowState == FormWindowState.Maximized;
        window.Resize += (_, _) => { if (window.WindowState != FormWindowState.Minimized) maximized = window.WindowState == FormWindowState.Maximized; };
        var browser = new WebView2 { Dock = DockStyle.Fill };
        window.Controls.Add(browser);
        window.FormClosed += (_, _) =>
        {
            var bounds = window.WindowState == FormWindowState.Normal ? window.Bounds : window.RestoreBounds;
            DesktopState.Save(placementPath, new WindowPlacement(bounds.X, bounds.Y, bounds.Width, bounds.Height, maximized));
            lifetime.Cancel();
        };
        window.Disposed += (_, _) => { lifetime.Dispose(); icon?.Dispose(); };
        window.Shown += async (_, _) =>
        {
            try
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VNDBest", "Profile");
                var env = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                if (lifetime.IsCancellationRequested) return;
                await browser.EnsureCoreWebView2Async(env);
                if (lifetime.IsCancellationRequested) return;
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
                        ForwardApiRequest(web, request, lifetime.Token);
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
                web.Settings.IsPasswordAutosaveEnabled = false;
                web.Settings.IsGeneralAutofillEnabled = false;
                var recovering = false;
                web.ProcessFailed += (_, args) =>
                {
                    if (recovering || lifetime.IsCancellationRequested || args.ProcessFailedKind is not
                        (CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)) return;
                    recovering = true;
                    var browserExited = args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
                    window.BeginInvoke((Action)(() =>
                    {
                        try
                        {
                            if (lifetime.IsCancellationRequested) return;
                            var chinese = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
                            var prompt = browserExited
                                ? (chinese ? "显示组件已退出。是否重启 VNDBest？未保存的编辑可能丢失。" : "The display component exited. Restart VNDBest? Unsaved edits may be lost.")
                                : (chinese ? "页面停止响应。是否重新加载？未保存的编辑可能丢失。" : "The page stopped responding. Reload? Unsaved edits may be lost.");
                            if (MessageBox.Show(window, prompt, "VNDBest", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
                            if (browserExited) Application.Restart();
                            else web.Reload();
                        }
                        catch (Exception) when (lifetime.IsCancellationRequested) { }
                        finally { recovering = false; }
                    }));
                };
                web.DownloadStarting += async (_, args) =>
                {
                    // Exports use an app-created blob. External pages never get a
                    // download surface inside the client.
                    args.Handled = true;
                    var source = args.DownloadOperation.Uri;
                    if (!CanSaveDownload(web.Source, source))
                    {
                        args.Cancel = true;
                        return;
                    }
                    using var deferral = args.GetDeferral();
                    // Leave the WebView2 callback before showing a modal dialog.
                    await Task.Yield();
                    if (lifetime.IsCancellationRequested) { args.Cancel = true; return; }
                    try
                    {
                        using var dialog = new SaveFileDialog
                        {
                            FileName = Path.GetFileName(args.ResultFilePath),
                            OverwritePrompt = true,
                            RestoreDirectory = true
                        };
                        if (dialog.ShowDialog(window) == DialogResult.OK) args.ResultFilePath = dialog.FileName;
                        else args.Cancel = true;
                    }
                    catch (Exception error)
                    {
                        args.Cancel = true;
                        MessageBox.Show(window, error.Message, "VNDBest", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    }
                };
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
            catch (Exception) when (lifetime.IsCancellationRequested) { }
            catch (Exception error)
            {
                MessageBox.Show(window, error.Message, "VNDBest · WebView2", MessageBoxButtons.OK, MessageBoxIcon.Error);
                window.Close();
            }
        };
        return window;
    }

    // Only Kana can receive account credentials. Translation requests use fixed destinations.
    private static async void ForwardApiRequest(CoreWebView2 web, CoreWebView2WebResourceRequestedEventArgs args, CancellationToken cancellationToken)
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
        if (endpoint is null || input.Method is not ("GET" or "POST" or "PATCH" or "DELETE"))
        {
            args.Response = web.Environment.CreateWebResourceResponse(null, 404, "Not found", "Cache-Control: no-store");
            return;
        }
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
            using var response = await Api.SendAsync(request, cancellationToken);
            var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
            if (cancellationToken.IsCancellationRequested) return;
            var buffer = new MemoryStream(bytes);
            var mime = cover ? response.Content.Headers.ContentType?.MediaType : translation != null ? "text/plain; charset=utf-8" : "application/json";
            if (cover && mime is not ("image/jpeg" or "image/png" or "image/webp" or "image/avif")) mime = "application/octet-stream";
            var headers = $"Content-Type: {mime}\r\nCache-Control: no-store\r\n";
            if (response.Headers.RetryAfter is { } delay) headers += $"Retry-After: {delay}\r\n";
            args.Response = env.CreateWebResourceResponse(buffer, (int)response.StatusCode, response.ReasonPhrase ?? "Response", headers);
        }
        catch (Exception) when (cancellationToken.IsCancellationRequested) { }
        catch (Exception)
        {
            args.Response = env.CreateWebResourceResponse(null, 502, "Service unavailable", "Cache-Control: no-store");
        }
        finally
        {
            if (!cancellationToken.IsCancellationRequested) deferral.Complete();
        }
    }

    private static bool IsLocal(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
        uri.Scheme == "https" && uri.Host == Host && uri.IsDefaultPort && string.IsNullOrEmpty(uri.UserInfo);

    internal static bool CanSaveDownload(string origin, string source) =>
        IsLocal(origin) && source.StartsWith($"blob:https://{Host}/", StringComparison.Ordinal);

    internal static bool TryOpenExternal(string url, Action<ProcessStartInfo> launch)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http")) return false;
        launch(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        return true;
    }

    private static void OpenExternal(string url)
    {
        try { TryOpenExternal(url, info => Process.Start(info)); }
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show(error.Message, "VNDBest", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
