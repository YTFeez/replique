// Réplique — hôte natif.
// Petite fenêtre WinForms qui affiche l'interface (dossier "app") dans WebView2
// et lui donne accès au disque via https://replique.local/api/...
// Compilé avec le compilateur C# fourni par Windows (C# 5) : voir build.ps1.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Réplique")]
[assembly: System.Reflection.AssemblyProduct("Réplique")]
[assembly: System.Reflection.AssemblyDescription("Cahier de cours léger")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]

namespace Replique
{
    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);

        [STAThread]
        static void Main(string[] args)
        {
            string data = null;
            int debugPort = 0;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--data" && i + 1 < args.Length) data = args[++i];
                else if (args[i] == "--debug-port" && i + 1 < args.Length) int.TryParse(args[++i], out debugPort);
            }

            // Une seule instance par dossier de données.
            string key = data == null ? "defaut" : Path.GetFullPath(data).ToLowerInvariant().GetHashCode().ToString("x");
            bool created;
            using (Mutex mutex = new Mutex(true, "Replique_" + key, out created))
            {
                if (!created)
                {
                    if (data == null) ActivateExisting();
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm(data, debugPort));
            }
        }

        static void ActivateExisting()
        {
            try
            {
                Process me = Process.GetCurrentProcess();
                foreach (Process p in Process.GetProcessesByName(me.ProcessName))
                {
                    if (p.Id == me.Id || p.MainWindowHandle == IntPtr.Zero) continue;
                    if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9);
                    SetForegroundWindow(p.MainWindowHandle);
                    break;
                }
            }
            catch { }
        }
    }

    class MainForm : Form
    {
        const string Origin = "https://replique.local";

        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        static readonly string[] MenuDeny = {
            "back", "forward", "reload", "saveAs", "print", "createQrCode", "inspectElement", "share",
            "webCapture", "other", "emoji", "webSelect", "saveImageAs", "copyImage", "copyImageLocation",
            "magnifyImage", "visualSearch", "openLinkInNewWindow", "copyLinkLocation", "saveLinkAs",
            "saveMediaAs", "copyVideoFrame", "pictureInPicture", "rewrite", "compose", "copyLinkToHighlight",
            "addToCollections", "readAloud", "translate", "sendTabToSelf", "sidebarSearch", "searchWeb"
        };

        static readonly string[] BlockedOpen = {
            ".exe", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".vbe", ".js", ".jse", ".wsf",
            ".wsh", ".lnk", ".hta", ".cpl", ".reg", ".jar", ".pif"
        };

        readonly WebView2 web;
        readonly string appDir, dataRoot, libRoot, localDir, profileDir;
        readonly int debugPort;
        bool pageReady, closeRequested, closeConfirmed;

        public MainForm(string data, int debugPort)
        {
            this.debugPort = debugPort;
            appDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
            localDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Replique");
            dataRoot = Path.GetFullPath(data ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Replique"));
            libRoot = Path.Combine(dataRoot, "bibliotheque");
            profileDir = data == null ? Path.Combine(localDir, "WebView2") : Path.Combine(dataRoot, ".profil");

            Text = "Réplique";
            BackColor = Color.FromArgb(24, 24, 24);
            ClientSize = new Size(1280, 800);
            MinimumSize = new Size(760, 480);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            LoadBounds();

            web = new WebView2();
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(24, 24, 24);
            Controls.Add(web);

            Load += async delegate { await InitAsync(); };
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try { int on = 1; DwmSetWindowAttribute(Handle, 20, ref on, 4); } catch { }
        }

        async Task InitAsync()
        {
            try
            {
                Directory.CreateDirectory(libRoot);
                Directory.CreateDirectory(localDir);

                // Moteur réduit au strict nécessaire : pas d'extensions, de synchro ni de réseau d'arrière-plan.
                string flags = "--disable-background-networking --disable-sync --disable-extensions --no-first-run"
                    + " --disable-features=msSmartScreenProtection,Translate,OptimizationHints,MediaRouter,msEdgeShopping";
                if (debugPort > 0) flags += " --remote-debugging-port=" + debugPort + " --remote-allow-origins=*";
                CoreWebView2EnvironmentOptions opts = new CoreWebView2EnvironmentOptions();
                opts.AdditionalBrowserArguments = flags;
                opts.Language = "fr";

                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, profileDir, opts);
                await web.EnsureCoreWebView2Async(env);

                CoreWebView2 core = web.CoreWebView2;
                CoreWebView2Settings st = core.Settings;
                st.AreDevToolsEnabled = debugPort > 0;
                st.IsStatusBarEnabled = false;
                st.IsZoomControlEnabled = false;
                st.IsPinchZoomEnabled = false;
                st.IsSwipeNavigationEnabled = false;
                st.AreBrowserAcceleratorKeysEnabled = false;
                st.IsPasswordAutosaveEnabled = false;
                st.IsGeneralAutofillEnabled = false;

                core.AddWebResourceRequestedFilter(Origin + "/*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += OnRequest;
                core.WebMessageReceived += OnMessage;
                core.ContextMenuRequested += OnContextMenu;
                core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e)
                {
                    e.Handled = true;
                    OpenExternal(e.Uri);
                };
                core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
                {
                    if (!e.Uri.StartsWith(Origin + "/", StringComparison.OrdinalIgnoreCase))
                    {
                        e.Cancel = true;
                        OpenExternal(e.Uri);
                    }
                };
                core.DocumentTitleChanged += delegate { Text = string.IsNullOrEmpty(core.DocumentTitle) ? "Réplique" : core.DocumentTitle; };
                core.Navigate(Origin + "/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(this,
                    "Réplique n'a pas pu démarrer son moteur d'affichage (Microsoft Edge WebView2).\n\n" + ex.Message,
                    "Réplique", MessageBoxButtons.OK, MessageBoxIcon.Error);
                closeConfirmed = true;
                Close();
            }
        }

        static void OpenExternal(string uri)
        {
            try
            {
                if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                    || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                    || uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase))
                    Process.Start(uri);
            }
            catch { }
        }

        // ---------- Fenêtre ----------

        void LoadBounds()
        {
            try
            {
                string f = Path.Combine(localDir, "fenetre.txt");
                if (!File.Exists(f)) return;
                string[] p = File.ReadAllText(f).Split(',');
                if (p.Length < 5) return;
                Rectangle r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
                bool visible = false;
                foreach (Screen s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(r)) visible = true;
                if (visible && r.Width >= 400 && r.Height >= 300)
                {
                    StartPosition = FormStartPosition.Manual;
                    WindowState = FormWindowState.Normal;
                    Bounds = r;
                }
                if (p[4] == "1") WindowState = FormWindowState.Maximized;
            }
            catch { }
        }

        void SaveBounds()
        {
            try
            {
                if (WindowState == FormWindowState.Minimized) return;
                Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                Directory.CreateDirectory(localDir);
                File.WriteAllText(Path.Combine(localDir, "fenetre.txt"),
                    string.Join(",", r.X, r.Y, r.Width, r.Height, WindowState == FormWindowState.Maximized ? "1" : "0"));
            }
            catch { }
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            // Fenêtre réduite : on demande au moteur de libérer un maximum de mémoire.
            try
            {
                if (web != null && web.CoreWebView2 != null)
                    web.CoreWebView2.MemoryUsageTargetLevel = WindowState == FormWindowState.Minimized
                        ? CoreWebView2MemoryUsageTargetLevel.Low
                        : CoreWebView2MemoryUsageTargetLevel.Normal;
            }
            catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            SaveBounds();
            // On laisse à la page le temps d'enregistrer la fiche en cours avant de fermer.
            if (!closeConfirmed && pageReady && web != null && web.CoreWebView2 != null)
            {
                e.Cancel = true;
                if (!closeRequested)
                {
                    closeRequested = true;
                    try { web.CoreWebView2.PostWebMessageAsString("closing"); } catch { closeConfirmed = true; }
                    System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
                    t.Interval = closeConfirmed ? 1 : 3000;
                    t.Tick += delegate { t.Stop(); t.Dispose(); closeConfirmed = true; Close(); };
                    t.Start();
                }
                return;
            }
            base.OnFormClosing(e);
        }

        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string m;
            try { m = e.TryGetWebMessageAsString(); } catch { return; }
            if (m == "ready") pageReady = true;
            else if (m == "closed")
            {
                closeConfirmed = true;
                BeginInvoke((Action)delegate { Close(); });
            }
        }

        void OnContextMenu(object sender, CoreWebView2ContextMenuRequestedEventArgs e)
        {
            // On garde le presse-papiers et les suggestions d'orthographe, pas les entrées "navigateur".
            IList<CoreWebView2ContextMenuItem> items = e.MenuItems;
            if (debugPort > 0)
            {
                try
                {
                    StringBuilder log = new StringBuilder();
                    foreach (CoreWebView2ContextMenuItem it in items) log.Append(it.Name).Append('|').Append(it.Kind).Append("\r\n");
                    File.WriteAllText(Path.Combine(dataRoot, ".menu.log"), log.ToString());
                }
                catch { }
            }
            for (int i = items.Count - 1; i >= 0; i--)
            {
                string n = items[i].Name ?? "";
                if (Array.IndexOf(MenuDeny, n) >= 0) items.RemoveAt(i);
            }
            for (int i = items.Count - 1; i >= 0; i--)
            {
                if (items[i].Kind != CoreWebView2ContextMenuItemKind.Separator) continue;
                if (i == items.Count - 1 || i == 0 || items[i - 1].Kind == CoreWebView2ContextMenuItemKind.Separator)
                    items.RemoveAt(i);
            }
        }

        // ---------- Requêtes de la page ----------

        async void OnRequest(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            Uri u;
            try { u = new Uri(e.Request.Uri); } catch { return; }
            string path = Uri.UnescapeDataString(u.AbsolutePath);

            if (path.StartsWith("/api/", StringComparison.Ordinal))
            {
                CoreWebView2Deferral deferral = e.GetDeferral();
                try
                {
                    byte[] body = ReadBody(e.Request);
                    Dictionary<string, string> q = ParseQuery(u.Query);
                    e.Response = await Api(path.Substring(5), q, body);
                }
                catch (Exception ex)
                {
                    try { e.Response = Json(500, "{\"error\":" + JStr(ex.Message) + "}"); } catch { }
                }
                finally { deferral.Complete(); }
                return;
            }

            try
            {
                string file;
                if (path.StartsWith("/lib/", StringComparison.Ordinal)) file = SafeCombine(libRoot, path.Substring(5));
                else file = SafeCombine(appDir, path == "/" ? "index.html" : path.Substring(1));
                if (file == null || !File.Exists(file)) e.Response = Resp(404, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Introuvable"));
                else e.Response = Resp(200, Mime(file), File.ReadAllBytes(file));
            }
            catch (Exception ex)
            {
                try { e.Response = Resp(500, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(ex.Message)); } catch { }
            }
        }

        async Task<CoreWebView2WebResourceResponse> Api(string name, Dictionary<string, string> q, byte[] body)
        {
            switch (name)
            {
                case "info":
                    return Json(200, "{\"dataRoot\":" + JStr(dataRoot) + ",\"version\":\"1.0\"}");

                case "tree":
                {
                    StringBuilder sb = new StringBuilder(4096);
                    sb.Append("{\"items\":");
                    TreeJson(libRoot, "", sb, 0);
                    sb.Append('}');
                    return Json(200, sb.ToString());
                }

                case "read":
                {
                    string f = Lib(q, "path");
                    if (f == null || !File.Exists(f)) return Json(404, "{\"error\":\"Fichier introuvable\"}");
                    return Resp(200, Mime(f), File.ReadAllBytes(f));
                }

                case "write":
                {
                    string f = Lib(q, "path");
                    if (f == null) return Bad();
                    Directory.CreateDirectory(Path.GetDirectoryName(f));
                    if (Q(q, "bak") == "1" && File.Exists(f)) File.Copy(f, f + ".bak", true);
                    string tmp = f + ".tmp";
                    File.WriteAllBytes(tmp, body);
                    if (File.Exists(f))
                    {
                        try { File.Replace(tmp, f, null); }
                        catch (IOException) { File.Delete(f); File.Move(tmp, f); }
                    }
                    else File.Move(tmp, f);
                    return Ok();
                }

                case "mkdir":
                {
                    string f = Lib(q, "path");
                    if (f == null) return Bad();
                    if (Directory.Exists(f)) return Json(409, "{\"error\":\"Existe déjà\"}");
                    Directory.CreateDirectory(f);
                    return Ok();
                }

                case "move":
                case "copy":
                {
                    string from = Lib(q, "from"), to = Lib(q, "to");
                    if (from == null || to == null || IsRoot(from)) return Bad();
                    if (Directory.Exists(to) || File.Exists(to)) return Json(409, "{\"error\":\"Existe déjà\"}");
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    if (Directory.Exists(from))
                    {
                        if (name == "move") Directory.Move(from, to); else CopyDir(from, to);
                    }
                    else if (File.Exists(from))
                    {
                        if (name == "move") File.Move(from, to); else File.Copy(from, to);
                    }
                    else return Json(404, "{\"error\":\"Élément introuvable\"}");
                    return Ok();
                }

                case "trash":
                {
                    string f = Lib(q, "path");
                    if (f == null || IsRoot(f)) return Bad();
                    string trash = Path.Combine(dataRoot, "corbeille");
                    Directory.CreateDirectory(trash);
                    string dest = Path.Combine(trash, DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss") + "_" + Path.GetFileName(f));
                    if (Directory.Exists(f)) Directory.Move(f, dest);
                    else if (File.Exists(f)) File.Move(f, dest);
                    return Ok();
                }

                case "search":
                {
                    string needle = Q(q, "q") ?? "";
                    StringBuilder sb = new StringBuilder("{\"results\":[");
                    bool first = true;
                    if (needle.Length > 0 && Directory.Exists(libRoot))
                    {
                        CompareInfo ci = CultureInfo.InvariantCulture.CompareInfo;
                        foreach (string f in Directory.EnumerateFiles(libRoot, "fiche.json", SearchOption.AllDirectories))
                        {
                            string txt;
                            try { txt = File.ReadAllText(f); } catch { continue; }
                            if (ci.IndexOf(txt, needle, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) < 0) continue;
                            string rel = Path.GetDirectoryName(f).Substring(libRoot.Length).TrimStart('\\').Replace('\\', '/');
                            if (!first) sb.Append(',');
                            first = false;
                            sb.Append(JStr(rel));
                        }
                    }
                    sb.Append("]}");
                    return Json(200, sb.ToString());
                }

                case "backup":
                {
                    string dir = Path.Combine(dataRoot, "sauvegardes");
                    Directory.CreateDirectory(dir);
                    if (!Directory.Exists(libRoot)) Directory.CreateDirectory(libRoot);
                    List<string> zips = new List<string>(Directory.GetFiles(dir, "replique_2*.zip"));
                    zips.Sort(StringComparer.Ordinal);
                    double minHours;
                    double.TryParse(Q(q, "minHours") ?? "0", NumberStyles.Float, CultureInfo.InvariantCulture, out minHours);
                    if (minHours > 0 && zips.Count > 0
                        && (DateTime.Now - File.GetLastWriteTime(zips[zips.Count - 1])).TotalHours < minHours)
                        return Json(200, "{\"skipped\":true,\"reason\":\"recent\"}");
                    if (Directory.GetFileSystemEntries(libRoot).Length == 0)
                        return Json(200, "{\"skipped\":true,\"reason\":\"empty\"}");

                    string zip = Path.Combine(dir, "replique_" + DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss") + ".zip");
                    string tmpZip = zip + ".tmp";
                    string snap = Path.Combine(dataRoot, ".sauvegarde-encours");
                    try
                    {
                        int files = 0;
                        await Task.Run(delegate
                        {
                            if (Directory.Exists(snap)) Directory.Delete(snap, true);
                            files = CopyTree(libRoot, snap);
                            if (files == 0) return;
                            if (File.Exists(tmpZip)) File.Delete(tmpZip);
                            ZipFile.CreateFromDirectory(snap, tmpZip, CompressionLevel.Fastest, false);
                        });
                        try { if (Directory.Exists(snap)) Directory.Delete(snap, true); } catch { }
                        if (files == 0) return Json(500, "{\"error\":\"Aucun fichier de la bibliothèque n'a pu être lu\"}");
                        if (File.Exists(zip)) File.Delete(zip);
                        File.Move(tmpZip, zip);
                    }
                    catch (Exception ex)
                    {
                        try { if (Directory.Exists(snap)) Directory.Delete(snap, true); } catch { }
                        try { if (File.Exists(tmpZip)) File.Delete(tmpZip); } catch { }
                        return Json(500, "{\"error\":" + JStr("Impossible de créer la sauvegarde : " + ex.Message) + "}");
                    }
                    zips.Add(zip);
                    while (zips.Count > 15)
                    {
                        try { File.Delete(zips[0]); } catch { }
                        zips.RemoveAt(0);
                    }
                    return Json(200, "{\"file\":" + JStr(zip) + ",\"name\":" + JStr(Path.GetFileName(zip)) + ",\"count\":" + zips.Count + "}");
                }

                case "backups":
                {
                    string dir = Path.Combine(dataRoot, "sauvegardes");
                    Directory.CreateDirectory(dir);
                    List<string> zips = new List<string>(Directory.GetFiles(dir, "replique_*.zip"));
                    zips.Sort(StringComparer.Ordinal);
                    zips.Reverse();
                    StringBuilder sb = new StringBuilder("{\"files\":[");
                    for (int i = 0; i < zips.Count && i < 12; i++)
                    {
                        if (i > 0) sb.Append(',');
                        FileInfo fi = new FileInfo(zips[i]);
                        sb.Append("{\"name\":").Append(JStr(fi.Name)).Append(",\"size\":").Append(fi.Length).Append('}');
                    }
                    sb.Append("]}");
                    return Json(200, sb.ToString());
                }

                case "restore":
                {
                    string fileName = Path.GetFileName(Q(q, "name") ?? "");
                    if (fileName.Length < 8 || fileName.IndexOf("replique_", StringComparison.Ordinal) != 0
                        || !fileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
                        return Bad();
                    string zip = Path.Combine(dataRoot, "sauvegardes", fileName);
                    if (!File.Exists(zip)) return Json(404, "{\"error\":\"Sauvegarde introuvable\"}");
                    string stamp = DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss");
                    string safety = Path.Combine(dataRoot, "sauvegardes", "replique_avant_" + stamp + ".zip");
                    string tmp = Path.Combine(dataRoot, ".restauration");
                    string old = Path.Combine(dataRoot, ".bibliotheque-ancienne");
                    try
                    {
                        await Task.Run(delegate
                        {
                            Directory.CreateDirectory(Path.Combine(dataRoot, "sauvegardes"));
                            if (Directory.Exists(libRoot) && Directory.GetFileSystemEntries(libRoot).Length > 0)
                            {
                                if (File.Exists(safety)) File.Delete(safety);
                                ZipFile.CreateFromDirectory(libRoot, safety, CompressionLevel.Fastest, false);
                            }
                            if (Directory.Exists(tmp)) Directory.Delete(tmp, true);
                            Directory.CreateDirectory(tmp);
                            ExtractChecked(zip, tmp);
                        });
                        if (Directory.Exists(old)) Directory.Delete(old, true);
                        if (Directory.Exists(libRoot)) Directory.Move(libRoot, old);
                        try { Directory.Move(tmp, libRoot); }
                        catch
                        {
                            if (!Directory.Exists(libRoot) && Directory.Exists(old)) Directory.Move(old, libRoot);
                            throw;
                        }
                        try { if (Directory.Exists(old)) Directory.Delete(old, true); } catch { }
                    }
                    catch (Exception ex)
                    {
                        return Json(500, "{\"error\":" + JStr("Restauration impossible : " + ex.Message) + "}");
                    }
                    return Json(200, "{\"ok\":true}");
                }

                case "open":
                {
                    string f = Lib(q, "path");
                    if (f == null || !File.Exists(f)) return Json(404, "{\"error\":\"Fichier introuvable\"}");
                    if (Array.IndexOf(BlockedOpen, Path.GetExtension(f).ToLowerInvariant()) >= 0)
                        return Json(403, "{\"error\":\"Ce type de fichier ne peut pas être ouvert depuis Réplique\"}");
                    Process.Start(f);
                    return Ok();
                }

                case "reveal":
                {
                    string what = Q(q, "what") ?? "data";
                    string dir = what == "backups" ? Path.Combine(dataRoot, "sauvegardes")
                        : what == "trash" ? Path.Combine(dataRoot, "corbeille")
                        : what == "lib" ? (Lib(q, "path") ?? libRoot)
                        : dataRoot;
                    Directory.CreateDirectory(dir);
                    Process.Start("explorer.exe", "\"" + dir + "\"");
                    return Ok();
                }

                case "save-as":
                {
                    string target = debugPort > 0 ? Q(q, "out") : null;
                    if (target == null)
                    {
                        await Task.Yield();
                        target = AskSavePath(Q(q, "name"), Q(q, "filter"));
                        if (target == null) return Json(200, "{\"cancelled\":true}");
                    }
                    File.WriteAllBytes(target, body);
                    return Json(200, "{\"path\":" + JStr(target) + "}");
                }

                case "pdf":
                {
                    string target = debugPort > 0 ? Q(q, "out") : null;
                    if (target == null)
                    {
                        await Task.Yield();
                        target = AskSavePath(Q(q, "name"), "Document PDF (*.pdf)|*.pdf");
                        if (target == null) return Json(200, "{\"cancelled\":true}");
                    }
                    CoreWebView2PrintSettings ps = web.CoreWebView2.Environment.CreatePrintSettings();
                    ps.PageWidth = 8.2677;
                    ps.PageHeight = 11.6929;
                    ps.MarginTop = 0; ps.MarginBottom = 0; ps.MarginLeft = 0; ps.MarginRight = 0;
                    ps.ScaleFactor = 1.0;
                    ps.ShouldPrintBackgrounds = true;
                    ps.ShouldPrintHeaderAndFooter = false;
                    bool ok = await web.CoreWebView2.PrintToPdfAsync(target, ps);
                    if (!ok) return Json(500, "{\"error\":\"La création du PDF a échoué\"}");
                    return Json(200, "{\"path\":" + JStr(target) + "}");
                }
            }
            return Json(404, "{\"error\":\"Commande inconnue\"}");
        }

        string AskSavePath(string name, string filter)
        {
            using (SaveFileDialog dlg = new SaveFileDialog())
            {
                dlg.FileName = name ?? "";
                dlg.Filter = string.IsNullOrEmpty(filter) ? "Tous les fichiers (*.*)|*.*" : filter;
                dlg.OverwritePrompt = true;
                return dlg.ShowDialog(this) == DialogResult.OK ? dlg.FileName : null;
            }
        }

        void TreeJson(string dir, string rel, StringBuilder sb, int depth)
        {
            sb.Append('[');
            bool first = true;
            if (depth < 12)
            {
                string[] dirs;
                try { dirs = Directory.GetDirectories(dir); } catch { dirs = new string[0]; }
                foreach (string d in dirs)
                {
                    string n = Path.GetFileName(d);
                    if (n.StartsWith(".")) continue;
                    string r = rel.Length == 0 ? n : rel + "/" + n;
                    if (!first) sb.Append(',');
                    first = false;
                    if (n.EndsWith(".fiche", StringComparison.OrdinalIgnoreCase))
                    {
                        long m = 0;
                        try
                        {
                            DateTime t = File.GetLastWriteTimeUtc(Path.Combine(d, "fiche.json"));
                            m = (long)(t - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                        }
                        catch { }
                        sb.Append("{\"t\":\"f\",\"n\":").Append(JStr(n.Substring(0, n.Length - 6)))
                          .Append(",\"p\":").Append(JStr(r)).Append(",\"m\":").Append(m).Append('}');
                    }
                    else
                    {
                        sb.Append("{\"t\":\"d\",\"n\":").Append(JStr(n)).Append(",\"p\":").Append(JStr(r)).Append(",\"c\":");
                        TreeJson(d, r, sb, depth + 1);
                        sb.Append('}');
                    }
                }
            }
            sb.Append(']');
        }

        // Copie lisible même si un fichier est encore ouvert par l'enregistrement en cours.
        static int CopyTree(string from, string to)
        {
            Directory.CreateDirectory(to);
            int n = 0;
            foreach (string f in Directory.GetFiles(from))
            {
                string name = Path.GetFileName(f);
                if (name.EndsWith(".tmp") || name.EndsWith(".bak")) continue;
                try
                {
                    using (FileStream input = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (FileStream output = new FileStream(Path.Combine(to, name), FileMode.Create, FileAccess.Write, FileShare.None))
                        input.CopyTo(output);
                    n++;
                }
                catch { /* fichier occupé : les autres sont quand même sauvegardés */ }
            }
            foreach (string d in Directory.GetDirectories(from))
            {
                string name = Path.GetFileName(d);
                if (name.StartsWith(".")) continue;
                n += CopyTree(d, Path.Combine(to, name));
            }
            return n;
        }

        static void ExtractChecked(string zip, string dest)
        {
            string root = Path.GetFullPath(dest).TrimEnd('\\') + "\\";
            using (ZipArchive archive = ZipFile.OpenRead(zip))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string name = entry.FullName.Replace('/', '\\');
                    if (name.StartsWith("\\") || name.Contains("..")) throw new InvalidDataException("Archive invalide");
                    string full = Path.GetFullPath(Path.Combine(dest, name));
                    if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Archive invalide");
                }
            }
            ZipFile.ExtractToDirectory(zip, dest);
        }

        static void CopyDir(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (string f in Directory.GetFiles(from))
            {
                string n = Path.GetFileName(f);
                if (n.EndsWith(".tmp") || n.EndsWith(".bak")) continue;
                File.Copy(f, Path.Combine(to, n));
            }
            foreach (string d in Directory.GetDirectories(from)) CopyDir(d, Path.Combine(to, Path.GetFileName(d)));
        }

        // ---------- Outils ----------

        string Lib(Dictionary<string, string> q, string key)
        {
            string v = Q(q, key);
            return v == null ? null : SafeCombine(libRoot, v);
        }

        bool IsRoot(string full)
        {
            return string.Equals(full.TrimEnd('\\'), libRoot.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        // Combine en refusant tout chemin qui sortirait du dossier racine.
        static string SafeCombine(string root, string rel)
        {
            if (rel == null) return null;
            rel = rel.Replace('/', '\\').TrimStart('\\');
            string full;
            try { full = Path.GetFullPath(Path.Combine(root, rel)); } catch { return null; }
            string r = root.TrimEnd('\\');
            if (full.Equals(r, StringComparison.OrdinalIgnoreCase)) return full;
            if (full.StartsWith(r + "\\", StringComparison.OrdinalIgnoreCase)) return full;
            return null;
        }

        static string Q(Dictionary<string, string> q, string key)
        {
            string v;
            return q.TryGetValue(key, out v) ? v : null;
        }

        static Dictionary<string, string> ParseQuery(string query)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            if (string.IsNullOrEmpty(query)) return d;
            foreach (string part in query.TrimStart('?').Split('&'))
            {
                if (part.Length == 0) continue;
                int eq = part.IndexOf('=');
                string k = eq < 0 ? part : part.Substring(0, eq);
                string v = eq < 0 ? "" : part.Substring(eq + 1);
                d[Uri.UnescapeDataString(k)] = Uri.UnescapeDataString(v.Replace("+", "%20"));
            }
            return d;
        }

        static byte[] ReadBody(CoreWebView2WebResourceRequest req)
        {
            Stream s = req.Content;
            if (s == null) return new byte[0];
            using (MemoryStream ms = new MemoryStream())
            {
                s.CopyTo(ms);
                return ms.ToArray();
            }
        }

        CoreWebView2WebResourceResponse Resp(int status, string type, byte[] bytes)
        {
            return web.CoreWebView2.Environment.CreateWebResourceResponse(
                new MemoryStream(bytes), status, status == 200 ? "OK" : "Error",
                "Content-Type: " + type + "\r\nCache-Control: no-store");
        }

        CoreWebView2WebResourceResponse Json(int status, string json)
        {
            return Resp(status, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
        }

        CoreWebView2WebResourceResponse Ok() { return Json(200, "{\"ok\":true}"); }
        CoreWebView2WebResourceResponse Bad() { return Json(400, "{\"error\":\"Chemin invalide\"}"); }

        static string JStr(string s)
        {
            StringBuilder sb = new StringBuilder(s.Length + 8);
            sb.Append('"');
            foreach (char c in s)
            {
                if (c == '"') sb.Append("\\\"");
                else if (c == '\\') sb.Append("\\\\");
                else if (c == '\n') sb.Append("\\n");
                else if (c == '\r') sb.Append("\\r");
                else if (c == '\t') sb.Append("\\t");
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            sb.Append('"');
            return sb.ToString();
        }

        static string Mime(string file)
        {
            switch (Path.GetExtension(file).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js": return "text/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".gif": return "image/gif";
                case ".webp": return "image/webp";
                case ".bmp": return "image/bmp";
                case ".woff2": return "font/woff2";
                case ".pdf": return "application/pdf";
                case ".txt": return "text/plain; charset=utf-8";
            }
            return "application/octet-stream";
        }
    }
}
