using System.Collections;
using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Media;

namespace Harbor;
public partial class FilePane : UserControl
{
    public string Heading { get; set; } = "";
    public string Subtitle { get; set; } = "";
    public bool IsRemote { get; set; }
    public string CurrentPath { get; private set; } = "";
    public string HomePath { get; set; } = "";
    public List<FileEntry> Entries { get; private set; } = [];
    public List<FileEntry> Selected => Files.SelectedItems.Cast<FileEntry>().ToList();
    public Func<FilePane, string, Task>? Navigate;
    public Action<FilePane>? TransferRequested;
    public Action<FilePane>? NewFolderRequested;
    public Action<FilePane>? RenameRequested;
    public Action<FilePane>? DeleteRequested;
    public Action<string, Bookmark?>? BookmarkRequested;
    public Action? ManageBookmarksRequested;
    public Action? ChooseRequested;
    public Action<FilePane, List<FileEntry>>? DropRequested;
    public Action<string>? RevealRequested;
    private Point dragPoint;
    private bool dragReady;
    public FilePane()
    {
        InitializeComponent(); Loaded += (_, _) => { HeadingText.Text = Heading; SubtitleText.Text = Subtitle; BookmarkBar.Visibility = StarButton.Visibility = HomeButton.Visibility = BookmarkMenu.Visibility = IsRemote ? Visibility.Visible : Visibility.Collapsed; ChooseButton.Visibility = RevealMenu.Visibility = IsRemote ? Visibility.Collapsed : Visibility.Visible; };
    }
    public void SetConnection(bool connected, string subtitle = "") { SubtitleText.Text = subtitle; if (!connected && IsRemote) { CurrentPath = ""; PathBox.Text = ""; Entries = []; Files.ItemsSource = null; EmptyText.Visibility = Visibility.Visible; EmptyText.Text = "连接服务器后即可浏览远程文件"; CountText.Text = "未连接"; BookmarkItems.ItemsSource = null; } }
    public void ShowFiles(string path, List<FileEntry> entries)
    {
        CurrentPath = path; PathBox.Text = path; Entries = entries.OrderByDescending(e => e.IsDirectory).ThenBy(e => e.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
        Files.ItemsSource = Entries; ApplyFilter();
    }
    public void SetBookmarks(List<Bookmark> bookmarks) { BookmarkItems.ItemsSource = bookmarks; StarButton.Content = bookmarks.Any(b => b.Path == CurrentPath) ? "★" : "☆"; }
    public void SetBusy(bool busy) { CountText.Text = busy ? "正在读取目录…" : $"{Entries.Count(e => e.IsDirectory)} 个文件夹，{Entries.Count(e => !e.IsDirectory)} 个文件"; }
    private void ApplyFilter()
    {
        if (Files == null || SearchBox == null || HiddenToggle == null) return;
        var view = CollectionViewSource.GetDefaultView(Files.ItemsSource); if (view != null) view.Filter = item => item is FileEntry e && (HiddenToggle.IsChecked == true || !e.IsHidden && !e.Name.StartsWith('.')) && e.Name.Contains(SearchBox.Text, StringComparison.CurrentCultureIgnoreCase);
        var count = Files.Items.Count; EmptyText.Visibility = count == 0 ? Visibility.Visible : Visibility.Collapsed;
        EmptyText.Text = Entries.Count > 0 ? "没有匹配的文件" : "此文件夹为空"; SelectionChanged(null, null!);
    }
    private void FilterChanged(object sender, RoutedEventArgs e) => ApplyFilter();
    private void FilterChanged(object sender, TextChangedEventArgs e) => ApplyFilter();
    private async Task Go(string path) { if (Navigate != null) await Navigate(this, path); }
    private async void PathKeyDown(object sender, KeyEventArgs e) { if (e.Key == Key.Enter) { e.Handled = true; await Go(PathBox.Text); } }
    private async void GoClick(object sender, RoutedEventArgs e) => await Go(PathBox.Text);
    private async void RefreshClick(object sender, RoutedEventArgs e) => await Go(CurrentPath);
    private async void UpClick(object sender, RoutedEventArgs e) { if (CurrentPath.Length > 0) await Go(IsRemote ? RemotePath.Parent(CurrentPath) : System.IO.Directory.GetParent(CurrentPath)?.FullName ?? CurrentPath); }
    private async void HomeClick(object sender, RoutedEventArgs e) => await Go(HomePath);
    private void ChooseClick(object sender, RoutedEventArgs e) => ChooseRequested?.Invoke();
    private void NewFolderClick(object sender, RoutedEventArgs e) => NewFolderRequested?.Invoke(this);
    private void RenameClick(object sender, RoutedEventArgs e) => RenameRequested?.Invoke(this);
    private void DeleteClick(object sender, RoutedEventArgs e) => DeleteRequested?.Invoke(this);
    private void TransferClick(object sender, RoutedEventArgs e) => TransferRequested?.Invoke(this);
    private async void OpenSelected(object sender, RoutedEventArgs e) { if (Selected.FirstOrDefault() is { IsDirectory: true, IsLink: false } entry) await Go(entry.FullPath); }
    private async void FileDoubleClick(object sender, MouseButtonEventArgs e)
    {
        if (FindParent<DataGridRow>(e.OriginalSource as DependencyObject) == null) return;
        if (Files.SelectedItem is not FileEntry entry || entry.IsLink) return;
        if (entry.IsDirectory) await Go(entry.FullPath); else TransferRequested?.Invoke(this);
    }
    private void SelectionChanged(object? sender, SelectionChangedEventArgs e) { if (CountText != null && Files != null) CountText.Text = $"{Files.Items.Count} 个项目" + (Selected.Count > 0 ? $" · 已选择 {Selected.Count} 项" : ""); }
    private void StarClick(object sender, RoutedEventArgs e) { if (CurrentPath.Length > 0) BookmarkRequested?.Invoke(CurrentPath, null); }
    private void BookmarkSelected(object sender, RoutedEventArgs e) { if (Selected.FirstOrDefault() is { IsDirectory: true, IsLink: false } entry) BookmarkRequested?.Invoke(entry.FullPath, null); }
    private async void BookmarkClick(object sender, RoutedEventArgs e) { if ((sender as FrameworkElement)?.DataContext is Bookmark bookmark) await Go(bookmark.Path); }
    private void BookmarkEdit(object sender, MouseButtonEventArgs e) { if ((sender as FrameworkElement)?.DataContext is Bookmark bookmark) BookmarkRequested?.Invoke(bookmark.Path, bookmark); e.Handled = true; }
    private void ManageBookmarksClick(object sender, RoutedEventArgs e) => ManageBookmarksRequested?.Invoke();
    private void CopyPath(object sender, RoutedEventArgs e) { if (Selected.FirstOrDefault() is { } entry) Clipboard.SetText(entry.FullPath); }
    private void RevealClick(object sender, RoutedEventArgs e) { if (Selected.FirstOrDefault() is { } entry) RevealRequested?.Invoke(entry.FullPath); }
    private async void PaneKeyDown(object sender, KeyEventArgs e)
    {
        if (e.OriginalSource is TextBox || Keyboard.FocusedElement is Button) return;
        switch (e.Key)
        {
            case Key.F5: e.Handled = true; await Go(CurrentPath); break;
            case Key.F2: e.Handled = true; RenameRequested?.Invoke(this); break;
            case Key.Delete: e.Handled = true; DeleteRequested?.Invoke(this); break;
            case Key.Enter: e.Handled = true; OpenSelected(sender, e); break;
            case Key.Up when Keyboard.Modifiers.HasFlag(ModifierKeys.Alt): e.Handled = true; UpClick(sender, e); break;
        }
    }
    private void DragStartPoint(object sender, MouseButtonEventArgs e) { dragPoint = e.GetPosition(Files); dragReady = FindParent<DataGridRow>(e.OriginalSource as DependencyObject) != null; }
    private void FileMouseMove(object sender, MouseEventArgs e)
    {
        if (!dragReady || e.LeftButton != MouseButtonState.Pressed || Selected.Count == 0) return;
        var now = e.GetPosition(Files); if (Math.Abs(now.X - dragPoint.X) < SystemParameters.MinimumHorizontalDragDistance && Math.Abs(now.Y - dragPoint.Y) < SystemParameters.MinimumVerticalDragDistance) return;
        dragReady = false; DragDrop.DoDragDrop(Files, new DataObject("HarborFiles", new DragPayload(this, Selected)), DragDropEffects.Copy);
    }
    private void PaneDragOver(object sender, DragEventArgs e) { e.Effects = e.Data.GetData("HarborFiles") is DragPayload payload && payload.Source != this || IsRemote && e.Data.GetDataPresent(DataFormats.FileDrop) ? DragDropEffects.Copy : DragDropEffects.None; e.Handled = true; }
    private void PaneDrop(object sender, DragEventArgs e)
    {
        if (e.Data.GetData("HarborFiles") is DragPayload payload && payload.Source != this) DropRequested?.Invoke(payload.Source, payload.Entries);
        else if (IsRemote && e.Data.GetData(DataFormats.FileDrop) is string[] paths)
        {
            try { var entries = paths.Select(p => { var parent = System.IO.Path.GetDirectoryName(p)!; return LocalFiles.List(parent).First(f => f.FullPath == p); }).ToList(); DropRequested?.Invoke(null!, entries); }
            catch (Exception ex) { MessageBox.Show(ex.Message, "Harbor"); }
        }
        e.Handled = true;
    }
    private void FileRightClick(object sender, MouseButtonEventArgs e) { if (FindParent<DataGridRow>(e.OriginalSource as DependencyObject) is { } row && !row.IsSelected) { Files.SelectedItems.Clear(); row.IsSelected = true; } }
    private static T? FindParent<T>(DependencyObject? element) where T : DependencyObject { while (element != null) { if (element is T found) return found; element = VisualTreeHelper.GetParent(element); } return null; }
    private sealed record DragPayload(FilePane Source, List<FileEntry> Entries);
}
