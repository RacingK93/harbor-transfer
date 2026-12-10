using System.Windows;
using System.IO;

namespace Harbor;
public partial class App : Application
{
    public static string Version => typeof(App).Assembly.GetName().Version?.ToString(3) ?? "2.0.0";
    protected override void OnStartup(StartupEventArgs e)
    {
        DispatcherUnhandledException += (_, args) => { MessageBox.Show(args.Exception.Message, "Harbor", MessageBoxButton.OK, MessageBoxImage.Error); args.Handled = true; };
        base.OnStartup(e);
    }
}
