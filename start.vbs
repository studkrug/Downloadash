Dim oShell
Set oShell = CreateObject("WScript.Shell")
oShell.CurrentDirectory = "D:\YT\downloader"
oShell.Run """D:\YT\downloader\node_modules\electron\dist\electron.exe"" .""", 0, False