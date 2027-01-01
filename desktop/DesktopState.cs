using System.Text.Json;

internal sealed record WindowPlacement(int X, int Y, int Width, int Height, bool Maximized);

internal static class DesktopState
{
    internal static string DirectoryPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VNDBest");

    internal static WindowPlacement? Read(string path)
    {
        try { return JsonSerializer.Deserialize<WindowPlacement>(File.ReadAllText(path)); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException) { return null; }
    }

    internal static void Save(string path, WindowPlacement placement)
    {
        var temporary = path + ".tmp";
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(temporary, JsonSerializer.Serialize(placement));
            File.Move(temporary, path, true);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
        finally { try { File.Delete(temporary); } catch (Exception error) when (error is IOException or UnauthorizedAccessException) { } }
    }

    internal static Rectangle Fit(Rectangle saved, IReadOnlyList<Rectangle> screens)
    {
        if (!screens.Any()) return new Rectangle(0, 0, 1240, 850);
        var screen = screens.OrderByDescending(area =>
        {
            var intersection = Rectangle.Intersect(area, saved);
            return Math.Max(0L, intersection.Width) * Math.Max(0L, intersection.Height);
        }).First();
        var width = Math.Clamp(saved.Width, Math.Min(400, screen.Width), screen.Width);
        var height = Math.Clamp(saved.Height, Math.Min(450, screen.Height), screen.Height);
        // A disconnected monitor, corrupt coordinates and a reduced working area
        // must all leave the complete window reachable.
        var x = Math.Clamp(saved.X, screen.Left, screen.Right - width);
        var y = Math.Clamp(saved.Y, screen.Top, screen.Bottom - height);
        return new Rectangle(x, y, width, height);
    }

    internal static void Restore(Form window, string path)
    {
        var placement = Read(path);
        if (placement is null) return;
        var screens = Screen.AllScreens.Select(screen => screen.WorkingArea).ToArray();
        var bounds = Fit(new Rectangle(placement.X, placement.Y, placement.Width, placement.Height), screens);
        window.StartPosition = FormStartPosition.Manual;
        window.MinimumSize = new Size(Math.Min(400, bounds.Width), Math.Min(450, bounds.Height));
        window.Bounds = bounds;
        if (placement.Maximized) window.WindowState = FormWindowState.Maximized;
    }
}
