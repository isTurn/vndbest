using Microsoft.VisualBasic.ApplicationServices;

// The framework coordinates startup and activation across MSI and ZIP launches
// for the current Windows user, including a minimized first window.
internal sealed class DesktopApplication : WindowsFormsApplicationBase
{
    private readonly Func<Form> createWindow;
    internal DesktopApplication(Func<Form>? createWindow = null)
    {
        this.createWindow = createWindow ?? Program.CreateWindow;
        IsSingleInstance = true;
        ShutdownStyle = ShutdownMode.AfterMainFormCloses;
        StartupNextInstance += (_, args) =>
        {
            if (MainForm is not { IsDisposed: false } window) return;
            if (window.WindowState == FormWindowState.Minimized) window.WindowState = FormWindowState.Normal;
            window.Show();
            window.Activate();
            args.BringToForeground = true;
        };
    }
    protected override void OnCreateMainForm() => MainForm = createWindow();
}
