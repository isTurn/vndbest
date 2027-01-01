using System.Drawing;
using System.Diagnostics;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.InteropServices;

[assembly: Guid("B4C79D83-273B-479E-B4E1-76F15BEFF814")]

internal static class DesktopTestRunner
{
    [STAThread]
    private static void Main(string[] args)
    {

        if (args is ["--instance-probe", var probe])
        {
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
            Application.EnableVisualStyles();
            Form? probeWindow = null;
            var app = new DesktopApplication(() =>
            {
                var form = new Form { ShowInTaskbar = false, Opacity = 0, Width = 400, Height = 450 };
                probeWindow = form;
                var timer = new System.Windows.Forms.Timer { Interval = 100 };
                timer.Tick += (_, _) => { if (File.Exists(Path.Combine(probe, "stop"))) form.Close(); };
                form.Shown += (_, _) =>
                {
                    form.WindowState = FormWindowState.Minimized;
                    timer.Start();
                    File.WriteAllText(Path.Combine(probe, "ready"), "ready");
                };
                form.Disposed += (_, _) => timer.Dispose();
                return form;
            });
            app.StartupNextInstance += (_, _) => File.WriteAllText(Path.Combine(probe, "activated"), probeWindow!.WindowState.ToString());
            app.Run([]);
            return;
        }

        static void Check(bool condition, string name)
        {
            if (!condition) throw new Exception(name);
            Console.WriteLine("[desktop] passed " + name);
        }
        var identityMethod = typeof(Microsoft.VisualBasic.ApplicationServices.WindowsFormsApplicationBase).GetMethod("GetApplicationInstanceID", BindingFlags.NonPublic | BindingFlags.Static)!;
        Assembly ProbeAssembly()
        {
            var assembly = AssemblyBuilder.DefineDynamicAssembly(new AssemblyName("VNDBest.IdentityProbe") { Version = new Version(1, 0, 0, 0) }, AssemblyBuilderAccess.Run);
            assembly.DefineDynamicModule("probe");
            assembly.SetCustomAttribute(new CustomAttributeBuilder(typeof(GuidAttribute).GetConstructor([typeof(string)])!, ["686DF411-271A-4F64-A2EE-53733D095E77"]));
            return assembly;
        }
        var identityA = ProbeAssembly();
        var identityB = ProbeAssembly();
        Check(identityA.ManifestModule.ModuleVersionId != identityB.ManifestModule.ModuleVersionId &&
            Equals(identityMethod.Invoke(null,[identityA]), identityMethod.Invoke(null,[identityB])), "single-instance identity survives distinct builds");
        Check(typeof(DesktopApplication).Assembly.GetName().Version == new Version(1,0,0,0) &&
            typeof(DesktopApplication).Assembly.GetCustomAttribute<GuidAttribute>()?.Value == "686DF411-271A-4F64-A2EE-53733D095E77", "production assembly has stable identity");
        var screen = new Rectangle(0, 0, 1280, 720);
        var fit = DesktopState.Fit(new Rectangle(5000, -5000, 2000, 1200), [screen]);
        Check(screen.Contains(fit), "disconnected monitor and oversized window");
        Check(DesktopState.Fit(new Rectangle(50, 60, 600, 500), [screen]) == new Rectangle(50, 60, 600, 500), "valid placement preserved");
        var left = new Rectangle(-1920, 0, 1920, 1080);
        Check(DesktopState.Fit(new Rectangle(-1800, 50, 800, 650), [screen, left]).X == -1800, "negative monitor coordinates preserved");
        Check(new Rectangle(0, 0, 300, 200).Contains(DesktopState.Fit(new Rectangle(0, 0, -1, -1), [new Rectangle(0, 0, 300, 200)])), "small working area");
        var path = Path.Combine(Path.GetTempPath(), "vndbest-tests-" + Guid.NewGuid(), "window.json");
        try
        {
            Check(DesktopState.Read(path) is null, "missing preferences");
            var placement = new WindowPlacement(10, 20, 800, 600, true);
            DesktopState.Save(path, placement);
            Check(DesktopState.Read(path) == placement, "atomic save and reload");
            File.WriteAllText(path, "incomplete json");
            Check(DesktopState.Read(path) is null, "corrupt preferences");
            Check(!File.Exists(path + ".tmp"), "no temporary preference file");
        }
        finally { if (Directory.Exists(Path.GetDirectoryName(path))) Directory.Delete(Path.GetDirectoryName(path)!, true); }

        Check(Program.CanSaveDownload("https://vndbest.localhost/index.html", "blob:https://vndbest.localhost/test"), "app-generated download accepted");
        foreach (var source in new[] { "https://example.org/a.zip", "blob:https://example.org/a", "blob:https://vndbest.localhost.evil/a" })
            Check(!Program.CanSaveDownload("https://vndbest.localhost/", source), "external download rejected " + source);
        Check(!Program.CanSaveDownload("https://example.org/", "blob:https://vndbest.localhost/test"), "external page cannot save app blobs");
        ProcessStartInfo? external = null;
        Check(Program.TryOpenExternal("https://vndb.org/v1", info => external = info) && external?.UseShellExecute == true, "external links use system browser");
        foreach (var source in new[] { "javascript:alert(1)", "file:///C:/Windows/test", "data:text/html,test" })
            Check(!Program.TryOpenExternal(source, _ => throw new Exception("Unexpected external launch")), "unsafe URI rejected");

        var directory = Path.Combine(Path.GetTempPath(), "vndbest-instance-" + Guid.NewGuid());
        Directory.CreateDirectory(directory);
        Process? first = null;
        try
        {
        Process StartProbe(bool copied = false)
            {
            var executable = Environment.ProcessPath!;
            if (copied)
            {
                var alternate = Path.Combine(directory, "portable");
                Directory.CreateDirectory(alternate);
                foreach (var file in Directory.GetFiles(AppContext.BaseDirectory)) File.Copy(file, Path.Combine(alternate, Path.GetFileName(file)));
                executable = Path.Combine(alternate, Path.GetFileName(executable));
            }
            var start = new ProcessStartInfo(executable) { UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden, CreateNoWindow = true };
                if (string.Equals(Path.GetFileNameWithoutExtension(Environment.ProcessPath), "dotnet", StringComparison.OrdinalIgnoreCase)) start.ArgumentList.Add(System.Reflection.Assembly.GetEntryAssembly()!.Location);
                start.ArgumentList.Add("--instance-probe");
                start.ArgumentList.Add(directory);
                return Process.Start(start)!;
            }
            first = StartProbe();
            Check(SpinWait.SpinUntil(() => File.Exists(Path.Combine(directory, "ready")) || first.HasExited, 15000) && !first.HasExited, "first native instance ready");
        using var second = StartProbe(copied: true);
            Check(second.WaitForExit(15000) && second.ExitCode == 0, "second native instance exits");
            Check(SpinWait.SpinUntil(() => File.Exists(Path.Combine(directory, "activated")), 5000), "second launch activates existing instance");
            Check(File.ReadAllText(Path.Combine(directory, "activated")) == "Normal", "minimized instance restored");
            File.WriteAllText(Path.Combine(directory, "stop"), "stop");
            Check(first.WaitForExit(5000) && first.ExitCode == 0, "native instance shuts down cleanly");
        }
        finally
        {
            if (first is { HasExited: false }) { first.Kill(true); first.WaitForExit(); }
            first?.Dispose();
            Directory.Delete(directory, true);
        }
    }
}
