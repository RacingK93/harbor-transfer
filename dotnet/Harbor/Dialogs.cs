using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Win32;

namespace Harbor;

public sealed class InputDialog : Window
{
    private readonly TextBox nameBox = new(), pathBox = new();
    public string Value => nameBox.Text.Trim();
    public string DirectoryPath => pathBox.Text;
    public InputDialog(Window owner, string title, string description, string value, string? path = null)
    {
        Owner = owner; Style = (Style)owner.FindResource(typeof(Window)); Title = title; Width = 480; SizeToContent = SizeToContent.Height; ResizeMode = ResizeMode.NoResize; WindowStartupLocation = WindowStartupLocation.CenterOwner;
        var stack = new StackPanel { Margin = new Thickness(26) }; Content = stack;
        stack.Children.Add(new TextBlock { Text = title, FontSize = 21, FontWeight = FontWeights.SemiBold });
        stack.Children.Add(new TextBlock { Text = description, TextWrapping = TextWrapping.Wrap, Margin = new(0, 12, 0, 16), Foreground = Brushes.SlateGray });
        nameBox.Text = value; stack.Children.Add(nameBox);
        if (path != null) { stack.Children.Add(new Label { Content = "远程目录" }); pathBox.Text = path; stack.Children.Add(pathBox); }
        var footer = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new(0, 20, 0, 0) };
        var cancel = new Button { Content = "取消", IsCancel = true }; var save = new Button { Content = "确认", IsDefault = true, Style = (Style)FindResource("Primary") };
        save.Click += (_, _) => { if (Value.Length == 0) { nameBox.Focus(); return; } DialogResult = true; }; footer.Children.Add(cancel); footer.Children.Add(save); stack.Children.Add(footer);
        Loaded += (_, _) => { nameBox.Focus(); nameBox.SelectAll(); };
    }
}
public sealed class SiteDialog : Window
{
    private readonly Site original;
    private readonly TextBox name = new(), host = new(), port = new(), user = new(), key = new(), remote = new();
    private readonly PasswordBox password = new(), passphrase = new();
    private readonly ComboBox protocol = new() { ItemsSource = new[] { "SFTP · SSH 加密", "FTP · 明文传输", "FTPS · TLS 加密" }, SelectedIndex = 0 };
    private readonly CheckBox remember = new() { Content = "在本机加密记住密码", Margin = new(0, 18, 0, 0) };
    private readonly TextBlock error = new() { Foreground = Brushes.Firebrick, TextWrapping = TextWrapping.Wrap, Margin = new(0, 12, 0, 0) };
    public bool ConnectNow { get; private set; }
    public bool SaveSite { get; private set; }
    public Site Result { get; private set; }
    public SiteDialog(Window owner, Site? source = null)
    {
        original = source?.Copy() ?? new Site(); Result = original;
        Owner = owner; Style = (Style)owner.FindResource(typeof(Window)); Title = source == null ? "新建连接" : "编辑连接"; Width = 540; Height = 790; MaxHeight = SystemParameters.WorkArea.Height - 40; WindowStartupLocation = WindowStartupLocation.CenterOwner; ResizeMode = ResizeMode.CanResize;
        var scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto }; Content = scroll; var stack = new StackPanel { Margin = new Thickness(26) }; scroll.Content = stack;
        stack.Children.Add(new TextBlock { Text = Title, FontSize = 23, FontWeight = FontWeights.SemiBold });
        void Add(string label, Control control) { stack.Children.Add(new Label { Content = label }); stack.Children.Add(control); }
        name.Text = original.Name; host.Text = original.Host; port.Text = original.Port.ToString(); user.Text = original.Username; key.Text = original.KeyPath; remote.Text = original.RemotePath;
        key.IsEnabled = passphrase.IsEnabled = original.Protocol == "sftp";
        password.Password = original.Password; passphrase.Password = original.Passphrase; remember.IsChecked = original.RememberPassword;
        protocol.SelectedIndex = original.Protocol == "ftp" ? 1 : original.Protocol == "ftps" ? 2 : 0;
        Add("站点名称", name);
        Add("传输协议", protocol); protocol.SelectionChanged += (_, _) => { port.Text = protocol.SelectedIndex == 0 ? "22" : "21"; key.IsEnabled = passphrase.IsEnabled = protocol.SelectedIndex == 0; };
        Add("主机地址", host); Add("端口", port); Add("用户名", user); Add("密码", password);
        stack.Children.Add(new Label { Content = "SSH 私钥（可选，OpenSSH 格式）" }); var keyRow = new DockPanel(); var browse = new Button { Content = "浏览…" }; DockPanel.SetDock(browse, Dock.Right); keyRow.Children.Add(browse); keyRow.Children.Add(key); stack.Children.Add(keyRow);
        browse.Click += (_, _) => { var dialog = new OpenFileDialog { Title = "选择 SSH 私钥" }; if (dialog.ShowDialog(this) == true) key.Text = dialog.FileName; };
        Add("私钥口令（可选）", passphrase); Add("初始远程目录（可选）", remote); stack.Children.Add(remember);
        var saveSite = new CheckBox { Content = "保存到我的站点", IsChecked = true, Margin = new(0, 12, 0, 0) }; stack.Children.Add(saveSite);
        stack.Children.Add(error); var footer = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new(0, 18, 0, 0) };
        footer.Children.Add(new Button { Content = "取消", IsCancel = true });
        var save = new Button { Content = "仅保存" }; var connect = new Button { Content = "连接服务器", IsDefault = true, Style = (Style)FindResource("Primary") };
        void Accept(bool now)
        {
            try
            {
                var result = original.Copy(); result.Name = name.Text; result.Host = host.Text; result.Username = user.Text;
                if (!int.TryParse(port.Text, out var parsed)) throw new InvalidOperationException("端口应为数字");
                result.Port = parsed; result.Protocol = protocol.SelectedIndex == 0 ? "sftp" : protocol.SelectedIndex == 1 ? "ftp" : "ftps";
                result.Password = password.Password; result.Passphrase = passphrase.Password; result.KeyPath = result.Protocol == "sftp" ? key.Text.Trim() : "";
                result.RemotePath = remote.Text.Trim(); if (result.RemotePath.Length > 0) result.RemotePath = RemotePath.Normalize(result.RemotePath);
                result.RememberPassword = remember.IsChecked == true; result.Validate(); Result = result; ConnectNow = now; SaveSite = !now || saveSite.IsChecked == true; DialogResult = true;
            }
            catch (Exception ex) { error.Text = ex.Message; }
        }
        save.Click += (_, _) => Accept(false); connect.Click += (_, _) => Accept(true); footer.Children.Add(save); footer.Children.Add(connect); stack.Children.Add(footer);
    }
}
